import { app } from 'electron';
import { startPythonEngine, stopPythonEngine } from './engine';
import { registerIpcHandlers } from './ipc';
import { disposeFolderWatch } from './watcher';
import { createWindow, getMainWindow } from './window';

// Single-instance lock: a second launch must not spawn a second engine that
// would collide on port 5555. Hand focus to the existing window instead.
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
