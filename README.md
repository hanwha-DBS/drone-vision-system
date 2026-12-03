# drone-vision-system

Desktop app for detecting people and vehicles in drone video. It has two parts:

- **Engine** ([`engine.py`](engine.py)): Python with PyTorch and Ultralytics. It loads
  the detection models and analyzes video, and listens for requests on ZeroMQ port 5555.
- **UI** ([`src/`](src/)): an Electron app in TypeScript. It starts the engine (or
  connects to one that is already running) and shows the results.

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
| [`src/shared/ipc.ts`](src/shared/ipc.ts) | Both | IPC channel names and payload types. Add a channel here first |
| [`src/renderer/`](src/renderer/) | Window (browser, no Node) | `index.html`, `styles.css`, and the UI modules in `src/` |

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
