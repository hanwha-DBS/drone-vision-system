import type { VideoState } from '../../shared/ipc';
import { fmtNumber, onLangChange, t } from './i18n';
import { byId, escapeHtml } from './util';

// ============ Capture / analysis cell gauge ============
// Fed by state.snapshot_marks — one character per completed analysis ("0"
// clear, "1" vehicle, "2" person, "3" both, "4" captured but never analyzed).
// Cells are flex-sized, so any count fits the card width; past
// GAUGE_MAX_CELLS several analyses share a cell and the worst outcome in the
// group wins. Cells stay 1:1 with captures well past any realistic session;
// only a marathon run starts grouping, to keep the DOM from growing unbounded.
const GAUGE_MAX_CELLS = 600;

const snapshotGauge = byId('snapshotGauge');
const gaugeScroll = byId('gaugeScroll');
const gaugeCaptureTrack = byId('gaugeCaptureTrack');
const gaugeAnalysisTrack = byId('gaugeAnalysisTrack');
const gaugeCaptureValue = byId('gaugeCaptureValue');
const gaugeAnalysisValue = byId('gaugeAnalysisValue');

const gaugeRiskText = (r: number) => t(`gauge.r${r}`);
let gaugeSignature = '';
let lastGaugeState: VideoState | null = null;

export function resetGauge(): void {
    snapshotGauge.classList.remove('show');
    gaugeCaptureTrack.innerHTML = '';
    gaugeAnalysisTrack.innerHTML = '';
    gaugeSignature = '';
}

export function renderSnapshotGauge(s: VideoState): void {
    lastGaugeState = s;
    const marks = String(s.snapshot_marks || '');
    const captured = Number(s.snapshot_count || 0);
    const analyzed = marks.length;
    const isStream = !!s.is_stream;

    if (!captured) {
        snapshotGauge.classList.remove('show');
        gaugeSignature = '';
        return;
    }
    snapshotGauge.classList.add('show');

    // Only draw what exists. Pre-drawing the clip's estimated slot count
    // filled the row from the first frame, so the cells could never
    // accumulate — and the estimate was unreliable anyway. A stream
    // additionally drops frames it can never catch up on, so it counts only
    // completed analyses.
    const total = isStream ? Math.max(analyzed, 1) : Math.max(captured, analyzed, 1);
    const binSize = Math.max(1, Math.ceil(total / GAUGE_MAX_CELLS));
    const cellCount = Math.ceil(total / binSize);

    const signature = `${total}|${captured}|${marks}`;
    if (signature !== gaugeSignature) {
        gaugeSignature = signature;
        const captureCells: string[] = [];
        const analysisCells: string[] = [];

        for (let cell = 0; cell < cellCount; cell += 1) {
            const start = cell * binSize;
            const end = Math.min(total, start + binSize);

            let captureClass = 'gauge-cell';
            if (end <= captured) captureClass += ' cap-full';
            else if (start < captured) captureClass += ' cap-partial';
            captureCells.push(`<i class="${captureClass}"></i>`);

            let worst = -1;
            let pending = false;
            let skipped = false;
            for (let i = start; i < end; i += 1) {
                if (i >= analyzed) {
                    if (i < captured) pending = true; // queued, still to come
                    continue;
                }
                // "4" = captured but never analyzed (backlog dropped it).
                // Kept out of `worst` so it can't read as "no detection".
                if (marks[i] === '4') skipped = true;
                else worst = Math.max(worst, Number(marks[i]) || 0);
            }

            let cls = 'gauge-cell';
            let tip: string;
            if (worst >= 0) {
                cls += ` r${worst}`;
                tip =
                    binSize === 1
                        ? t('gauge.tipOne', { i: fmtNumber(start + 1), risk: gaugeRiskText(worst) })
                        : t('gauge.tipRange', {
                              i: fmtNumber(start + 1),
                              j: fmtNumber(end),
                              risk: gaugeRiskText(worst),
                          });
            } else if (skipped) {
                cls += ' skipped';
                tip = t('gauge.tipSkipped', { i: fmtNumber(start + 1) });
            } else if (pending) {
                cls += ' busy';
                tip = t('gauge.tipPending', { i: fmtNumber(start + 1) });
            } else {
                tip = t('gauge.tipNotCaptured', { i: fmtNumber(start + 1) });
            }
            analysisCells.push(`<i class="${cls}" title="${escapeHtml(tip)}"></i>`);
        }

        // Follow the newest cell, unless the user has scrolled back to look
        // at earlier ones.
        const wasAtEnd = gaugeScroll.scrollWidth - gaugeScroll.clientWidth - gaugeScroll.scrollLeft < 40;
        gaugeCaptureTrack.innerHTML = captureCells.join('');
        gaugeAnalysisTrack.innerHTML = analysisCells.join('');
        if (wasAtEnd) gaugeScroll.scrollLeft = gaugeScroll.scrollWidth;
    }

    // Just the running count. The denominator used to be a duration-based
    // estimate of the slot total, but sampling runs on the wall clock — slow
    // playback outruns it — so it could read "17 / 15". The track still shows
    // the remaining slots visually; no number that can contradict itself.
    gaugeCaptureValue.innerHTML = t('gauge.captured', { n: `<b>${fmtNumber(captured)}</b>` });

    const detected = marks.replace(/0/g, '').length;
    const parts = [
        t('gauge.done', { n: `<b>${fmtNumber(analyzed)}</b>` }),
        t('gauge.detected', { n: fmtNumber(detected) }),
    ];
    // On a stream the shortfall is mostly frames intentionally skipped to stay
    // real-time, so it is reported rather than drawn as backlog.
    if (isStream && captured - analyzed > 0) {
        parts.push(t('gauge.unanalyzed', { n: fmtNumber(captured - analyzed) }));
    }
    gaugeAnalysisValue.innerHTML = parts.join(' · ');
}

export function initGauge(): void {
    onLangChange(() => {
        if (lastGaugeState) {
            gaugeSignature = '';
            renderSnapshotGauge(lastGaugeState);
        }
    });
}
