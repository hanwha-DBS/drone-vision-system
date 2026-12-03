import { app } from 'electron';
import { loadConfig } from './config';
import { startPythonEngine, stopPythonEngine } from './engine';
import { registerIpcHandlers } from './ipc';
import { installMediaProtocol, registerMediaScheme } from './media';
import { disposeFolderWatch } from './watcher';
import { createWindow, getMainWindow, installSessionSecurity } from './window';

// configs/desktop.yaml (+ env overrides) decides where the UI and engine are.
loadConfig();
// Privileged schemes must be registered before the app is ready.
registerMediaScheme();

// Single-instance lock: a second launch must not spawn a second engine that
// would collide on the engine port. Hand focus to the existing window instead.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        const win = getMainWindow();
        if (win) {
            if (win.isMinimized()) win.restore();
            win.focus();
        }
    });

    registerIpcHandlers();

    app.whenReady().then(async () => {
        installSessionSecurity();
        installMediaProtocol();
        createWindow();
        await startPythonEngine();
    });
}

app.on('will-quit', () => {
    disposeFolderWatch();
    stopPythonEngine();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
