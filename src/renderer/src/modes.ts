import {
    beginAnalysisUI,
    resetAnalysisUI,
    setMissionState,
    stopPolling,
    updateAnalyzeButton,
} from './analysis';
import { api } from './api';
import {
    analyzeBtn,
    intervalRange,
    lastDetected,
    loadImageBtn,
    modeToggle,
    profileSelect,
    queueBadge,
    runModeTag,
    selectFolderBtn,
    statusLine,
    stopBtn,
    streamRow,
    streamStatusDot,
    streamUrlInput,
    toastStack,
    watchFolderPath,
    watchRow,
    watchStatusDot,
} from './dom';
import { engineLedReady } from './engine-status';
import { bindHtml, bindText, fmtNumber, t } from './i18n';
import { pendingQueue, processedSet, state, type RunMode } from './state';
import { accent, basename, escapeHtml, errorMsg } from './util';

// ============ Run mode (manual / auto-watch / stream / photo) ============

// ---- Persistence (per-machine, in the renderer's localStorage) ----
const SETTINGS_KEY = 'aerosentinel.settings.v1';

export function loadSettings(): void {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (!raw) return;
        const s = JSON.parse(raw);
        state.runMode = ['auto', 'stream'].includes(s.mode) ? (s.mode as RunMode) : 'manual';
        state.watchFolder = s.watchFolder || null;
        if (s.streamUrl) streamUrlInput.value = s.streamUrl;
        if (Array.isArray(s.processed)) {
            s.processed.forEach((p: string) => processedSet.add(p));
        }
    } catch {
        /* corrupt or unavailable storage: start fresh */
    }
}

export function saveSettings(): void {
    try {
        const data = {
            mode: state.runMode,
            watchFolder: state.watchFolder,
            streamUrl: streamUrlInput.value.trim(),
            processed: [...processedSet].slice(-300),
        };
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(data));
    } catch {
        /* ignore */
    }
}

// ---- Watch folder / queue UI ----
export function updateWatchFolderUI(): void {
    if (state.watchFolder) {
        watchFolderPath.textContent = state.watchFolder;
        watchFolderPath.classList.remove('empty');
        watchStatusDot.classList.add('on');
    } else {
        bindText(watchFolderPath, 'watch.notSelected');
        watchFolderPath.classList.add('empty');
        watchStatusDot.classList.remove('on');
    }
}

export function updateQueueBadge(): void {
    bindText(queueBadge, 'watch.queue', { n: fmtNumber(pendingQueue.length) });
    queueBadge.classList.toggle('has-items', pendingQueue.length > 0);
}

export function clearQueue(): void {
    pendingQueue.length = 0;
    updateQueueBadge();
}

/** Show a toast in the corner; it fades out after `ms`. */
export function pushToast(title: string, body: string, color = 'var(--accent)', ms = 3800): void {
    const node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = `
        <div class="toast-bar" style="background: ${color}"></div>
        <div>
            <div class="toast-title">${escapeHtml(title)}</div>
            <div class="toast-body">${body}</div>
        </div>
    `;
    toastStack.appendChild(node);
    setTimeout(() => {
        node.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
        node.style.opacity = '0';
        node.style.transform = 'translateX(20px)';
        setTimeout(() => node.remove(), 400);
    }, ms);
}

function pushAutoToast(filePath: string): void {
    pushToast(
        t('toast.newVideo'),
        `${escapeHtml(basename(filePath))}<br>${escapeHtml(t('toast.queued'))}`
    );
}

// ---- Mode switching ----
export async function applyMode(initial = false): Promise<void> {
    const { runMode } = state;
    modeToggle.querySelectorAll<HTMLElement>('.mode-opt').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === runMode);
    });
    bindText(runModeTag, ['photo', 'auto', 'stream'].includes(runMode) ? `modeTag.${runMode}` : 'modeTag.manual');
    // The "load image" button only exists in photo mode.
    loadImageBtn.style.display = runMode === 'photo' ? 'inline-flex' : 'none';

    if (runMode === 'photo') {
        // Entering photo mode fully resets like a stop.
        streamRow.classList.remove('show');
        watchRow.classList.remove('show');
        await api.invoke('stop-folder-watch');
        await api.invoke('stop-video-analysis');
        clearQueue();
        state.isProcessing = false;
        stopPolling();
        resetAnalysisUI();
        stopBtn.disabled = true;
        setMissionState('mission.photoIdle', 'idle');
        if (!initial) bindText(statusLine, 'status.photoMode');
        updateAnalyzeButton();
        return;
    }

    if (runMode === 'stream') {
        watchRow.classList.remove('show');
        streamRow.classList.add('show');
        await api.invoke('stop-folder-watch');
        clearQueue();
        streamStatusDot.classList.toggle('on', !!streamUrlInput.value.trim());
        if (!initial) bindText(statusLine, 'status.streamMode');
        updateAnalyzeButton();
        return;
    }

    streamRow.classList.remove('show');

    if (runMode === 'auto') {
        watchRow.classList.add('show');
        updateWatchFolderUI();
        const folder = state.watchFolder;
        if (folder) {
            const response = await api.invoke('start-folder-watch', folder);
            if (response.status === 'ok') {
                const existing = response.existing_count || 0;
                const newCandidates =
                    existing - [...processedSet].filter((p) => p.startsWith(folder)).length;
                bindHtml(statusLine, initial ? 'status.autoWatchRestored' : 'status.autoWatch', {
                    folder: accent(escapeHtml(folder)),
                    total: fmtNumber(existing),
                    n: fmtNumber(Math.max(0, newCandidates)),
                });
            } else {
                bindText(statusLine, 'status.watchFail', { msg: errorMsg(response.msg) });
            }
        } else if (!initial) {
            bindText(statusLine, 'status.autoPickFolder');
        }
    } else {
        watchRow.classList.remove('show');
        await api.invoke('stop-folder-watch');
        clearQueue();
        if (!initial) bindText(statusLine, 'status.manualMode');
    }
    updateAnalyzeButton();
}

// ---- Auto mode queue ----
export async function maybeProcessNextInQueue(): Promise<void> {
    if (state.runMode !== 'auto') return;
    if (state.isProcessing) return;
    if (pendingQueue.length === 0) return;
    if (!engineLedReady()) return;

    const next = pendingQueue.shift() as string;
    updateQueueBadge();

    const response = await api.invoke('start-video-from-path', {
        video_path: next,
        analysis_interval_seconds: Number(intervalRange.value),
        analysis_profile: profileSelect.value,
    });

    if (!response || response.status !== 'accepted') {
        bindText(statusLine, 'status.autoFail', { name: basename(next), msg: errorMsg(response?.msg) });
        setTimeout(maybeProcessNextInQueue, 800);
        return;
    }

    processedSet.add(next);
    saveSettings();
    beginAnalysisUI(response, 'auto');
}

export function initModes(): void {
    api.on('watched-file-ready', (info) => {
        if (state.runMode !== 'auto') return;
        if (!info || !info.path) return;
        if (processedSet.has(info.path)) return;
        if (pendingQueue.includes(info.path)) return;

        pendingQueue.push(info.path);
        updateQueueBadge();
        bindText(lastDetected, 'watch.lastDetected', { name: basename(info.path) });
        lastDetected.title = info.path;

        pushAutoToast(info.path);
        void maybeProcessNextInQueue();
    });

    modeToggle.addEventListener('click', (e) => {
        const btn = (e.target as Element).closest<HTMLElement>('.mode-opt');
        if (!btn) return;
        const next = btn.dataset.mode as RunMode;
        if (next === state.runMode) return;
        state.runMode = next;
        saveSettings();
        void applyMode();
    });

    streamUrlInput.addEventListener('input', () => {
        streamStatusDot.classList.toggle('on', !!streamUrlInput.value.trim());
    });
    streamUrlInput.addEventListener('change', saveSettings);
    streamUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !analyzeBtn.disabled) analyzeBtn.click();
    });

    selectFolderBtn.addEventListener('click', async () => {
        const folder = await api.invoke('select-folder', t('watch.dialogTitle'));
        if (!folder) return;

        if (state.watchFolder && state.watchFolder !== folder) {
            await api.invoke('stop-folder-watch');
            clearQueue();
        }

        state.watchFolder = folder;
        saveSettings();
        updateWatchFolderUI();

        if (state.runMode === 'auto') {
            const response = await api.invoke('start-folder-watch', folder);
            if (response.status === 'ok') {
                const existing = response.existing_count || 0;
                bindHtml(statusLine, 'status.watchStart', {
                    folder: accent(escapeHtml(folder)),
                    n: fmtNumber(existing),
                });
            } else {
                bindText(statusLine, 'status.watchFail', { msg: errorMsg(response.msg) });
            }
        }
    });
}
