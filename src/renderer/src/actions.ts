import {
    beginAnalysisUI,
    resetAnalysisUI,
    resetImageTags,
    resolveEventDirectory,
    setRisk,
    setSnapshotView,
    stopPolling,
    updateAnalyzeButton,
} from './analysis';
import { api } from './api';
import {
    analysisImage,
    analyzeBtn,
    currentPersons,
    currentVehicles,
    hudCounts,
    imagePair,
    intervalRange,
    intervalValue,
    loadImageBtn,
    openEventFolderBtn,
    profileMeta,
    profileSelect,
    riskSummary,
    runModeTag,
    samplingMeta,
    snapshotImage,
    snapshotProgress,
    snapshotTabs,
    snapshotTimestamp,
    statusLine,
    stopBtn,
    streamUrlInput,
    watchRow,
} from './dom';
import { openPreviewModal } from './gallery';
import { bindAttr, bindHtml, bindText, fmtNumber, t } from './i18n';
import { clearQueue, saveSettings, updateWatchFolderUI } from './modes';
import { state } from './state';
import { accent, basename, errorMsg, localMediaUrl, riskSummaryKey } from './util';

// ============ Mission-bar and panel buttons ============

async function onAnalyzeClick(): Promise<void> {
    if (state.runMode === 'auto') return;

    const options = {
        analysis_interval_seconds: Number(intervalRange.value),
        analysis_profile: profileSelect.value,
    };

    if (state.runMode === 'stream') {
        const url = streamUrlInput.value.trim();
        if (!url) {
            bindText(statusLine, 'status.streamUrlRequired');
            streamUrlInput.focus();
            return;
        }
        saveSettings();
        const streamResponse = await api.invoke('start-video-from-path', { ...options, video_path: url });
        if (!streamResponse || streamResponse.status !== 'accepted') {
            bindText(statusLine, 'status.streamFail', { msg: errorMsg(streamResponse?.msg) });
            return;
        }
        beginAnalysisUI(streamResponse, 'stream');
        return;
    }

    const response = await api.invoke('start-video-analysis', options);
    if (!response) {
        bindText(statusLine, 'status.selectCancelled');
        return;
    }
    if (response.status !== 'accepted') {
        bindText(statusLine, 'status.startFail', { msg: errorMsg(response.msg) });
        return;
    }
    beginAnalysisUI(response, 'manual');
}

async function onStopClick(): Promise<void> {
    stopBtn.disabled = true;
    state.isProcessing = false;
    stopPolling();
    resetAnalysisUI();

    if (state.runMode === 'auto') {
        clearQueue();
        watchRow.classList.add('show');
        updateWatchFolderUI();
        bindText(runModeTag, 'modeTag.auto');
    }
    updateAnalyzeButton();

    const response = await api.invoke('stop-video-analysis');
    if (response.status === 'ok') {
        bindText(statusLine, state.runMode === 'auto' ? 'status.stoppedAuto' : 'status.stoppedReset');
    } else {
        bindText(statusLine, 'status.stopFail', { msg: errorMsg(response.msg) });
    }
}

/** Photo mode: load a single image and analyze it immediately. */
async function onLoadImageClick(): Promise<void> {
    if (state.runMode !== 'photo') return;
    const picked = await api.invoke('select-image');
    if (!picked || !picked.path) return;

    setSnapshotView('split');
    snapshotImage.src = localMediaUrl(picked.path);
    analysisImage.removeAttribute('src');
    resetImageTags(); // photo mode has no capture sequence
    imagePair.classList.add('is-waiting');
    snapshotProgress.hidden = true; // capture progress is a video-mode concept
    bindText(snapshotTimestamp, 'snap.analyzing', { name: basename(picked.path) });
    bindText(statusLine, 'status.imageAnalyzing');
    loadImageBtn.disabled = true;

    const res = await api.invoke('analyze-image', picked.path, profileSelect.value);

    imagePair.classList.remove('is-waiting');
    loadImageBtn.disabled = false;
    if (!res || res.status !== 'ok') {
        snapshotTimestamp.textContent = basename(picked.path);
        bindText(statusLine, 'status.imageFail', { msg: errorMsg(res && res.msg) });
        return;
    }

    analysisImage.src = `data:image/jpeg;base64,${res.annotated_base64}`;
    const persons = Number(res.person_count || 0);
    const vehicles = Number(res.vehicle_count || 0);
    currentPersons.textContent = String(persons);
    currentVehicles.textContent = String(vehicles);
    hudCounts.textContent = `👤 ${persons} · 🚗 ${vehicles}`;
    setRisk(res.risk_level || 'clear');
    bindText(riskSummary, riskSummaryKey(res.risk_level));
    bindText(snapshotTimestamp, 'snap.analyzed', { name: basename(picked.path) });
    bindHtml(statusLine, 'status.photoDone', {
        p: accent(fmtNumber(persons)),
        v: accent(fmtNumber(vehicles)),
    });
}

async function onOpenEventFolderClick(): Promise<void> {
    const target = resolveEventDirectory(state.latestState);
    if (!target) {
        bindText(statusLine, 'status.noFolder');
        return;
    }
    const response = await api.invoke('open-path', target);
    if (response.code === 'remote_engine') {
        bindText(statusLine, 'status.folderOnEngine', { path: target });
        return;
    }
    if (response.status !== 'ok') {
        bindText(statusLine, 'status.openFolderFail', { msg: errorMsg(response.msg) });
    }
}

export function initActions(): void {
    analyzeBtn.addEventListener('click', onAnalyzeClick);
    stopBtn.addEventListener('click', onStopClick);
    loadImageBtn.addEventListener('click', onLoadImageClick);
    openEventFolderBtn.addEventListener('click', onOpenEventFolderClick);

    intervalRange.addEventListener('input', () => {
        bindText(intervalValue, 'unit.seconds', { n: fmtNumber(intervalRange.value) });
        if (!state.isProcessing) bindText(samplingMeta, 'unit.seconds', { n: fmtNumber(intervalRange.value) });
    });

    profileSelect.addEventListener('change', () => {
        if (!state.isProcessing) profileMeta.textContent = profileSelect.value;
    });

    // Snapshot tabs (split / raw / annotated)
    snapshotTabs.addEventListener('click', (event) => {
        const tab = (event.target as Element).closest<HTMLElement>('.tab');
        if (!tab) return;
        setSnapshotView(tab.dataset.view as string);
    });

    // Click a snapshot image to open it in the preview modal.
    imagePair.querySelectorAll<HTMLElement>('.image-cell').forEach((cell) => {
        cell.addEventListener('click', () => {
            const img = cell.querySelector('img');
            if (!img || !img.src) return;
            const label = snapshotTimestamp.textContent || t('snap.fallback');
            const caption = `${t(cell.dataset.cell === 'annotated' ? 'snap.resultAlt' : 'snap.rawAlt')} / ${label}`;
            openPreviewModal(img.src, caption);
        });
    });

    // Double-click the Hanwha logo to quit the program.
    const brandLogo = document.querySelector<HTMLElement>('.brand-logo');
    if (brandLogo) {
        brandLogo.style.cursor = 'pointer';
        bindAttr(brandLogo, 'title', 'app.quitHint');
        brandLogo.addEventListener('dblclick', () => void api.invoke('quit-app'));
    }
}
