// Room codes (PRD-0002): 4 letters from an alphabet without look-alikes, easy to
// read aloud across a bar. Leaving out I, L, O, S, U, and V avoids confusion with
// 1, 0, 5, and each other: 20 letters, so 20^4 = 160,000 codes.
// Randomness is passed in (ADR-0005), so tests can pick exact codes.

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRTWXYZ";
export const CODE_LENGTH = 4;

/** Builds a code from `randomIndex(n)`, which must return a whole number from 0 to n - 1. */
export function makeCode(randomIndex: (n: number) => number): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomIndex(CODE_ALPHABET.length)];
  return code;
}

/** Tidies what a player typed: trims it and uppercases it. */
export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}
