// Dice for solo and pass-and-play. In table play the table rolls instead (ADR-0002).
// Uses crypto.getRandomValues and rejects bytes 252 to 255, so every face is equally likely.

export function rollDie(): number {
  const byte = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(byte);
    if (byte[0] < 252) return (byte[0] % 6) + 1;
  }
}

export function rollDice(count: 1 | 2): number[] {
  return Array.from({ length: count }, () => rollDie());
}
