import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, isValidCode, makeCode, normalizeCode } from "./codes";

describe("room codes", () => {
  it("use 20 letters with no look-alikes, for 160,000 codes", () => {
    expect(CODE_ALPHABET).toHaveLength(20);
    for (const lookAlike of "ILOSUV0125") expect(CODE_ALPHABET).not.toContain(lookAlike);
    expect(CODE_ALPHABET.length ** CODE_LENGTH).toBe(160_000);
  });

  it("are built from the random source passed in", () => {
    expect(makeCode(() => 0)).toBe("AAAA");
    expect(makeCode((n) => n - 1)).toBe("ZZZZ");
    let i = 0;
    expect(makeCode(() => i++)).toBe("ABCD");
  });

  it("accept what a player types, in either case, with spaces trimmed", () => {
    expect(isValidCode(normalizeCode(" bcdh "))).toBe(true);
    expect(isValidCode(normalizeCode("abcd"))).toBe(true);
  });

  it("reject look-alike letters, digits, and the wrong length", () => {
    for (const bad of ["ABCO", "ABC1", "ABC", "ABCDE", "AB D", ""]) expect(isValidCode(bad)).toBe(false);
  });
});
