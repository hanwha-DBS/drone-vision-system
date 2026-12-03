import type { VideoState } from '../../shared/ipc';

export type RunMode = 'manual' | 'auto' | 'stream' | 'photo';

/** Mutable UI state shared across renderer modules. */
export const state = {
    /** An analysis session is running (or held open at the end of a file). */
    isProcessing: false,
    /** User paused the manual-video analysis. */
    isPaused: false,
    /** User is dragging the progress scrubber. */
    isSeeking: false,
    /** Engine model is loaded; drives the status-poll cadence. */
    engineIsReady: false,
    /** Last state returned by the engine's status poll. */
    latestState: null as VideoState | null,

    runMode: 'manual' as RunMode,
    /** The live viewer shows engine-pushed JPEG frames instead of <video>. */
    liveIsStream: false,
    watchFolder: null as string | null,
};

/** Auto mode: videos found in the watch folder, waiting to be analyzed. */
export const pendingQueue: string[] = [];
/** Auto mode: videos already analyzed (persisted, see modes.ts). */
export const processedSet = new Set<string>();
