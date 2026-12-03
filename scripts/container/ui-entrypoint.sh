#!/bin/sh
# Start a virtual display, expose it via VNC (:5900) and noVNC (:6080),
# then run the Electron app against an engine already listening on :5555.
#
#   UI_MODE=start (default)  build src/ -> out/, then run the built app
#   UI_MODE=dev              electron-vite dev server: the renderer hot-reloads,
#                            and main/preload changes rebuild + restart Electron
set -e

SCREEN="${SCREEN:-1600x1000x24}"
UI_MODE="${UI_MODE:-start}"
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99

Xvfb :99 -screen 0 "$SCREEN" -nolisten tcp >/tmp/xvfb.log 2>&1 &
i=0; while [ ! -e /tmp/.X11-unix/X99 ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done

x11vnc -display :99 -forever -shared -nopw -quiet -rfbport 5900 >/tmp/x11vnc.log 2>&1 &
websockify --web /usr/share/novnc 6080 localhost:5900 >/tmp/novnc.log 2>&1 &

echo "[ui] noVNC: http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale"
cd /app
BIN=/app/node_modules/.bin
ELECTRON_FLAGS="--disable-gpu --disable-dev-shm-usage"

if [ "$UI_MODE" = dev ]; then
    echo "[ui] mode: dev (hot reload)"
    # shellcheck disable=SC2086
    exec "$BIN/electron-vite" dev --watch --noSandbox -- $ELECTRON_FLAGS "$@"
fi

echo "[ui] mode: start (build + run)"
# Build from the bind-mounted repo, so the UI always runs the current sources
# (package.json "main" points at out/main/index.js).
"$BIN/electron-vite" build
# shellcheck disable=SC2086
exec "$BIN/electron" --no-sandbox $ELECTRON_FLAGS /app "$@"
