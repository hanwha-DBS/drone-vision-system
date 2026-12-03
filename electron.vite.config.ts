import { defineConfig } from 'electron-vite';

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

export default defineConfig({
    main: nodeBuild,
    preload: nodeBuild,
    renderer: polling ? { server: { watch: pollOptions } } : {},
});
