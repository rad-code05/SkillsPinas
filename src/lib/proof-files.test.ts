import { describe, expect, it } from "vitest";
import { PROOF_MAX_BYTES, precheckProofFile } from "./proof-files";

const file = (name: string, type: string, size = 2048) => ({ name, type, size });

describe("precheckProofFile", () => {
  it.each([
    ["id.jpg", "image/jpeg", "image/jpeg"],
    ["ID.JPEG", "image/jpeg", "image/jpeg"],
    ["scan.png", "image/png", "image/png"],
    ["oath.pdf", "application/pdf", "application/pdf"],
    ["oath.PDF", "", "application/pdf"],
    ["photo.jpeg", "", "image/jpeg"],
  ])("accepts %s (%s) as %s", (name, type, want) => {
    expect(precheckProofFile(file(name, type))).toEqual({ ok: true, type: want });
  });

  it("takes the browser's type over the extension", () => {
    expect(precheckProofFile(file("photo.pdf", "image/png"))).toEqual({ ok: true, type: "image/png" });
  });

  it.each([
    ["IMG_0001.HEIC", ""],
    ["IMG_0001.heic", "image/heic"],
    ["photo.jpg", "image/heif"],
  ])("answers heic for %s (%s)", (name, type) => {
    expect(precheckProofFile(file(name, type))).toEqual({ ok: false, reason: "heic" });
  });

  it.each([
    ["notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["picture.gif", "image/gif"],
    ["picture.webp", "image/webp"],
    ["noextension", ""],
    ["page.html", "text/html"],
  ])("refuses %s (%s)", (name, type) => {
    expect(precheckProofFile(file(name, type))).toEqual({ ok: false, reason: "wrong-type" });
  });

  it("refuses empty files and files over 10 MB, and takes exactly 10 MB", () => {
    expect(precheckProofFile(file("id.jpg", "image/jpeg", 0))).toEqual({ ok: false, reason: "empty" });
    expect(precheckProofFile(file("id.jpg", "image/jpeg", PROOF_MAX_BYTES + 1))).toEqual({ ok: false, reason: "too-big" });
    expect(precheckProofFile(file("id.jpg", "image/jpeg", PROOF_MAX_BYTES))).toEqual({ ok: true, type: "image/jpeg" });
  });
});
