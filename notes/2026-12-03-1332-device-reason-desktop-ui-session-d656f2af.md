# Device_reason desktop UI

| | |
|---|---|
| Session | `d656f2af-d4f7-4f77-8836-0af7eab849e2` |
| When | 2026-12-03 13:32 – 13:33 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 13:32

/handoff Windows CUDA native.
implement the device_reason on desktop UI
GPU run out memory fallback to CPU

## 🤖 Claude · 13:32

`/handoff` isn't installed in this session, so I'll treat this as a plain request: write a handoff note for the Windows CUDA native work, covering the two next tasks. First I'll check where things stand.

The GPU fallback already covers build/warmup. Next I'll check how the desktop UI uses `device` today and whether runtime OOM is handled anywhere.

I have enough context. I'll write the handoff note in [notes/](notes/), next to the other session notes.

`/handoff` isn't installed in this session, so I wrote the handoff note by hand: [notes/2026-12-03-1332-windows-cuda-native-handoff.md](notes/2026-12-03-1332-windows-cuda-native-handoff.md). Nothing was implemented, run or committed.

**What's already done (uncommitted on `devel`):**
- **Device choice:** [detection/device.py](detection/device.py) only picks CUDA after a quick GPU self-test passes, and returns a short reason for its choice.
- **Setting:** `compute.device` / `ENGINE_DEVICE` lets you set `auto`, `cuda` or `cpu`.
- **Fallback while loading:** if the models run out of GPU memory while loading or warming up, [engine.py](engine.py) rebuilds them on CPU.
- **Status reply:** the engine already sends `device_reason`.

**Still to do, covered in the note:**
1. **Show `device_reason` in the desktop UI.** It needs the type in [ipc.ts](src/shared/ipc.ts), the device badge tooltip and a fallback warning in [engine-status.ts](src/renderer/src/engine-status.ts), the settings screen in [settings.ts](src/renderer/src/settings.ts), and new text in all 6 languages. I suggest the engine also send a `device_fallback` yes/no flag so the UI doesn't have to match the reason's text.
2. **Fall back to CPU when the GPU runs out of memory during analysis.** This isn't handled yet. The note says where to catch the error (the video loop and single-image analysis both call `pipeline.run`). It suggests clearing GPU memory and retrying first, then rebuilding on CPU under a lock. It also flags a bug: if analysis fails, `analysis_in_flight` stays True.

None of this has been tested on a real Windows machine with an NVIDIA GPU yet. Also, `package-lock.json` has about 6,000 lines of changes unrelated to this work; check whether they belong in the same commit.
