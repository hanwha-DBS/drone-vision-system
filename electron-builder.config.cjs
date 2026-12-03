// electron-builder config for the desktop app (make dist-desktop-<os>).
//
// Packages the electron-vite build (out/) — run `npm run build` first.
// zeromq ships N-API prebuilds for every OS in node_modules/zeromq/build, so
// no native rebuild is needed and Linux can package Windows/macOS too; each
// platform keeps only its own prebuild.
//
// BUNDLE_ENGINE_DIR=dist/engine/drone-engine-<ver>-<os>-x64 bundles a packaged
// engine (make dist-engine-<os>) under resources/engine, which the app then
// spawns instead of `python engine.py` (src/main/engine.ts).

const { existsSync } = require('node:fs');

const zmqPrebuildsExcept = (keep) =>
    ['linux', 'win32', 'darwin']
        .filter((os) => os !== keep)
        .map((os) => `!node_modules/zeromq/build/${os}/**`);

const engineDir = process.env.BUNDLE_ENGINE_DIR;
if (engineDir && !existsSync(engineDir)) {
    throw new Error(`BUNDLE_ENGINE_DIR=${engineDir} does not exist (run make dist-engine-<os> first)`);
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
    appId: 'com.dronevision.desktop',
    productName: 'Drone Vision System',
    executableName: 'drone-vision',
    artifactName: 'drone-vision-${version}-${os}-${arch}.${ext}',
    directories: { output: 'dist/desktop', buildResources: 'Resources' },
    files: [
        'out/main/**',
        'out/preload/**',
        'out/renderer/**',
        'package.json',
        'Resources/**',
        'configs/desktop.example.yaml',
        '!node_modules/zeromq/{src,script,vcpkg.json,CMakeLists.txt}',
        '!node_modules/zeromq/build/*/{arm64,ia32}/**',
    ],
    asarUnpack: ['**/*.node'],
    npmRebuild: false,
    extraResources: engineDir ? [{ from: engineDir, to: 'engine' }] : [],

    linux: {
        target: ['AppImage', 'tar.gz'],
        category: 'Utility',
        files: zmqPrebuildsExcept('linux'),
    },
    win: {
        // nsis needs wine when built on Linux (the podman image has it).
        target: ['nsis', 'zip'],
        icon: 'Resources/hanwha.ico',
        files: zmqPrebuildsExcept('win32'),
    },
    nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
    mac: {
        // dmg needs macOS; `make dist-desktop-mac BUILD_RUNTIME=podman` builds zip only.
        target: ['dmg', 'zip'],
        category: 'public.app-category.utilities',
        identity: process.env.CSC_NAME || null, // unsigned unless a signing identity is given
        files: zmqPrebuildsExcept('darwin'),
    },
};
