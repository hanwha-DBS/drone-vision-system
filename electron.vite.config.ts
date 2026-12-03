import { readFileSync } from 'node:fs';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';
import { IPC_VERSION } from './src/shared/ipc';

// Default layout (electron-vite conventions):
//   src/main/index.ts      → out/main/index.js      (main process)
//   src/preload/index.ts   → out/preload/index.js   (context bridge)
//   src/renderer/index.html → out/renderer/         (UI)
// Runtime `dependencies` (zeromq, a native module) stay external to the main
// bundle and load from node_modules.

// File-change events don't reliably cross the macOS → podman VM bind mount,
// so `make podman-dev` sets VITE_USE_POLLING=1 to poll for changes instead.
const polling = process.env.VITE_USE_POLLING === '1';
const pollOptions = { usePolling: true, interval: 300 };

// Rebuild main/preload on change (only used with `electron-vite dev --watch`).
const nodeBuild = polling ? { build: { watch: { chokidar: pollOptions } } } : {};

// out/renderer/version.json — the web server serves it next to the UI, and the
// desktop app reads it before loading a remote UI to make sure the UI was
// built for the same IPC contract (src/shared/ipc.ts IPC_VERSION).
function versionManifest(): Plugin {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    return {
        name: 'drone-version-manifest',
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'version.json',
                source: JSON.stringify({ app: pkg.version, ipc: IPC_VERSION, built: new Date().toISOString() }, null, 2),
            });
        },
    };
}

export default defineConfig({
    main: nodeBuild,
    preload: nodeBuild,
    renderer: {
        plugins: [versionManifest()],
        ...(polling ? { server: { watch: pollOptions } } : {}),
    },
});
