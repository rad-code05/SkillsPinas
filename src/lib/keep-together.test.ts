import { describe, expect, it } from "vitest";
import { splitKeepTogether } from "./keep-together";

describe("splitKeepTogether", () => {
  it("keeps a number joined to a word by a hyphen together", () => {
    expect(splitKeepTogether("Turn on 2-step login with a 6-digit code.")).toEqual([
      { text: "Turn on ", keep: false },
      { text: "2-step", keep: true },
      { text: " login with a ", keep: false },
      { text: "6-digit", keep: true },
      { text: " code.", keep: false },
    ]);
  });

  it("works in Tagalog and Bisaya: keeps the one-letter prefix I- with its word", () => {
    expect(splitKeepTogether("I-on ang 2-step login")).toEqual([
      { text: "I-on", keep: true },
      { text: " ang ", keep: false },
      { text: "2-step", keep: true },
      { text: " login", keep: false },
    ]);
    expect(splitKeepTogether("ipadala. I-upload kini")).toEqual([
      { text: "ipadala. ", keep: false },
      { text: "I-upload", keep: true },
      { text: " kini", keep: false },
    ]);
  });

  it("leaves longer word-word hyphens and a letter inside a word alone", () => {
    expect(splitKeepTogether("pag-usab Na-upload Wi-Fi")).toEqual([{ text: "pag-usab Na-upload Wi-Fi", keep: false }]);
  });

  it("returns the text as one part when there is nothing to keep", () => {
    expect(splitKeepTogether("Use a different code")).toEqual([{ text: "Use a different code", keep: false }]);
    expect(splitKeepTogether("")).toEqual([]);
  });

  it("starts or ends with a kept part", () => {
    expect(splitKeepTogether("2-step login")).toEqual([
      { text: "2-step", keep: true },
      { text: " login", keep: false },
    ]);
  });
});
