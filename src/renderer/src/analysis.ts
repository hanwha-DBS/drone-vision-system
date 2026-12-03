import type { StartVideoReply, VideoState } from '../../shared/ipc';
import { api } from './api';
import {
    analysisCount,
    analysisImage,
    analysisTag,
    analyzeBtn,
    currentPersons,
    currentVehicles,
    engineStatus,
    eventCount,
    frameTag,
    hudCounts,
    hudFps,
    hudRisk,
    hudTime,
    imagePair,
    inferenceFps,
    intervalRange,
    liveStreamImg,
    liveVideo,
    missionState,
    navEventsCount,
    openEventFolderBtn,
    profileMeta,
    profileSelect,
    progressFill,
    progressKnob,
    progressPercent,
    progressText,
    recDot,
    resultPath,
    riskBadge,
    riskSummary,
    samplingMeta,
    selectedVideo,
    snapshotCount,
    snapshotImage,
    snapshotProgress,
    snapshotProgressBar,
    snapshotProgressLabel,
    snapshotTabs,
    snapshotTag,
    snapshotTimestamp,
    statusLine,
    stopBtn,
    streamFps,
    streamInfo,
} from './dom';
import { renderEventsEmpty, renderRecentEvents, resetEventsArchive } from './events';
import { renderSnapshotGauge, resetGauge } from './gauge';
import { renderGeoTags } from './geo';
import {
    bindAttr,
    bindHtml,
    bindText,
    fmtDateTime,
    fmtNumber,
    fmtPercent,
    lazy,
    onLangChange,
    t,
} from './i18n';
import { maybeProcessNextInQueue } from './modes';
import { enablePlaybackControls, setPauseButton } from './playback';
import { state } from './state';
import {
    accent,
    basename,
    dirname,
    escapeHtml,
    localMediaUrl,
    riskClass,
    riskSummaryKey,
} from './util';

// ============ Risk / mission state ============
export function setRisk(level: string | null | undefined): void {
    const klass = riskClass(level);
    const label = String(level || 'clear').toUpperCase();
    riskBadge.className = `led-pill risk-badge ${klass}`;
    riskBadge.textContent = label;
    hudRisk.className = `hud-risk-banner ${klass}`;
    hudRisk.textContent = label;
    // No corner toast here on purpose — the risk is already shown on the video
    // HUD banner and in the event archive, so a pop-up was redundant.
}

// `key` is an i18n key (mission.*); remembered so a language switch re-renders it.
let lastMission: { key: string; klass: string } | null = null;
export function setMissionState(key: string, klass: string): void {
    lastMission = { key, klass };
    missionState.className = `mission-state ${klass}`;
    missionState.innerHTML = `<span class="led ${klass === 'active' ? 'on' : ''}"></span>${escapeHtml(t(key))}`;
}

export function updateAnalyzeButton(): void {
    const engineReady = engineStatus.classList.contains('ready');
    if (state.runMode === 'photo') {
        analyzeBtn.disabled = true;
        bindAttr(analyzeBtn, 'title', 'analyze.titlePhoto');
    } else if (state.runMode === 'auto') {
        analyzeBtn.disabled = true;
        bindAttr(analyzeBtn, 'title', 'analyze.titleAuto');
    } else if (state.runMode === 'stream') {
        analyzeBtn.disabled = state.isProcessing || !engineReady;
        bindAttr(analyzeBtn, 'title', 'analyze.titleStream');
    } else {
        analyzeBtn.disabled = state.isProcessing || !engineReady;
        analyzeBtn.title = '';
    }
}

// ============ Polling ============
let pollTimer: ReturnType<typeof setInterval> | null = null;

export function startPolling(): void {
    stopPolling();
    pollTimer = setInterval(refreshVideoStatus, 250);
}

export function stopPolling(): void {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

// ============ Snapshot panel ============
/** Back to plain labels: no capture number belongs to the panels yet. */
export function resetImageTags(): void {
    snapshotTag.textContent = 'RAW';
    analysisTag.textContent = 'ANNOTATED';
}

export function setSnapshotView(view: string): void {
    snapshotTabs.querySelectorAll<HTMLElement>('.tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.view === view);
    });
    const rawCell = imagePair.querySelector('[data-cell="raw"]');
    const annCell = imagePair.querySelector('[data-cell="annotated"]');
    imagePair.classList.toggle('split', view === 'split');
    rawCell?.classList.toggle('hidden', view === 'annotated');
    annCell?.classList.toggle('hidden', view === 'raw');
}

export function resolveEventDirectory(s: VideoState | null): string {
    if (!s) return '';
    if (s.event_directory) return s.event_directory;
    if (s.latest_event_path) return dirname(s.latest_event_path);
    const lp = s.latest_result && s.latest_result.image_path;
    return lp ? dirname(lp) : '';
}

/**
 * Analyses still to land: the queued backlog plus the one inside the model
 * right now. Capture runs on the sampling clock and never waits for inference,
 * so this is what keeps trailing after playback ends.
 */
function remainingAnalyses(s: VideoState): number {
    return Number(s.analysis_backlog || 0) + (s.analysis_in_flight ? 1 : 0);
}

// ============ Reset ============
function setViewerMedia(active: boolean): void {
    const stage = liveVideo.closest('.viewer-stage');
    if (stage) stage.classList.toggle('has-media', !!active);
}

function resetLiveVideo(): void {
    try {
        liveVideo.pause();
    } catch {
        /* ignore */
    }
    liveVideo.removeAttribute('src');
    liveVideo.load();
    liveVideo.style.display = 'block';
    liveStreamImg.removeAttribute('src');
    liveStreamImg.style.display = 'none';
    state.liveIsStream = false;
    setViewerMedia(false);
}

export function resetAnalysisUI(): void {
    resetLiveVideo();
    state.latestState = null;

    bindText(selectedVideo, 'common.none');
    bindText(samplingMeta, 'unit.seconds', { n: fmtNumber(intervalRange.value) });
    profileMeta.textContent = profileSelect.value;
    streamInfo.textContent = 'stream idle';
    setMissionState('mission.idle', 'idle');
    recDot.classList.add('idle');

    bindText(riskSummary, 'risk.summary.clear');
    setRisk('clear');

    snapshotImage.removeAttribute('src');
    analysisImage.removeAttribute('src');
    resetImageTags();
    imagePair.classList.remove('is-waiting');
    bindText(snapshotTimestamp, 'snap.none');
    snapshotProgress.hidden = true;
    snapshotProgressBar.classList.remove('analyzing');
    snapshotProgressLabel.textContent = '';
    resetGauge();
    resetEventsArchive(); // force the event archive to rebuild for the new session

    currentPersons.textContent = '0';
    currentVehicles.textContent = '0';
    streamFps.textContent = String(fmtNumber(0, 1));
    inferenceFps.textContent = String(fmtNumber(0, 1));
    snapshotCount.textContent = '0';
    analysisCount.textContent = '0';
    eventCount.textContent = '0';
    navEventsCount.textContent = '0';

    hudTime.textContent = `⏱ ${t('unit.seconds', { n: fmtNumber(0, 1) })}`;
    hudCounts.textContent = '👤 0 · 🚗 0';
    hudFps.textContent = `⚡ ${t('unit.fps', { n: fmtNumber(0, 1) })}`;
    frameTag.textContent = 'frame · 0 / 0';

    progressFill.style.width = '0%';
    progressKnob.style.left = '0%';
    progressPercent.textContent = String(fmtPercent(0));
    bindText(progressText, 'mission.idle');
    state.isPaused = false;
    state.isSeeking = false;
    setPauseButton(false);
    enablePlaybackControls(false);

    renderEventsEmpty('events.empty');
    bindText(resultPath, 'events.savedHint');

    openEventFolderBtn.disabled = true;
}

// ============ Session start ============
export function beginAnalysisUI(response: StartVideoReply, source: 'manual' | 'auto' | 'stream'): void {
    const isStream = source === 'stream';
    selectedVideo.textContent = isStream
        ? response.selected_path || t('stream.default')
        : basename(response.selected_path);
    bindText(samplingMeta, 'unit.seconds', {
        n: fmtNumber(response.analysis_interval_seconds || intervalRange.value),
    });
    profileMeta.textContent = response.analysis_profile || profileSelect.value;

    resetLiveVideo();
    if (isStream) {
        // RTSP/UDP/etc. can't be opened by the <video> element, so the Python
        // engine decodes the stream and pushes live JPEG frames that we render
        // into this <img> on each status poll.
        state.liveIsStream = true;
        liveVideo.style.display = 'none';
        liveStreamImg.style.display = 'block';
    } else {
        liveVideo.src = localMediaUrl(response.selected_path || '');
        liveVideo.currentTime = 0;
        liveVideo.playbackRate = 1;
        liveVideo.play().catch(() => {});
    }
    setViewerMedia(true);
    imagePair.classList.add('is-waiting');
    state.isPaused = false;
    setPauseButton(false);
    enablePlaybackControls(true);

    snapshotImage.removeAttribute('src');
    analysisImage.removeAttribute('src');
    resetImageTags();
    renderEventsEmpty('events.waiting');
    bindText(snapshotTimestamp, 'snap.waitingFirst');
    bindText(resultPath, 'events.savedHint');

    state.isProcessing = true;
    analyzeBtn.disabled = true;
    stopBtn.disabled = false;
    recDot.classList.remove('idle');
    setMissionState(source === 'auto' ? 'mission.auto' : 'mission.live', 'active');
    if (source === 'auto') {
        bindHtml(statusLine, 'status.autoStart', {
            name: accent(escapeHtml(basename(response.selected_path))),
        });
    } else if (isStream) {
        bindHtml(statusLine, 'status.streamConnecting', {
            url: accent(escapeHtml(response.selected_path || '')),
        });
    } else {
        bindText(statusLine, 'status.fileStart');
    }
    bindText(progressText, 'progress.start');
    startPolling();
}

// ============ Status loop ============
function renderCaptureProgress(s: VideoState): void {
    // snapshot_count ticks up in real time as frames are sampled every
    // interval; analysis_count rises as each one finishes. The displayed
    // snapshot image is paired with its detection (slightly delayed), so this
    // line is the live pulse of "how many captured / which one is being
    // analyzed now".
    const capturedN = Number(s.snapshot_count || 0);
    const analyzedN = Number(s.analysis_count || 0);
    const backlogN = Number(s.analysis_backlog || 0);
    const droppedN = Number(s.dropped_snapshots || 0);
    if (capturedN <= 0) {
        snapshotProgress.hidden = true;
        return;
    }
    snapshotProgress.hidden = false;
    const lost = droppedN > 0 ? t('snap.progressLost', { n: `<b>${fmtNumber(droppedN)}</b>` }) : '';
    if (s.analysis_pending) {
        // Analyzing: fixed-size sliding highlight (see CSS) + the order number
        // of the frame currently being processed. Capture never waits for
        // inference, so the queue depth is shown too — otherwise a slow model
        // just looks like the counter stalling.
        snapshotProgressBar.classList.add('analyzing');
        const nowIdx = Math.min(capturedN, analyzedN + 1);
        const queued = backlogN > 0 ? t('snap.progressQueued', { n: `<b>${fmtNumber(backlogN)}</b>` }) : '';
        const now = `<span class="now">${t('snap.progressNow', { n: fmtNumber(nowIdx) })}</span>`;
        snapshotProgressLabel.innerHTML =
            t('snap.progressAnalyzing', { c: `<b>${fmtNumber(capturedN)}</b>`, now }) + queued + lost;
    } else {
        snapshotProgressBar.classList.remove('analyzing');
        snapshotProgressLabel.innerHTML =
            t('snap.progressDone', {
                c: `<b>${fmtNumber(capturedN)}</b>`,
                a: `<b>${fmtNumber(analyzedN)}</b>`,
            }) + lost;
    }
}

function renderImages(s: VideoState): void {
    if (state.liveIsStream && s.live_frame_base64) {
        liveStreamImg.src = `data:image/jpeg;base64,${s.live_frame_base64}`;
    }
    // The RAW panel follows the sampling clock and the analyzed panel trails
    // it by the inference backlog, so each tag carries its own capture number
    // — otherwise two different scenes side by side would look like a glitch.
    const snapSeq = Number(s.latest_snapshot_seq || 0);
    const resultSeq = Number(s.latest_result_seq || 0);
    if (s.latest_snapshot_base64) {
        snapshotImage.src = `data:image/jpeg;base64,${s.latest_snapshot_base64}`;
        imagePair.classList.remove('is-waiting');
        snapshotTag.textContent = snapSeq > 0 ? `RAW · ${t('snap.nth', { n: fmtNumber(snapSeq) })}` : 'RAW';
    }
    if (s.latest_result_base64) {
        analysisImage.src = `data:image/jpeg;base64,${s.latest_result_base64}`;
        analysisTag.textContent =
            resultSeq > 0 ? `ANALYZED · ${t('snap.nth', { n: fmtNumber(resultSeq) })}` : 'ANNOTATED';
    }
    if (s.latest_snapshot_timestamp) {
        const time = fmtDateTime(s.latest_snapshot_timestamp);
        if (snapSeq > 0) {
            const nth = lazy(() => t('snap.nth', { n: fmtNumber(snapSeq) }));
            bindText(snapshotTimestamp, s.analysis_pending ? 'snap.capturedAtTrailing' : 'snap.capturedAt', {
                nth,
                time,
            });
        } else {
            snapshotTimestamp.textContent = s.analysis_pending
                ? `${time} · ${t('snap.analysisTrailing')}`
                : String(time);
        }
    }
}

/** Keep the progress bar, pause button and <video> element in step with the engine. */
function syncPlayback(s: VideoState): void {
    const progress = Math.max(0, Math.min(100, Number(s.progress || 0)));
    // Don't fight the user while they're scrubbing the bar.
    if (!state.isSeeking) {
        progressFill.style.width = `${progress}%`;
        progressKnob.style.left = `${progress}%`;
        progressPercent.textContent = String(fmtPercent(progress));
    }
    state.isPaused = !!s.paused;
    setPauseButton(state.isPaused);
    // Make the visible <video> follow the engine's paused state (file
    // playback only) so pausing actually freezes the footage.
    if (!state.liveIsStream) {
        if (state.isPaused && !liveVideo.paused) {
            try {
                liveVideo.pause();
            } catch {
                /* ignore */
            }
        } else if (!state.isPaused && liveVideo.paused && state.isProcessing) {
            liveVideo.play().catch(() => {});
        }
    }
}

export async function refreshVideoStatus(): Promise<void> {
    const reply = await api.invoke('get-video-analysis-status');
    if (!reply || reply.status === 'error') return;
    const s = reply as VideoState;

    state.latestState = s;
    openEventFolderBtn.disabled = !resolveEventDirectory(s);

    const persons = Number(s.current_persons || 0);
    const vehicles = Number(s.current_vehicle_like_objects || 0);
    currentPersons.textContent = String(persons);
    currentVehicles.textContent = String(vehicles);
    streamFps.textContent = String(fmtNumber(s.stream_fps, 1));
    inferenceFps.textContent = String(fmtNumber(s.inference_fps, 1));
    snapshotCount.textContent = String(fmtNumber(s.snapshot_count));
    analysisCount.textContent = String(fmtNumber(s.analysis_count));
    eventCount.textContent = String(fmtNumber(s.event_count));
    navEventsCount.textContent = String(fmtNumber(s.event_count));

    hudCounts.textContent = `👤 ${persons} · 🚗 ${vehicles}`;
    hudTime.textContent = `⏱ ${t('unit.seconds', { n: fmtNumber(s.current_video_time, 1) })}`;
    hudFps.textContent = `⚡ ${t('unit.fps', { n: fmtNumber(s.inference_fps, 1) })}`;
    frameTag.textContent = `frame · ${fmtNumber(s.processed_frames)} / ${fmtNumber(s.total_frames)}`;

    streamInfo.textContent = `stream ${fmtNumber(s.source_fps, 1)} fps · sample ${fmtNumber(s.analysis_interval_seconds, 0)}s`;
    bindText(samplingMeta, 'unit.seconds', { n: fmtNumber(s.analysis_interval_seconds, 0) });
    bindText(riskSummary, riskSummaryKey(s.risk_level));

    setRisk(s.risk_level || 'clear');
    syncPlayback(s);
    renderImages(s);
    renderCaptureProgress(s);
    renderSnapshotGauge(s);
    renderRecentEvents(s.recent_events || []);
    renderGeoTags(s.latest_detections);

    const eventDirectory = resolveEventDirectory(s);
    if (s.latest_event_path) {
        bindText(resultPath, 'events.latest', { name: basename(s.latest_event_path) });
    } else if (eventDirectory) {
        bindText(resultPath, 'events.folder', { dir: eventDirectory });
    } else {
        bindText(resultPath, 'events.savedHint');
    }

    applySessionStatus(s);
}

/** Buttons, mission state and status line for the session's lifecycle status. */
function applySessionStatus(s: VideoState): void {
    if (s.status === 'processing') {
        state.isProcessing = true;
        analyzeBtn.disabled = true;
        stopBtn.disabled = false;
        recDot.classList.toggle('idle', state.isPaused);
        if (state.isPaused) {
            bindText(progressText, 'progress.paused');
            setMissionState('mission.paused', 'idle');
            bindText(statusLine, 'status.paused');
        } else if (
            !state.liveIsStream &&
            !s.is_stream &&
            Number(s.progress || 0) >= 99.9 &&
            remainingAnalyses(s) > 0
        ) {
            // Playback reached the end while inference is still working
            // through the sampled tail of the clip. The session stays
            // "processing" until that backlog drains.
            bindText(progressText, 'progress.draining');
            setMissionState('mission.draining', 'active');
            bindHtml(statusLine, 'status.draining', { n: accent(fmtNumber(remainingAnalyses(s))) });
        } else {
            bindText(progressText, 'progress.live');
            setMissionState('mission.live', 'active');
            bindHtml(statusLine, s.is_stream || state.liveIsStream ? 'status.liveStream' : 'status.liveFile', {
                n: accent(fmtNumber(s.analysis_interval_seconds || 0)),
            });
        }
        return;
    }

    if (s.status === 'completed') {
        // Manual file: the engine paused at the end and keeps the session
        // alive, so stay interactive — the user can scrub back, resume, or
        // capture. Keep polling and controls enabled.
        if (!state.liveIsStream && state.runMode !== 'auto') {
            state.isProcessing = true;
            analyzeBtn.disabled = true;
            stopBtn.disabled = false;
            enablePlaybackControls(true);
            recDot.classList.add('idle');
            // Playback is done, but sampled frames may still be queued —
            // capture never waited for inference, so say so instead of
            // claiming a total that is still climbing.
            const stillQueued = remainingAnalyses(s);
            bindText(progressText, stillQueued > 0 ? 'progress.playbackDraining' : 'progress.doneInteractive');
            setMissionState(stillQueued > 0 ? 'mission.draining' : 'mission.done', 'completed');
            if (stillQueued > 0) {
                bindHtml(statusLine, 'status.draining', { n: accent(fmtNumber(stillQueued)) });
            } else {
                bindHtml(statusLine, 'status.doneInteractive', {
                    n: accent(fmtNumber(s.analysis_count || 0)),
                });
            }
            return;
        }
        state.isProcessing = false;
        updateAnalyzeButton();
        stopBtn.disabled = true;
        recDot.classList.add('idle');
        bindText(progressText, 'mission.done');
        setMissionState('mission.done', 'completed');
        bindHtml(statusLine, 'status.done', { n: accent(fmtNumber(s.analysis_count || 0)) });
        stopPolling();
        if (state.runMode === 'auto') setTimeout(maybeProcessNextInQueue, 600);
        return;
    }

    if (s.status === 'stopped' || s.status === 'error') {
        const isError = s.status === 'error';
        state.isProcessing = false;
        analyzeBtn.disabled = false;
        stopBtn.disabled = true;
        recDot.classList.add('idle');
        bindText(progressText, isError ? 'mission.error' : 'mission.stopped');
        setMissionState(isError ? 'mission.error' : 'mission.stopped', 'stopped');
        if (isError) {
            bindText(statusLine, 'status.analysisError', { msg: s.message || t('common.unknownError') });
        } else {
            bindText(statusLine, 'status.stoppedByUser');
        }
        stopPolling();
    }
}

export function initAnalysis(): void {
    onLangChange(() => {
        if (lastMission) setMissionState(lastMission.key, lastMission.klass);
    });
}
