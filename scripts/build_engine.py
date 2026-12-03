"""
Package the AI engine (engine.py) as a standalone folder with PyInstaller.

PyInstaller does not cross-compile: run this with a Python *for the target
OS/arch* — natively, or inside the podman images (Containerfile.engine-linux,
Containerfile.engine-win under wine). `make dist-engine-<os>` picks the right one.

Output (OS = linux | win | mac):
    dist/engine/drone-engine-<version>-<OS>-x64/
        drone-engine[.exe]          executable (run from anywhere)
        _internal/                  Python runtime + libraries
        configs/runtime_detector.json, configs/engine.example.yaml
        *.pt                        weights named in runtime_detector.json (--weights)
    dist/engine/drone-engine-<version>-<OS>-x64.{zip|tar.gz}

    python scripts/build_engine.py --os linux [--no-weights] [--no-archive]
"""
from __future__ import annotations

import argparse
import json
import platform
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = "drone-engine"


def target_os() -> str:
    return {"win32": "win", "darwin": "mac"}.get(sys.platform, "linux")


def referenced_weights() -> list[Path]:
    """Local .pt files named anywhere in configs/runtime_detector.json."""
    found: set[str] = set()

    def walk(node) -> None:
        if isinstance(node, dict):
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)
        elif isinstance(node, str) and node.lower().endswith(".pt"):
            found.add(node)

    walk(json.loads((ROOT / "configs" / "runtime_detector.json").read_text(encoding="utf-8")))
    # engine.py's built-in defaults, in case runtime_detector.json omits them
    found.update({"yolov8l.pt", "yolov8m.pt", "rtdetr-l.pt"})
    return sorted(ROOT / p for p in found if not Path(p).is_absolute() and (ROOT / p).is_file())


def run_pyinstaller(work: Path) -> Path:
    import PyInstaller.__main__  # noqa: PLC0415 — only needed here

    args = [
        str(ROOT / "engine.py"),
        "--noconfirm", "--clean", "--onedir", "--console",
        "--name", NAME,
        "--distpath", str(work / "dist"),
        "--workpath", str(work / "build"),
        "--specpath", str(work),
        "--paths", str(ROOT),
        # detection/ is imported lazily inside load_pipeline(); list it explicitly.
        "--collect-submodules", "detection",
        # ultralytics loads its cfg/*.yaml at run time and checks package metadata.
        "--collect-all", "ultralytics",
        "--collect-data", "supervision",
        "--copy-metadata", "torch",
        "--copy-metadata", "ultralytics",
        # transformers resolves model classes lazily by name (SigLIP2 verifier,
        # HF detectors); collect them all so any hub id configured later works.
        "--collect-submodules", "transformers",
        "--exclude-module", "tkinter",
    ]
    icon = ROOT / "Resources" / "hanwha.ico"
    if icon.is_file() and target_os() == "win":
        args += ["--icon", str(icon)]
    PyInstaller.__main__.run(args)
    return work / "dist" / NAME


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--os", default=target_os(), choices=["linux", "win", "mac"],
                    help="label for the output name (default: this OS)")
    ap.add_argument("--arch", default="x64")
    ap.add_argument("--out", default=str(ROOT / "dist" / "engine"))
    ap.add_argument("--work", default=str(ROOT / "build" / "pyinstaller"))
    ap.add_argument("--no-weights", action="store_true", help="don't copy *.pt weights next to the executable")
    ap.add_argument("--no-archive", action="store_true", help="skip the .zip / .tar.gz")
    opts = ap.parse_args()

    if opts.os != target_os():
        sys.exit(f"build_engine: --os {opts.os} but this Python runs on {target_os()} "
                 "(PyInstaller can't cross-compile; use make dist-engine-<os>)")
    machine = platform.machine().lower()
    if opts.arch == "x64" and machine not in ("x86_64", "amd64"):
        sys.exit(f"build_engine: --arch x64 but this Python is {machine} "
                 "(use an x86_64 Python, e.g. podman --platform linux/amd64 or arch -x86_64 on macOS)")

    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    label = f"{NAME}-{version}-{opts.os}-{opts.arch}"
    out = Path(opts.out)
    dest = out / label

    built = run_pyinstaller(Path(opts.work) / opts.os)

    print(f"[build_engine] assembling {dest}")
    if dest.exists():
        shutil.rmtree(dest)
    out.mkdir(parents=True, exist_ok=True)
    shutil.copytree(built, dest, symlinks=True)
    (dest / "configs").mkdir(exist_ok=True)
    for name in ("runtime_detector.json", "engine.example.yaml"):
        shutil.copy2(ROOT / "configs" / name, dest / "configs" / name)
    if not opts.no_weights:
        for weight in referenced_weights():
            print(f"[build_engine]   + {weight.name}")
            shutil.copy2(weight, dest / weight.name)

    if not opts.no_archive:
        fmt = "zip" if opts.os == "win" else "gztar"
        archive = shutil.make_archive(str(out / label), fmt, root_dir=out, base_dir=label)
        print(f"[build_engine] archive {archive}")
    print(f"[build_engine] done: {dest}")


if __name__ == "__main__":
    main()
