# Electron UI and vision engine separation

| | |
|---|---|
| Session | `0c63f281-d1c2-4934-83fe-792139a448dc` |
| When | 2026-12-03 12:25 – 12:56 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 12:25

Does the eletron component (UI) is separated with the vision engine? I want to put the vision engine on the other PC and put the electron component on the other PC webserver

## 🤖 Claude · 12:26

**Partly.** The UI and the vision engine are already separate processes that talk over a network protocol, so the engine can run on another PC with little work. Serving the UI from a web server is a bigger job, because the UI is still a desktop Electron app.

## What's already separated

- The engine ([engine.py](engine.py)) is a standalone ZeroMQ REQ/REP server that takes JSON requests (`start_video`, `status`, `analyze_image`, `get_settings`, and so on). It has no UI code.
- `ENGINE_BIND` and `ENGINE_PORT` already exist ([engine.py:1761-1762](engine.py#L1761-L1762)), so it can listen on `0.0.0.0`.
- `ENGINE_EXTERNAL=1` already tells Electron not to start the engine itself and to wait for one that is already running ([src/main/engine.ts:95-117](src/main/engine.ts#L95-L117)). Your podman setup uses this.
- Live frames, snapshots and analysis results come back from the engine as base64 inside the JSON, so they already work over the network.

## What stops the engine from running on another PC

1. **The engine address is hard-coded to localhost.** [src/main/engine.ts:28](src/main/engine.ts#L28) has `tcp://127.0.0.1:${ENGINE_PORT}`. It needs an `ENGINE_HOST` environment variable. This is a one-line change.
2. **Video and image paths are local to the UI PC.** The UI picks a file with a native dialog and sends its path (`video_path`, `image_path`) to the engine. The engine checks that path with `os.path.exists` on its own disk, so a path from the UI PC fails on the engine PC. RTSP and other stream URLs still work, because `is_stream_source` skips that check. For files, you have three options:
   - Put the videos on a shared drive that both PCs see at the same path.
   - Add an upload step to send the file to the engine.
   - Have the engine watch its own folder.
3. **The folder watcher runs on the UI side** ([src/main/watcher.ts](src/main/watcher.ts)). It would need to move into the engine.
4. **Event thumbnails and the video player use `file:///` URLs** ([util.ts:17](src/renderer/src/util.ts#L17), used in [events.ts:43](src/renderer/src/events.ts#L43) and [analysis.ts:259](src/renderer/src/analysis.ts#L259)). Event images are saved on the engine PC, so the UI can't display them. The engine would need to serve them over HTTP or return them as base64.
5. **ZeroMQ has no authentication or encryption.** Anyone who can reach port 5555 can control the engine, so limit it to a trusted network.

## For the UI on a web server

Today the UI only runs inside Electron. It calls `window.api.invoke(...)` through the preload bridge, and the Electron main process is what talks to ZeroMQ. Browsers can't use ZeroMQ directly. To serve it as a web app you would need to:

- Add a small backend, for example Node with Express or Fastify, that does what [src/main/ipc.ts](src/main/ipc.ts) does now: receive HTTP requests and forward them to the engine over ZeroMQ. Alternatively, add an HTTP or WebSocket API directly to `engine.py`.
- Replace `window.api` in [src/renderer/src/api.ts](src/renderer/src/api.ts) with `fetch` and WebSocket calls. Because every call already goes through the typed `InvokeMap` in [src/shared/ipc.ts](src/shared/ipc.ts), this can stay a thin swap.
- Replace the native file and folder dialogs with browser file upload, and remove `open-path` and `quit-app`.
- Push `engine-ready` and `engine-crashed` events over a WebSocket or server-sent events.

The renderer itself (`src/renderer/`) is plain TypeScript and DOM code with no Node dependencies, so most of it can be reused as is.

## Recommendation

- **Desktop app on one PC, engine on a GPU PC:** add `ENGINE_HOST` and solve the file and event-image access (items 1–4). That's a small, contained change.
- **Browser access from a web server:** I'd add an HTTP and WebSocket API to `engine.py` itself, for example with FastAPI, and serve the built renderer as static files. That drops the Electron and ZeroMQ layers entirely instead of adding a third hop.

I can implement either one. Which setup do you want?

---

## 🧑 User · 12:26

can the desktop electron app call the webserver to load its content?

## 🤖 Claude · 12:27

Yes. In dev mode the app already does this. [window.ts:52-53](src/main/window.ts#L52-L53) calls `mainWindow.loadURL(ELECTRON_RENDERER_URL)` to load the UI from the Vite dev server over http. A production build would do the same thing with your web server's URL in place of `loadFile`:

```ts
const remoteUrl = process.env.UI_URL; // e.g. https://ui-server.local/drone/
if (remoteUrl) mainWindow.loadURL(remoteUrl);
else mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
```

The web server only needs to host the built renderer (`out/renderer/` after `npm run build`) as static files. The preload script still runs on remotely loaded pages, so `window.api` keeps working. The engine connection, file dialogs and folder watcher stay in the local Electron main process.

The setup would be:
- **Web server:** serves the UI files. You can update the UI without reinstalling the desktop app.
- **Desktop PC:** a thin Electron shell (main process + preload) that connects to the engine over ZeroMQ.
- **Engine PC:** `engine.py`, which still needs the `ENGINE_HOST` change from before.

## Things to handle

1. **Security.** Any page loaded in that window can use `window.api` and drive the engine, open local paths and so on. To limit that:
   - Use HTTPS.
   - Block navigation to other origins (`will-navigate` and `setWindowOpenHandler`).
   - Check the caller's origin (`event.senderFrame.url`) in the IPC handlers.
   - Never turn off `webSecurity` in production.
2. **`file:///` images and videos break.** A page served over http(s) can't load `file://` URLs, which is why dev mode turns off `webSecurity` today. Replace `toFileUrl()` with a custom protocol, for example `media://`, registered in the main process with `protocol.handle`. That's safer anyway.
3. **Version mismatch.** The remote UI and the installed shell must agree on the IPC contract in [src/shared/ipc.ts](src/shared/ipc.ts). If you add a channel to the UI on the server, older desktop installs won't have it. A version check at startup would catch this.
4. **Offline.** If the web server is unreachable the window is blank. Falling back to the bundled `out/renderer/index.html` when loading fails is a cheap safety net.

I can implement it: a `UI_URL` option with the local fallback, the origin restrictions, and the `media://` protocol to replace `file://`. Want me to go ahead?

---

## 🧑 User · 12:32

yes. go separate it into 3 services, web server, desktop pc, and engine pc. add also reading from config file, yaml is perferrable, that can also be configured via setting UI.
implement things to handle too

## 🤖 Claude · 12:34

This is a sizeable change. I'll start by reading the parts I haven't seen yet: the engine's file handling and settings, the renderer's settings screen, and the app entry point.

Tooling is in place: I can typecheck and build through podman. Now the renderer side: the settings screen, the places that use file paths, and i18n.

I have a clear picture now. Checking a few remaining pieces before writing code: the engine request loop, styles for text inputs, and how engine status events are handled.

Plan is set. I'll add the `yaml` package first (through podman, since Node isn't on the host), and check that the zeromq build supports CurveZMQ encryption.

Both are available. Now the TypeScript configs, so the new files land in the right projects.

Starting with the shared config schema: types, defaults, and normalization for the desktop config. It has no Node imports, so the renderer's settings screen can use it too.

Next, the main-process config loader. It reads the YAML, applies environment overrides, and saves edits from the settings screen while keeping the file's comments.

Now the file-transfer module. It decides per file whether to send the path unchanged, translate it through `path_map`, or upload it to a remote engine in chunks.

Now the window module: it loads the UI from the web server (after a version check), falls back to the bundled copy, and locks navigation and IPC to the trusted origin.

Now the shared IPC contract: a version constant, the new channels (config get/save/test, UI info), and the new events (upload progress, reconnecting).

Wiring it into the app entry point: register the scheme before ready, load the config, then set up session security and the media protocol.

Now the build: the renderer build emits `version.json` (app version + IPC version), which the desktop app checks before trusting a remote UI.

Now the renderer. First the URL helpers that replace `toFileUrl`, then their call sites.

Adding a Content-Security-Policy to the page. It allows `media:` for images and video, and blocks every outside origin.

Now engine status in the renderer: resume polling after a reconnect, and show upload progress.

Now the settings logic: it loads both configs, keeps the connection section usable when the engine is down, validates before saving, and saves the engine settings before the connection settings.

Now the translations for every new string, in all six UI languages.

Main process and renderer are written. Running a typecheck and build through podman before moving on to the web server and engine.

Web server done. Now the engine side. First I'll check what `engine.py` imports at the top and how it tracks the active video session, so upload pruning never deletes a file that's being analyzed.

Now I'll wire it into the request loop in `engine.py`: multipart receive, auth on every request, CurveZMQ before bind, and the four new request types.

Now Makefile targets for the three services.

Now a full typecheck and build (desktop app plus web server) in podman.

Everything builds. Now an end-to-end test with three separate containers on one podman network, so the engine really is remote. First I'll check how the existing podman setup runs the engine image.

I'll generate a CurveZMQ keypair and a short synthetic test video inside the engine image, then start the engine container with auth and encryption on.

Module resolution needs `node_modules` at its normal place. I'll mount it under `/app` instead.

All 13 protocol checks pass. Now the full three-service run. I'll create a self-signed TLS certificate for the web server container and configs for the web and desktop containers.

The UI loaded from the web server over pinned TLS, and the desktop reached the remote engine. Taking a screenshot to check it renders.

Step 1: security checks from inside the page, plus the settings screen.

Now I'll rerun with the config still pointing at the wrong port (5599), which is the realistic case. The fix should be possible from Settings alone.

Fallback works. The page is now the bundled `file://` copy, with the reason logged. The toast had already faded (12 s) before my probe ran, so I'll reload the page and catch it.

Both fallbacks work. One last security check: with a wrong certificate fingerprint, the desktop must refuse the web server.

The single-PC setup still works with no config files. Now I'll stop it and run the existing engine test suite (ruff lint, smoke test, ZMQ engine check) against the changed `engine.py`.

All engine tests pass, including lint. Last piece: documentation. Let me look at the README's existing architecture section so the new deployment section fits in.

All 48 new keys are in every locale, and typecheck and builds pass on the new layout. Now the README.

Fixing the diagram's alignment:

The app is now split into three services that can each run on their own PC: a web server, the desktop app, and the engine. I tested them as three separate containers on one podman network, so the engine was actually remote. Nothing is committed yet.

**How it fits together**
- **Engine PC:** `engine.py` reads `configs/engine.yaml` for its address and port, an auth token, an optional encryption key (CurveZMQ, ZeroMQ's built-in encryption), and where to keep uploaded files. `make engine-keys` creates the key pair. The new network code is in [engine_service.py](engine_service.py).
- **Web server PC:** a small server ([src/web-server/index.ts](src/web-server/index.ts)) serves the built UI, reading `configs/web.yaml`. It supports HTTPS and can limit which client IPs may load the UI. Run it with `make web`; `make web-cert` makes a self-signed certificate, and the server prints its fingerprint at startup.
- **Desktop PC:** the Electron app reads `configs/desktop.yaml`. The same values are editable under **Settings → Connection**, which also has a "Test connection" button. Saving keeps the file's comments, reconnects to the engine, and reloads the UI if its address changed.
- **Config files:** only `*.example.yaml` versions are committed. The real files are gitignored because they can hold tokens and keys; `make configs` creates them from the examples. With no config files at all, everything still runs on one PC as before.

**Things to handle, as implemented**
- **Security:**
  - The window can't navigate to any other site, and popups are blocked.
  - Every IPC call is checked to come from the UI the app chose to load.
  - Both the web server and the page set a strict Content-Security-Policy.
  - Plain `http://` to another PC is refused unless you turn on `allow_insecure_http`.
  - A self-signed certificate is trusted only if its fingerprint matches the one you configured.
- **`file://` replaced by `media://`:** the UI no longer reads files directly. Local files are served only if you picked them or they're in the watch folder. Event images are fetched from the engine PC, which only serves its configured folders. Video seeking works.
- **Version mismatch:** the build now writes a `version.json`. The desktop app loads the web server's UI only if that UI was built for the same version of the app's internal message format (IPC).
- **Offline:** if the web server is down, has a bad certificate, or serves a mismatched version, the app uses its bundled UI and shows a notice saying why.
- **Files picked on the desktop:** when the engine is remote, videos and images are uploaded to it in chunks, and re-running the same file reuses the copy already there. If both PCs see the same shared folder, a path mapping (`Z:/videos => /mnt/videos`) is used and nothing is uploaded.

**What I tested**
- **Protocol (13 checks, all passed):** without the encryption key the engine doesn't answer, and a wrong or missing token is rejected. Chunked upload works, including reusing a file already uploaded. Reads outside the allowed folders are blocked.
- **Full run with three containers:** the UI loaded from the web server over HTTPS with the pinned certificate. A video was uploaded and analyzed on the remote engine, and its snapshots came back to the UI.
- **Fallbacks and guards:**
  - The bundled UI is used when the web server is down, has a mismatched version, or has a wrong certificate.
  - Navigation to an outside site was blocked.
  - Fixing a wrong engine port from Settings worked.
- **Regressions:** the existing `make podman-start` setup still works, `make podman-test` passes, and typecheck and builds pass.

**Things you should know**
- **I fixed one problem the test turned up.** With the engine unreachable, the Settings screen took 10 seconds to open, which is exactly when you need it. It now opens immediately and loads the detection section when the engine answers.
- **Something else changed the translations mid-task.** `i18n/dict.ts` was split into `i18n/locales/*.ts` while I was working; that wasn't me. My new strings carried over into all six languages and everything still typechecks.
- **"Open event folder" can't work with a remote engine.** The folder is on the engine PC, so the app now shows its path there instead.
- **Untested:**
  - Starting the engine from the desktop app (`spawn`), because the podman UI image has no Python.
  - Running on Windows.

Setup steps for each PC are in the new "Running on separate PCs" section of the [README](README.md).
