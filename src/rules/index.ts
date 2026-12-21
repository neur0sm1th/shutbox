// Shutbox rules engine (ADR-0003).
// Pure: no DOM, no Node APIs, no three.js, no clock, no randomness.
// Functions return new state and never change the state they are given.
// Dice values always come from the caller: the phone in solo play, the table in table play.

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
  /** Dice of the roll waiting to be used, or null when the player must roll. */
  roll: readonly number[] | null;
  /** True once the box is shut or no open tiles match the roll. */
  over: boolean;
}

/** Thrown when a caller asks for a move the rules don't allow. Check first with canShut or canRollOneDie. */
export class RulesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RulesError";
  }
}

export function newRound(options: RulesOptions = DEFAULT_OPTIONS): RoundState {
  const openTiles = Array.from({ length: options.tileCount }, (_, i) => i + 1);
  return { options, openTiles, roll: null, over: false };
}

export function rollTotal(dice: readonly number[]): number {
  return dice.reduce((sum, die) => sum + die, 0);
}

/** True if some set of the given tiles, each used at most once, adds up to total. */
export function canMakeTotal(tiles: readonly number[], total: number): boolean {
  const reachable = new Set<number>([0]);
  for (const tile of tiles) {
    for (const sum of [...reachable]) {
      const next = sum + tile;
      if (next <= total) reachable.add(next);
    }
  }
  return reachable.has(total);
}

/** True when the player is about to roll and may choose to roll one die. */
export function canRollOneDie(state: RoundState): boolean {
  return (
    !state.over &&
    state.roll === null &&
    state.options.oneDieAfterShut.every((tile) => !state.openTiles.includes(tile))
  );
}

/** Records a roll of one or two dice. Ends the round if no open tiles match it. */
export function applyRoll(state: RoundState, dice: readonly number[]): RoundState {
  if (state.over) throw new RulesError("The round is over.");
  if (state.roll !== null) throw new RulesError("Shut tiles before rolling again.");
  if (dice.length !== 1 && dice.length !== 2) throw new RulesError("Roll one or two dice.");
  if (dice.length === 1 && !canRollOneDie(state)) {
    throw new RulesError("One die isn't allowed until the required tiles are shut.");
  }
  for (const die of dice) {
    if (!Number.isInteger(die) || die < 1 || die > 6) {
      throw new RulesError(`Invalid die value: ${die}.`);
    }
  }
  const over = !canMakeTotal(state.openTiles, rollTotal(dice));
  return { ...state, roll: [...dice], over };
}

/** True if these tiles are all open, not repeated, and add up to the current roll. */
export function canShut(state: RoundState, tiles: readonly number[]): boolean {
  if (state.over || state.roll === null || tiles.length === 0) return false;
  if (new Set(tiles).size !== tiles.length) return false;
  if (!tiles.every((tile) => state.openTiles.includes(tile))) return false;
  return rollTotal(tiles) === rollTotal(state.roll);
}

/** Shuts the tiles for the current roll. The player rolls next, unless the box is now shut. */
export function shut(state: RoundState, tiles: readonly number[]): RoundState {
  if (!canShut(state, tiles)) throw new RulesError("Those tiles can't be shut for this roll.");
  const openTiles = state.openTiles.filter((tile) => !tiles.includes(tile));
  return { ...state, openTiles, roll: null, over: openTiles.length === 0 };
}

export function isOver(state: RoundState): boolean {
  return state.over;
}

/** True when every tile is shut: an automatic win. */
export function isBoxShut(state: RoundState): boolean {
  return state.openTiles.length === 0;
}

/** Sum of the open tiles. Lowest wins; 0 means the box is shut. */
export function score(state: RoundState): number {
  return rollTotal(state.openTiles);
}
