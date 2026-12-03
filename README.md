# drone-vision-system

Desktop app for detecting people and vehicles in drone video. It has three parts,
which can run on one PC or on three:

- **Engine** ([`engine.py`](engine.py)): Python with PyTorch and Ultralytics. It loads
  the detection models and analyzes video, and listens for requests on ZeroMQ port 5555.
- **Desktop app** ([`src/main/`](src/main/)): an Electron app in TypeScript. It starts
  the engine (or connects to one on another PC) and shows the UI.
- **Web server** ([`src/web-server/`](src/web-server/)), optional: serves the UI so
  desktops load it from one place instead of the copy bundled with the app.

See [Running on separate PCs](#running-on-separate-pcs) to split them up.

## Getting started

You can run the project in two ways:

| | What you install | Best for |
| --- | --- | --- |
| **A. Podman** (recommended on macOS) | Git and Podman only | Running and developing without installing Python or Node |
| **B. Native** | Git, Python 3.11, Node.js 22 | Using a GPU, or debugging the app directly |

Both use the same commands: `make start` to run the app and `make dev` to develop
with hot reload. If Node is not installed, `make` uses podman automatically.

### 1. Clone and enable the git hooks

```sh
git clone <repo-url> drone-vision-system
cd drone-vision-system
make hooks     # version bump + tag on each commit (see Versioning below)
```

The detection weights the engine uses (`yolov8l.pt`, `yolov8m.pt`, `yolov8n.pt`,
`rtdetr-l.pt`) are in the repository, so you don't download anything else.

### 2A. Run with podman

1. Install Podman Desktop or the `podman` CLI from <https://podman.io>.
2. Create and start the podman VM. You only do this once per machine. The app
   needs about 6 GB of memory; the two images use about 4 GB of disk.

   ```sh
   podman machine init --cpus 8 --memory 6144
   podman machine start
   ```

   After a reboot, run only `podman machine start`.
3. Set up the project:

   ```sh
   make podman-setup
   ```

   This runs `npm install` in a Node container, which fills the `node_modules`
   volume and brings `package-lock.json` in sync with `package.json`. Then it builds
   the two images, `drone-vision-ui` (Node, Electron) and `drone-vision-test`
   (Python, CPU PyTorch), and enables the git hooks. It takes several minutes the
   first time. If it reports that `package-lock.json` changed, commit that file.
4. Start the app:

   ```sh
   make start
   ```

   Later runs start in seconds. (`make start` also builds any missing image, so
   step 3 is optional, but it catches a stale lockfile first.)
5. The UI opens in your browser at
   <http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale>. If it doesn't open,
   paste that address into your browser. Wait until the header shows
   **Engine · Ready** before starting an analysis.
6. Stop everything with:

   ```sh
   make podman-down
   ```

Good to know:

- Videos and images you open must be inside your home folder. Podman shares only
  `$HOME` with the containers, read-only. Use `make start MEDIA_DIR=/other/folder`
  to share a different folder.
- Results (saved event images) go to `results/` in the repository.
- Podman runs the engine on the CPU, so it is slower than a GPU machine. The heavy
  model stages (SAHI and VLM verification) are turned off automatically on CPU.
- For development, use `make dev` instead of `make start`. Edits in `src/` reload the
  app; see [Desktop app](#desktop-app-electron--typescript) below.
- Logs: `make podman-logs` (engine) and `make podman-ui-logs` (Electron).
- After `git pull`, if `package.json` or `requirements-python.txt` changed, rebuild
  the images: `make podman-ui-build podman-build`, then run `make podman-npm-install`.
- To add or upgrade a Node package without Node installed, run
  `make podman-npm-update PKG="some-package"` (or `PKG="-D some-package"` for a dev
  dependency). Then commit `package.json` and `package-lock.json`. `make install-node`
  also runs `npm install` in podman when Node is missing.

### 2B. Run natively

1. Install Python 3.11 and Node.js 22 (22.12 or newer).
2. Install the dependencies:

   ```sh
   make setup     # creates .venv, installs Python and Node packages, enables hooks
   ```

   `requirements-python.txt` installs the default PyTorch build for your platform.
   For an NVIDIA GPU, install the CUDA build of `torch` and `torchvision` into
   `.venv` first (see <https://pytorch.org/get-started/locally/>).
3. On macOS or Linux, activate the virtualenv. The app starts the engine with the
   `python` it finds on your `PATH`. On Windows it uses `.venv` automatically.

   ```sh
   source .venv/bin/activate
   ```

4. Start the app:

   ```sh
   make start     # build and run
   make dev       # or: run with hot reload
   ```

   A desktop window opens and the app starts the engine itself. The first start
   takes longer while PyTorch and the models load.

If the engine fails with "Address in use", an older engine is still holding port
5555. Run `make kill-engine` and start again.

## Desktop app (Electron + TypeScript)

The UI is an Electron app written in TypeScript and built with
[electron-vite](https://electron-vite.org). Sources live in `src/`; the build
writes plain JavaScript to `out/` (gitignored), and `package.json` `"main"`
points at `out/main/index.js`.

| Path | Runs in | What it is |
| --- | --- | --- |
| [`src/main/`](src/main/) | Electron main process (Node) | Window, Python engine lifecycle, ZeroMQ client, folder watcher, IPC handlers |
| [`src/preload/`](src/preload/) | Preload | The only bridge to the main process: exposes `window.api` |
| [`src/shared/ipc.ts`](src/shared/ipc.ts) | Both | IPC channel names and payload types. Add a channel here first; bump `IPC_VERSION` on breaking changes |
| [`src/shared/config.ts`](src/shared/config.ts) | Both | Schema and validation for `configs/desktop.yaml` |
| [`src/renderer/`](src/renderer/) | Window (browser, no Node) | `index.html`, `styles.css`, and the UI modules in `src/` |
| [`src/web-server/`](src/web-server/) | Node (separate service) | Static server for the built UI (`out/renderer`) |

The window runs with `contextIsolation` on and no Node access. The renderer
calls the main process only through `api.invoke('<channel>', ...)` and
`api.on('<event>', ...)`, which are type-checked against `src/shared/ipc.ts`.

| Command | What it does |
| --- | --- |
| `make dev` | Runs the app with hot reload |
| `make start` | Builds, then runs the built app |
| `make build` (`npm run build`) | Builds `src/` into `out/` |
| `make typecheck` (`npm run typecheck`) | Type-checks main, preload and renderer |

`make start` and `make dev` run on your machine (`npm start` / `npm run dev`) when
Node is installed. Without Node they run in podman instead: the engine and the UI
start in one pod, and the UI opens in your browser through noVNC at
<http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale>.

| Command | Where it runs |
| --- | --- |
| `make start RUNTIME=podman` / `make podman-start` | Podman, even if Node is installed |
| `make dev RUNTIME=podman` / `make podman-dev` | Podman with hot reload: renderer edits reload the page; `src/main/` or `src/preload/` edits rebuild and restart Electron |
| `make start RUNTIME=host` | Your machine only (fails without Node) |

Stop the podman stack with `make podman-down`. Electron's output is in
`make podman-ui-logs`. In podman dev mode the source files are polled for changes
(`VITE_USE_POLLING=1`), because file-change events don't reliably reach the podman VM
from macOS.

`ENGINE_EXTERNAL=1` still works with every host command, for an engine that is already
running (for example `make podman-engine`).

## Running on separate PCs

Each service reads its own YAML file in `configs/`. Only the `*.example.yaml` files
are committed; the real files are per-PC and gitignored because they can hold tokens
and keys. `make configs` copies the examples into place. With no config files at all,
everything runs on one PC exactly as before.

```
 Web server PC              Desktop PC                       Engine PC
 configs/web.yaml           configs/desktop.yaml             configs/engine.yaml
 make web                   make start                       make engine
┌────────────────┐  HTTPS  ┌──────────────────────┐ ZeroMQ  ┌───────────────┐
│ out/renderer   │ ──────▶ │ Electron shell       │ ──────▶ │ engine.py     │
│ + version.json │  (UI)   │ IPC, media://, files │ token + │ models, video │
└────────────────┘         └──────────────────────┘ Curve   └───────────────┘
```

### 1. Engine PC

```sh
make configs                 # then edit configs/engine.yaml:
                             #   server.bind: 0.0.0.0
                             #   server.auth_token: <python -c "import secrets; print(secrets.token_urlsafe(32))">
make engine-keys             # prints curve_secret_key (engine.yaml) and server_public_key (desktops)
make engine                  # logs "listening on tcp://0.0.0.0:5555 (auth on, encryption CurveZMQ)"
```

Open TCP 5555 in the firewall, only to the desktop PCs. Without `auth_token`, anyone
who can reach the port controls the engine, and the engine logs a warning at startup.

### 2. Web server PC (optional)

```sh
make configs
make web-cert WEB_CERT_CN=ui-server.local   # self-signed cert in configs/tls/
#   configs/web.yaml: tls.cert / tls.key → configs/tls/web.crt / web.key
#   optional: allow: [10.0.20.0/24] to restrict which clients may load the UI
make web                     # builds if needed; prints the certificate fingerprint
```

The server only serves static files. It never talks to the engine.

### 3. Desktop PC

Set these in the app under **Settings → Connection**, or in `configs/desktop.yaml`:

| Setting | Value |
| --- | --- |
| UI web server URL | `https://ui-server.local:8443/` (empty = the UI bundled with the app) |
| Certificate fingerprint | The `sha256/…` the web server printed (self-signed certs only) |
| Engine address | Engine PC host and port. `spawn: auto` starts `engine.py` locally only for `127.0.0.1` |
| Auth token / public key | The engine's `auth_token` and CurveZMQ public key |
| Video file transfer | `auto`: files picked on this PC are uploaded to a remote engine. Add a path mapping (`Z:/videos => /mnt/videos`) if both PCs see the same share; then nothing is uploaded |

**Connection → Test connection** pings the engine with the values in the form before
you save them. Saving reconnects the engine, and reloads the UI if its URL changed.
Environment variables (`UI_URL`, `ENGINE_HOST`, `ENGINE_PORT`, `ENGINE_EXTERNAL=1`,
`ENGINE_AUTH_TOKEN`, `ENGINE_SERVER_PUBLIC_KEY`) override single keys at run time.
The form shows them as locked.

### What the desktop app protects against

- **Remote UI:** the UI is loaded only if the server's `version.json` reports the same
  `IPC_VERSION` as the app. Otherwise, or if the server is unreachable or its certificate
  is wrong, the app uses its bundled UI and shows a notice. Plain `http://` to another host is
  refused unless `ui.allow_insecure_http` is on.
- **Navigation and IPC:** the window can't navigate away from the UI's origin, popups and
  `<webview>` are blocked, and every IPC call is checked to come from the main frame of
  that origin. Both pages carry a strict Content-Security-Policy.
- **Local files:** the UI never uses `file://`. Videos and images go through `media://`.
  `media://local/…` serves only files the user picked or ones in the watch folder.
  `media://engine/…` fetches engine output, such as event images, over ZeroMQ, and the
  engine serves only `storage.readable_dirs`.
- **Uploads:** files are uploaded to the engine in chunks, keyed by path, size and mtime,
  so re-running a video reuses the copy already there. The engine expires uploads after
  `upload_ttl_hours` and keeps the folder under `upload_max_gb`.

"Open event folder" can't work when the engine is on another PC. The app says where the
folder is on the engine PC instead.

## Release packages (Windows / Linux / macOS, x86_64)

`make dist*` (see [dist.mk](dist.mk)) packages the **desktop app**
(electron-builder) and the **engine** (engine.py frozen with PyInstaller) as
native amd64 apps. Each target builds natively when the host can and falls
back to podman (`linux/amd64` images) otherwise. `make dist-info` shows which
one each target will use on your machine.

| target | native on | podman fallback | output |
| --- | --- | --- | --- |
| `dist-desktop-linux` | Linux + npm | `electronuserland/builder:22-wine` | AppImage, tar.gz |
| `dist-desktop-win` | Windows + npm | same image (NSIS under wine) | NSIS installer, zip |
| `dist-desktop-mac` | macOS + npm | same image, **unsigned zip only** | dmg, zip |
| `dist-engine-linux` | Linux | `Containerfile.engine-linux` | folder + tar.gz |
| `dist-engine-win` | Windows | `Containerfile.engine-win` (wine, experimental) | folder + zip |
| `dist-engine-mac` | macOS only | none | folder + tar.gz |

```bash
make dist                       # all six (dist-desktop + dist-engine)
make dist-engine-linux          # one target
make dist-desktop-win BUNDLE_ENGINE=1        # include the Windows engine in the installer
make dist-engine-linux TORCH_INDEX=https://download.pytorch.org/whl/cu124   # CUDA torch
make dist-engine-linux ENGINE_WEIGHTS=0      # don't copy *.pt next to the engine
make dist-desktop-linux BUILD_RUNTIME=podman # force podman (or =native)
```

Output goes to `dist/desktop/drone-vision-<ver>-<os>-x64.*` and
`dist/engine/drone-engine-<ver>-<os>-x64[.zip|.tar.gz]`.

- **Engine package**: run `drone-engine[.exe]` from its folder. It reads
  `configs/engine.yaml` (copy `engine.example.yaml`) and
  `configs/runtime_detector.json` next to the executable. Model weights named
  in `runtime_detector.json` are copied there too. `results/` is written there.
  Linux and Windows builds use CPU torch unless `TORCH_INDEX` says otherwise.
- **Desktop package**: settings are saved in the per-user app-data folder
  (`desktop.yaml`), not inside the app. With `BUNDLE_ENGINE=1` the app spawns
  the bundled engine. Without it, point Settings → Connection at an engine PC.
  `ENGINE_BIN=/path/to/drone-engine` overrides which engine it spawns.
- PyInstaller can't cross-compile. The macOS engine must be built on a Mac. On
  Apple Silicon it needs an x86_64 venv (`PY_BOOT="arch -x86_64 python3"`), and
  the last torch release for macOS x86_64 is 2.2.x. The Windows engine built
  under wine is best-effort. Build it on Windows for anything you ship.
- macOS apps are unsigned unless `CSC_NAME` names a signing identity. Users
  may need right-click → Open the first time.

## Node dependencies (`node_modules`)

`node_modules/` is not committed (it is in `.gitignore`). It is rebuilt from
[`package-lock.json`](package-lock.json) wherever it is needed.

### On the host

The Electron app needs Node/npm installed locally:

```sh
make install-node   # npm install
make start          # npm start
```

### In podman

The UI image ([`Containerfile.ui`](Containerfile.ui)) runs `npm ci` at build time, so the
Linux packages live inside the image at `/app/node_modules`.

At run time the repo is bind-mounted over `/app`, which would hide the image's
`node_modules`. To prevent that, [`podman-run.mk`](podman-run.mk) mounts a separate
volume at `/app/node_modules` (`NODE_MOUNT`). The UI entrypoint builds the app
with `/app/node_modules/.bin/electron-vite` and then starts
`/app/node_modules/.bin/electron`, so this mount is required.

- Default: a named volume `drone-vision-node-modules`. On first use podman fills it
  from the image's `node_modules`.
- Override with a host folder: `make <target> NODE_MODULES=$(pwd)/.podman/node_modules`
  (`.podman/` is gitignored). Run `make podman-npm-install` to fill it.

Related targets:

| Target | What it does |
| --- | --- |
| `make podman-node-check` | Type-checks and builds the app, and loads the `zeromq` native module |
| `make podman-npm-install` | Runs `npm ci` into the mounted `node_modules`: installs exactly what `package-lock.json` lists |
| `make podman-npm-update` | Runs `npm install` in a plain Node container: updates `package-lock.json` and `node_modules` (`PKG="..."` adds packages) |
| `make podman-setup` | First-time setup: `podman-npm-update`, both images, git hooks |
| `make podman-node-modules-reset` | Removes the volume or folder; it is filled again on the next run |

After changing dependencies, rebuild the image (`make podman-ui-build`) and either run
`make podman-npm-install` or reset the volume, because an existing volume is not
refreshed from a new image.

## Versioning

The project version is kept in the [`VERSION`](VERSION) file and follows `MAJOR.MINOR.PATCH`.
Every commit bumps it automatically and tags the commit `v<version>`.

### Enable the git hooks (once per clone)

```sh
make hooks        # or: git config core.hooksPath scripts/git-hooks
```

`make setup` also enables them. Run `make version` to print the current version.

### Choosing the bump

```sh
git commit -m "..."              # patch: 0.9.1 -> 0.9.2 (default)
BUMP=minor git commit -m "..."   # minor: 0.9.1 -> 0.10.0
BUMP=major git commit -m "..."   # major: 0.9.1 -> 1.0.0
BUMP=none  git commit -m "..."   # no bump, no tag
```

### How it works

- [`scripts/git-hooks/pre-commit`](scripts/git-hooks/pre-commit) bumps `VERSION`, copies it
  into the `version` field of `package.json`, and stages both into the same commit.
- [`scripts/git-hooks/post-commit`](scripts/git-hooks/post-commit) adds an annotated tag
  `v<version>` (message `drone <version>`) to any commit that changed `VERSION`.
- `git commit --amend` does not bump again; the tag moves to the amended commit.
- Rebase, cherry-pick and revert do not bump.
- The commit is refused if the tag for the new version already exists.

### Pushing tags

Tags are not pushed by default. Push them with your commits:

```sh
git push --follow-tags
# or once: git config push.followTags true
```
