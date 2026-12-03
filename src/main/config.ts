import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { isMap, parseDocument, type Document } from 'yaml';
import {
    DESKTOP_ENV_OVERRIDES,
    normalizeDesktopConfig,
    type DesktopConfig,
    type OverridableKey,
} from '../shared/config';
import { APP_ROOT, CONFIG_DIR } from './paths';

// configs/desktop.yaml (or $DESKTOP_CONFIG; the user app-data folder when packaged). The file holds what the user set;
// environment variables override individual keys at run time and are never
// written back, so a launch script's ENGINE_HOST doesn't leak into the file.

export function configPath(): string {
    const fromEnv = process.env.DESKTOP_CONFIG;
    if (fromEnv) return isAbsolute(fromEnv) ? fromEnv : join(APP_ROOT, fromEnv);
    return join(CONFIG_DIR, 'desktop.yaml');
}

let fileConfig: DesktopConfig = normalizeDesktopConfig({});
let loadError = '';
const listeners = new Set<(next: DesktopConfig, prev: DesktopConfig) => void>();

/**
 * The config file as a YAML document. A missing file reads as the tracked
 * example (configs/desktop.example.yaml), so the first save from Settings
 * produces a commented file rather than a bare dump.
 */
function readDocument(): Document {
    let path = configPath();
    if (!existsSync(path)) {
        path = join(APP_ROOT, 'configs', 'desktop.example.yaml');
        if (!existsSync(path)) return parseDocument('{}');
    }
    const doc = parseDocument(readFileSync(path, 'utf8'));
    if (doc.errors.length) throw new Error(doc.errors[0].message);
    return doc;
}

export function loadConfig(): DesktopConfig {
    try {
        fileConfig = normalizeDesktopConfig(readDocument().toJS());
        loadError = '';
    } catch (err) {
        // A broken file must not stop the app: run on defaults and say why.
        loadError = `${configPath()}: ${(err as Error).message}`;
        console.error('[Config]', loadError);
        fileConfig = normalizeDesktopConfig({});
    }
    return getConfig();
}

/** Keys currently forced by an environment variable → that variable's name. */
export function envOverrides(): Partial<Record<OverridableKey, string>> {
    const out: Partial<Record<OverridableKey, string>> = {};
    for (const [key, env] of Object.entries(DESKTOP_ENV_OVERRIDES) as [OverridableKey, string][]) {
        if (process.env[env]) out[key] = env;
    }
    return out;
}

/** File config with environment overrides applied — what the app runs on. */
export function getConfig(): DesktopConfig {
    const c = structuredClone(fileConfig);
    const env = process.env;
    if (env.UI_URL) c.ui.url = env.UI_URL.trim();
    if (env.ENGINE_HOST) c.engine.host = env.ENGINE_HOST.trim();
    if (env.ENGINE_PORT && Number(env.ENGINE_PORT) > 0) c.engine.port = Number(env.ENGINE_PORT);
    if (env.ENGINE_EXTERNAL === '1') c.engine.spawn = 'never';
    if (env.ENGINE_AUTH_TOKEN) c.engine.auth_token = env.ENGINE_AUTH_TOKEN;
    if (env.ENGINE_SERVER_PUBLIC_KEY) c.engine.server_public_key = env.ENGINE_SERVER_PUBLIC_KEY.trim();
    return c;
}

/** The values stored in the file (what Settings edits). */
export function getFileConfig(): DesktopConfig {
    return structuredClone(fileConfig);
}

export function getConfigLoadError(): string {
    return loadError;
}

/**
 * Write a new config to the YAML file. Edits the parsed document in place so
 * comments and key order survive; writes to a temp file then renames so a
 * crash mid-write can't leave a half-written config.
 */
export function saveConfig(next: DesktopConfig): DesktopConfig {
    const prevEffective = getConfig();
    let doc: Document;
    try {
        doc = readDocument();
    } catch {
        doc = parseDocument('{}'); // unreadable file: replace it
    }
    if (!isMap(doc.contents)) doc = parseDocument('{}');

    const setIn = (path: string[], value: unknown) => doc.setIn(path, value);
    setIn(['ui', 'url'], next.ui.url);
    setIn(['ui', 'allow_insecure_http'], next.ui.allow_insecure_http);
    setIn(['ui', 'cert_fingerprint'], next.ui.cert_fingerprint);
    setIn(['engine', 'host'], next.engine.host);
    setIn(['engine', 'port'], next.engine.port);
    setIn(['engine', 'spawn'], next.engine.spawn);
    setIn(['engine', 'auth_token'], next.engine.auth_token);
    setIn(['engine', 'server_public_key'], next.engine.server_public_key);
    setIn(['media', 'upload'], next.media.upload);
    setIn(['media', 'upload_chunk_mb'], next.media.upload_chunk_mb);
    setIn(['media', 'path_map'], doc.createNode(next.media.path_map));

    const path = configPath();
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, String(doc), 'utf8');
    renameSync(tmp, path);

    fileConfig = normalizeDesktopConfig(doc.toJS());
    loadError = '';
    const nextEffective = getConfig();
    for (const fn of listeners) fn(nextEffective, prevEffective);
    return nextEffective;
}

/** Called with (effective config, previous effective config) after each save. */
export function onConfigChange(fn: (next: DesktopConfig, prev: DesktopConfig) => void): void {
    listeners.add(fn);
}
