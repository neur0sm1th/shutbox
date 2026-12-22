import { describe, expect, it } from "vitest";
import type { ScoreStorage } from "../scores";
import { createSeatStore } from "./seat";

function memory(): ScoreStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("createSeatStore", () => {
  it("keeps one seat, and only hands it back for the same table", () => {
    const storage = memory();
    const store = createSeatStore(storage);
    store.save({ code: "BCDH", seat: "token-1", name: "Dave" });
    expect(store.seatFor("BCDH")).toEqual({ code: "BCDH", seat: "token-1", name: "Dave" });
    expect(store.seatFor("KXRB")).toBeNull();

    store.save({ code: "KXRB", seat: "token-2", name: "Dave" });
    expect(store.seatFor("BCDH")).toBeNull();
    expect(createSeatStore(storage).seatFor("KXRB")?.seat).toBe("token-2");
  });

  it("forgets the seat when cleared, but remembers the last name", () => {
    const storage = memory();
    const store = createSeatStore(storage);
    store.save({ code: "BCDH", seat: "token-1", name: "Dave" });
    store.clear();
    expect(createSeatStore(storage).seatFor("BCDH")).toBeNull();
    expect(createSeatStore(storage).lastName()).toBe("Dave");
  });

  it("ignores junk in storage, and works without storage at all", () => {
    const storage = memory();
    storage.data.set("shutbox.seat", "{not json");
    expect(createSeatStore(storage).seatFor("BCDH")).toBeNull();
    const none = createSeatStore(null);
    none.save({ code: "BCDH", seat: "t", name: "Sue" });
    expect(none.seatFor("BCDH")?.name).toBe("Sue");
    expect(none.lastName()).toBe("");
  });
});
