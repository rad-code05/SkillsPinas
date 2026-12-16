import { describe, expect, it } from "vitest";
import { pagerWindow } from "./pager-window";

// Shown as text: numbers, and "…" for a gap.
const shown = (current: number, count: number) =>
  pagerWindow(current, count)
    .map((i) => (i.kind === "page" ? String(i.page) : "…"))
    .join(" ");

describe("pagerWindow", () => {
  it.each([
    [1, 1, "1"],
    [1, 2, "1 2"],
    [1, 7, "1 2 … 7"],
    [2, 7, "1 2 3 … 7"],
    [4, 7, "1 … 3 4 5 … 7"],
    [6, 7, "1 … 5 6 7"],
    [7, 7, "1 … 6 7"],
    [3, 5, "1 2 3 4 5"],
  ])("page %i of %i shows %s", (current, count, expected) => {
    expect(shown(current, count)).toBe(expected);
  });

  it("gives each gap its own key", () => {
    const keys = pagerWindow(4, 7).flatMap((i) => (i.kind === "gap" ? [i.key] : []));
    expect(new Set(keys).size).toBe(2);
  });
});
