# Pending changes

Each PR adds **one file here**, named after its branch with `/` turned into `-` (e.g. `feat-1.6.1-barangay-filters.md`). Nothing else in the PR touches `CHANGELOG.md` or `docs/decisions.md`. Reason: when every PR adds a line at the top of those files, any two open PRs conflict and one of them has to be rebased (it happened four times on 2026-12-16).

```md
## Changelog
- feat: one line saying what the PR changes for its users, in the style of CHANGELOG.md.

## Decisions
- 2026-12-17: The decision (who decided). Reason: why.
```

- `## Changelog`: required, usually one line.
- `## Decisions`: only when the PR makes a decision worth recording; each line starts with the date.
- One line per entry, each starting with `- `.

At the end of each phase, on a branch from `main`: `npm run changes:fold` moves every file here into `CHANGELOG.md` and `docs/decisions.md` (newest merged first) and deletes them; open the result as a docs PR. `npm run changes:check` only checks the files.

Until a fold, the newest decisions are in these files: read them together with [docs/decisions.md](../docs/decisions.md).
