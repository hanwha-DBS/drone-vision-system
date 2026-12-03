# drone-vision-system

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
| `make podman-npm-install` | Runs `npm ci` into the mounted `node_modules` (after `package.json` / lock changes) |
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
