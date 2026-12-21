import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, newRound, score } from "./index";

describe("newRound", () => {
  it("opens tiles 1 through 9 with the default options", () => {
    const state = newRound();
    expect(state.openTiles).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(state.roll).toBeNull();
    expect(state.over).toBe(false);
    expect(state.options).toBe(DEFAULT_OPTIONS);
  });

  it("respects a different tile count", () => {
    const state = newRound({ ...DEFAULT_OPTIONS, tileCount: 12 });
    expect(state.openTiles).toHaveLength(12);
  });
});

describe("score", () => {
  it("is 45 when every tile is open", () => {
    expect(score(newRound())).toBe(45);
  });

  it("is 0 when the box is shut", () => {
    expect(score({ ...newRound(), openTiles: [] })).toBe(0);
  });
});
