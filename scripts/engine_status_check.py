"""Start engine.py, wait for READY, and verify it answers ZMQ requests.

Used by `make podman-test-engine` but works on a host venv too:
    python scripts/engine_status_check.py [--timeout 60]
Exits non-zero if the engine fails to start or respond.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

import zmq

ROOT = Path(__file__).resolve().parent.parent
ENDPOINT = "tcp://127.0.0.1:5555"


def request(sock: zmq.Socket, payload: dict) -> dict:
    sock.send_string(json.dumps(payload))
    return json.loads(sock.recv_string())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--timeout", type=float, default=60.0, help="seconds to wait for READY")
    args = parser.parse_args()

    proc = subprocess.Popen(
        [sys.executable, "engine.py"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    ctx = zmq.Context()
    sock = None
    try:
        deadline = time.time() + args.timeout
        while True:
            line = proc.stdout.readline()
            if line:
                print("[engine]", line.rstrip())
            if "READY" in line:
                break
            if proc.poll() is not None:
                print(f"FAIL: engine exited with code {proc.returncode} before READY")
                return 1
            if time.time() > deadline:
                print("FAIL: timed out waiting for READY")
                return 1

        sock = ctx.socket(zmq.REQ)
        sock.setsockopt(zmq.RCVTIMEO, 10_000)
        sock.setsockopt(zmq.LINGER, 0)
        sock.connect(ENDPOINT)

        pong = request(sock, {"type": "ping"})
        assert pong.get("status") == "pong", f"unexpected ping reply: {pong}"
        print("OK ping:", pong)

        status = request(sock, {"type": "status"})
        assert status.get("status") == "ok", f"unexpected status reply: {status}"
        print("OK status:", {k: status.get(k) for k in ("device", "model_loaded", "profile_name")})
        return 0
    except (zmq.Again, AssertionError) as exc:
        print("FAIL:", exc or "no reply from engine")
        return 1
    finally:
        if sock is not None:
            sock.close(0)
        ctx.term()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
