"""
Pick the torch device for the engine: CUDA when this PC can really run it,
otherwise CPU.

`torch.cuda.is_available()` alone is not enough for a packaged CUDA build:
it is True on a GPU whose architecture the bundled kernels don't cover (the
first conv then dies with "no kernel image is available"), and it says
nothing about cuDNN/cuBLAS DLLs loading. So a positive answer is confirmed
by running a tiny matmul + conv on the GPU before we commit to it.

Preference (engine.yaml `compute.device` / ENGINE_DEVICE):
    auto  CUDA if the probe passes, else CPU          (default)
    cuda  same probe, but warn loudly when it falls back
    cpu   never touch CUDA
"""
from __future__ import annotations

from typing import Tuple

# (device, reason, fallback). fallback is True when a GPU was asked for or is
# present but could not be used: the UI warns about that, while "no GPU on
# this PC" under `auto` is the normal CPU case and is not flagged.
DeviceChoice = Tuple[str, str, bool]

DEVICE_CHOICES = ("auto", "cuda", "cpu")


def _cuda_smoke_test(torch) -> None:
    """Raise if basic CUDA / cuBLAS / cuDNN work fails on device 0."""
    dev = torch.device("cuda", 0)
    a = torch.randn(64, 64, device=dev)
    (a @ a).sum().item()                                   # cuBLAS
    x = torch.randn(1, 3, 32, 32, device=dev)
    w = torch.randn(8, 3, 3, 3, device=dev)
    torch.nn.functional.conv2d(x, w, padding=1).sum().item()  # cuDNN
    torch.cuda.synchronize(dev)
    del a, x, w
    torch.cuda.empty_cache()


def select_device(torch, preference: str = "auto") -> DeviceChoice:
    """Return (device, reason, fallback): device is "cuda" or "cpu"; reason is
    a short human-readable explanation for logs and the UI; fallback says the
    CPU was chosen although a GPU was requested or detected."""
    preference = (preference or "auto").strip().lower()
    if preference not in DEVICE_CHOICES:
        return "cpu", f"unknown device setting '{preference}', using CPU", True
    if preference == "cpu":
        return "cpu", "CPU forced by config", False
    forced = preference == "cuda"

    if not getattr(torch.version, "cuda", None):
        return "cpu", "this engine build has no CUDA support", forced
    try:
        available = torch.cuda.is_available()
    except Exception as exc:  # broken driver install can raise here
        return "cpu", f"CUDA driver error: {exc}", True
    if not available:
        return "cpu", "no NVIDIA GPU / driver found", forced

    try:
        name = torch.cuda.get_device_name(0)
        major, minor = torch.cuda.get_device_capability(0)
    except Exception as exc:
        return "cpu", f"CUDA device query failed: {exc}", True

    try:
        _cuda_smoke_test(torch)
    except Exception as exc:
        first_line = str(exc).strip().splitlines()[0] if str(exc).strip() else type(exc).__name__
        return "cpu", f"{name} (sm_{major}{minor}) failed CUDA self-test: {first_line}", True

    try:
        total_gb = torch.cuda.get_device_properties(0).total_memory / 1024 ** 3
        mem = f", {total_gb:.1f} GB"
    except Exception:
        mem = ""
    return "cuda", f"{name} (sm_{major}{minor}{mem}, CUDA {torch.version.cuda})", False
