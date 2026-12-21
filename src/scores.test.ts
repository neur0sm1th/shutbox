import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS } from "./rules";
import { bestScoreKey, createScoreStore, type ScoreStorage } from "./scores";

function memoryStorage(initial: Record<string, string> = {}): ScoreStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

const KEY = bestScoreKey(DEFAULT_OPTIONS);

describe("createScoreStore", () => {
  it("has no best score until one is recorded", () => {
    expect(createScoreStore(memoryStorage(), KEY).best()).toBeNull();
  });

  it("treats the first score as a new best and saves it", () => {
    const storage = memoryStorage();
    expect(createScoreStore(storage, KEY).record(17)).toEqual({ best: 17, isNewBest: true });
    expect(storage.data.get(KEY)).toBe("17");
  });

  it("keeps the lowest score, since lowest wins", () => {
    const store = createScoreStore(memoryStorage(), KEY);
    store.record(17);
    expect(store.record(22)).toEqual({ best: 17, isNewBest: false });
    expect(store.record(17)).toEqual({ best: 17, isNewBest: false });
    expect(store.record(4)).toEqual({ best: 4, isNewBest: true });
    expect(store.record(0)).toEqual({ best: 0, isNewBest: true });
  });

  it("reads a best score saved on an earlier visit", () => {
    expect(createScoreStore(memoryStorage({ [KEY]: "9" }), KEY).best()).toBe(9);
  });

  it("ignores a saved value that isn't a score", () => {
    for (const junk of ["", "abc", "-3", "2.5"]) {
      expect(createScoreStore(memoryStorage({ [KEY]: junk }), KEY).best()).toBeNull();
    }
  });

  it("keeps working when storage is missing or throws", () => {
    const broken: ScoreStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    for (const storage of [null, broken]) {
      const store = createScoreStore(storage, KEY);
      expect(store.best()).toBeNull();
      expect(store.record(12)).toEqual({ best: 12, isNewBest: true });
      expect(store.best()).toBe(12);
    }
  });
});

describe("bestScoreKey", () => {
  it("separates best scores by tile count", () => {
    expect(bestScoreKey(DEFAULT_OPTIONS)).not.toBe(bestScoreKey({ ...DEFAULT_OPTIONS, tileCount: 12 }));
  });
});
