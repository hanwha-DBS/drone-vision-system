import { byId } from './util';

// Elements shared by several modules. Module-private elements (settings
// modal, gallery, engine-prep panel, geo table) are looked up in their own
// module.

// ---- Mission bar ----
export const analyzeBtn = byId<HTMLButtonElement>('analyzeBtn');
export const stopBtn = byId<HTMLButtonElement>('stopBtn');
export const intervalRange = byId<HTMLInputElement>('intervalRange');
export const intervalValue = byId('intervalValue');
export const profileSelect = byId<HTMLSelectElement>('profileSelect');
export const selectedVideo = byId('selectedVideo');
export const samplingMeta = byId('samplingMeta');
export const profileMeta = byId('profileMeta');

// ---- Status ----
export const statusLine = byId('statusLine');
export const riskSummary = byId('riskSummary');
export const missionState = byId('missionState');
export const streamInfo = byId('streamInfo');
export const engineStatus = byId('engineStatus');
export const deviceBadge = byId('deviceBadge');
export const riskBadge = byId('riskBadge');

// ---- Live viewer / HUD ----
export const liveVideo = byId<HTMLVideoElement>('liveVideo');
export const liveStreamImg = byId<HTMLImageElement>('liveStreamImg');
export const recDot = byId('recDot');
export const hudRisk = byId('hudRisk');
export const hudTime = byId('hudTime');
export const hudCounts = byId('hudCounts');
export const hudFps = byId('hudFps');
export const frameTag = byId('frameTag');

// ---- Snapshot panel ----
export const snapshotImage = byId<HTMLImageElement>('snapshotImage');
export const analysisImage = byId<HTMLImageElement>('analysisImage');
export const snapshotTag = byId('snapshotTag');
export const analysisTag = byId('analysisTag');
export const snapshotTimestamp = byId('snapshotTimestamp');
export const snapshotProgress = byId('snapshotProgress');
export const snapshotProgressBar = byId('snapshotProgressBar');
export const snapshotProgressLabel = byId('snapshotProgressLabel');
export const imagePair = byId('imagePair');
export const snapshotTabs = byId('snapshotTabs');

// ---- Counters ----
export const currentPersons = byId('currentPersons');
export const currentVehicles = byId('currentVehicles');
export const streamFps = byId('streamFps');
export const inferenceFps = byId('inferenceFps');
export const snapshotCount = byId('snapshotCount');
export const analysisCount = byId('analysisCount');
export const eventCount = byId('eventCount');
export const navEventsCount = byId('navEventsCount');

// ---- Playback / progress ----
export const progressFill = byId('progressFill');
export const progressText = byId('progressText');
export const progressPercent = byId('progressPercent');
export const progressBar = byId('progressBar');
export const progressKnob = byId('progressKnob');
export const pauseBtn = byId<HTMLButtonElement>('pauseBtn');
export const captureBtn = byId<HTMLButtonElement>('captureBtn');
export const loadImageBtn = byId<HTMLButtonElement>('loadImageBtn');

// ---- Events ----
export const resultPath = byId('resultPath');
export const recentEvents = byId('recentEvents');
export const openEventFolderBtn = byId<HTMLButtonElement>('openEventFolderBtn');
export const toastStack = byId('toastStack');

// ---- Run modes ----
export const modeToggle = byId('modeToggle');
export const runModeTag = byId('runModeTag');
export const streamRow = byId('streamRow');
export const streamUrlInput = byId<HTMLInputElement>('streamUrlInput');
export const streamStatusDot = byId('streamStatusDot');
export const watchRow = byId('watchRow');
export const watchStatusDot = byId('watchStatusDot');
export const watchFolderPath = byId('watchFolderPath');
export const selectFolderBtn = byId<HTMLButtonElement>('selectFolderBtn');
export const queueBadge = byId('queueBadge');
export const lastDetected = byId('lastDetected');
