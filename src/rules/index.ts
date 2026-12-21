// Shutbox rules engine (ADR-0003).
// Pure: no DOM, no Node APIs, no three.js, no clock, no randomness.
// Functions return new state and never change the state they are given.

export interface RulesOptions {
  /** Number of tiles, numbered 1..tileCount. v1: 9. */
  tileCount: number;
  /** Once all of these tiles are shut, the player may roll one die. v1: 7, 8, and 9. */
  oneDieAfterShut: readonly number[];
  /** How a finished round is scored. v1: sum of open tiles. */
  scoring: "sum";
}

export const DEFAULT_OPTIONS: RulesOptions = Object.freeze({
  tileCount: 9,
  oneDieAfterShut: Object.freeze([7, 8, 9]),
  scoring: "sum",
});

export interface RoundState {
  options: RulesOptions;
  /** Open tiles, ascending. */
  openTiles: readonly number[];
  /** Dice values of the current roll, or null before the first roll. */
  roll: readonly number[] | null;
  /** True once no combination of open tiles matches the roll. */
  over: boolean;
}

export function newRound(options: RulesOptions = DEFAULT_OPTIONS): RoundState {
  const openTiles = Array.from({ length: options.tileCount }, (_, i) => i + 1);
  return { options, openTiles, roll: null, over: false };
}

export function score(state: RoundState): number {
  return state.openTiles.reduce((sum, tile) => sum + tile, 0);
}

// Next: applyRoll, canShut, shut, canRollOneDie, and isOver.
