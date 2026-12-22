import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import tl from "../../messages/tl.json";
import ceb from "../../messages/ceb.json";
import { routing } from "./routing";

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): Record<string, string> {
  return Object.entries(messages).reduce<Record<string, string>>(
    (all, [key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof value === "string"
        ? { ...all, [path]: value }
        : { ...all, ...flatten(value, path) };
    },
    {},
  );
}

const files: Record<string, Messages> = { en, tl, ceb };
const englishKeys = Object.keys(flatten(en)).sort();

describe("message files", () => {
  it("has a file for every supported locale", () => {
    expect(Object.keys(files).sort()).toEqual([...routing.locales].sort());
  });

  it.each(["tl", "ceb"])("%s has exactly the same keys as English", (locale) => {
    expect(Object.keys(flatten(files[locale])).sort()).toEqual(englishKeys);
  });

  it.each(Object.keys(files))("%s has no empty strings", (locale) => {
    const empty = Object.entries(flatten(files[locale]))
      .filter(([, text]) => text.trim() === "")
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });
});

// SignInFlow reads the admin login's or the general sign-in's texts with the same
// keys (cast to "AdminLogin"); a key missing from SignIn would show as a raw key on
// /sign-in (2.2.3 review).
describe("sign-in texts", () => {
  it.each(Object.entries(files))("SignIn has every AdminLogin key (%s)", (_, messages) => {
    const signIn = Object.keys(flatten(messages.SignIn as Messages));
    const missing = Object.keys(flatten(messages.AdminLogin as Messages)).filter((key) => !signIn.includes(key));
    expect(missing).toEqual([]);
  });

  // RecoverFlow and LostAuthenticator do the same with the two recovery pages (2.2.6).
  it.each(Object.entries(files))("SignInRecover has every AdminRecover key (%s)", (_, messages) => {
    const captain = Object.keys(flatten(messages.SignInRecover as Messages));
    const missing = Object.keys(flatten(messages.AdminRecover as Messages)).filter((key) => !captain.includes(key));
    expect(missing).toEqual([]);
  });
});
