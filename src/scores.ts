// Best score, kept on this phone only (no accounts, nothing sent anywhere).
// Lowest is best, as in the game. Storage can be missing or throw (private browsing,
// storage turned off), so every read and write is guarded and the game plays on without it.
import type { RulesOptions } from "./rules";

export type ScoreStorage = Pick<Storage, "getItem" | "setItem">;

export interface ScoreResult {
  /** Best score after recording this one. */
  best: number;
  /** True when this score beat the previous best, or is the first score recorded. */
  isNewBest: boolean;
}

export interface ScoreStore {
  best(): number | null;
  record(score: number): ScoreResult;
}

/** One best score per set of rules, so phase 3 house rules don't mix with the defaults. */
export function bestScoreKey(options: RulesOptions): string {
  return `shutbox.best.${options.tileCount}-tiles.${options.scoring}`;
}

export function createScoreStore(storage: ScoreStorage | null, key: string): ScoreStore {
  let cached = read();

  function read(): number | null {
    try {
      const raw = storage?.getItem(key);
      // Only plain whole numbers count; Number("") would otherwise read as 0.
      return raw != null && /^\d+$/.test(raw) ? Number(raw) : null;
    } catch {
      return null;
    }
  }

  return {
    best: () => cached,
    record(score) {
      const isNewBest = cached === null || score < cached;
      if (isNewBest) {
        cached = score;
        try {
          storage?.setItem(key, String(score));
        } catch {
          // Storage is full or unavailable; keep the best for this visit only.
        }
      }
      return { best: cached as number, isNewBest };
    },
  };
}

/** The browser's localStorage, or null where it can't be reached. */
export function browserStorage(): ScoreStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
