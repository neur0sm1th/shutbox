import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPTIONS,
  RulesError,
  applyRoll,
  canMakeTotal,
  canRollOneDie,
  canShut,
  isBoxShut,
  isOver,
  newRound,
  score,
  shut,
  type RoundState,
} from "./index";

const ALL_TILES = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Every subset of the given tiles, by bitmask: 2^n sets, including the empty set. */
function subsets(tiles: readonly number[]): number[][] {
  const result: number[][] = [];
  for (let mask = 0; mask < 1 << tiles.length; mask++) {
    result.push(tiles.filter((_, i) => mask & (1 << i)));
  }
  return result;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** A round in progress with exactly these tiles open, waiting for a roll. */
function withOpen(openTiles: readonly number[]): RoundState {
  return { ...newRound(), openTiles };
}

describe("newRound", () => {
  it("opens tiles 1 through 9 with the default options", () => {
    const state = newRound();
    expect(state.openTiles).toEqual(ALL_TILES);
    expect(state.roll).toBeNull();
    expect(state.over).toBe(false);
    expect(state.options).toBe(DEFAULT_OPTIONS);
  });

  it("respects a different tile count", () => {
    expect(newRound({ ...DEFAULT_OPTIONS, tileCount: 12 }).openTiles).toHaveLength(12);
  });
});

describe("score", () => {
  it("is 45 when every tile is open", () => {
    expect(score(newRound())).toBe(45);
  });

  it("is 0 when the box is shut", () => {
    expect(score(withOpen([]))).toBe(0);
  });
});

describe("canMakeTotal (exhaustive)", () => {
  it("agrees with brute force for every set of open tiles and every total from 1 to 12", () => {
    for (const open of subsets(ALL_TILES)) {
      const sums = new Set(subsets(open).filter((s) => s.length > 0).map(sum));
      for (let total = 1; total <= 12; total++) {
        expect(canMakeTotal(open, total), `open ${open} total ${total}`).toBe(sums.has(total));
      }
    }
  });
});

describe("canShut (exhaustive)", () => {
  it("allows exactly the nonempty sets of open tiles that add up to the roll", () => {
    for (const open of subsets(ALL_TILES)) {
      const state = withOpen(open);
      for (let total = 2; total <= 12; total++) {
        const dice = [Math.min(6, total - 1), total - Math.min(6, total - 1)];
        const rolled = { ...state, roll: dice, over: false };
        for (const selection of subsets(open)) {
          const expected = selection.length > 0 && sum(selection) === total;
          expect(canShut(rolled, selection)).toBe(expected);
        }
      }
    }
  });

  it("rejects closed tiles, repeated tiles, and shutting before a roll", () => {
    const rolled = applyRoll(withOpen([1, 2, 3, 4]), [3, 4]);
    expect(canShut(rolled, [3, 4])).toBe(true);
    expect(canShut(rolled, [7])).toBe(false);
    expect(canShut(rolled, [3, 3, 1])).toBe(false);
    expect(canShut(withOpen([1, 2, 3, 4]), [3, 4])).toBe(false);
  });
});

describe("applyRoll", () => {
  it("ends the round for every two-dice roll that no open tiles can match", () => {
    for (const open of subsets(ALL_TILES)) {
      for (let a = 1; a <= 6; a++) {
        for (let b = 1; b <= 6; b++) {
          const after = applyRoll(withOpen(open), [a, b]);
          expect(after.over).toBe(!canMakeTotal(open, a + b));
          expect(after.roll).toEqual([a, b]);
        }
      }
    }
  });

  it("rejects a second roll before tiles are shut", () => {
    const rolled = applyRoll(newRound(), [3, 4]);
    expect(() => applyRoll(rolled, [1, 1])).toThrow(RulesError);
  });

  it("rejects bad dice", () => {
    for (const dice of [[], [1, 2, 3], [0, 3], [7, 1], [2.5, 3]]) {
      expect(() => applyRoll(newRound(), dice)).toThrow(RulesError);
    }
  });

  it("rejects one die until 7, 8, and 9 are shut", () => {
    expect(canRollOneDie(newRound())).toBe(false);
    expect(() => applyRoll(newRound(), [4])).toThrow(RulesError);
    expect(canRollOneDie(withOpen([1, 2, 7]))).toBe(false);

    const low = withOpen([1, 2, 3]);
    expect(canRollOneDie(low)).toBe(true);
    expect(applyRoll(low, [3]).roll).toEqual([3]);
  });

  it("rejects any roll once the round is over", () => {
    const over = applyRoll(withOpen([9]), [1, 1]);
    expect(isOver(over)).toBe(true);
    expect(() => applyRoll(over, [4, 5])).toThrow(RulesError);
  });
});

describe("shut", () => {
  it("removes the tiles, keeps the rest in order, and waits for the next roll", () => {
    const after = shut(applyRoll(newRound(), [4, 4]), [5, 3]);
    expect(after.openTiles).toEqual([1, 2, 4, 6, 7, 8, 9]);
    expect(after.roll).toBeNull();
    expect(after.over).toBe(false);
  });

  it("throws for a move canShut rejects", () => {
    expect(() => shut(applyRoll(newRound(), [4, 4]), [9])).toThrow(RulesError);
  });

  it("never changes the state it is given", () => {
    const rolled = applyRoll(newRound(), [4, 4]);
    const snapshot = structuredClone(rolled);
    shut(rolled, [8]);
    expect(rolled).toEqual(snapshot);
  });

  it("ends the round with a score of 0 when the box is shut", () => {
    const after = shut(applyRoll(withOpen([4, 5]), [4, 5]), [4, 5]);
    expect(isBoxShut(after)).toBe(true);
    expect(isOver(after)).toBe(true);
    expect(score(after)).toBe(0);
  });
});

describe("a full round", () => {
  it("plays from nine open tiles to a shut box", () => {
    const moves: [number[], number[]][] = [
      [[6, 3], [9]],
      [[4, 4], [8]],
      [[3, 4], [7]],
      [[5, 1], [6]],
      [[5], [5]],
      [[4], [4]],
      [[6], [3, 2, 1]],
    ];
    let state = newRound();
    for (const [dice, tiles] of moves) {
      state = shut(applyRoll(state, dice), tiles);
    }
    expect(isBoxShut(state)).toBe(true);
    expect(score(state)).toBe(0);
  });
});
