import { describe, expect, it } from "vitest";
import { sniffFileType } from "./file-type";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (s: string) => new TextEncoder().encode(s);

describe("sniffFileType", () => {
  it("knows JPEG, PNG and PDF by their first bytes", () => {
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toBe("image/png");
    expect(sniffFileType(text("%PDF-1.7\n%"))).toBe("application/pdf");
  });

  it.each([
    ["an empty file", bytes()],
    ["a short JPEG start", bytes(0xff, 0xd8)],
    ["HTML", text("<!doctype html><script>")],
    ["a ZIP (docx)", bytes(0x50, 0x4b, 0x03, 0x04)],
    ["GIF", text("GIF89a")],
    ["WebP (not a proof type)", text("RIFF\x10\x00\x00\x00WEBPVP8 ")],
    ["%PDF without the dash", text("%PDF1.7")],
    ["text that says JPEG", text("JPEG image")],
  ])("refuses %s", (_name, input) => {
    expect(sniffFileType(input)).toBeNull();
  });
});
