import { fmtTime, lazy, t, type Lazy } from './i18n';

/** Element by id; throws if the markup is missing it (a programming error). */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`#${id} not found in index.html`);
    return el as T;
}

export function escapeHtml(text: unknown): string {
    return String(text ?? '').replace(
        /[&<>"']/g,
        (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string
    );
}

function base64Url(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * URL for a file on this PC that the user picked (or that is in the watch
 * folder). Served by the main process's media:// handler — file:// URLs
 * don't load when the UI comes from the web server.
 */
export function localMediaUrl(filePath: string): string {
    return `media://local/${base64Url(String(filePath))}`;
}

/** URL for a file the engine wrote (event images) — may be on another PC. */
export function engineMediaUrl(filePath: string): string {
    return `media://engine/${base64Url(String(filePath))}`;
}

export function basename(p: string | null | undefined): string {
    if (!p) return '';
    const parts = String(p).replace(/\\/g, '/').split('/');
    return parts[parts.length - 1] || p;
}

/** Parent directory of a Windows or POSIX path, keeping its separators. */
export function dirname(p: string): string {
    const s = String(p);
    const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    if (i < 0) return '.';
    if (i === 0) return s[0];
    // Keep the root separator of a drive path: "C:\\a.jpg" -> "C:\\".
    if (i === 2 && s[1] === ':') return s.slice(0, 3);
    return s.slice(0, i);
}

const RISK_LEVELS = ['clear', 'notice', 'warning', 'critical'];

export function riskClass(level: string | null | undefined): string {
    const lv = String(level || 'clear').toLowerCase();
    if (lv === 'critical') return 'risk-critical';
    if (lv === 'warning') return 'risk-warning';
    if (lv === 'notice') return 'risk-notice';
    return 'risk-clear';
}

/** Engine risk_summary arrives in Korean; derive the localized text from risk_level. */
export function riskSummaryKey(level: string | null | undefined): string {
    const lv = String(level || 'clear').toLowerCase();
    return RISK_LEVELS.includes(lv) ? `risk.summary.${lv}` : 'risk.summary.clear';
}

/** Highlighted fragment inside a bound HTML message. Lazy so a localized number inside re-formats when the language changes. */
export const accent = (html: unknown): Lazy => lazy(() => `<span class="accent">${html}</span>`);

/** ISO "2026-07-27T10:24:33" -> localized 24h "10:24:33" (operators asked for hh:mm:ss). */
export function formatEventTime(ts: string | null | undefined): string {
    if (!ts) return '-';
    return String(fmtTime(ts));
}

/** Translated message for an engine reply, falling back to "unknown error". */
export const errorMsg = (msg: string | null | undefined): string => msg || t('common.unknownError');
