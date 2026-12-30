import { describe, expect, it } from "vitest";
import { documentStates } from "./application";

const NOW = new Date("2026-12-20T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const row = (kind: "id" | "oath" | "proclamation", hours: number) => ({ kind, mime_type: "image/jpeg" as const, size_bytes: 2048, created_at: ago(hours) });

describe("documentStates", () => {
  it("before sending: fresh files are uploaded, 23 hours or older expired, the rest missing", () => {
    expect(documentStates("unfinished", [row("id", 22.9), row("oath", 23)], NOW)).toEqual([
      { kind: "id", state: "uploaded", type: "image/jpeg", size: 2048, uploadedAt: ago(22.9) },
      { kind: "oath", state: "expired" },
      { kind: "proclamation", state: "missing" },
    ]);
  });

  it("after sending: every recorded file is sent, whatever its age", () => {
    expect(documentStates("awaiting_check", [row("id", 30)], NOW).map((d) => d.state)).toEqual(["sent", "missing", "missing"]);
    expect(documentStates("activated", [row("id", 30)], NOW).map((d) => d.state)).toEqual(["sent", "missing", "missing"]);
  });

  it("keeps the join's order whatever the rows' order", () => {
    expect(documentStates("unfinished", [row("proclamation", 1), row("id", 1)], NOW).map((d) => d.kind)).toEqual(["id", "oath", "proclamation"]);
  });

  it("returned: a file uploaded after the return is new (uploaded), older ones stay sent and never expire", () => {
    const returnedAt = new Date(NOW.getTime() - 2 * 3_600_000).toISOString();
    expect(documentStates("returned", [row("id", 1), row("oath", 48)], NOW, returnedAt).map((d) => d.state)).toEqual(["uploaded", "sent", "missing"]);
    // Without a return row, nothing counts as new.
    expect(documentStates("returned", [row("id", 1)], NOW).map((d) => d.state)).toEqual(["sent", "missing", "missing"]);
  });
});
