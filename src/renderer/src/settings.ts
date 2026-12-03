import type { EngineSettings, EngineSettingsUpdate } from '../../shared/ipc';
import { api } from './api';
import { intervalRange, intervalValue, samplingMeta, statusLine } from './dom';
import { bindText, fmtNumber, onLangChange, t } from './i18n';
import { saveSettings } from './modes';
import { state } from './state';
import { byId } from './util';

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

    bindText(settingsDeviceNote, 'settings.device', { d: String(s.device || '—').toUpperCase() });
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

export async function openSettingsModal(): Promise<void> {
    const res = await api.invoke('get-engine-settings');
    if (!res || res.status !== 'ok' || !res.settings) {
        bindText(statusLine, 'status.settingsLoadFail', {
            msg: res && res.msg ? res.msg : t('common.noResponse'),
        });
        return;
    }
    engineSettings = res.settings;
    fillSettingsForm(engineSettings);
    bindText(settingsFootNote, 'settings.footNote');
    settingsModal.classList.add('open');
}

function closeSettingsModal(): void {
    settingsModal.classList.remove('open');
}

export const isSettingsOpen = (): boolean => settingsModal.classList.contains('open');

export function handleSettingsKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && isSettingsOpen()) closeSettingsModal();
}

async function saveSettingsModal(): Promise<void> {
    const payload = gatherSettingsForm();
    settingsSaveBtn.disabled = true;
    bindText(settingsSaveBtn, 'settings.saving');

    const res = await api.invoke('save-engine-settings', payload);

    settingsSaveBtn.disabled = false;
    bindText(settingsSaveBtn, 'settings.save');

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
    closeSettingsModal();
    bindText(statusLine, 'status.settingsSaved');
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
