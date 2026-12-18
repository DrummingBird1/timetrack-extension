# Store listing text

One plain-text file per language, ready to copy into the Chrome Web Store dashboard:
**Store listing → pick the language in the dropdown → Description**. Open the file, select
all, copy, paste.

| File | Language | Source |
|------|----------|--------|
| `description-en.txt` | English (the default language) | generated from `../STORE_LISTING.md` |
| `description-he.txt` | Hebrew | edited by hand |
| `description-ar.txt` | Arabic | edited by hand |
| `description-ru.txt` | Russian | edited by hand |
| `description-es.txt` | Spanish | edited by hand |
| `description-fr.txt` | French | edited by hand |
| `firefox/description-<lang>.txt` | the same six, for Firefox (AMO) | edited by hand |

Only the long description is pasted by hand. The title and the short summary come from the
package itself (`extension/_locales/<lang>/messages.json`), and the screenshots are in
`../screenshots/` (`he/` for Hebrew, `en/` for the others).

English is the primary text: it is written in the "Detailed description" section of `../STORE_LISTING.md`,
and `node dist/tools/listing-text.mjs` turns it into `description-en.txt`. The other five files follow the
same structure: one opening line, sections titled with an emoji and made of `•` bullets, then Privacy,
"New in <version>" and the Links block. Edge Add-ons takes the same files as Chrome. Firefox has its own set in
`firefox/`, because some features differ there. `dist/tests/docs.test.js` checks, for both sets, that every
`_locales` language has a file, that the structure matches English, that every link is there and that there is
no Markdown, and that `description-en.txt` is not stale. The store form fields (website, support, privacy) are
listed in `../STORE_LISTING.md`.
