// A phone keeps one seat at a time (PRD-0002): the table's code, the seat token the
// table gave it, and the name used. Also remembers the last name, to prefill the prompt.
import type { ScoreStorage } from "../scores";

const SEAT_KEY = "shutbox.seat";
const NAME_KEY = "shutbox.name";

export interface Seat {
  code: string;
  seat: string;
  name: string;
}

export interface SeatStore {
  /** The saved seat, if it's for this table. */
  seatFor(code: string): Seat | null;
  save(seat: Seat): void;
  clear(): void;
  lastName(): string;
}

export function createSeatStore(storage: ScoreStorage | null): SeatStore {
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string): void => {
    try {
      storage?.setItem(key, value);
    } catch {
      // Storage unavailable: the seat lasts as long as this page does.
    }
  };

  let memory: Seat | null = null;

  return {
    seatFor(code) {
      let seat = memory;
      if (!seat) {
        try {
          const parsed = JSON.parse(read(SEAT_KEY) ?? "null") as Partial<Seat> | null;
          if (parsed && typeof parsed.code === "string" && typeof parsed.seat === "string" && typeof parsed.name === "string") {
            seat = { code: parsed.code, seat: parsed.seat, name: parsed.name };
          }
        } catch {
          seat = null;
        }
      }
      return seat && seat.code === code ? seat : null;
    },
    save(seat) {
      memory = seat;
      write(SEAT_KEY, JSON.stringify(seat));
      write(NAME_KEY, seat.name);
    },
    clear() {
      memory = null;
      write(SEAT_KEY, "null");
    },
    lastName() {
      return read(NAME_KEY) ?? "";
    },
  };
}
