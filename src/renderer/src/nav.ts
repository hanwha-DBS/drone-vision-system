import { bindText, fmtTime } from './i18n';

// ============ Top-level views (dashboard / live / events) ============
const VIEW_META: Record<string, { title: string; desc: string }> = {
    dashboard: { title: 'nav.dashboard', desc: 'view.dashboard.desc' },
    live: { title: 'nav.live', desc: 'view.live.desc' },
    events: { title: 'nav.events', desc: 'view.events.desc' },
};

function switchView(view: string | undefined): void {
    if (!view || !VIEW_META[view]) return;
    document.querySelectorAll<HTMLElement>('.nav-item[data-view]').forEach((n) => {
        n.classList.toggle('active', n.dataset.view === view);
    });
    document.querySelectorAll<HTMLElement>('[data-view-panel]').forEach((p) => {
        p.classList.toggle('active', p.dataset.viewPanel === view);
    });
    const meta = VIEW_META[view];
    bindText(document.getElementById('viewTitle'), meta.title);
    bindText(document.getElementById('viewDesc'), meta.desc);
    document.querySelector('.content')?.scrollTo({ top: 0 });
}

/** Mirror live values onto the dashboard without touching the update logic. */
function syncDashboardMirrors(): void {
    document.querySelectorAll<HTMLElement>('[data-mirror]').forEach((el) => {
        const src = document.getElementById(el.dataset.mirror as string);
        if (src) el.textContent = src.textContent;
    });
    document.querySelectorAll<HTMLElement>('[data-mirror-risk]').forEach((el) => {
        const src = document.getElementById(el.dataset.mirrorRisk as string);
        if (!src) return;
        el.textContent = src.textContent;
        const risk = Array.from(src.classList).find((c) => c.startsWith('risk-')) || 'risk-clear';
        el.className = `dash-risk-big ${risk}`;
    });
}

export function initNav(): void {
    document.querySelectorAll<HTMLElement>('.nav-item[data-view]').forEach((item) => {
        item.addEventListener('click', () => switchView(item.dataset.view));
    });
    // Dashboard quick-action buttons that jump to a view
    document.querySelectorAll<HTMLElement>('[data-goto-view]').forEach((btn) => {
        btn.addEventListener('click', () => switchView(btn.dataset.gotoView));
    });

    setInterval(syncDashboardMirrors, 400);
    syncDashboardMirrors();

    // Header clock — a small touch that makes the app feel live.
    const viewClockEl = document.getElementById('viewClock');
    const tickClock = () => {
        if (viewClockEl) viewClockEl.textContent = String(fmtTime(new Date()));
    };
    tickClock();
    setInterval(tickClock, 1000);
}
