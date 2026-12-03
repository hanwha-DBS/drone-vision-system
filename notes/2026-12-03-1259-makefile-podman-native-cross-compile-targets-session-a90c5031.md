# Makefile podman native cross-compile targets

| | |
|---|---|
| Session | `a90c5031-149e-4408-859e-910533531563` |
| When | 2026-12-03 12:59 – 13:22 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 12:59

add podman or native component to makefile for building cross compiled native app for desktop app, and engine app, for amd64 arch, os: windows, linux, and macos

## 🤖 Claude · 13:01

Now the Python side: frozen-mode paths for the engine.

Engine side is done. Next: electron-builder config and the desktop app changes for packaged mode.

Now the Makefile component `dist.mk`.

The Makefile wiring works. Next I'll add `electron-builder` to the devDependencies with the existing podman npm target, since there's no Node on the host.

Now a real test: building the Linux desktop package in podman.

While that runs (it's pulling the electron-builder image), I'll add the README section.

Still pulling the builder image (~2 GB). I'll wait for it to finish.

I'm still waiting on the first real test. `make dist-desktop-linux` is running in podman but is still pulling the ~2 GB electron-builder image, so there's no build result yet. Nothing else has been run end to end.

**What I added:**
- **[dist.mk](dist.mk)**, included from the [Makefile](Makefile). It adds `make dist`, `dist-desktop`, `dist-engine`, the per-OS targets `dist-desktop-{linux,win,mac}` and `dist-engine-{linux,win,mac}`, plus `dist-info` and `dist-clean`. Each target builds natively when the host can and falls back to podman (amd64 images) otherwise. You can force one with `BUILD_RUNTIME=native` or `BUILD_RUNTIME=podman`. Other options:
  - `BUNDLE_ENGINE=1` puts the engine inside the desktop package.
  - `ENGINE_WEIGHTS=0` leaves out the `.pt` weight files.
  - `TORCH_INDEX=...` picks the torch build, e.g. CUDA.
- **[electron-builder.config.cjs](electron-builder.config.cjs)** packages the desktop app:
  - Linux: AppImage and tar.gz.
  - Windows: NSIS installer and zip.
  - macOS: dmg and zip.

  `zeromq` already ships prebuilt binaries for every OS, so no native rebuild is needed. `electron-builder` is now a devDependency, and `package.json` and `package-lock.json` were updated through podman.
- **[scripts/build_engine.py](scripts/build_engine.py)** packages the engine with PyInstaller into a folder plus an archive. The folder includes the configs and the referenced weights.
- **[Containerfile.engine-linux](Containerfile.engine-linux)** builds the Linux engine on Debian bullseye with CPU torch.
- **[Containerfile.engine-win](Containerfile.engine-win)** builds the Windows engine with Windows Python under wine.

**Code changes so the packaged apps can run:**
- [engine_service.py](engine_service.py) and [engine.py](engine.py): when frozen, configs, `results/` and weights are read from the folder next to the executable.
- [src/main/paths.ts](src/main/paths.ts) and [config.ts](src/main/config.ts): the packaged desktop app saves `desktop.yaml` in the user's app-data folder, because the app bundle is read-only.
- [src/main/engine.ts](src/main/engine.ts): the app starts `$ENGINE_BIN` or a bundled engine if one exists, and otherwise `python engine.py` as before.
- [README.md](README.md) has a new "Release packages" section.

**On this Mac** (x86_64, no Node), `make dist-info` reports:
- **Engine for macOS:** builds natively. There's no `.venv` yet, so the first run will create it and install the dependencies.
- **Everything else:** builds in podman.

**Limits:**
- **Engine for Windows under wine** is experimental. Build it on a Windows PC for anything you ship.
- **Engine for macOS** can't be built from a container, so it has to be built on a Mac.
- **Desktop for macOS via podman:** I'm not sure electron-builder allows a macOS build from Linux at all, even the unsigned zip. If it refuses, installing Node on this Mac makes that target build natively and produce a dmg as well.
- **Not yet checked:** the TypeScript changes haven't been type-checked, since there's no Node on the host.

I'll report the Linux desktop result when the build finishes, and then check the TypeScript in podman.
