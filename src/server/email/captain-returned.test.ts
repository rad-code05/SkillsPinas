import { describe, expect, it } from "vitest";
import { captainReturnedEmail } from "./captain-returned";

const input = {
  fullName: "Juana <b>Dela Cruz</b>-Test",
  barangay: "Masagana-Test",
  city: "Bagong Pag-asa-Test",
  reasons: ["other", "name_mismatch"] as const,
  documents: ["oath", "id"] as const,
  hasNote: true,
  signInUrl: "https://skills-pinas.vercel.app/en/sign-in",
};

describe("captainReturnedEmail (slice 2.3.3)", () => {
  it("lists the reasons and the documents in a fixed order, with the sign-in link", () => {
    const mail = captainReturnedEmail({ ...input, locale: "en" });
    expect(mail.subject).toBe("Your SkillsPinas application for Masagana-Test was returned");
    const text = mail.text;
    expect(text.indexOf("The name doesn't match the ID")).toBeLessThan(text.indexOf("Something else"));
    expect(text.indexOf("Government ID")).toBeLessThan(text.indexOf("Oath of office"));
    expect(text).not.toContain("Certificate of proclamation");
    expect(text).toContain("https://skills-pinas.vercel.app/en/sign-in");
  });

  it("says to read the admin's note only when there is one (never the note itself)", () => {
    expect(captainReturnedEmail({ ...input, locale: "en" }).text).toContain("Sign in to read the admin's note");
    const noNote = captainReturnedEmail({ ...input, locale: "en", reasons: ["unreadable"], hasNote: false });
    expect(noNote.text).toContain("Sign in to upload the documents and send your application again.");
    expect(noNote.text + noNote.html).not.toContain("note");
  });

  it("escapes names in the HTML", () => {
    const mail = captainReturnedEmail({ ...input, locale: "en" });
    expect(mail.html).not.toContain("<b>Dela Cruz</b>");
    expect(mail.html).toContain("&lt;b&gt;");
  });

  it.each(["tl", "ceb"] as const)("is written in %s", (locale) => {
    const en = captainReturnedEmail({ ...input, locale: "en" });
    const other = captainReturnedEmail({ ...input, locale });
    expect(other.html).toContain(`lang="${locale}"`);
    expect(other.subject).not.toBe(en.subject);
    expect(other.text).not.toContain("Oath of office");
  });

  it("refuses a link that isn't https", () => {
    expect(() => captainReturnedEmail({ ...input, locale: "en", signInUrl: "javascript:alert(1)" })).toThrow();
  });
});
