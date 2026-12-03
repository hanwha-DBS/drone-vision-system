import { app, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron';
import type {
    EngineStatus,
    InvokeArgs,
    InvokeChannel,
    InvokeResult,
    SettingsReply,
    StartVideoFromPathOptions,
    StartVideoReply,
    StatusReply,
} from '../shared/ipc';
import { isEngineReady, sendZmqRequest } from './engine';
import { startFolderWatch, stopFolderWatch } from './watcher';
import { getMainWindow } from './window';

/** ipcMain.handle with argument/result types taken from the shared InvokeMap. */
function handle<K extends InvokeChannel>(
    channel: K,
    fn: (...args: InvokeArgs<K>) => Promise<InvokeResult<K>> | InvokeResult<K>
): void {
    ipcMain.handle(channel, (_event, ...args) => fn(...(args as InvokeArgs<K>)));
}

function showOpenDialog(options: OpenDialogOptions) {
    const win = getMainWindow();
    return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options);
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Forward a request to the engine; any failure becomes { status: 'error', msg }. */
async function engineCall<T extends StatusReply>(
    payload: Record<string, unknown>,
    timeoutMs = 10000
): Promise<T> {
    try {
        return await sendZmqRequest<T>(payload, timeoutMs);
    } catch (err) {
        return { status: 'error', msg: errorMessage(err) } as T;
    }
}

async function startVideo(
    options: StartVideoFromPathOptions,
    pauseAtEnd: boolean
): Promise<StartVideoReply> {
    try {
        const analysisInterval = Number(options.analysis_interval_seconds || 3);
        const analysisProfile = String(options.analysis_profile || 'balanced');
        const response = await sendZmqRequest<StartVideoReply>(
            {
                type: 'start_video',
                video_path: options.video_path,
                analysis_interval_seconds: analysisInterval,
                analysis_profile: analysisProfile,
                // Manual file picks pause at the end so the user can scrub
                // back; auto-watch/stream sessions just finish.
                ...(pauseAtEnd ? { pause_at_end: true } : {}),
            },
            10000
        );

        return {
            ...response,
            selected_path: options.video_path,
            analysis_interval_seconds: analysisInterval,
            analysis_profile: analysisProfile,
        };
    } catch (err) {
        if (errorMessage(err) === 'TIMEOUT') {
            return { status: 'error', msg: 'engine start request timed out' };
        }
        return { status: 'error', msg: `communication error: ${errorMessage(err)}` };
    }
}

const ENGINE_NOT_READY = { status: 'error', msg: 'python engine is not ready yet' } as const;

export function registerIpcHandlers(): void {
    handle('check-engine', () => ({ ready: isEngineReady() }));

    handle('check-engine-status', async () => {
        try {
            // Short timeout on purpose: this is the liveness poll. With the
            // default 120s the renderer's error path could never fire for a
            // hung engine — the request just hung and the UI kept showing
            // "loading" forever.
            return await sendZmqRequest<EngineStatus>({ type: 'status' }, 6000);
        } catch {
            return { status: 'error', model_loaded: false };
        }
    });

    handle('start-video-analysis', async (options = {}) => {
        if (!isEngineReady()) return ENGINE_NOT_READY;

        const { canceled, filePaths } = await showOpenDialog({
            properties: ['openFile'],
            filters: [{ name: 'Videos', extensions: ['mp4', 'avi', 'mov', 'mkv', 'webm'] }],
        });
        if (canceled || filePaths.length === 0) return null;

        return startVideo({ ...options, video_path: filePaths[0] }, true);
    });

    handle('start-video-from-path', async (options) => {
        if (!isEngineReady()) return ENGINE_NOT_READY;
        if (!options?.video_path) return { status: 'error', msg: 'video_path required' };
        return startVideo(options, false);
    });

    handle('get-engine-settings', () => engineCall<SettingsReply>({ type: 'get_settings' }));

    handle('save-engine-settings', (settings) =>
        engineCall<SettingsReply>({ type: 'update_settings', settings: settings ?? {} })
    );

    handle('get-video-analysis-status', async () => {
        try {
            return await sendZmqRequest({ type: 'video_status' }, 10000);
        } catch (err) {
            return { status: 'error', message: errorMessage(err) };
        }
    });

    handle('stop-video-analysis', () => engineCall({ type: 'stop_video' }));

    handle('pause-video-analysis', (paused = true) =>
        engineCall({ type: 'pause_video', paused: !!paused })
    );

    handle('seek-video-analysis', (fraction = 0) =>
        engineCall({ type: 'seek_video', fraction: Number(fraction) || 0 })
    );

    handle('capture-frame-analysis', () => engineCall({ type: 'capture_frame' }));

    handle('quit-app', () => {
        app.quit();
        return { status: 'ok' };
    });

    handle('select-image', async () => {
        const { canceled, filePaths } = await showOpenDialog({
            properties: ['openFile'],
            filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp'] }],
        });
        if (canceled || filePaths.length === 0) return null;
        return { path: filePaths[0] };
    });

    handle('analyze-image', async (imagePath, analysisProfile = 'balanced') => {
        if (!imagePath) return { status: 'error', msg: 'image path required' };
        try {
            // CPU full-stack analysis of one image can take a while — allow time.
            return await sendZmqRequest(
                {
                    type: 'analyze_image',
                    image_path: imagePath,
                    analysis_profile: String(analysisProfile || 'balanced'),
                },
                180000
            );
        } catch (err) {
            if (errorMessage(err) === 'TIMEOUT') return { status: 'error', msg: 'analysis timed out' };
            return { status: 'error', msg: errorMessage(err) };
        }
    });

    handle('open-path', async (targetPath) => {
        if (!targetPath) return { status: 'error', msg: 'path is required' };
        const error = await shell.openPath(targetPath);
        return error ? { status: 'error', msg: error } : { status: 'ok' };
    });

    // ===== Watch folder =====
    handle('select-folder', async (title) => {
        const { canceled, filePaths } = await showOpenDialog({
            properties: ['openDirectory'],
            title: (typeof title === 'string' && title) || '감시할 폴더 선택',
        });
        if (canceled || filePaths.length === 0) return null;
        return filePaths[0];
    });

    handle('start-folder-watch', (folderPath) => startFolderWatch(folderPath));

    handle('stop-folder-watch', () => {
        stopFolderWatch();
        return { status: 'ok' };
    });
}
