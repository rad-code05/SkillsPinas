// "2-step" and "6-digit" must not break at their hyphen ("2-" at a line end, "step"
// on the next): it reads as a stray number. A number joined to a word by a hyphen is
// kept on one line; the message texts stay plain (no special Unicode, no markup).
const NUMBER_WORD = /(\d+-\p{L}+)/u;

export type TextPart = { text: string; keep: boolean };

/** Splits text into parts; `keep` parts are rendered so they never wrap inside. */
export function splitKeepTogether(text: string): TextPart[] {
  // With a capturing group, split() puts each match at an odd index.
  return text
    .split(NUMBER_WORD)
    .map((part, index) => ({ text: part, keep: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
