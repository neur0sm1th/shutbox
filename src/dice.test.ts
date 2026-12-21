import { describe, expect, it } from "vitest";
import { rollDice, rollDie } from "./dice";

describe("rollDie", () => {
  it("only returns whole numbers from 1 to 6, and returns each of them", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 6000; i++) {
      const die = rollDie();
      expect(Number.isInteger(die)).toBe(true);
      expect(die).toBeGreaterThanOrEqual(1);
      expect(die).toBeLessThanOrEqual(6);
      seen.add(die);
    }
    expect(seen.size).toBe(6);
  });
});

describe("rollDice", () => {
  it("rolls the number of dice asked for", () => {
    expect(rollDice(1)).toHaveLength(1);
    expect(rollDice(2)).toHaveLength(2);
  });
});
