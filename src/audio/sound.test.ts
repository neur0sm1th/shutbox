import { describe, expect, it } from "vitest";
import type { ScoreStorage } from "../scores";
import { loadSoundPreference, rattleHits, saveSoundPreference } from "./sound";

describe("rattleHits", () => {
  it("clicks each die at every touchdown, within the toss, in time order", () => {
    const hits = rattleHits(0.9, 2);
    expect(hits).toHaveLength(8);
    expect(hits.every((h) => h.time >= 0 && h.time <= 0.9)).toBe(true);
    expect(hits.map((h) => h.time)).toEqual([...hits.map((h) => h.time)].sort((a, b) => a - b));
  });

  it("gets softer with each bounce", () => {
    const firstDie = rattleHits(0.9, 1).map((h) => h.gain);
    for (let i = 1; i < firstDie.length; i++) expect(firstDie[i]).toBeLessThan(firstDie[i - 1]);
  });

  it("clicks once per die when the toss is instant (reduced motion)", () => {
    expect(rattleHits(0, 2)).toHaveLength(2);
    expect(rattleHits(0, 1)).toHaveLength(1);
  });
});

describe("sound preference", () => {
  function memory(): ScoreStorage {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }

  it("is on until turned off, and remembers the choice", () => {
    const storage = memory();
    expect(loadSoundPreference(storage)).toBe(true);
    saveSoundPreference(storage, false);
    expect(loadSoundPreference(storage)).toBe(false);
    saveSoundPreference(storage, true);
    expect(loadSoundPreference(storage)).toBe(true);
  });

  it("defaults to on when storage is missing or throws", () => {
    const broken: ScoreStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadSoundPreference(null)).toBe(true);
    expect(loadSoundPreference(broken)).toBe(true);
    expect(() => saveSoundPreference(broken, false)).not.toThrow();
  });
});
