# Multilanguage UI switch

| | |
|---|---|
| Session | `ac69e840-919f-46d4-9ee1-9c0244e60dc0` |
| When | 2026-12-03 11:07 – 11:14 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 11:07

add multilanguage UI switch

## 🤖 Claude · 11:07

I'll start by looking at how the UI is structured.

An Electron app with a single 4,357-line `index.html`, mostly Korean. I'll look at where the Korean text lives (markup vs JS).

Static markup is ~150 lines; now the JS-side strings.

Next I'll get the full JS lines (untruncated) and the helpers they rely on.

Next, a check on whether the Python engine sends Korean text that the UI displays as-is.

The engine sends `risk_summary` and stage labels in Korean. Both have stable keys (`risk_level`, stage `key`), so the UI can translate them on its side. Here's the engine-prep renderer:

The engine already sends stage keys, so `engine.py` doesn't need to change. Next I'll read the JS sections that set text dynamically.

I'll first confirm a few call sites before writing the transform.

Next, a script that makes exact, count-checked replacements in `index.html`, starting with the static markup:

Markup is done. Next I'll find the settings-button styles so the language picker matches them.
