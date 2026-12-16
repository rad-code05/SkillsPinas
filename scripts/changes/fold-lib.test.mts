import { describe, expect, it } from "vitest";
import { fold, parseFragment, prependEntries } from "./fold-lib.mts";

describe("parseFragment", () => {
  it("reads the changelog line and the decisions", () => {
    const f = parseFragment("a.md", "## Changelog\n- feat: x\n\n## Decisions\r\n- 2026-12-16: y\n");
    expect(f).toEqual({ name: "a.md", changelog: ["- feat: x"], decisions: ["- 2026-12-16: y"] });
  });

  it("allows a fragment without decisions", () => {
    expect(parseFragment("a.md", "## Changelog\n- fix: x").decisions).toEqual([]);
  });

  it.each([
    ["no changelog", "## Decisions\n- 2026-12-16: y", /no "## Changelog"/],
    ["text before a heading", "hello\n## Changelog\n- x", /a\.md:1: text before/],
    ["a line that isn't an entry", "## Changelog\n- x\nmore", /a\.md:3: each entry/],
    ["a decision without a date", "## Changelog\n- x\n## Decisions\n- y", /a\.md:4: a decision starts/],
  ])("refuses %s", (_, text, error) => {
    expect(() => parseFragment("a.md", text)).toThrow(error);
  });
});

describe("prependEntries", () => {
  it("puts new lines above the newest entry", () => {
    expect(prependEntries("# C\n\n## Unreleased\n\n- old\n", "## Unreleased", ["- new"])).toBe("# C\n\n## Unreleased\n\n- new\n- old\n");
  });

  it("adds to the end when there are no entries yet", () => {
    expect(prependEntries("## Unreleased\n", "## Unreleased", ["- new"])).toBe("## Unreleased\n- new\n");
  });

  it("adds to an empty section, not to the release below it", () => {
    const doc = "# C\n\n## Unreleased\n\n## 0.1.0\n\n- shipped\n";
    expect(prependEntries(doc, "## Unreleased", ["- new"])).toBe("# C\n\n## Unreleased\n\n- new\n\n## 0.1.0\n\n- shipped\n");
  });

  it("adds to an empty section that has no blank line before the next heading", () => {
    expect(prependEntries("## Unreleased\n## 0.1.0\n- shipped\n", "## Unreleased", ["- new"])).toBe(
      "## Unreleased\n- new\n\n## 0.1.0\n- shipped\n",
    );
  });

  it("works when the anchor is the last line without a newline", () => {
    expect(prependEntries("## Unreleased", "## Unreleased", ["- new"])).toBe("## Unreleased\n- new\n");
  });

  it("changes nothing without lines", () => {
    expect(prependEntries("x", "missing", [])).toBe("x");
  });

  it("fails when the anchor is missing", () => {
    expect(() => prependEntries("x", "## Unreleased", ["- a"])).toThrow(/anchor/);
  });
});

describe("fold", () => {
  it("keeps the given order (newest merged first) across fragments", () => {
    const newer = parseFragment("b.md", "## Changelog\n- b\n## Decisions\n- 2026-12-17: b");
    const older = parseFragment("a.md", "## Changelog\n- a");
    const out = fold([newer, older], "## Unreleased\n\n- old\n", "# Decisions log\n\nIntro.\n\n- 2026-12-01: old\n");
    expect(out.changelog).toBe("## Unreleased\n\n- b\n- a\n- old\n");
    expect(out.decisions).toBe("# Decisions log\n\nIntro.\n\n- 2026-12-17: b\n- 2026-12-01: old\n");
  });
});
