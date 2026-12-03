# Multilanguage UI switch

| | |
|---|---|
| Session | `ac69e840-919f-46d4-9ee1-9c0244e60dc0` |
| When | 2026-12-03 11:07 – 11:25 KST |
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

No response requested.

---

## 🧑 User · 11:19

continue

## 🤖 Claude · 11:19

Continuing with the CSS for the picker and then the JS string replacements.

All 94 JS replacements applied. Remaining steps:
- Initialize the mission state and "Last detected" label.
- Make `main.js` accept the translated dialog title.
- Sweep for any leftover Korean.

Only code comments still contain Korean. Next I'll syntax-check both scripts and confirm every key used in the code exists in the dictionary.

No keys are missing and every entry has six translations. `node` isn't on the PATH, so I'll look for another JS runtime.

Neither node nor Electron is installed on this machine; the app likely runs in the container. macOS's built-in JavaScriptCore (via `osascript`) can still parse the code.

Both scripts parse cleanly, and `t()` returns the right Korean, Japanese and fallback output.

The UI now has a language picker in the top bar, to the left of Settings. It offers 한국어, English, 日本語, 繁體中文 (Taiwan), 简体中文 and Español. Switching takes effect immediately without a restart, and the choice is saved in `localStorage` for the next launch.

I couldn't open the app to check it visually: neither node nor Electron is installed on this Mac. Both JS files parse cleanly in macOS's JavaScript engine. A quick test of the translation function returned correct Korean and Japanese output, and an unknown key fell back as designed. A check found no keys missing from the dictionary and all six translations present for each of the 272 entries. Please run it in the container and look at how the longer English and Spanish labels fit in the narrow controls.

**How it works**
- **New [i18n.js](i18n.js):** all the translations live here, one line per string with its six versions. Korean is the fallback if a translation is missing.
- **Static text** in [index.html](index.html) is tagged with the string's key, and the JS writes its messages through the same lookup instead of hardcoded Korean.
- **On a language switch,** visible text re-renders in the new language. This covers the status line, mission state, progress text, view titles, tooltips, the snapshot gauge, the event cards and the coordinate table. Text that has since been replaced by something else, such as a file name or a raw engine error, is left alone.
- **Engine text:** `engine.py` sends some messages in Korean. Where the UI can map them to a translation, it translates them itself: the risk summary (by risk level) and the engine-loading stage names (by stage). I didn't change `engine.py`.
- **[main.js](main.js):** the watch-folder dialog now gets its title in the selected language from the UI.

**Still in Korean:** a few messages come straight from the engine with no fixed key. Examples are "이미지를 읽을 수 없습니다" and the "… MB 다운로드" download progress text. Translating them would mean changing `engine.py` to send codes instead of text. Product names and short status words already in English (CLEAR, RAW, fps, Engine · Ready) are unchanged in every language.

**Translation review:** I wrote all the translations myself. A native speaker should check the Japanese, Chinese and Spanish before release, especially the technical terms.

I haven't committed anything. Something else has already staged `README.md`, two files in `notes/`, `i18n.js` and part of `index.html`, so check what's staged before you commit.

---

## 🧑 User · 11:22

implement l10n too

## 🤖 Claude · 11:22

Localization here means formatting numbers, dates, times and durations for the selected locale, on top of the translated text. I'll look at the existing formatting helpers.

Engine timestamps are ISO strings in local time; the snapshot card currently shows them raw, like `2026-12-03T10:24:33`. I'll check two helpers before wiring in locale-aware formatting.

Next I'll check how `formatNumber` results are used before switching it to the locale formatter.

All `formatNumber` calls are for display. Here's the l10n transform:

Two of the patterns have different indentation at the init block. I'll add separate entries for those and rerun:

Now the remaining replacements, saved to a file this time:

Next, a syntax check and a test of the formatters in every locale:

Numbers, percentages, dates, times and durations now display in the selected language's local format, and they re-format immediately when the language changes. I tested the new formatters in all six languages using the JavaScript engine built into macOS, and both files parse cleanly. I still haven't been able to run the app itself, so it needs a visual check in the container.

| | 한국어 | English | 日本語 | 繁體中文 / 简体中文 | Español |
|---|---|---|---|---|---|
| Number | 12,345.7 | 12,345.7 | 12,345.7 | 12,345.7 | 12.345,7 |
| Percent | 42.5% | 42.5% | 42.5% | 42.5% | 42,5 % |
| Snapshot time | 2026. 12. 03. 14:24:33 | 12/03/2026, 14:24:33 | 2026/12/03 14:24:33 | 2026/12/03 14:24:33 | 03/12/2026, 14:24:33 |
| Duration | 3.5초 | 3.5s | 3.5秒 | 3.5 秒 | 3,5 s |

**Where it applies:**
- KPI counters, frame and queue counts, FPS, and the snapshot gauge and its tooltips.
- Progress and engine-loading percentages, and detection confidence.
- Settings slider values, the analysis interval, the video time overlay and engine stage timings.
- The header clock, event-card times and the snapshot capture time. The capture time used to show the raw engine value (`2026-12-03T14:24:33`); it now shows a proper local date and time.

**Choices I made:**
- **24-hour clock everywhere:** a code comment records an operator request to keep hh:mm:ss, so English doesn't switch to AM/PM.
- **Spanish grouping:** Spanish doesn't put a separator in 4-digit numbers ("1234" but "12.345"). That's the standard Spanish convention, not a bug.
- **Coordinates are not localized:** latitude, longitude and altitude keep a `.` decimal in every language, so they can still be pasted into map tools. The telemetry inputs are browser number fields, so their decimal separator follows the browser, not this switch.
- **Fixed locale per language:** each language maps to one regional format (Korean → ko-KR, English → en-US, Spanish → es-ES, and so on), not the operating system's setting.

The formatting code is in [i18n.js](i18n.js), next to the translations. In [index.html](index.html), the existing `formatNumber` now uses the locale formatter. It is display-only now, so don't use its result in calculations.

Nothing is committed yet.
