#!/bin/sh
# Start a virtual display, expose it via VNC (:5900) and noVNC (:6080),
# then run the Electron app against an engine already listening on :5555.
set -e

SCREEN="${SCREEN:-1600x1000x24}"
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99

Xvfb :99 -screen 0 "$SCREEN" -nolisten tcp >/tmp/xvfb.log 2>&1 &
i=0; while [ ! -e /tmp/.X11-unix/X99 ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done

x11vnc -display :99 -forever -shared -nopw -quiet -rfbport 5900 >/tmp/x11vnc.log 2>&1 &
websockify --web /usr/share/novnc 6080 localhost:5900 >/tmp/novnc.log 2>&1 &

echo "[ui] noVNC: http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale"
exec /app/node_modules/.bin/electron --no-sandbox --disable-gpu --disable-dev-shm-usage /app "$@"
