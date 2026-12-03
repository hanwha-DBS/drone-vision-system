/**
 * Desktop service config (configs/desktop.yaml): where the UI is loaded from,
 * how to reach the engine, and how video files get to it. Shared by the main
 * process (load/save) and the renderer (Settings → Connection), so it must
 * stay free of Node imports.
 *
 * The three services each have their own YAML file:
 *   configs/web.yaml      web server   (serves the built UI)
 *   configs/desktop.yaml  desktop PC   (Electron shell — this file's schema)
 *   configs/engine.yaml   engine PC    (engine.py)
 */

export type SpawnMode = 'auto' | 'always' | 'never';
export type UploadMode = 'auto' | 'always' | 'never';

export interface PathMapEntry {
    /** Path prefix as seen on the desktop PC, e.g. "Z:/drone-videos". */
    local: string;
    /** The same folder as seen on the engine PC, e.g. "/mnt/drone-videos". */
    engine: string;
}

export interface DesktopConfig {
    ui: {
        /** Web server URL serving the UI. Empty = the UI bundled with the app. */
        url: string;
        /** Allow a plain http:// URL to a non-loopback host. */
        allow_insecure_http: boolean;
        /**
         * Trust this exact server certificate (self-signed HTTPS on a LAN):
         * "sha256/<base64>" as Chromium reports it. Empty = normal CA checks.
         */
        cert_fingerprint: string;
    };
    engine: {
        host: string;
        port: number;
        /** auto = start engine.py locally when host is loopback. */
        spawn: SpawnMode;
        /** Shared secret sent with every request; must match engine.yaml. */
        auth_token: string;
        /** Engine's CurveZMQ public key (Z85). Empty = unencrypted. */
        server_public_key: string;
    };
    media: {
        /**
         * auto   = upload files to the engine when it is remote and no
         *          path_map entry covers the file;
         * always = always upload; never = always send the path as-is.
         */
        upload: UploadMode;
        upload_chunk_mb: number;
        path_map: PathMapEntry[];
    };
}

export const DEFAULT_DESKTOP_CONFIG: DesktopConfig = {
    ui: { url: '', allow_insecure_http: false, cert_fingerprint: '' },
    engine: {
        host: '127.0.0.1',
        port: 5555,
        spawn: 'auto',
        auth_token: '',
        server_public_key: '',
    },
    media: { upload: 'auto', upload_chunk_mb: 8, path_map: [] },
};

/** Dotted config key → environment variable that overrides it. */
export const DESKTOP_ENV_OVERRIDES = {
    'ui.url': 'UI_URL',
    'engine.host': 'ENGINE_HOST',
    'engine.port': 'ENGINE_PORT',
    'engine.spawn': 'ENGINE_EXTERNAL',
    'engine.auth_token': 'ENGINE_AUTH_TOKEN',
    'engine.server_public_key': 'ENGINE_SERVER_PUBLIC_KEY',
} as const;

export type OverridableKey = keyof typeof DESKTOP_ENV_OVERRIDES;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackHost(host: string): boolean {
    return LOOPBACK_HOSTS.has(host.trim().toLowerCase()) || /^127\./.test(host.trim());
}

const Z85_KEY = /^[0-9a-zA-Z.\-:+=^!/*?&<>()[\]{}@%$#]{40}$/;

const asObject = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const asString = (v: unknown, fallback: string): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : fallback;
const asBool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const asEnum = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(v as T) ? (v as T) : fallback;

/**
 * Coerce anything (parsed YAML, a settings form) into a complete
 * DesktopConfig, filling gaps with defaults. Never throws; use
 * validateDesktopConfig() to report problems to the user.
 */
export function normalizeDesktopConfig(raw: unknown): DesktopConfig {
    const d = DEFAULT_DESKTOP_CONFIG;
    const root = asObject(raw);
    const ui = asObject(root.ui);
    const engine = asObject(root.engine);
    const media = asObject(root.media);

    const port = Number(engine.port);
    const chunk = Number(media.upload_chunk_mb);
    const pathMap = Array.isArray(media.path_map) ? media.path_map : [];

    return {
        ui: {
            url: asString(ui.url, d.ui.url),
            allow_insecure_http: asBool(ui.allow_insecure_http, d.ui.allow_insecure_http),
            cert_fingerprint: asString(ui.cert_fingerprint, d.ui.cert_fingerprint),
        },
        engine: {
            host: asString(engine.host, d.engine.host) || d.engine.host,
            port: Number.isInteger(port) && port > 0 && port < 65536 ? port : d.engine.port,
            spawn: asEnum(engine.spawn, ['auto', 'always', 'never'] as const, d.engine.spawn),
            auth_token: asString(engine.auth_token, d.engine.auth_token),
            server_public_key: asString(engine.server_public_key, d.engine.server_public_key),
        },
        media: {
            upload: asEnum(media.upload, ['auto', 'always', 'never'] as const, d.media.upload),
            upload_chunk_mb: Number.isFinite(chunk) ? Math.min(64, Math.max(1, Math.round(chunk))) : d.media.upload_chunk_mb,
            path_map: pathMap
                .map((e) => asObject(e))
                .map((e) => ({ local: asString(e.local, ''), engine: asString(e.engine, '') }))
                .filter((e) => e.local && e.engine),
        },
    };
}

export interface ConfigProblem {
    key: string;
    /** i18n key under settings.err.* */
    code: 'url' | 'insecure' | 'port' | 'key' | 'fingerprint' | 'host';
}

/** Problems that should block saving. */
export function validateDesktopConfig(c: DesktopConfig): ConfigProblem[] {
    const problems: ConfigProblem[] = [];
    if (c.ui.url) {
        let url: URL | null = null;
        try {
            url = new URL(c.ui.url);
        } catch {
            problems.push({ key: 'ui.url', code: 'url' });
        }
        if (url) {
            if (url.protocol !== 'https:' && url.protocol !== 'http:') {
                problems.push({ key: 'ui.url', code: 'url' });
            } else if (url.protocol === 'http:' && !isLoopbackHost(url.hostname) && !c.ui.allow_insecure_http) {
                problems.push({ key: 'ui.url', code: 'insecure' });
            }
        }
    }
    if (c.ui.cert_fingerprint && !/^sha256\/[A-Za-z0-9+/]{43}=$/.test(c.ui.cert_fingerprint)) {
        problems.push({ key: 'ui.cert_fingerprint', code: 'fingerprint' });
    }
    if (!/^[A-Za-z0-9.\-:[\]]+$/.test(c.engine.host)) {
        problems.push({ key: 'engine.host', code: 'host' });
    }
    if (c.engine.server_public_key && !Z85_KEY.test(c.engine.server_public_key)) {
        problems.push({ key: 'engine.server_public_key', code: 'key' });
    }
    return problems;
}

/** Map a desktop path to the engine's view of it via path_map, or null. */
export function mapPathToEngine(localPath: string, pathMap: PathMapEntry[]): string | null {
    const norm = (p: string) => p.replace(/\\/g, '/');
    const target = norm(localPath);
    const caseInsensitive = /^[A-Za-z]:\//.test(target); // Windows drive path
    for (const entry of pathMap) {
        const prefix = norm(entry.local).replace(/\/+$/, '');
        const head = target.slice(0, prefix.length);
        const same = caseInsensitive ? head.toLowerCase() === prefix.toLowerCase() : head === prefix;
        if (!same) continue;
        const rest = target.slice(prefix.length);
        if (rest && !rest.startsWith('/')) continue; // "Z:/vid" must not match "Z:/videos"
        return norm(entry.engine).replace(/\/+$/, '') + rest;
    }
    return null;
}
