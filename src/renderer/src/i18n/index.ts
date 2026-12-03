/* ==========================================================================
 * UI localisation for the renderer.
 *
 * Usage
 *   - Static markup: data-i18n="key" (textContent), data-i18n-html="key"
 *     (innerHTML), data-i18n-title / -placeholder / -alt / -aria-label.
 *   - Script:       t('key', { n: 3 })  → string with {n} substituted.
 *                   bindText(el, key, vars) / bindHtml(el, key, vars) /
 *                   bindAttr(el, attr, key, vars) render AND remember the key so
 *                   a later language switch re-renders the element — unless
 *                   something else has overwritten it since (e.g. a raw engine
 *                   message or a file name), in which case it is left alone.
 *                   onLangChange(fn) for anything rendered from state.
 *
 * Translations live in ./locales/<lang>.ts, one file per language. en.ts is
 * the source language: it defines the message keys, and every other locale is
 * type-checked against it. English is also the default UI language and the
 * runtime fallback for a missing translation; an unknown key renders as the
 * key itself.
 * ======================================================================== */
import en, { type Messages } from './locales/en';
import ko from './locales/ko';
import ja from './locales/ja';
import zhTW from './locales/zh-TW';
import zhCN from './locales/zh-CN';
import es from './locales/es';

export const LANGS = [
    { code: 'en', label: 'English' },
    { code: 'ko', label: '한국어' },
    { code: 'ja', label: '日本語' },
    { code: 'zh-TW', label: '繁體中文' },
    { code: 'zh-CN', label: '简体中文' },
    { code: 'es', label: 'Español' },
] as const;

export type Lang = (typeof LANGS)[number]['code'];
/** Substitution values; lazy values re-format on every stringification. */
export type Vars = Record<string, unknown>;

const MESSAGES: Record<Lang, Partial<Messages>> = {
    en,
    ko,
    ja,
    'zh-TW': zhTW,
    'zh-CN': zhCN,
    es,
};
const STORAGE_KEY = 'dvs.uiLang';

const isLang = (value: unknown): value is Lang =>
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, value);

function detectInitialLang(): Lang {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isLang(saved)) return saved;
    } catch {
        /* storage unavailable */
    }
    return 'en';
}

let currentLang: Lang = detectInitialLang();

export function t(key: string, vars?: Vars): string {
    const k = key as keyof Messages;
    let s = MESSAGES[currentLang][k] ?? en[k] ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
    return s;
}

// ---- l10n: locale-aware number / percent / date / time formatting ----
// Every formatter returns a *lazy* value: it formats with the current locale
// each time it is stringified. A bound element whose vars hold one
// (bindText(el, key, { n: fmtNumber(3.5, 1) })) therefore re-formats correctly
// on a language switch without the caller doing anything. Wrap in String()
// to assign one directly to textContent.
const LOCALES: Record<Lang, string> = {
    en: 'en-US',
    ko: 'ko-KR',
    ja: 'ja-JP',
    'zh-TW': 'zh-TW',
    'zh-CN': 'zh-CN',
    es: 'es-ES',
};
const fmtCache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();

export function getLocale(): string {
    return LOCALES[currentLang] || 'en-US';
}

function cached<F extends Intl.NumberFormat | Intl.DateTimeFormat, O>(
    kind: string,
    opts: O,
    make: (locale: string, opts: O) => F
): F {
    const k = `${kind}|${getLocale()}|${JSON.stringify(opts)}`;
    let f = fmtCache.get(k) as F | undefined;
    if (!f) {
        f = make(getLocale(), opts);
        fmtCache.set(k, f);
    }
    return f;
}
const numberFormat = (opts: Intl.NumberFormatOptions) =>
    cached('n', opts, (l, o) => new Intl.NumberFormat(l, o));
const dateFormat = (opts: Intl.DateTimeFormatOptions) =>
    cached('d', opts, (l, o) => new Intl.DateTimeFormat(l, o));

export interface Lazy {
    toString(): string;
    valueOf(): string;
    [Symbol.toPrimitive](): string;
}

export function lazy(fn: () => string): Lazy {
    return { toString: fn, valueOf: fn, [Symbol.toPrimitive]: fn };
}

function toFiniteNumber(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

/** Fixed-digit number with locale grouping/decimal separators: 1234.5 → "1,234.5" / "1.234,5". */
export function fmtNumber(value: unknown, digits = 0): Lazy {
    const n = toFiniteNumber(value);
    return lazy(() =>
        numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)
    );
}

/** `value` is 0–100 (as used throughout the UI): 42 → "42%" / "42 %". */
export function fmtPercent(value: unknown, digits = 0): Lazy {
    const n = toFiniteNumber(value) / 100;
    return lazy(() =>
        numberFormat({
            style: 'percent',
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
        }).format(n)
    );
}

// Engine timestamps are ISO local time without zone ("2026-12-03T10:24:33"),
// which Date parses as local time — the same clock the engine used.
function toDate(input: unknown): Date | null {
    if (input instanceof Date) return input;
    const d = new Date(String(input || ''));
    return Number.isNaN(d.getTime()) ? null : d;
}

// 24-hour clock in every locale: operators asked to keep hh:mm:ss.
const TIME_OPTS: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
};

/** Time of day, e.g. "10:24:33". Falls back to the raw input if it is not a date. */
export function fmtTime(input: unknown): Lazy | string {
    const d = toDate(input);
    if (!d) return input ? String(input) : '-';
    return lazy(() => dateFormat(TIME_OPTS).format(d));
}

/** Date + time, e.g. "2026. 12. 03. 10:24:33" / "12/03/2026, 10:24:33". */
export function fmtDateTime(input: unknown): Lazy | string {
    const d = toDate(input);
    if (!d) return input ? String(input) : '-';
    return lazy(() =>
        dateFormat({ year: 'numeric', month: '2-digit', day: '2-digit', ...TIME_OPTS }).format(d)
    );
}

// ---- Bound elements: re-rendered on language switch while untouched ----
interface Binding {
    key: string;
    vars?: Vars;
    rendered: string | null;
}
interface Slot {
    text?: Binding | null;
    html?: Binding | null;
    attrs: Record<string, Binding>;
}
const bound = new Map<Element, Slot>();

function slot(el: Element): Slot {
    let b = bound.get(el);
    if (!b) {
        b = { attrs: {} };
        bound.set(el, b);
    }
    return b;
}

export function bindText(el: Element | null, key: string, vars?: Vars): void {
    if (!el) return;
    el.textContent = t(key, vars);
    const b = slot(el);
    b.html = null;
    b.text = { key, vars, rendered: el.textContent };
}

export function bindHtml(el: Element | null, key: string, vars?: Vars): void {
    if (!el) return;
    el.innerHTML = t(key, vars);
    const b = slot(el);
    b.text = null;
    b.html = { key, vars, rendered: el.innerHTML };
}

export function bindAttr(el: Element | null, attr: string, key: string, vars?: Vars): void {
    if (!el) return;
    el.setAttribute(attr, t(key, vars));
    slot(el).attrs[attr] = { key, vars, rendered: el.getAttribute(attr) };
}

const ATTR_BINDINGS = [
    ['data-i18n-title', 'title'],
    ['data-i18n-placeholder', 'placeholder'],
    ['data-i18n-alt', 'alt'],
    ['data-i18n-aria-label', 'aria-label'],
] as const;

function bindStatic(root: ParentNode): void {
    root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) =>
        bindText(el, el.dataset.i18n as string)
    );
    root.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) =>
        bindHtml(el, el.dataset.i18nHtml as string)
    );
    ATTR_BINDINGS.forEach(([data, attr]) => {
        root.querySelectorAll(`[${data}]`).forEach((el) =>
            bindAttr(el, attr, el.getAttribute(data) as string)
        );
    });
}

function rerenderBound(): void {
    bound.forEach((b, el) => {
        if (!el.isConnected) {
            bound.delete(el);
            return;
        }
        if (b.text && el.textContent === b.text.rendered) bindText(el, b.text.key, b.text.vars);
        if (b.html && el.innerHTML === b.html.rendered) bindHtml(el, b.html.key, b.html.vars);
        Object.entries(b.attrs).forEach(([attr, a]) => {
            if (el.getAttribute(attr) === a.rendered) bindAttr(el, attr, a.key, a.vars);
        });
    });
}

type LangListener = (lang: Lang) => void;
const listeners: LangListener[] = [];
export function onLangChange(fn: LangListener): void {
    listeners.push(fn);
}

export function getLang(): Lang {
    return currentLang;
}

export function setLang(lang: string): void {
    if (!isLang(lang)) return;
    currentLang = lang;
    try {
        localStorage.setItem(STORAGE_KEY, lang);
    } catch {
        /* ignore */
    }
    document.documentElement.lang = lang;
    rerenderBound();
    listeners.forEach((fn) => {
        try {
            fn(lang);
        } catch (err) {
            console.error(err);
        }
    });
}

export function initI18n(): void {
    document.documentElement.lang = currentLang;
    bindStatic(document);
    const select = document.getElementById('langSelect') as HTMLSelectElement | null;
    if (select) {
        select.innerHTML = LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join('');
        select.value = currentLang;
        select.addEventListener('change', () => setLang(select.value));
    }
}
