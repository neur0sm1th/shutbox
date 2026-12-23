// Seeded random play (ADR-0005): thousands of random tables, checked after every step.
// A failure names its seed and step; the same seed replays the exact same game.
import { describe, expect, it } from "vitest";
import { rollTotal, score } from "../rules";
import {
  HOST_GRACE_MS,
  MAX_PLAYERS,
  applyIntent,
  createTable,
  disconnect,
  isClosed,
  join,
  nextAlarm,
  resume,
  snapshot,
  tick,
  type TableState,
} from "./table";

const SEEDS = 200;
const STEPS = 250;

/** A small, fast, seedable random number generator (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["Dave", "Sue", "Al", "dave", "Jo", "x".repeat(16), "Pat", "Sue"];

/** Throws with the seed and step when an invariant breaks. Plain checks keep 100,000 steps fast. */
function ensure(condition: unknown, where: string, what: string): void {
  if (!condition) throw new Error(`${where}: ${what}`);
}

const VIEW_KEYS = "connected,host,id,name,score,status,tilesLeft,wins";

function check(state: TableState, wins: Map<number, number>, where: string, step: number): void {
  const seated = state.players.filter((p) => !p.left);

  ensure(seated.length === 0 ? state.hostId === null : seated.some((p) => p.id === state.hostId), where, "one seated host while anyone is seated");
  ensure(seated.length <= MAX_PLAYERS, where, "at most 12 seated");
  const names = seated.map((p) => p.name.toLowerCase());
  ensure(new Set(names).size === names.length, where, "no two seated players share a name");
  ensure(state.phase !== "round" || seated.some((p) => p.status === "playing"), where, "a round in progress has someone playing");

  for (const p of state.players) {
    ensure(p.status !== "playing" || (p.round && !p.round.over), where, `player ${p.id} playing has an unfinished round`);
    ensure(p.status !== "finished" || p.round?.over, where, `player ${p.id} finished has a finished round`);
    ensure(p.wins >= (wins.get(p.id) ?? 0), where, `player ${p.id} wins never go down`);
    wins.set(p.id, p.wins);
  }

  if (state.standings) {
    const finished = state.standings.filter((s) => s.score !== null);
    const low = Math.min(...finished.map((s) => s.score!));
    for (const s of state.standings) {
      ensure(s.winner === (s.score !== null && s.score === low), where, `standing for ${s.name} marks the low score as winner`);
    }
  }

  // One phone's snapshot per step, taking turns, keeps the run fast and still covers everyone.
  for (const p of seated.length > 0 ? [seated[step % seated.length]] : []) {
    const view = snapshot(state, p.id);
    ensure(view.yourRound === p.round, where, `player ${p.id} sees their own round`);
    for (const other of view.players) {
      ensure(Object.keys(other).sort().join(",") === VIEW_KEYS, where, "other players are only summarized");
      const source = state.players.find((q) => q.id === other.id)!;
      ensure(other.score === null || other.score === score(source.round!), where, `score shown for ${other.name} matches the rules engine`);
    }
  }
}

/** Finds tiles that add up to the roll, if any: what a player would tap. */
function tilesFor(open: readonly number[], total: number, rand: () => number): number[] | null {
  const options: number[][] = [];
  for (let mask = 1; mask < 1 << open.length; mask++) {
    const pick = open.filter((_, i) => mask & (1 << i));
    if (rollTotal(pick) === total) options.push(pick);
  }
  return options.length === 0 ? null : options[Math.floor(rand() * options.length)];
}

function play(seed: number): void {
  const rand = random(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
  const die = () => 1 + Math.floor(rand() * 6);
  let now = 1_000_000;
  let state = createTable("BCDH", now);
  let tokens = 0;
  const wins = new Map<number, number>();

  for (let step = 0; step < STEPS; step++) {
    now += Math.floor(rand() * 20_000);
    const seated = state.players.filter((p) => !p.left);
    const roll = (count: 1 | 2) => Array.from({ length: count }, die);
    const action = rand();

    if (action < 0.12 || seated.length === 0) {
      const result = join(state, pick(NAMES), `t${++tokens}`, now);
      if (result.ok) state = result.state;
    } else if (action < 0.18) {
      state = disconnect(state, pick(seated).id, now);
    } else if (action < 0.24) {
      const result = resume(state, pick(state.players).token, now);
      if (result.ok) state = result.state;
    } else if (action < 0.27) {
      const result = applyIntent(state, pick(seated).id, { type: "leave" }, { now, roll });
      if (result.ok) state = result.state;
    } else if (action < 0.35 && state.hostId !== null) {
      const result = applyIntent(state, state.hostId, { type: pick(["start", "endRound"] as const) }, { now, roll });
      if (result.ok) state = result.state;
    } else if (action < 0.4) {
      now += HOST_GRACE_MS;
      state = tick(state, now);
      // What the alarm does: a past-due next alarm would fire again at once, over and over.
      ensure(isClosed(state, now) || nextAlarm(state) > now, `seed ${seed}, step ${step}`, "after a tick, the next alarm is in the future");
    } else {
      // A random seated player makes a move, sometimes an illegal one, which must change nothing.
      const p = pick(seated);
      const before = state;
      if (p.round && p.round.roll === null) {
        const count = rand() < 0.3 ? 1 : 2;
        const result = applyIntent(state, p.id, { type: "roll", dice: count }, { now, roll });
        state = result.ok ? result.state : before;
      } else if (p.round && p.round.roll !== null) {
        const total = rollTotal(p.round.roll);
        const valid = rand() < 0.9;
        const tiles = valid ? tilesFor(p.round.openTiles, total, rand) : [pick([1, 2, 3, 4, 5, 6, 7, 8, 9])];
        if (tiles) {
          const result = applyIntent(state, p.id, { type: "shut", tiles }, { now, roll });
          // Tiles that add up to the roll are always accepted while the round is on.
          const where = `seed ${seed}, step ${step}`;
          ensure(!(valid && state.phase === "round" && p.status === "playing" && !p.round.over) || result.ok, where, "tiles adding up to the roll are accepted");
          state = result.ok ? result.state : before;
        }
      }
    }
    check(state, wins, `seed ${seed}, step ${step}`, step);
  }
}

describe("random tables (seeded)", () => {
  it(`keep every invariant across ${SEEDS} tables of ${STEPS} steps`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) play(seed);
    expect(SEEDS * STEPS).toBe(50_000);
  }, 30_000);
});
