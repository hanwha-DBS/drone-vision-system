/**
 * IPC contract shared by the main process, the preload bridge and the
 * renderer. Adding a channel here is the only way to make it callable: the
 * preload rejects anything not listed in INVOKE_CHANNELS / EVENT_CHANNELS, and
 * the typed helpers on both sides check argument and result shapes.
 *
 * Engine replies are JSON passed straight through from engine.py over ZeroMQ,
 * so their fields are typed loosely (optional) — the renderer still guards
 * every value it reads.
 */

// ---------------------------------------------------------------- engine ---
export interface LoadingStage {
    key?: string;
    label?: string;
    status: 'done' | 'skipped' | 'failed' | 'pending' | 'running' | string;
    detail?: string;
    ms?: number;
}

export interface LoadingSnapshot {
    state?: string;
    percent?: number;
    downloads_pending?: string[];
    error?: string;
    stage?: string;
    stage_label?: string;
    stage_detail?: string;
    elapsed_ms?: number;
    stages?: LoadingStage[];
}

export interface EngineStatus {
    status: string;
    model_loaded: boolean;
    device?: string;
    loading?: LoadingSnapshot | null;
    msg?: string;
}

export interface Detection {
    label: string;
    score?: number | null;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export interface RecentEvent {
    risk_level?: string;
    timestamp?: string;
    path?: string;
    frame_index?: number;
    persons?: number;
    vehicles?: number;
}

export interface VideoState {
    status: 'processing' | 'completed' | 'stopped' | 'error' | string;
    message?: string;
    paused?: boolean;
    is_stream?: boolean;
    progress?: number;
    risk_level?: string;

    current_persons?: number;
    current_vehicle_like_objects?: number;
    stream_fps?: number;
    inference_fps?: number;
    source_fps?: number;
    current_video_time?: number;
    processed_frames?: number;
    total_frames?: number;
    analysis_interval_seconds?: number;

    snapshot_count?: number;
    analysis_count?: number;
    event_count?: number;
    snapshot_marks?: string;
    analysis_pending?: boolean;
    analysis_backlog?: number;
    analysis_in_flight?: boolean;
    dropped_snapshots?: number;

    live_frame_base64?: string;
    latest_snapshot_base64?: string;
    latest_snapshot_seq?: number;
    latest_snapshot_timestamp?: string;
    latest_result_base64?: string;
    latest_result_seq?: number;
    latest_result?: { image_path?: string } | null;
    latest_detections?: Detection[] | null;

    recent_events?: RecentEvent[];
    latest_event_path?: string;
    event_directory?: string;
}

export interface EngineSettings {
    person_min_score: number;
    vehicle_min_score: number;
    model_confidence: number;
    preview_jpeg_quality: number;
    min_interval_seconds: number;
    max_interval_seconds: number;
    default_interval_seconds: number;
    require_confirmation_for_alarm: boolean;
    vlm_enabled: boolean;
    vlm_strict: boolean;
    event_enabled: boolean;
    cpu_allow_sahi: boolean;
    cpu_allow_vlm: boolean;
    device?: string;
}

export type EngineSettingsUpdate = Omit<
    EngineSettings,
    'min_interval_seconds' | 'max_interval_seconds' | 'device'
>;

// ----------------------------------------------------------------- replies ---
export interface StatusReply {
    status: string;
    msg?: string;
}

export interface StartVideoOptions {
    analysis_interval_seconds?: number;
    analysis_profile?: string;
}

export interface StartVideoFromPathOptions extends StartVideoOptions {
    video_path: string;
}

export interface StartVideoReply extends StatusReply {
    selected_path?: string;
    analysis_interval_seconds?: number;
    analysis_profile?: string;
}

export interface SettingsReply extends StatusReply {
    settings?: EngineSettings;
}

export interface FolderWatchReply extends StatusReply {
    folder?: string;
    existing_count?: number;
}

export interface ImageAnalysisReply extends StatusReply {
    annotated_base64?: string;
    person_count?: number;
    vehicle_count?: number;
    risk_level?: string;
}

/** get-video-analysis-status: the engine's state, or an error marker. */
export type VideoStatusReply = VideoState | { status: 'error'; message?: string };

// ---------------------------------------------------- renderer → main (invoke) ---
export interface InvokeMap {
    'check-engine': { args: []; result: { ready: boolean } };
    'check-engine-status': { args: []; result: EngineStatus };
    'start-video-analysis': { args: [options: StartVideoOptions]; result: StartVideoReply | null };
    'start-video-from-path': { args: [options: StartVideoFromPathOptions]; result: StartVideoReply };
    'get-video-analysis-status': { args: []; result: VideoStatusReply };
    'stop-video-analysis': { args: []; result: StatusReply };
    'pause-video-analysis': { args: [paused: boolean]; result: StatusReply };
    'seek-video-analysis': { args: [fraction: number]; result: StatusReply };
    'capture-frame-analysis': { args: []; result: StatusReply };
    'get-engine-settings': { args: []; result: SettingsReply };
    'save-engine-settings': { args: [settings: EngineSettingsUpdate]; result: SettingsReply };
    'select-image': { args: []; result: { path: string } | null };
    'analyze-image': { args: [imagePath: string, analysisProfile: string]; result: ImageAnalysisReply };
    'open-path': { args: [targetPath: string]; result: StatusReply };
    'select-folder': { args: [title: string]; result: string | null };
    'start-folder-watch': { args: [folderPath: string]; result: FolderWatchReply };
    'stop-folder-watch': { args: []; result: StatusReply };
    'quit-app': { args: []; result: StatusReply };
}

export type InvokeChannel = keyof InvokeMap;
export type InvokeArgs<K extends InvokeChannel> = InvokeMap[K]['args'];
export type InvokeResult<K extends InvokeChannel> = InvokeMap[K]['result'];

// Runtime list for the preload whitelist. `satisfies` keeps it in step with
// InvokeMap: a missing or misspelled channel is a compile error.
export const INVOKE_CHANNELS = [
    'check-engine',
    'check-engine-status',
    'start-video-analysis',
    'start-video-from-path',
    'get-video-analysis-status',
    'stop-video-analysis',
    'pause-video-analysis',
    'seek-video-analysis',
    'capture-frame-analysis',
    'get-engine-settings',
    'save-engine-settings',
    'select-image',
    'analyze-image',
    'open-path',
    'select-folder',
    'start-folder-watch',
    'stop-folder-watch',
    'quit-app',
] as const satisfies readonly InvokeChannel[];

// Compile error if a channel is in InvokeMap but missing from the list above.
type AssertNever<T extends never> = T;
export type MissingInvokeChannels = AssertNever<
    Exclude<InvokeChannel, (typeof INVOKE_CHANNELS)[number]>
>;

// --------------------------------------------------- main → renderer (events) ---
export interface WatchedFile {
    path: string;
    size: number;
    timestamp: string;
}

export interface EngineCrash {
    code: number | null;
    detail: string;
}

export interface EventMap {
    'engine-ready': undefined;
    'engine-crashed': EngineCrash;
    'watched-file-ready': WatchedFile;
}

export type EventChannel = keyof EventMap;

export const EVENT_CHANNELS = [
    'engine-ready',
    'engine-crashed',
    'watched-file-ready',
] as const satisfies readonly EventChannel[];

export type MissingEventChannels = AssertNever<
    Exclude<EventChannel, (typeof EVENT_CHANNELS)[number]>
>;

// ------------------------------------------------------------ bridge API ---
/** What the preload exposes on `window.api`. */
export interface DroneApi {
    invoke<K extends InvokeChannel>(channel: K, ...args: InvokeArgs<K>): Promise<InvokeResult<K>>;
    /** Subscribe to a main-process event; returns an unsubscribe function. */
    on<K extends EventChannel>(channel: K, listener: (payload: EventMap[K]) => void): () => void;
}
