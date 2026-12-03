# I10n and i18n differences

| | |
|---|---|
| Session | `61ae8490-8de8-4ae3-8e4b-5c9fa1d4e9b6` |
| When | 2026-12-03 11:21 – 11:21 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 11:21

whats the differences between i10n and i18n?

## 🤖 Claude · 11:21

You probably mean **l10n**, with a lowercase L. "i10n" isn't a standard term, though it gets misread that way often. Both names are numeronyms: the first letter, the number of letters skipped, then the last letter.

| | **i18n**: internationalization | **l10n**: localization |
|---|---|---|
| **What it is** | Engineering the app so it *can* support many languages and regions | Adapting the app for *one specific* language or region |
| **Who does it** | Developers, once | Translators and content people, once per locale |
| **When** | Up front, as architecture | Ongoing, as you add markets |
| **Examples** | Pulling strings out of the code into keys like `t('menu.start')`, a language switcher, Unicode/UTF-8, locale-aware date and number formatting (`Intl.DateTimeFormat`), RTL layout support, room for longer text | Writing the `ko.json` / `en.json` translations, culturally suitable images and colors, local units (m vs ft), date order, currency, legal text |

**In short:** i18n builds the plug, and l10n is each adapter you plug in. You do i18n once so that adding a new l10n later means adding data, not changing code.

In your repo, the new [i18n.js](i18n.js) and the language-switch UI in [index.html](index.html) are the i18n work. The string tables for each language (for example Korean and English) are the l10n work.

Two related terms you might run into:
- **g11n** (globalization): the umbrella term for i18n plus l10n together.
- **L10n** with a capital L is sometimes used so it isn't confused with I/1.
