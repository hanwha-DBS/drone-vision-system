import {
    normalizeDesktopConfig,
    validateDesktopConfig,
    type ConfigProblem,
    type DesktopConfig,
    type OverridableKey,
    type PathMapEntry,
} from '../../shared/config';
import type { AppConfigReply, EngineSettings, EngineSettingsUpdate } from '../../shared/ipc';
import { api } from './api';
import { intervalRange, intervalValue, samplingMeta, statusLine } from './dom';
import { bindText, fmtNumber, onLangChange, t } from './i18n';
import { saveSettings } from './modes';
import { state } from './state';
import { byId, escapeHtml } from './util';

// ============ Engine settings modal ============
const settingsModal = byId('settingsModal');
const settingsBtn = byId<HTMLButtonElement>('settingsBtn');
const settingsCloseBtn = byId<HTMLButtonElement>('settingsCloseBtn');
const settingsResetBtn = byId<HTMLButtonElement>('settingsResetBtn');
const settingsSaveBtn = byId<HTMLButtonElement>('settingsSaveBtn');
const settingsFootNote = byId('settingsFootNote');
const settingsDeviceNote = byId('settingsDeviceNote');

const input = (id: string) => byId<HTMLInputElement>(id);

/** Range input id → id of the element showing its value. */
const SETTINGS_RANGE_LABELS: Record<string, string> = {
    setPersonScore: 'setPersonScoreVal',
    setVehicleScore: 'setVehicleScoreVal',
    setModelConf: 'setModelConfVal',
    setJpegQuality: 'setJpegQualityVal',
};

let engineSettings: EngineSettings | null = null;

function formatSettingVal(rangeId: string, value: unknown): string {
    return String(
        rangeId === 'setJpegQuality' ? fmtNumber(Math.round(Number(value))) : fmtNumber(value, 2)
    );
}

function fillSettingsForm(s: EngineSettings): void {
    const setRange = (id: string, value: number) => {
        input(id).value = String(value);
        byId(SETTINGS_RANGE_LABELS[id]).textContent = formatSettingVal(id, value);
    };
    setRange('setPersonScore', s.person_min_score);
    setRange('setVehicleScore', s.vehicle_min_score);
    setRange('setModelConf', s.model_confidence);
    setRange('setJpegQuality', s.preview_jpeg_quality);

    const interval = input('setInterval');
    interval.min = String(s.min_interval_seconds);
    interval.max = String(s.max_interval_seconds);
    interval.value = String(s.default_interval_seconds);

    input('setRequireConfirm').checked = !!s.require_confirmation_for_alarm;
    input('setVlmEnabled').checked = !!s.vlm_enabled;
    input('setVlmStrict').checked = !!s.vlm_strict;
    input('setEventEnabled').checked = !!s.event_enabled;

    const cpuAllowSahi = input('setCpuAllowSahi');
    const cpuAllowVlm = input('setCpuAllowVlm');
    cpuAllowSahi.checked = !!s.cpu_allow_sahi;
    cpuAllowVlm.checked = !!s.cpu_allow_vlm;
    // The override only has any effect on CPU — disable + explain on GPU.
    const isCpu = String(s.device || '').toLowerCase() !== 'cuda';
    cpuAllowSahi.disabled = !isCpu;
    cpuAllowVlm.disabled = !isCpu;
    bindText(byId('cpuForceNote'), isCpu ? 'settings.cpuNoteCpu' : 'settings.cpuNoteGpu');

    const dev = String(s.device || '—').toUpperCase();
    if (s.device_reason) {
        bindText(settingsDeviceNote, 'settings.deviceReason', { d: dev, reason: s.device_reason });
    } else {
        bindText(settingsDeviceNote, 'settings.device', { d: dev });
    }
    settingsDeviceNote.classList.toggle('warn-text', !!s.device_fallback);
}

function gatherSettingsForm(): EngineSettingsUpdate {
    return {
        person_min_score: Number(input('setPersonScore').value),
        vehicle_min_score: Number(input('setVehicleScore').value),
        model_confidence: Number(input('setModelConf').value),
        default_interval_seconds: Number(input('setInterval').value),
        require_confirmation_for_alarm: input('setRequireConfirm').checked,
        vlm_enabled: input('setVlmEnabled').checked,
        vlm_strict: input('setVlmStrict').checked,
        event_enabled: input('setEventEnabled').checked,
        preview_jpeg_quality: Number(input('setJpegQuality').value),
        cpu_allow_sahi: input('setCpuAllowSahi').checked,
        cpu_allow_vlm: input('setCpuAllowVlm').checked,
    };
}

// ============ Connection (configs/desktop.yaml) ============
const engineGroups = byId('engineSettingsGroups');
const engineUnavailable = byId('engineUnavailable');
const connUiSource = byId('connUiSource');
const connWarn = byId('connWarn');
const connFile = byId('connFile');
const connTestBtn = byId<HTMLButtonElement>('connTestBtn');
const connTestResult = byId('connTestResult');

let appConfig: AppConfigReply | null = null;

type ConnField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const connFields = (): ConnField[] =>
    Array.from(document.querySelectorAll<ConnField>('#connGroup [data-conn-key]'));

function getIn(c: DesktopConfig, key: string): unknown {
    return key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], c);
}

function formatPathMap(map: PathMapEntry[]): string {
    return map.map((e) => `${e.local} => ${e.engine}`).join('\n');
}

function parsePathMap(text: string): PathMapEntry[] {
    return text
        .split(/\r?\n/)
        .map((line) => line.split('=>'))
        .filter((parts) => parts.length === 2)
        .map(([local, engine]) => ({ local: local.trim(), engine: engine.trim() }))
        .filter((e) => e.local && e.engine);
}

function setField(el: ConnField, value: unknown): void {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!value;
    else if (el.id === 'setPathMap') el.value = formatPathMap(value as PathMapEntry[]);
    else el.value = String(value ?? '');
}

function renderUiSource(reply: AppConfigReply): void {
    const { ui } = reply;
    const key = ui.source === 'remote' ? 'settings.uiSource.remote'
        : ui.source === 'dev' ? 'settings.uiSource.dev' : 'settings.uiSource.local';
    bindText(connUiSource, key, { url: ui.url });

    const warn = ui.fallback_reason
        ? t('settings.uiFallback', { reason: ui.fallback_reason })
        : reply.load_error ? t('status.configError', { msg: reply.load_error }) : '';
    connWarn.textContent = warn;
    connWarn.hidden = !warn;
    bindText(connFile, 'settings.configFile', { path: reply.config_path, v: reply.app_version });
}

function fillConnForm(reply: AppConfigReply): void {
    for (const el of connFields()) {
        const key = el.dataset.connKey as string;
        const env = reply.overrides[key as OverridableKey];
        // An env var wins at run time: show the value in effect, locked.
        setField(el, getIn(env ? reply.effective : reply.config, key));
        el.disabled = !!env;
        el.title = env ? t('settings.envOverride', { env }) : '';
        el.classList.remove('invalid');
        const row = el.closest('.setting-row');
        row?.querySelector('.env-badge')?.remove();
        if (env) {
            const label = row?.querySelector('.setting-label');
            label?.insertAdjacentHTML('beforeend', `<span class="env-badge">${escapeHtml(env)}</span>`);
        }
    }
    renderUiSource(reply);
    connTestResult.textContent = '';
    connTestResult.className = 'setting-desc conn-test-result';
}

/** The form as a config; env-locked fields keep the file's value. */
function gatherConnForm(): DesktopConfig {
    const base = appConfig ? structuredClone(appConfig.config) : normalizeDesktopConfig({});
    const raw = base as unknown as Record<string, Record<string, unknown>>;
    for (const el of connFields()) {
        if (el.disabled) continue;
        const [section, field] = (el.dataset.connKey as string).split('.');
        let value: unknown;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') value = el.checked;
        else if (el.id === 'setPathMap') value = parsePathMap(el.value);
        else if (el instanceof HTMLInputElement && el.type === 'number') value = Number(el.value);
        else value = el.value.trim();
        raw[section][field] = value;
    }
    return normalizeDesktopConfig(raw);
}

function showProblems(problems: ConfigProblem[]): void {
    for (const el of connFields()) {
        el.classList.toggle('invalid', problems.some((p) => p.key === el.dataset.connKey));
    }
    if (problems.length) {
        bindText(settingsFootNote, `settings.err.${problems[0].code}`);
        document.querySelector('#connGroup .invalid')?.scrollIntoView({ block: 'center' });
    }
}

async function testConnection(): Promise<void> {
    const c = gatherConnForm();
    connTestBtn.disabled = true;
    connTestResult.className = 'setting-desc conn-test-result';
    bindText(connTestResult, 'settings.testing');
    const res = await api.invoke('test-engine-connection', {
        host: c.engine.host,
        port: c.engine.port,
        auth_token: c.engine.auth_token,
        server_public_key: c.engine.server_public_key,
    });
    connTestBtn.disabled = false;
    if (res.status === 'ok') {
        connTestResult.classList.add('ok');
        bindText(connTestResult, 'settings.testOk', { ms: fmtNumber(res.ms ?? 0) });
    } else {
        connTestResult.classList.add('err');
        bindText(connTestResult, 'settings.testFail', { msg: res.msg || t('common.unknownError') });
    }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

let openSeq = 0;

export async function openSettingsModal(): Promise<void> {
    // Open on the connection config alone — it's local and instant. The
    // engine section fills in when (if) the engine answers; a wrong engine
    // address is exactly when this screen is needed, so it must not wait.
    const seq = ++openSeq;
    appConfig = await api.invoke('get-app-config');
    fillConnForm(appConfig);
    engineSettings = null;
    engineGroups.classList.add('is-disabled');
    engineUnavailable.hidden = false;
    bindText(engineUnavailable, 'settings.engineLoading');
    bindText(settingsFootNote, 'settings.footNote');
    settingsModal.classList.add('open');

    const res = await api.invoke('get-engine-settings');
    if (seq !== openSeq || !isSettingsOpen()) return; // closed/reopened meanwhile
    if (res && res.status === 'ok' && res.settings) {
        engineSettings = res.settings;
        fillSettingsForm(engineSettings);
        engineGroups.classList.remove('is-disabled');
        engineUnavailable.hidden = true;
    } else {
        bindText(engineUnavailable, 'settings.engineUnavailable', {
            msg: res && res.msg ? res.msg : t('common.noResponse'),
        });
        bindText(settingsDeviceNote, 'settings.device', { d: '—' });
        settingsDeviceNote.classList.remove('warn-text');
    }
}

function closeSettingsModal(): void {
    settingsModal.classList.remove('open');
}

export const isSettingsOpen = (): boolean => settingsModal.classList.contains('open');

export function handleSettingsKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && isSettingsOpen()) closeSettingsModal();
}

async function saveSettingsModal(): Promise<void> {
    const conn = gatherConnForm();
    const problems = validateDesktopConfig(conn);
    showProblems(problems);
    if (problems.length) return;

    settingsSaveBtn.disabled = true;
    bindText(settingsSaveBtn, 'settings.saving');
    try {
        // Engine settings first: saving the connection may point us at a
        // different engine, and these belong to the one we loaded them from.
        if (engineSettings) {
            const res = await api.invoke('save-engine-settings', gatherSettingsForm());
            if (!res || res.status !== 'ok' || !res.settings) {
                bindText(settingsFootNote, 'settings.saveFail', {
                    msg: res && res.msg ? res.msg : t('common.engineError'),
                });
                return;
            }
            engineSettings = res.settings;
            // Keep the mission-bar interval slider in sync with the saved default.
            const iv = Number(res.settings.default_interval_seconds);
            if (!Number.isNaN(iv)) {
                intervalRange.value = String(iv);
                bindText(intervalValue, 'unit.seconds', { n: fmtNumber(iv) });
                if (!state.isProcessing) bindText(samplingMeta, 'unit.seconds', { n: fmtNumber(iv) });
                saveSettings();
            }
        }

        const before = appConfig?.config;
        if (!before || !sameJson(before, conn)) {
            const res = await api.invoke('save-app-config', conn);
            if (res.status !== 'ok') {
                if (res.problems?.length) showProblems(res.problems);
                else bindText(settingsFootNote, 'settings.saveFail', { msg: res.msg || t('common.unknownError') });
                return;
            }
            const uiChanged = !before || before.ui.url !== conn.ui.url
                || before.ui.allow_insecure_http !== conn.ui.allow_insecure_http
                || before.ui.cert_fingerprint !== conn.ui.cert_fingerprint;
            closeSettingsModal();
            // A UI change reloads the window (main process); the engine
            // reconnect reports itself through engine-reconnecting.
            bindText(statusLine, uiChanged ? 'settings.savedReload' : 'settings.savedConn');
            return;
        }

        closeSettingsModal();
        bindText(statusLine, 'status.settingsSaved');
    } finally {
        settingsSaveBtn.disabled = false;
        bindText(settingsSaveBtn, 'settings.save');
    }
}

export function initSettings(): void {
    // Re-label the sliders from their current (possibly unsaved) values.
    onLangChange(() => {
        Object.entries(SETTINGS_RANGE_LABELS).forEach(([rangeId, valId]) => {
            const range = input(rangeId);
            const label = byId(valId);
            if (label.textContent !== '—') label.textContent = formatSettingVal(rangeId, range.value);
        });
    });

    Object.entries(SETTINGS_RANGE_LABELS).forEach(([rangeId, valId]) => {
        const range = input(rangeId);
        const label = byId(valId);
        range.addEventListener('input', () => {
            label.textContent = formatSettingVal(rangeId, range.value);
        });
    });

    settingsBtn.addEventListener('click', openSettingsModal);
    settingsCloseBtn.addEventListener('click', closeSettingsModal);
    settingsResetBtn.addEventListener('click', () => {
        if (engineSettings) fillSettingsForm(engineSettings);
        if (appConfig) fillConnForm(appConfig);
        bindText(settingsFootNote, 'settings.footNote');
    });
    connTestBtn.addEventListener('click', () => void testConnection());
    onLangChange(() => {
        if (appConfig && isSettingsOpen()) renderUiSource(appConfig);
    });
    settingsSaveBtn.addEventListener('click', saveSettingsModal);
    settingsModal.addEventListener('click', (event) => {
        if (event.target === settingsModal) closeSettingsModal();
    });
    // Sidebar / dashboard buttons that open the modal.
    document.querySelectorAll('[data-action="settings"]').forEach((btn) => {
        btn.addEventListener('click', () => openSettingsModal());
    });
}
