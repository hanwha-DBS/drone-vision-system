"""
Network-facing side of the engine service (configs/engine.yaml).

engine.py owns detection and the request loop; this module owns what changes
when the engine runs on its own PC, reached over the network by desktop apps:

  - service config: bind address/port, auth token, CurveZMQ key, storage
  - auth:     every request must carry the shared token (when one is set)
  - CurveZMQ: optional encryption of the ZeroMQ link
  - uploads:  desktops send video/image files they picked locally in chunks
  - read_file: desktops fetch event images the engine wrote, limited to the
               configured folders

Environment overrides (used by the desktop app when it spawns a local engine,
and by containers): ENGINE_CONFIG, ENGINE_BIND, ENGINE_PORT, ENGINE_AUTH_TOKEN,
ENGINE_CURVE_SECRET_KEY ("off" disables encryption).
"""
from __future__ import annotations

import copy
import hmac
import os
import re
import shutil
import sys
import threading
import time
import uuid
from typing import Dict, List, Optional, Tuple

import yaml
import zmq

# Folder that relative paths (configs/, results/, model weights) resolve
# against: the repo in development, the folder holding the executable when
# packaged with PyInstaller (make dist-engine-*), never PyInstaller's
# read-only bundle dir.
FROZEN = bool(getattr(sys, "frozen", False))
ENGINE_DIR = os.path.dirname(os.path.abspath(sys.executable if FROZEN else __file__))

DEFAULT_SERVICE_CONFIG: Dict = {
    "server": {
        "bind": "127.0.0.1",
        "port": 5555,
        "auth_token": "",
        "curve_secret_key": "",
    },
    "storage": {
        "upload_dir": "results/uploads",
        "upload_ttl_hours": 24,
        "upload_max_gb": 20,
        "max_file_gb": 16,
        "readable_dirs": ["results"],
    },
    "compute": {
        # auto = CUDA when this PC passes a GPU self-test, else CPU; cuda / cpu force it.
        "device": "auto",
    },
}

READ_CHUNK_MAX = 8 * 1024 * 1024
_KEY_RE = re.compile(r"^[0-9a-f]{16,64}$")


def _merge(base: Dict, override: Dict) -> Dict:
    out = dict(base)
    for key, value in (override or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _merge(out[key], value)
        elif value is not None:
            out[key] = value
    return out


def _from_engine_dir(path: str) -> str:
    return path if os.path.isabs(path) else os.path.join(ENGINE_DIR, path)


def load_service_config() -> Dict:
    path = _from_engine_dir(os.environ.get("ENGINE_CONFIG", "configs/engine.yaml"))
    cfg = copy.deepcopy(DEFAULT_SERVICE_CONFIG)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as handle:
            loaded = yaml.safe_load(handle) or {}
        if not isinstance(loaded, dict):
            raise ValueError(f"{path}: top level must be a mapping")
        cfg = _merge(cfg, loaded)
        print(f"[AI Engine] service config: {path}", flush=True)

    server = cfg["server"]
    env = os.environ
    if env.get("ENGINE_BIND"):
        server["bind"] = env["ENGINE_BIND"]
    if env.get("ENGINE_PORT"):
        server["port"] = int(env["ENGINE_PORT"])
    # Present-but-empty is meaningful: a desktop spawning a local engine with
    # no token wants auth off, whatever engine.yaml says.
    if "ENGINE_AUTH_TOKEN" in env:
        server["auth_token"] = env["ENGINE_AUTH_TOKEN"]
    if "ENGINE_CURVE_SECRET_KEY" in env:
        value = env["ENGINE_CURVE_SECRET_KEY"].strip()
        server["curve_secret_key"] = "" if value.lower() == "off" else value
    if env.get("ENGINE_DEVICE"):
        cfg["compute"]["device"] = env["ENGINE_DEVICE"]
    cfg["compute"]["device"] = str(cfg["compute"].get("device") or "auto").strip().lower()
    server["auth_token"] = str(server.get("auth_token") or "")
    server["curve_secret_key"] = str(server.get("curve_secret_key") or "").strip()
    return cfg


def generate_curve_keys() -> None:
    """`python engine.py --gen-keys`: print a fresh CurveZMQ keypair."""
    public, secret = zmq.curve_keypair()
    print("# configs/engine.yaml (engine PC) — keep the secret key private")
    print("server:")
    print(f'  curve_secret_key: "{secret.decode()}"')
    print()
    print("# configs/desktop.yaml (each desktop PC), or Settings → Connection")
    print("engine:")
    print(f'  server_public_key: "{public.decode()}"')


def secure_socket(socket: "zmq.Socket", server_cfg: Dict) -> Optional[str]:
    """Turn on CurveZMQ before bind() when a secret key is set; returns the public key."""
    secret = server_cfg.get("curve_secret_key") or ""
    if not secret:
        return None
    if not zmq.has("curve"):
        raise RuntimeError("curve_secret_key is set but this libzmq has no CURVE support")
    if len(secret) != 40:
        raise ValueError("curve_secret_key must be a 40-character Z85 string (python engine.py --gen-keys)")
    socket.curve_server = True
    socket.curve_secretkey = secret.encode()
    return zmq.curve_public(secret.encode()).decode()


def is_authorized(data: Dict, server_cfg: Dict) -> bool:
    token = server_cfg.get("auth_token") or ""
    if not token:
        return True
    supplied = data.get("auth")
    return isinstance(supplied, str) and hmac.compare_digest(supplied.encode(), token.encode())


def warn_if_exposed(server_cfg: Dict) -> None:
    bind = str(server_cfg.get("bind", ""))
    local = bind in ("127.0.0.1", "localhost", "::1") or bind.startswith("127.")
    if not local and not server_cfg.get("auth_token"):
        print(
            "[AI Engine] WARNING: listening on a network interface without auth_token — "
            "anyone who can reach this port can control the engine. Set server.auth_token "
            "in configs/engine.yaml.",
            flush=True,
        )
    if not local and not server_cfg.get("curve_secret_key"):
        print(
            "[AI Engine] note: traffic is unencrypted. For untrusted networks set "
            "server.curve_secret_key (python engine.py --gen-keys).",
            flush=True,
        )


# --------------------------------------------------------------- storage ---
class FileService:
    """Chunked uploads from desktops, and bounded reads of engine output."""

    def __init__(self, storage_cfg: Dict, extra_readable: List[str]):
        self.upload_dir = os.path.realpath(_from_engine_dir(storage_cfg["upload_dir"]))
        self.ttl_seconds = float(storage_cfg.get("upload_ttl_hours", 24)) * 3600
        self.max_total = float(storage_cfg.get("upload_max_gb", 20)) * 1024 ** 3
        self.max_file = float(storage_cfg.get("max_file_gb", 16)) * 1024 ** 3
        roots = [_from_engine_dir(p) for p in storage_cfg.get("readable_dirs", [])] + extra_readable
        self.readable_roots = sorted({os.path.realpath(r) for r in roots})
        self._uploads: Dict[str, Dict] = {}
        self._lock = threading.Lock()
        os.makedirs(self.upload_dir, exist_ok=True)

    # ---- uploads ----
    @staticmethod
    def _safe_name(name: object) -> str:
        base = os.path.basename(str(name or "")).strip()
        base = re.sub(r"[^\w.\- ]", "_", base)[:120].lstrip(".")
        return base or "upload"

    def upload_begin(self, data: Dict) -> Dict:
        key = str(data.get("key", ""))
        if not _KEY_RE.match(key):
            return {"status": "error", "msg": "invalid upload key"}
        try:
            size = int(data.get("size", 0))
        except (TypeError, ValueError):
            size = 0
        if size <= 0:
            return {"status": "error", "msg": "invalid size"}
        if size > self.max_file:
            return {"status": "error", "msg": f"file too large ({size} bytes; storage.max_file_gb)"}

        folder = os.path.join(self.upload_dir, key)
        final = os.path.join(folder, self._safe_name(data.get("name")))
        if os.path.isfile(final) and os.path.getsize(final) == size:
            os.utime(folder)  # keep it from expiring while in use
            return {"status": "ok", "complete": True, "path": final}

        os.makedirs(folder, exist_ok=True)
        part = final + ".part"
        with open(part, "wb"):
            pass
        upload_id = uuid.uuid4().hex
        with self._lock:
            now = time.time()
            for uid in [u for u, v in self._uploads.items() if now - v["touched"] > 3600]:
                self._uploads.pop(uid, None)  # abandoned
            self._uploads[upload_id] = {
                "final": final, "part": part, "size": size, "received": 0, "touched": now,
            }
        return {"status": "ok", "complete": False, "upload_id": upload_id}

    def upload_chunk(self, data: Dict, blobs: List[bytes]) -> Dict:
        with self._lock:
            upload = self._uploads.get(str(data.get("upload_id", "")))
        if not upload:
            return {"status": "error", "msg": "unknown upload_id"}
        if not blobs:
            return {"status": "error", "msg": "chunk data missing"}
        chunk = blobs[0]
        if int(data.get("offset", -1)) != upload["received"]:
            return {"status": "error", "msg": f"expected offset {upload['received']}"}
        if upload["received"] + len(chunk) > upload["size"]:
            return {"status": "error", "msg": "more data than announced"}
        with open(upload["part"], "r+b") as handle:
            handle.seek(upload["received"])
            handle.write(chunk)
        upload["received"] += len(chunk)
        upload["touched"] = time.time()
        return {"status": "ok", "received": upload["received"]}

    def upload_end(self, data: Dict, active_paths: List[str]) -> Dict:
        with self._lock:
            upload = self._uploads.pop(str(data.get("upload_id", "")), None)
        if not upload:
            return {"status": "error", "msg": "unknown upload_id"}
        if upload["received"] != upload["size"]:
            return {"status": "error", "msg": f"incomplete: {upload['received']}/{upload['size']} bytes"}
        os.replace(upload["part"], upload["final"])
        self.prune(active_paths + [upload["final"]])
        return {"status": "ok", "path": upload["final"]}

    def prune(self, keep_paths: List[str]) -> None:
        """Drop uploads past their TTL, then oldest-first until under the size cap."""
        keep = {os.path.realpath(os.path.dirname(p)) for p in keep_paths if p}
        with self._lock:
            keep |= {os.path.dirname(u["final"]) for u in self._uploads.values()}
        entries: List[Tuple[float, int, str]] = []
        for name in os.listdir(self.upload_dir):
            folder = os.path.join(self.upload_dir, name)
            if not os.path.isdir(folder):
                continue
            size = sum(
                os.path.getsize(os.path.join(folder, f))
                for f in os.listdir(folder)
                if os.path.isfile(os.path.join(folder, f))
            )
            entries.append((os.path.getmtime(folder), size, folder))
        now = time.time()
        total = sum(e[1] for e in entries)
        for mtime, size, folder in sorted(entries):
            if os.path.realpath(folder) in keep:
                continue
            if now - mtime > self.ttl_seconds or total > self.max_total:
                shutil.rmtree(folder, ignore_errors=True)
                total -= size
                print(f"[AI Engine] pruned upload {folder}", flush=True)

    # ---- reads ----
    def read_file(self, data: Dict) -> Tuple[Dict, Optional[bytes]]:
        raw = data.get("path")
        if not isinstance(raw, str) or not raw:
            return {"status": "error", "msg": "path required"}, None
        real = os.path.realpath(raw)
        allowed = any(
            os.path.commonpath([real, root]) == root
            for root in self.readable_roots
            if os.path.splitdrive(real)[0].lower() == os.path.splitdrive(root)[0].lower()
        )
        if not allowed:
            return {"status": "error", "msg": "not allowed: outside storage.readable_dirs"}, None
        if not os.path.isfile(real):
            return {"status": "error", "msg": "not found"}, None
        size = os.path.getsize(real)
        try:
            offset = max(0, int(data.get("offset", 0)))
            length = int(data.get("length", READ_CHUNK_MAX))
        except (TypeError, ValueError):
            return {"status": "error", "msg": "bad offset/length"}, None
        length = max(0, min(length, READ_CHUNK_MAX))
        with open(real, "rb") as handle:
            handle.seek(offset)
            chunk = handle.read(length)
        return {"status": "ok", "size": size}, chunk
