import { api } from './api';
import {
    captureBtn,
    liveVideo,
    pauseBtn,
    progressBar,
    progressFill,
    progressKnob,
    progressPercent,
    statusLine,
} from './dom';
import { bindAttr, bindText, fmtPercent, t } from './i18n';
import { state } from './state';

// ============ Pause / resume / capture / seek (manual file playback) ============

export function setPauseButton(paused: boolean): void {
    const icPause = pauseBtn.querySelector<HTMLElement>('.ic-pause');
    const icPlay = pauseBtn.querySelector<HTMLElement>('.ic-play');
    if (icPause) icPause.style.display = paused ? 'none' : 'block';
    if (icPlay) icPlay.style.display = paused ? 'block' : 'none';
    bindAttr(pauseBtn, 'title', paused ? 'live.resume' : 'live.pause');
    // Capture is only meaningful on a held (paused) frame.
    captureBtn.disabled = !(paused && pauseBtn.style.display !== 'none');
}

export function enablePlaybackControls(enabled: boolean): void {
    // Pause/seek only make sense for a seekable local file, not a live stream.
    const on = enabled && !state.liveIsStream;
    pauseBtn.disabled = !on;
    pauseBtn.style.display = on ? 'inline-flex' : 'none';
    captureBtn.style.display = on ? 'inline-flex' : 'none';
    progressBar.classList.toggle('seekable', on);
    if (!on) {
        state.isPaused = false;
        setPauseButton(false);
    }
}

function fractionFromEvent(event: PointerEvent): number {
    const rect = progressBar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
}

function previewSeek(fraction: number): void {
    const pct = `${(fraction * 100).toFixed(1)}%`;
    progressFill.style.width = pct;
    progressKnob.style.left = pct;
    progressPercent.textContent = String(fmtPercent(fraction * 100));
}

async function commitSeek(fraction: number): Promise<void> {
    // Sync the <video> element to the new position too.
    if (!state.liveIsStream && Number.isFinite(liveVideo.duration) && liveVideo.duration > 0) {
        try {
            liveVideo.currentTime = fraction * liveVideo.duration;
        } catch {
            /* ignore */
        }
    }
    await api.invoke('seek-video-analysis', fraction);
}

export function initPlayback(): void {
    pauseBtn.addEventListener('click', async () => {
        if (pauseBtn.disabled) return;
        state.isPaused = !state.isPaused;
        setPauseButton(state.isPaused);
        if (state.isPaused) {
            try {
                liveVideo.pause();
            } catch {
                /* ignore */
            }
        } else {
            liveVideo.play().catch(() => {});
        }
        await api.invoke('pause-video-analysis', state.isPaused);
    });

    captureBtn.addEventListener('click', async () => {
        if (captureBtn.disabled) return;
        const prevTitle = captureBtn.title;
        captureBtn.disabled = true;
        const res = await api.invoke('capture-frame-analysis');
        if (res && res.status === 'ok') {
            bindText(statusLine, 'status.captureOk');
        } else {
            bindText(statusLine, 'status.captureFail', { msg: (res && res.msg) || t('common.unknownError') });
        }
        // Re-enable only if still paused (the poll also keeps it in sync).
        captureBtn.disabled = !state.isPaused;
        captureBtn.title = prevTitle;
    });

    progressBar.addEventListener('pointerdown', (event) => {
        if (!progressBar.classList.contains('seekable')) return;
        state.isSeeking = true;
        progressBar.classList.add('seeking');
        progressBar.setPointerCapture(event.pointerId);
        previewSeek(fractionFromEvent(event));
    });
    progressBar.addEventListener('pointermove', (event) => {
        if (!state.isSeeking) return;
        previewSeek(fractionFromEvent(event));
    });
    progressBar.addEventListener('pointerup', async (event) => {
        if (!state.isSeeking) return;
        const fraction = fractionFromEvent(event);
        state.isSeeking = false;
        progressBar.classList.remove('seeking');
        try {
            progressBar.releasePointerCapture(event.pointerId);
        } catch {
            /* ignore */
        }
        previewSeek(fraction);
        await commitSeek(fraction);
    });
}
