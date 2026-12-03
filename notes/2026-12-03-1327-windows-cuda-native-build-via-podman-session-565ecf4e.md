# Windows CUDA native build via Podman

| | |
|---|---|
| Session | `565ecf4e-bf86-44b6-8834-5d7469fb7a1b` |
| When | 2026-12-03 13:27 – 13:30 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 13:27

native build for engine app for windows with CUDA support via podman? mingw32 cross compiler?

## 🤖 Claude · 13:27

Short answer: **you don't need mingw, and the podman path you already have can produce a CUDA Windows engine.** There are a few problems to know about first.

### Why mingw doesn't help
The engine is `engine.py` frozen with PyInstaller ([scripts/build_engine.py](scripts/build_engine.py)). Nothing in it gets compiled. PyInstaller copies Python, the prebuilt wheels and their DLLs into a folder. Torch, OpenCV and the rest are prebuilt MSVC binaries, so a cross-compiler has nothing to build. Also, PyInstaller can't cross-target: it has to run under a Windows Python. That's why [Containerfile.engine-win](Containerfile.engine-win) runs Windows Python under wine.

### Where CUDA comes from
The Windows CUDA torch wheels already contain the CUDA runtime, cuBLAS and cuDNN DLLs, and PyInstaller bundles them. You don't need the CUDA toolkit or nvcc in the container. The target PC only needs an NVIDIA driver new enough for the CUDA version, which is driver 528 or later for CUDA 12.x.

On a machine with no GPU driver, `import torch` still works, and `torch.cuda.is_available()` just returns False. So PyInstaller's analysis step under wine should behave the same way it does for CPU torch.

`TORCH_INDEX` is already passed into the Windows image, so this is the command:

```sh
make dist-engine-win TORCH_INDEX=https://download.pytorch.org/whl/cu126
```

### Problems to fix or watch for
1. **The image isn't rebuilt when `TORCH_INDEX` changes.** `dist-engine-win` only builds the image if `$(ENGINE_WIN_IMAGE)` doesn't exist yet. If you've already built the CPU image, the command above silently reuses it and you get a CPU build. For now, run `make _dist-engine-win-image TORCH_INDEX=…cu126` first. The proper fix is to put the variant in the image tag, for example `…-win-cu126`.
2. **Size.** CUDA torch for Windows is about 2.5 GB of wheels, and the frozen engine comes to roughly 4–5 GB.
   - Your podman VM has 6 GB RAM and a 100 GB disk. That should be enough, but pip and PyInstaller under wine are slow.
   - The `.zip` will be over 4 GB. Python's `shutil` writes zip64, so that works.
   - **If you use `BUNDLE_ENGINE=1` for the NSIS installer, it will probably fail or produce a broken installer, because NSIS has a ~2 GB limit.** For a CUDA build, ship the engine as a separate zip, or use the `zip` target only.
3. **Wine is still experimental.** If PyInstaller trips on a CUDA DLL under wine, the fallback is a native build on a Windows PC (`make dist-engine-win` with `.venv`). Another option is a Windows GitHub Actions runner, which needs no GPU, since building CUDA torch doesn't require one.
4. **Your Mac is Intel (x86_64)**, so the `linux/amd64` image runs without emulation. That's the best case for wine.

I can make the CUDA variant first-class if you want: a `CUDA=cu126` option in [dist.mk](dist.mk), image tags per variant, a `-cuda` suffix on the output name, and a guard that stops `BUNDLE_ENGINE=1` with NSIS on CUDA builds.

---

## 🧑 User · 13:28

make the engine app detect automatically whether CUDA is available on the PC or not and fallback to CPU if itsnt

## 🤖 Claude · 13:29

Next, add the config option and the environment variable override:

Now the engine loader itself. First I'll check what the status reply sends:

The fallback path has a bug: `done("device_probe", …)` does nothing on a stage that's already done, so the UI would keep showing "CUDA". Fixing it:

There's no torch installed on this Mac, so I'll test the decision logic against a fake torch that simulates each case:

The engine now checks at startup whether CUDA actually works on the PC and runs on CPU when it doesn't. I tested the decision logic against a fake torch for each case below and it picks correctly. I couldn't run the real engine because torch isn't installed on this Mac, so it still needs a run on an actual GPU PC and on a CPU-only one. The CPU fallback after a failed GPU model load (the second step below) has only been compile-checked.

**What happens at startup**
1. **Device check** (new file [detection/device.py](detection/device.py)). It falls back to CPU, with a stated reason, when:
   - the engine was built with the CPU-only torch;
   - there's no NVIDIA GPU or driver, or the driver raises an error;
   - the GPU fails a short self-test (a small matrix multiply and convolution). This catches GPUs too old for the bundled CUDA code ("no kernel image") and missing cuBLAS/cuDNN DLLs. Before, `torch.cuda.is_available()` said yes in these cases and the engine crashed later.
2. **Fallback after a failed GPU load** ([engine.py](engine.py), in `load_pipeline`). If the GPU passes the check but loading the real models fails, for example because it runs out of GPU memory, the engine logs a warning, frees GPU memory and rebuilds everything on CPU. The loading progress screen resets those steps and shows "CPU (GPU fallback)".
3. **Override setting.** `compute.device: auto | cuda | cpu` in `engine.yaml`, or the `ENGINE_DEVICE` environment variable. The default is `auto`. `cuda` still falls back to CPU if the GPU can't run, but logs a warning. I documented it in [configs/engine.example.yaml](configs/engine.example.yaml).

The status reply now includes a `device_reason` field, e.g. `"RTX 4070 (sm_89, 12.0 GB, CUDA 12.6)"` or `"no NVIDIA GPU / driver found"`. The same text appears in the engine log as `[AI Engine] device: …`.

**Not covered yet**
- The desktop UI doesn't show `device_reason` yet. I can add it next to the device badge.
- A GPU running out of memory partway through an analysis (not at load time) still fails that job instead of switching to CPU.

This means one CUDA build of the engine (`make dist-engine-win TORCH_INDEX=…/cu126`) can go to every Windows PC and run on whatever hardware each one has.
