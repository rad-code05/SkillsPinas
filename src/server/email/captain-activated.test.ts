import { describe, expect, it } from "vitest";
import { captainActivatedEmail } from "./captain-activated";

const base = {
  fullName: "Juana <b>Dela Cruz</b>-Test",
  barangay: "Masagana-Test",
  city: "Bagong Pag-asa-Test",
  signInUrl: "https://skills-pinas.vercel.app/tl/sign-in",
};

describe("captainActivatedEmail (slice 2.3.2)", () => {
  it.each(["en", "tl", "ceb"] as const)("is written in the captain's language (%s), HTML and plain text", (locale) => {
    const mail = captainActivatedEmail({ ...base, locale });
    expect(mail.subject).toContain("Masagana-Test");
    expect(mail.html).toContain(`<html lang="${locale}">`);
    expect(mail.text).toContain("Bagong Pag-asa-Test");
    expect(mail.text).toContain(base.signInUrl);
    expect(mail.html).toContain(`href="${base.signInUrl}"`);
  });

  it("differs by language", () => {
    // tl and ceb can share a subject ("Na-activate na ang …"); the bodies differ.
    const bodies = (["en", "tl", "ceb"] as const).map((locale) => captainActivatedEmail({ ...base, locale }).text);
    expect(new Set(bodies).size).toBe(3);
  });

  it("escapes the name in the HTML and keeps it plain in the text", () => {
    const mail = captainActivatedEmail({ ...base, locale: "en" });
    expect(mail.html).not.toContain("<b>Dela Cruz</b>");
    expect(mail.html).toContain("&lt;b&gt;Dela Cruz&lt;/b&gt;");
    expect(mail.text).toContain("Juana <b>Dela Cruz</b>-Test");
  });

  it("carries no document data", () => {
    const mail = captainActivatedEmail({ ...base, locale: "en" });
    for (const word of ["Government ID", "oath", "proclamation", "proof-of-office", ".jpg", ".pdf"]) {
      expect(mail.html + mail.text).not.toContain(word);
    }
  });

  it("refuses a link that isn't https", () => {
    expect(() => captainActivatedEmail({ ...base, locale: "en", signInUrl: "javascript:alert(1)" })).toThrow();
    expect(() => captainActivatedEmail({ ...base, locale: "en", signInUrl: "http://example.com/sign-in" })).toThrow();
  });
});
