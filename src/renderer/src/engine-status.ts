import type { EngineStatus, LoadingSnapshot } from '../../shared/ipc';
import { api } from './api';
import { updateAnalyzeButton, stopPolling } from './analysis';
import { analyzeBtn, deviceBadge, engineStatus, statusLine, stopBtn } from './dom';
import { bindAttr, bindText, fmtNumber, fmtPercent, getLang, lazy, onLangChange, t } from './i18n';
import { maybeProcessNextInQueue } from './modes';
import { state } from './state';
import { byId, escapeHtml } from './util';

// ============ Engine LED / device badge / banner ============
export function setEngineLed(ledState: 'ready' | 'error' | 'init'): void {
    const led = engineStatus.querySelector('.led');
    if (!led) return;
    led.className = 'led';
    engineStatus.classList.remove('ready', 'error');
    if (ledState === 'ready') {
        led.classList.add('on');
        engineStatus.classList.add('ready');
        engineStatus.innerHTML = '<span class="led on"></span>Engine · Ready';
    } else if (ledState === 'error') {
        led.classList.add('err');
        engineStatus.classList.add('error');
        engineStatus.innerHTML = '<span class="led err"></span>Engine · Error';
    } else {
        engineStatus.innerHTML = '<span class="led"></span>Engine · Init';
    }
}

/** The engine LED reads "ready" (model loaded, or the engine announced READY). */
export const engineLedReady = (): boolean => engineStatus.classList.contains('ready');

function setEngineReady(ready: boolean, response: EngineStatus | null = null): void {
    state.engineIsReady = !!ready;
    setEngineLed(ready ? 'ready' : 'init');
    // Respect the current mode (photo/auto keep the analyze button off)
    // instead of unconditionally re-enabling it on every status poll.
    updateAnalyzeButton();

    if (response) {
        const dev = String(response.device || '—').toUpperCase();
        const fallback = !!response.device_fallback;
        const reason = response.device_reason || '';
        // Internal pipeline layers (L1·L4·L5) are not shown on the badge —
        // not meaningful to end users; keep just the device (CPU/GPU).
        deviceBadge.textContent = fallback ? `Device · ${dev} ⚠` : `Device · ${dev}`;
        deviceBadge.classList.toggle('warn', fallback);
        const modeKey = dev === 'CPU' ? 'engine.deviceCpu' : 'engine.deviceGpu';
        if (reason) {
            // The reason is engine-generated English (GPU name, CUDA error) — shown as-is.
            bindAttr(deviceBadge, 'title', 'engine.deviceTitle', { mode: lazy(() => t(modeKey)), reason });
        } else {
            bindAttr(deviceBadge, 'title', modeKey);
        }
        // A GPU was wanted / present but the engine runs on CPU: make it
        // visible, not just a tooltip — analysis is much slower and the heavy
        // layers are off. Callers clear the banner before every status update,
        // and an error banner set after this one takes precedence.
        if (fallback) setEngineBanner(t('engine.deviceFallback', { reason: reason || '—' }), 'warn');
    }
}

function setEngineBanner(message: string | null, tone: 'error' | 'warn' = 'error'): void {
    const banner = document.getElementById('engineBanner');
    if (!banner) return;
    if (message) {
        byId('engineBannerText').textContent = message;
        banner.classList.toggle('warn', tone === 'warn');
        banner.classList.add('show');
    } else {
        banner.classList.remove('show');
        banner.classList.remove('warn');
    }
}

// ============ Engine-preparation panel ============
// Progress is driven entirely by the engine's `loading` snapshot — the stage
// list, their status and their real durations. Nothing here is interpolated:
// a bar that stops moving means a stage is genuinely still working, which is
// the whole point of showing the checklist.
const enginePrepEl = document.getElementById('enginePrep');
const enginePrepFillEl = byId('enginePrepFill');
const enginePrepPctEl = byId('enginePrepPct');
const enginePrepTextEl = byId('enginePrepText');
const enginePrepSubEl = byId('enginePrepSub');
const enginePrepStagesEl = byId('enginePrepStages');

let enginePrepActive = false;
let enginePrepStagesSig = '';
let lastEnginePrep: LoadingSnapshot | null = null;

const STAGE_MARK: Record<string, string> = {
    done: '✓',
    skipped: '⊘',
    failed: '✕',
    pending: '○',
    running: '<span class="spinner"></span>',
};

function formatStageMs(ms: number | undefined): string {
    if (!ms) return '';
    return ms >= 1000
        ? t('unit.seconds', { n: fmtNumber(ms / 1000, 1) })
        : t('unit.ms', { n: fmtNumber(ms) });
}

/** Engine stage labels are Korean; translate by stage key when we know it. */
function stageLabel(key: string | undefined, fallback: string | undefined): string {
    if (key) {
        const k = `stage.${key}`;
        const txt = t(k);
        if (txt !== k) return txt;
    }
    return fallback || '';
}

function renderEnginePrep(loading: LoadingSnapshot | null): void {
    if (!enginePrepEl || !loading) return;
    lastEnginePrep = loading;

    const failed = loading.state === 'error';
    const percent = Math.max(0, Math.min(100, Number(loading.percent) || 0));

    enginePrepEl.classList.add('show');
    enginePrepEl.classList.toggle('failed', failed);
    enginePrepActive = true;

    enginePrepFillEl.style.width = `${failed ? 100 : percent}%`;
    enginePrepPctEl.textContent = failed ? t('engine.prepFailedPct') : String(fmtPercent(percent));

    if (failed) {
        enginePrepTextEl.textContent = t('engine.prepFailed');
    } else if ((loading.downloads_pending || []).length) {
        enginePrepTextEl.textContent = t('engine.firstInstall');
    } else {
        enginePrepTextEl.textContent = t('engine.preparing');
    }

    // Sub-line: what is happening right now, plus elapsed time.
    const elapsed = formatStageMs(loading.elapsed_ms);
    if (failed) {
        enginePrepSubEl.textContent = loading.error || t('common.unknownError');
    } else {
        const parts: string[] = [];
        const stageName = stageLabel(loading.stage, loading.stage_label);
        if (stageName) parts.push(stageName);
        if (loading.stage_detail) parts.push(loading.stage_detail);
        if (elapsed) parts.push(t('engine.elapsed', { t: elapsed }));
        enginePrepSubEl.textContent = parts.join(' · ');
    }

    const stages = loading.stages || [];
    const sig = `${getLang()}|${JSON.stringify(stages)}`;
    if (sig === enginePrepStagesSig) return;
    enginePrepStagesSig = sig;

    enginePrepStagesEl.innerHTML = stages
        .map((stage) => {
            const mark = STAGE_MARK[stage.status] || STAGE_MARK.pending;
            const detail = stage.detail ? ` <span class="detail">${escapeHtml(stage.detail)}</span>` : '';
            const ms = stage.status === 'done' ? formatStageMs(stage.ms) : '';
            return (
                `<div class="engine-prep-stage ${stage.status}">` +
                `<span class="mark">${mark}</span>` +
                `<span class="name">${escapeHtml(stageLabel(stage.key, stage.label))}${detail}</span>` +
                `<span class="ms">${ms}</span>` +
                `</div>`
            );
        })
        .join('');
}

function completeEnginePrep(loading: LoadingSnapshot | null): void {
    // Guard before rendering: on a renderer reload against an already loaded
    // engine there was never a prep panel, so don't flash one.
    if (!enginePrepActive) {
        if (enginePrepEl) enginePrepEl.classList.remove('show');
        return;
    }
    if (loading) renderEnginePrep(loading);
    enginePrepActive = false;
    enginePrepFillEl.style.width = '100%';
    enginePrepPctEl.textContent = String(fmtPercent(100));
    setTimeout(() => {
        if (enginePrepEl) enginePrepEl.classList.remove('show');
    }, 700);
}

function hideEnginePrep(): void {
    enginePrepActive = false;
    enginePrepStagesSig = '';
    if (enginePrepEl) {
        enginePrepEl.classList.remove('show');
        enginePrepEl.classList.remove('failed');
    }
}

// ============ Status poll ============
export async function checkModelStatus(): Promise<void> {
    const response = await api.invoke('check-engine-status');

    if (response && response.status === 'error') {
        setEngineLed('error');
        hideEnginePrep();
        setEngineBanner(t('engine.connectFail', { msg: response.msg || t('common.noResponse') }));
        bindText(statusLine, 'engine.connectFailStatus');
        return;
    }

    const loading = response.loading || null;
    setEngineBanner(null);

    if (response.model_loaded) {
        completeEnginePrep(loading);
        setEngineReady(true, response);
        if (!state.isProcessing) {
            bindText(statusLine, 'engine.modelReady');
        }
        return;
    }

    // A failed load used to look identical to a slow one — the bar just sat
    // there. Surface it as an error instead of pretending to load.
    if (loading && loading.state === 'error') {
        renderEnginePrep(loading);
        setEngineLed('error');
        setEngineReady(false, response);
        setEngineBanner(t('engine.loadFail', { msg: loading.error || t('common.unknownError') }));
        bindText(statusLine, 'engine.loadFailStatus');
        return;
    }

    renderEnginePrep(loading);
    setEngineReady(false, response);
    if (loading && loading.stage_label) {
        bindText(statusLine, 'engine.preparingStage', {
            stage: stageLabel(loading.stage, loading.stage_label),
        });
    } else {
        bindText(statusLine, 'engine.stillLoading');
    }
}

/**
 * While loading, poll fast enough that a 5-second startup still reads as
 * motion; once ready, fall back to a slow liveness check. Self-scheduling (not
 * setInterval) so a hung engine can never stack up requests.
 */
export function scheduleModelStatusPoll(): void {
    const done = state.engineIsReady;
    setTimeout(
        async () => {
            try {
                await checkModelStatus();
            } catch (err) {
                console.error('[UI] status poll failed:', err);
            } finally {
                scheduleModelStatusPoll();
            }
        },
        done ? 2000 : 350
    );
}

export function initEngineStatus(): void {
    onLangChange(() => {
        if (enginePrepActive && lastEnginePrep) renderEnginePrep(lastEnginePrep);
    });

    api.on('engine-ready', () => {
        setEngineLed('ready');
        bindText(statusLine, 'engine.ready');
        // If auto mode + queued items waiting, kick off
        if (state.runMode === 'auto') void maybeProcessNextInQueue();
    });

    api.on('engine-crashed', ({ code, detail }) => {
        setEngineLed('error');
        hideEnginePrep();
        analyzeBtn.disabled = true;
        stopBtn.disabled = true;
        const reason = detail ? ` — ${detail}` : '';
        bindText(statusLine, 'engine.exited', { code, reason });
        setEngineBanner(detail ? t('engine.exitedDetail', { detail }) : t('engine.exitedUnexpected'));
        stopPolling();
    });

    // Settings changed the engine address/credentials: start over.
    api.on('engine-reconnecting', () => {
        setEngineBanner(null);
        setEngineReady(false);
        bindText(statusLine, 'engine.reconnecting');
    });

    // A file is being sent to an engine on another PC.
    api.on('upload-progress', ({ name, sent, total }) => {
        const pct = total > 0 ? (sent / total) * 100 : 100;
        bindText(statusLine, 'status.uploading', {
            name,
            pct: fmtNumber(Math.floor(pct)),
            mb: fmtNumber(Math.round(total / (1024 * 1024))),
        });
    });
}
