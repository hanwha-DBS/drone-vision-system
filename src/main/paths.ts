import { app } from 'electron';
import { join } from 'node:path';

/** Project root (where package.json, engine.py, configs/ and Resources/ live).
 *  Inside a packaged app this is the read-only app.asar. */
export const APP_ROOT = app.getAppPath();

/** Writable folder for desktop.yaml: configs/ in development, the per-user
 *  app-data folder in a packaged app (make dist-desktop-*). */
export const CONFIG_DIR = app.isPackaged ? app.getPath('userData') : join(APP_ROOT, 'configs');

/** Packaged engine bundled under resources/engine (BUNDLE_ENGINE=1). */
export const BUNDLED_ENGINE_DIR = join(process.resourcesPath ?? APP_ROOT, 'engine');
