// Renderer entry point. Module scripts run after the document is parsed, so
// every element referenced at import time already exists.
import { initActions } from './actions';
import { initAnalysis, setMissionState, setSnapshotView } from './analysis';
import { api } from './api';
import { intervalRange, intervalValue, lastDetected, profileMeta, profileSelect, samplingMeta } from './dom';
import { checkModelStatus, initEngineStatus, scheduleModelStatusPoll } from './engine-status';
import { initEvents } from './events';
import { handleGalleryKey, initGallery } from './gallery';
import { initGauge } from './gauge';
import { initGeo } from './geo';
import { bindAttr, bindText, fmtNumber, initI18n, t } from './i18n';
import { applyMode, initModes, loadSettings, pushToast, updateQueueBadge } from './modes';
import { initNav } from './nav';
import { initPlayback } from './playback';
import { handleSettingsKey, initSettings } from './settings';
import { byId, escapeHtml } from './util';
// Imported (not a relative <img src>) so Vite resolves it in both the dev
// server and the build; the same file is the window icon in src/main/window.ts.
import logoUrl from '../../../Resources/hanwha.ico?url';

byId<HTMLImageElement>('brandLogoImg').src = logoUrl;

// i18n first: it fills every data-i18n element in the markup.
initI18n();
document
    .querySelectorAll('.image-cell[data-wait-label]')
    .forEach((el) => bindAttr(el, 'data-wait-label', 'snap.waitingCell'));

// Wire up each feature.
initGauge();
initEvents();
initGeo();
initAnalysis();
initEngineStatus();
initModes();
initActions();
initPlayback();
initNav();
initGallery();
initSettings();

window.addEventListener('keydown', (event) => {
    if (handleGalleryKey(event)) return;
    handleSettingsKey(event);
});

// Initial state.
bindText(intervalValue, 'unit.seconds', { n: fmtNumber(intervalRange.value) });
bindText(samplingMeta, 'unit.seconds', { n: fmtNumber(intervalRange.value) });
profileMeta.textContent = profileSelect.value;
setSnapshotView('split');
setMissionState('mission.idle', 'idle');
bindText(lastDetected, 'watch.lastDetected', { name: '—' });
loadSettings();
updateQueueBadge();
void applyMode(true);
void checkModelStatus();
scheduleModelStatusPoll();

// Tell the user when the configured web-server UI could not be used (this
// page is then the bundled copy), or when configs/desktop.yaml is broken.
void api.invoke('get-app-config').then((cfg) => {
    if (cfg.ui.fallback_reason) {
        pushToast(t('toast.uiFallback'), escapeHtml(cfg.ui.fallback_reason), 'var(--danger)', 12000);
    }
    if (cfg.load_error) {
        pushToast(t('toast.configError'), escapeHtml(cfg.load_error), 'var(--danger)', 12000);
    }
});
