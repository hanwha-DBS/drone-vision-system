# Language translation file separation

| | |
|---|---|
| Session | `a7349a58-15de-4c76-a061-4139a7c40200` |
| When | 2026-12-03 12:53 – 12:56 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 12:53

separate the language translation into each dedicated language file for easy observability and maintainability

## 🤖 Claude · 12:53

Node isn't installed on this machine, so I'm switching the generator from Node to Python.

All 324 entries are complete in all 6 languages. Next I'll tidy the ko.ts footer, check that the split loses nothing, and point `index.ts` at the new files.

Now update index.ts to use the per-language files and remove dict.ts.

I split the translations into one file per language. Nothing has been type-checked or run, because Node, `tsc` and Bun aren't installed on this machine. Please run `npm run typecheck` (or the app) somewhere that has Node.

**New files** in [src/renderer/src/i18n/locales/](src/renderer/src/i18n/locales/):
- [ko.ts](src/renderer/src/i18n/locales/ko.ts) is the source language. It defines the message keys and exports the `MessageKey` and `Messages` types.
- [en.ts](src/renderer/src/i18n/locales/en.ts), [ja.ts](src/renderer/src/i18n/locales/ja.ts), [zh-TW.ts](src/renderer/src/i18n/locales/zh-TW.ts), [zh-CN.ts](src/renderer/src/i18n/locales/zh-CN.ts) and [es.ts](src/renderer/src/i18n/locales/es.ts) are each typed as `Messages`. If a translation is missing, or a key isn't in `ko.ts`, the compiler will flag it.
- Each file keeps the original section comments (`// ---------- Dashboard ----------` and so on), so all six files line up line for line.

I generated the files with a script and then checked them against the old `dict.ts`. All 324 keys are present in all 6 languages, in the same order, with identical text.

**Other changes:**
- [index.ts](src/renderer/src/i18n/index.ts) now imports the six locale files into a `MESSAGES` map instead of reading array positions. `t()` behaves as before: it uses the current language, falls back to Korean, and shows the key itself if it's unknown. Its public API (`t`, `bindText`, `setLang` and the rest) is unchanged.
- `dict.ts` is deleted. Nothing else imported it.

**To add a string from now on:** add the key to `ko.ts`, and the compiler will point to each other locale file that still needs a translation. Adding a new language means adding one locale file plus an entry in `LANGS`, `MESSAGES` and `LOCALES` in `index.ts`.

---

## 🧑 User · 12:54

make english as the main language

## 🤖 Claude · 12:55

Last check: whether any renderer code compares against the old Korean placeholder text.

English is now the main language. As before, nothing has been type-checked or run, since Node isn't installed here.

- **Source language:** [en.ts](src/renderer/src/i18n/locales/en.ts) now defines the message keys and the `Messages` type. All 324 strings were already there. The other five files, including [ko.ts](src/renderer/src/i18n/locales/ko.ts), are type-checked against it, so add new strings to `en.ts` first.
- **Default and fallback:** the UI now starts in English, and a missing translation falls back to English instead of Korean. English is also first in the language dropdown. Number and date formatting falls back to `en-US`. These changes are in [index.ts](src/renderer/src/i18n/index.ts).
- **HTML:** I changed `<html lang>` to `en` and replaced all the Korean placeholder text in [index.html](src/renderer/index.html) with the English strings. That text shows briefly before the scripts translate the page; no Korean is left in the file.
- **Main process:** the folder-picker dialog's fallback title in [ipc.ts:208](src/main/ipc.ts#L208) is now "Select a folder to watch".

**Existing installs stay in Korean:** anyone who already picked a language has it saved in `localStorage` and will keep seeing it. That includes anyone who ran the app before, since it saved Korean automatically. Only new installs start in English.

**Engine messages are still Korean:** the Python engine still sends some text in Korean, such as `risk_summary` and stage labels. The UI already translates the known cases by key, as noted in `util.ts` and `engine-status.ts`. Any raw engine message the UI doesn't recognise will still show up in Korean.
