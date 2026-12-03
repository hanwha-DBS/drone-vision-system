import { app, BrowserWindow, net, session, type WebFrameMain } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isLoopbackHost } from '../shared/config';
import { IPC_VERSION, type EventChannel, type EventMap, type UiInfo } from '../shared/ipc';
import { getConfig, onConfigChange } from './config';
import { APP_ROOT } from './paths';

// Where the UI comes from, in order:
//   1. dev:    the electron-vite dev server (ELECTRON_RENDERER_URL)
//   2. remote: ui.url in configs/desktop.yaml — the web server — but only if
//              it answers /version.json with our IPC contract version
//   3. local:  the UI bundled with this app (always works offline)
// Only the origin actually loaded may navigate the window or call IPC.

let mainWindow: BrowserWindow | null = null;
let uiInfo: UiInfo = { source: 'local', url: '', fallback_reason: '' };
let trustedOrigin = '';
let localIndexUrl = '';


export function getMainWindow(): BrowserWindow | null {
    return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

export function getUiInfo(): UiInfo {
    return { ...uiInfo };
}

/**
 * Send an event to the renderer. Silently dropped when the window is gone —
 * e.g. the engine's close event also fires during app shutdown, after the
 * BrowserWindow has been destroyed, and sending to it then throws.
 */
export function sendToRenderer<K extends EventChannel>(
    channel: K,
    ...payload: EventMap[K] extends undefined ? [] : [EventMap[K]]
): void {
    getMainWindow()?.webContents.send(channel, ...payload);
}

/** Is this URL part of the UI we deliberately loaded? */
export function isTrustedUrl(raw: string): boolean {
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return false;
    }
    if (url.protocol === 'file:') {
        return !!localIndexUrl && `${url.origin}${url.pathname}` === localIndexUrl;
    }
    return !!trustedOrigin && url.origin === trustedOrigin;
}

/** IPC guard: only the main frame of our window, showing trusted content. */
export function isTrustedSender(frame: WebFrameMain | null | undefined): boolean {
    const win = getMainWindow();
    if (!win || !frame) return false;
    return frame === win.webContents.mainFrame && isTrustedUrl(frame.url);
}

/** Normalize "https://host/drone" → "https://host/drone/" so relative URLs resolve under it. */
function uiBaseUrl(raw: string): URL {
    const url = new URL(raw);
    const last = url.pathname.split('/').pop() ?? '';
    if (!url.pathname.endsWith('/') && !last.includes('.')) url.pathname += '/';
    return url;
}

/** null = OK to load; otherwise the reason to fall back to the bundled UI. */
async function checkRemoteUi(raw: string): Promise<string | null> {
    const cfg = getConfig();
    let base: URL;
    try {
        base = uiBaseUrl(raw);
    } catch {
        return `invalid UI URL: ${raw}`;
    }
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return `unsupported scheme ${base.protocol}`;
    if (base.protocol === 'http:' && !isLoopbackHost(base.hostname) && !cfg.ui.allow_insecure_http) {
        return 'refusing plain http:// to a remote host (set ui.allow_insecure_http to allow)';
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const res = await net.fetch(new URL('version.json', base).href, {
            signal: controller.signal,
            cache: 'no-store',
        });
        if (!res.ok) return `web server answered ${res.status} for version.json`;
        const info = (await res.json()) as { app?: string; ipc?: number };
        if (info.ipc !== IPC_VERSION) {
            return `UI on server needs IPC v${info.ipc ?? '?'} (app ${info.app ?? '?'}), this desktop app has v${IPC_VERSION} (app ${app.getVersion()}) — update one of them`;
        }
        return null;
    } catch (err) {
        return controller.signal.aborted
            ? 'web server did not respond within 5 s'
            : `web server unreachable: ${(err as Error).message}`;
    } finally {
        clearTimeout(timer);
    }
}

async function loadLocal(win: BrowserWindow, reason: string): Promise<void> {
    const file = join(__dirname, '../renderer/index.html');
    const href = pathToFileURL(file);
    localIndexUrl = `${href.origin}${href.pathname}`;
    trustedOrigin = '';
    uiInfo = { source: 'local', url: href.href, fallback_reason: reason };
    if (reason) console.warn('[Main] using bundled UI:', reason);
    await win.loadFile(file);
}

export async function loadUi(): Promise<void> {
    const win = getMainWindow();
    if (!win) return;

    const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
    if (devUrl) {
        trustedOrigin = new URL(devUrl).origin;
        localIndexUrl = '';
        uiInfo = { source: 'dev', url: devUrl, fallback_reason: '' };
        await win.loadURL(devUrl);
        return;
    }

    const remote = getConfig().ui.url;
    if (remote) {
        const problem = await checkRemoteUi(remote);
        if (!problem) {
            const base = uiBaseUrl(remote);
            trustedOrigin = base.origin;
            localIndexUrl = '';
            uiInfo = { source: 'remote', url: base.href, fallback_reason: '' };
            console.log('[Main] loading UI from', base.href);
            try {
                await win.loadURL(base.href);
                return;
            } catch (err) {
                // did-fail-load below also handles this; fall through.
                return loadLocal(win, `failed to load ${base.href}: ${(err as Error).message}`);
            }
        }
        return loadLocal(win, problem);
    }
    return loadLocal(win, '');
}

/** Session-wide protections; call once after app ready. */
export function installSessionSecurity(): void {
    const ses = session.defaultSession;

    // Self-signed HTTPS on a LAN web server: trust exactly the configured
    // certificate for the UI host, and use normal verification otherwise.
    ses.setCertificateVerifyProc((req, callback) => {
        const { ui } = getConfig();
        if (ui.url && ui.cert_fingerprint) {
            try {
                if (new URL(ui.url).hostname === req.hostname && req.certificate.fingerprint === ui.cert_fingerprint) {
                    callback(0);
                    return;
                }
            } catch {
                // bad URL: fall through to default verification
            }
        }
        callback(-3);
    });

    // The UI needs no camera, mic, geolocation, notifications, …
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
}

export function createWindow(): BrowserWindow {
    mainWindow = new BrowserWindow({
        width: 1520,
        height: 980,
        minWidth: 1280,
        minHeight: 860,
        backgroundColor: '#071017',
        icon: join(APP_ROOT, 'Resources', 'hanwha.ico'),
        webPreferences: {
            preload: join(__dirname, '../preload/index.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            // Local videos/images go through media:// (src/main/media.ts), so
            // web security stays on everywhere — including the dev server.
            webSecurity: true,
        },
    });

    const wc = mainWindow.webContents;

    // Never leave the trusted UI: no navigation elsewhere, no popups, no
    // <webview>. A link to an outside site simply does nothing.
    const guard = (event: Electron.Event, url: string) => {
        if (!isTrustedUrl(url)) {
            console.warn('[Main] blocked navigation to', url);
            event.preventDefault();
        }
    };
    wc.on('will-navigate', guard);
    wc.on('will-redirect', guard);
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-attach-webview', (event) => event.preventDefault());

    // Web server went away mid-load (or later, on a reload): fall back.
    wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3 /* ABORTED */ || uiInfo.source !== 'remote') return;
        const win = getMainWindow();
        if (win) void loadLocal(win, `failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    void loadUi();
    return mainWindow;
}

// Settings changed where the UI comes from → reload it. Delay a little so the
// save-app-config reply reaches the renderer first.
onConfigChange((next, prev) => {
    const a = next.ui;
    const b = prev.ui;
    if (a.url === b.url && a.allow_insecure_http === b.allow_insecure_http && a.cert_fingerprint === b.cert_fingerprint) return;
    setTimeout(() => {
        // Fingerprint changes don't apply to an existing TLS connection.
        void session.defaultSession.closeAllConnections().finally(() => void loadUi());
    }, 300);
});
