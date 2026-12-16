// Pure rules for `npm run changes:fold` (see changes/README.md). Each PR writes its
// changelog line and any decisions in its own file under changes/, so two open PRs
// never edit the same lines of CHANGELOG.md or docs/decisions.md.

export type Fragment = { name: string; changelog: string[]; decisions: string[] };

const SECTIONS = { "## changelog": "changelog", "## decisions": "decisions" } as const;

/** Reads one changes/<branch>.md file; throws with the file name on anything unexpected. */
export function parseFragment(name: string, text: string): Fragment {
  const fragment: Fragment = { name, changelog: [], decisions: [] };
  let section: "changelog" | "decisions" | null = null;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trimEnd();
    if (line === "") continue;
    const heading = SECTIONS[line.toLowerCase() as keyof typeof SECTIONS];
    if (heading) {
      section = heading;
      continue;
    }
    if (!section) throw new Error(`${name}:${i + 1}: text before "## Changelog" or "## Decisions"`);
    if (!line.startsWith("- ")) throw new Error(`${name}:${i + 1}: each entry is one line starting with "- "`);
    if (section === "decisions" && !/^- \d{4}-\d{2}-\d{2}: /.test(line)) {
      throw new Error(`${name}:${i + 1}: a decision starts with "- YYYY-MM-DD: "`);
    }
    fragment[section].push(line);
  }
  if (fragment.changelog.length === 0) throw new Error(`${name}: no "## Changelog" line`);
  return fragment;
}

/** Puts `lines` right before the first "- " entry after `anchor` (newest first). */
export function prependEntries(doc: string, anchor: string, lines: string[]): string {
  if (lines.length === 0) return doc;
  const at = doc.indexOf(anchor);
  if (at < 0) throw new Error(`anchor not found: ${anchor}`);
  const firstEntry = doc.indexOf("\n- ", at);
  const insertAt = firstEntry < 0 ? doc.length : firstEntry + 1;
  const head = doc.slice(0, insertAt);
  return head + (head.endsWith("\n") ? "" : "\n") + lines.join("\n") + "\n" + doc.slice(insertAt);
}

/**
 * Folds fragments, given newest merged first, into the changelog and decisions log.
 * Within one fragment its lines keep their order.
 */
export function fold(fragments: Fragment[], changelog: string, decisions: string) {
  return {
    changelog: prependEntries(changelog, "## Unreleased", fragments.flatMap((f) => f.changelog)),
    decisions: prependEntries(decisions, "# Decisions log", fragments.flatMap((f) => f.decisions)),
  };
}
