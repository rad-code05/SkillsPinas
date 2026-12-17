## Changelog
- docs: translation review sheet (`docs/translations/review-sheet.md`): every text of the screens shown on 29 January in English, Tagalog and Bisaya side by side, by screen in demo order, built by `npm run translations:sheet`; a unit test fails while it is out of date. The user's review copy with a corrections column is a private claude.ai doc.
- chore: a compiled Python cache file is no longer tracked; Python caches are git-ignored and `npm run session:check` warns about tracked cache files.

## Decisions
- 2026-12-17: The sheet is generated from `messages/*.json` and committed; the user reviews and comments in a claude.ai doc made from it, and Claude carries the agreed corrections back into the message files. Reason: the message files stay the one source, the doc gives tables with a corrections column and comments, and the committed sheet shows in each PR's diff which texts changed.
- 2026-12-17: Each message group must be placed on a screen (`SECTIONS` in `scripts/translations/review-sheet-lib.mts`, matched by the longest key prefix); a new group fails the build until its screen is added in demo order. Reason: later slices append their screens without anyone having to remember to.
- 2026-12-17: Rows holding a non-breaking hyphen (U+2011) are marked in the sheet; replacing them is planned for slice 2.2.0 (`docs/follow-ups.md`). Reason: the gotcha says our font subsets lack it, but 8 to 11 per language were still in the messages.
