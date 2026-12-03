import type { RecentEvent } from '../../shared/ipc';
import { recentEvents } from './dom';
import { openGallery } from './gallery';
import { bindText, fmtNumber, onLangChange, t } from './i18n';
import { engineMediaUrl, escapeHtml, formatEventTime, riskClass } from './util';

// ============ Event archive ============
// Only rebuild the archive when the event set actually changes — the status
// loop fires every 250ms, but events arrive only every few seconds. Rebuilding
// every tick would reload all thumbnails and flicker.
let lastEventsSig = '';
let lastEventsList: RecentEvent[] | null = null;

/** Force the next renderRecentEvents() to rebuild (new session). */
export function resetEventsArchive(): void {
    lastEventsSig = '';
}

export function renderEventsEmpty(key: string): void {
    lastEventsList = null;
    recentEvents.innerHTML = `<div class="empty">${escapeHtml(t(key))}</div>`;
    bindText(recentEvents.firstElementChild, key);
}

export function renderRecentEvents(events: RecentEvent[] | null | undefined): void {
    const list = events || [];
    lastEventsList = list;
    const newest = list[0] || {};
    const sig = `${list.length}|${newest.frame_index || ''}|${newest.timestamp || ''}`;
    if (sig === lastEventsSig) return; // no change → skip the rebuild
    lastEventsSig = sig;

    if (list.length === 0) {
        renderEventsEmpty('events.empty');
        return;
    }

    recentEvents.innerHTML = list
        .map((event, idx) => {
            const level = String(event.risk_level || 'clear').toLowerCase();
            const klass = riskClass(level);
            const img = event.path
                ? `<img class="event-thumb" data-caption="${escapeHtml(`${formatEventTime(event.timestamp)} / ${event.path || ''}`)}" src="${engineMediaUrl(event.path)}?t=${encodeURIComponent(event.frame_index || idx)}" alt="event-${idx}">`
                : '';
            const persons = Number(event.persons || 0);
            const vehicles = Number(event.vehicles || 0);
            return `
                <div class="event-card">
                    ${img}
                    <div class="event-card-body">
                        <div class="event-card-head">
                            <span class="event-risk ${klass}">${escapeHtml(String(event.risk_level || 'clear').toUpperCase())}</span>
                            <span class="event-time">${escapeHtml(formatEventTime(event.timestamp))}</span>
                        </div>
                        <div class="event-counts">
                            <div class="event-count person ${persons ? '' : 'zero'}">
                                <span class="num">${fmtNumber(persons)}</span><span class="lbl">${escapeHtml(t('label.person'))}</span>
                            </div>
                            <div class="event-count vehicle ${vehicles ? '' : 'zero'}">
                                <span class="num">${fmtNumber(vehicles)}</span><span class="lbl">${escapeHtml(t('label.vehicle'))}</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        })
        .join('');

    // Build a gallery from all event thumbnails so the modal can step through
    // them with the prev/next arrows.
    const thumbs = [...recentEvents.querySelectorAll<HTMLImageElement>('img[data-caption]')];
    thumbs.forEach((img, i) => {
        img.addEventListener('click', () => {
            const items = thumbs.map((el) => ({ src: el.src, caption: el.dataset.caption || '' }));
            openGallery(items, i);
        });
    });
}

export function initEvents(): void {
    onLangChange(() => {
        if (lastEventsList && lastEventsList.length) {
            lastEventsSig = '';
            renderRecentEvents(lastEventsList);
        }
    });
}
