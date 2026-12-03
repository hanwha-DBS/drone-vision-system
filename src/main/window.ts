import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import type { EventChannel, EventMap } from '../shared/ipc';

let mainWindow: BrowserWindow | null = null;

/** Project root (where package.json, engine.py and Resources/ live). */
export const APP_ROOT = app.getAppPath();

export function getMainWindow(): BrowserWindow | null {
    return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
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

export function createWindow(): BrowserWindow {
    const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL;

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
            // The renderer shows local videos and event images through
            // file:// URLs. That works when the page itself is loaded from a
            // file (the built app), but the dev server serves it from
            // http://localhost, which may not load file:// — so relax it in
            // dev only.
            webSecurity: !isDev,
        },
    });

    if (isDev) {
        mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL as string);
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
    return mainWindow;
}
