import { describe, expect, it } from "vitest";
import {
  AWAY_AFTER_MISSED,
  CLOSE_AFTER_MS,
  HOST_GRACE_MS,
  MAX_PLAYERS,
  applyIntent,
  createTable,
  disconnect,
  isClosed,
  join,
  nextAlarm,
  normalizeName,
  resume,
  snapshot,
  tick,
  type Intent,
  type TableState,
} from "./table";

const T0 = 1_000_000;

/** A table with these players joined in order; ids are 1, 2, 3, and so on. */
function tableWith(...names: string[]): TableState {
  let state = createTable("BCDH", T0);
  names.forEach((name, i) => {
    const result = join(state, name, `token-${i + 1}`, T0 + i);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  });
  return state;
}

/** Applies an intent that must succeed. `dice` are the values the table "rolls". */
function act(state: TableState, playerId: number, intent: Intent, dice: number[] = [], now = T0 + 1000): TableState {
  const result = applyIntent(state, playerId, intent, { now, roll: () => dice });
  if (!result.ok) throw new Error(`${intent.type} by ${playerId}: ${result.error}`);
  return result.state;
}

function attempt(state: TableState, playerId: number, intent: Intent, dice: number[] = []) {
  return applyIntent(state, playerId, intent, { now: T0 + 1000, roll: () => dice });
}

const player = (state: TableState, id: number) => state.players.find((p) => p.id === id)!;

/** Plays a whole round for one player, ending with exactly these tiles open: score = sum of `keep`. */
function finishWith(state: TableState, id: number, shuts: [number[], number[]][], deadRoll: number[]): TableState {
  for (const [dice, tiles] of shuts) state = act(act(state, id, { type: "roll", dice: dice.length as 1 | 2 }, dice), id, { type: "shut", tiles });
  return act(state, id, { type: "roll", dice: deadRoll.length as 1 | 2 }, deadRoll);
}

describe("names", () => {
  it("are 1 to 16 characters, with spaces tidied", () => {
    expect(normalizeName("  Dave   B ")).toBe("Dave B");
    expect(normalizeName("x".repeat(16))).toBe("x".repeat(16));
    expect(normalizeName("x".repeat(17))).toBeNull();
    expect(normalizeName("   ")).toBeNull();
  });

  it("get a number when someone seated has the same name, without counting toward 16", () => {
    const state = tableWith("Dave", "dave", "Dave", "x".repeat(16), "x".repeat(16));
    expect(state.players.map((p) => p.name)).toEqual(["Dave", "dave 2", "Dave 3", "x".repeat(16), `${"x".repeat(16)} 2`]);
  });

  it("are freed when a player leaves", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "leave" });
    const result = join(state, "Dave", "t", T0);
    expect(result.ok && player(result.state, 3).name).toBe("Dave");
  });

  it("are rejected when empty or too long", () => {
    expect(join(tableWith(), "", "t", T0)).toEqual({ ok: false, error: "badName" });
    expect(join(tableWith(), "x".repeat(17), "t", T0)).toEqual({ ok: false, error: "badName" });
  });
});

describe("joining", () => {
  it("makes the first player the host", () => {
    const state = tableWith("Dave", "Sue");
    expect(state.hostId).toBe(1);
  });

  it("allows 12 players, not counting anyone who left", () => {
    let state = tableWith(...Array.from({ length: MAX_PLAYERS }, (_, i) => `P${i}`));
    expect(join(state, "Late", "t", T0)).toEqual({ ok: false, error: "full" });
    state = act(state, 5, { type: "leave" });
    expect(join(state, "Late", "t", T0).ok).toBe(true);
  });

  it("puts a player who joins mid round in waiting until the next round", () => {
    let state = act(tableWith("Dave"), 1, { type: "start" });
    const result = join(state, "Late", "t", T0);
    if (!result.ok) throw new Error();
    expect(player(result.state, 2).status).toBe("waiting");
    expect(snapshot(result.state, 2).players[1].status).toBe("waiting");
  });
});

describe("coming back (PRD-0002 table)", () => {
  it("returns a player to their seat by token, mid round, where they left it", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = act(state, 2, { type: "roll", dice: 2 }, [4, 4]);
    state = disconnect(state, 2, T0 + 2000);
    const back = resume(state, "token-2", T0 + 3000);
    expect(back.ok && back.playerId).toBe(2);
    if (!back.ok) return;
    expect(player(back.state, 2).connected).toBe(true);
    expect(snapshot(back.state, 2).yourRound?.roll).toEqual([4, 4]);
  });

  it("doesn't recognize an unknown token or a seat that was left", () => {
    let state = tableWith("Dave", "Sue");
    expect(resume(state, "nope", T0)).toEqual({ ok: false, error: "unknownSeat" });
    state = act(state, 2, { type: "leave" });
    expect(resume(state, "token-2", T0)).toEqual({ ok: false, error: "unknownSeat" });
  });
});

describe("rounds", () => {
  it("can only be started and ended by the host", () => {
    let state = tableWith("Dave", "Sue");
    expect(attempt(state, 2, { type: "start" })).toEqual({ ok: false, error: "notHost" });
    state = act(state, 1, { type: "start" });
    expect(attempt(state, 1, { type: "start" })).toEqual({ ok: false, error: "illegal" });
    expect(attempt(state, 2, { type: "endRound" })).toEqual({ ok: false, error: "notHost" });
  });

  it("can't start when nobody at the table could play", () => {
    const state = disconnect(disconnect(tableWith("Dave", "Sue"), 1, T0), 2, T0);
    expect(attempt(state, 1, { type: "start" })).toEqual({ ok: false, error: "illegal" });
  });

  it("gives every connected player a fresh round; the table rolls their dice", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    expect(state.phase).toBe("round");
    expect(state.roundNumber).toBe(1);
    state = act(state, 1, { type: "roll", dice: 2 }, [6, 3]);
    expect(player(state, 1).round?.roll).toEqual([6, 3]);
    expect(player(state, 2).round?.roll).toBeNull();
  });

  it("rejects moves the rules engine rejects", () => {
    let state = act(tableWith("Dave"), 1, { type: "start" });
    expect(attempt(state, 1, { type: "shut", tiles: [9] })).toEqual({ ok: false, error: "illegal" });
    expect(attempt(state, 1, { type: "roll", dice: 1 }, [4])).toEqual({ ok: false, error: "illegal" });
    state = act(state, 1, { type: "roll", dice: 2 }, [4, 4]);
    expect(attempt(state, 1, { type: "shut", tiles: [9] })).toEqual({ ok: false, error: "illegal" });
    expect(attempt(state, 1, { type: "roll", dice: 2 }, [1, 1])).toEqual({ ok: false, error: "illegal" });
  });

  it("end by themselves when everyone has finished, with standings and a win for the low score", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    expect(state.phase).toBe("round");
    state = finishWith(state, 2, SUE_ELEVEN, [6, 6]);
    expect(state.phase).toBe("results");
    expect(state.standings?.map((s) => [s.name, s.score, s.winner])).toEqual([
      ["Dave", 10, true],
      ["Sue", 11, false],
    ]);
    expect(player(state, 1).wins).toBe(1);
    expect(player(state, 2).wins).toBe(0);
  });

  it("let ties stand: every tied low score gets a win", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = finishWith(finishWith(state, 1, DAVE_TEN, [6, 6]), 2, DAVE_TEN, [6, 6]);
    expect(state.standings?.every((s) => s.winner)).toBe(true);
    expect(state.players.map((p) => p.wins)).toEqual([1, 1]);
  });

  it("can be ended by the host, listing anyone unfinished as not finished", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    state = act(state, 1, { type: "endRound" });
    expect(state.phase).toBe("results");
    expect(state.standings?.map((s) => [s.name, s.score])).toEqual([
      ["Dave", 10],
      ["Sue", null],
    ]);
    expect(snapshot(state, 1).players.map((p) => p.status)).toEqual(["finished", "notFinished"]);
  });
});

/** Shuts 9, 8, 7, 6, and 5, leaving 1 to 4 open: a roll of 12 ends the round with a score of 10. */
const DAVE_TEN: [number[], number[]][] = [
  [[6, 3], [9]],
  [[4, 4], [8]],
  [[4, 3], [7]],
  [[3, 3], [6]],
  [[3, 2], [5]],
];
/** Shuts 9, 8, 7, 6, and 4, leaving 1, 2, 3, and 5 open: a roll of 12 ends the round with a score of 11. */
const SUE_ELEVEN: [number[], number[]][] = [
  [[6, 3], [9]],
  [[4, 4], [8]],
  [[4, 3], [7]],
  [[3, 3], [6]],
  [[2, 2], [4]],
];

describe("away players (PRD-0002)", () => {
  it("sit out a round when their phone isn't connected as it starts, and the round doesn't wait for them", () => {
    let state = disconnect(tableWith("Dave", "Sue"), 2, T0);
    state = act(state, 1, { type: "start" });
    expect(player(state, 2).status).toBe("sittingOut");
    expect(snapshot(state, 1).players[1].status).toBe("away");
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    expect(state.phase).toBe("results");
    expect(state.standings?.map((s) => s.name)).toEqual(["Dave"]);
  });

  it(`are marked away after ${AWAY_AFTER_MISSED} unfinished rounds in a row, and come back when their phone says hello`, () => {
    let state = tableWith("Dave", "Sue");
    for (let round = 0; round < AWAY_AFTER_MISSED; round++) {
      state = act(state, 1, { type: "start" });
      state = finishWith(state, 1, DAVE_TEN, [6, 6]);
      state = act(state, 1, { type: "endRound" });
    }
    expect(player(state, 2).away).toBe(true);
    state = act(state, 1, { type: "start" });
    expect(player(state, 2).status).toBe("sittingOut");
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    expect(state.phase).toBe("results");

    // Her phone says hello again when she opens it or taps it, which counts as being back.
    const back = resume(state, "token-2", T0 + 5000);
    if (!back.ok) throw new Error();
    expect(player(back.state, 2).away).toBe(false);
    expect(player(act(back.state, 1, { type: "start" }), 2).status).toBe("playing");
  });

  it("finishing a round resets the count", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = act(finishWith(state, 1, DAVE_TEN, [6, 6]), 1, { type: "endRound" });
    expect(player(state, 2).missed).toBe(1);
    state = act(state, 1, { type: "start" });
    state = finishWith(finishWith(state, 1, DAVE_TEN, [6, 6]), 2, DAVE_TEN, [6, 6]);
    expect(player(state, 2).missed).toBe(0);
    expect(player(state, 2).away).toBe(false);
  });
});

describe("leaving (PRD-0002)", () => {
  it("mid round lists the player as not finished and no longer holds up the round", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    state = act(state, 2, { type: "leave" });
    expect(state.phase).toBe("results");
    expect(state.standings?.find((s) => s.name === "Sue")).toMatchObject({ score: null, left: true });
  });

  it("keeps past wins on the tally, marked as left; a player with no wins drops off the list", () => {
    let state = act(tableWith("Dave", "Sue", "Al"), 1, { type: "start" });
    state = finishWith(finishWith(finishWith(state, 1, SUE_ELEVEN, [6, 6]), 2, DAVE_TEN, [6, 6]), 3, SUE_ELEVEN, [6, 6]);
    state = act(act(state, 2, { type: "leave" }), 3, { type: "leave" });
    const views = snapshot(state, 1).players;
    expect(views.map((p) => [p.name, p.status, p.wins])).toEqual([
      ["Dave", "finished", 0],
      ["Sue", "left", 1],
    ]);
  });

  it("by the host hands the role at once to the player seated longest", () => {
    let state = act(tableWith("Dave", "Sue", "Al"), 1, { type: "leave" });
    expect(state.hostId).toBe(2);
  });

  it("prefers a connected player when the longest seated has dropped", () => {
    let state = disconnect(tableWith("Dave", "Sue", "Al"), 2, T0);
    state = act(state, 1, { type: "leave" });
    expect(state.hostId).toBe(3);
  });

  it("by the last player leaves no host, and the next player to join becomes host", () => {
    let state = act(tableWith("Dave"), 1, { type: "leave" });
    expect(state.hostId).toBeNull();
    const result = join(state, "Sue", "t", T0);
    expect(result.ok && result.state.hostId).toBe(2);
  });
});

describe("host handoff and timers", () => {
  it("a dropped host keeps the role for a minute, then it passes to the player seated longest", () => {
    let state = disconnect(tableWith("Dave", "Sue", "Al"), 1, T0);
    expect(nextAlarm(state)).toBe(T0 + HOST_GRACE_MS);
    expect(tick(state, T0 + HOST_GRACE_MS - 1).hostId).toBe(1);
    state = tick(state, T0 + HOST_GRACE_MS);
    expect(state.hostId).toBe(2);
  });

  it("a host who comes back within the minute keeps the role", () => {
    let state = disconnect(tableWith("Dave", "Sue"), 1, T0);
    const back = resume(state, "token-1", T0 + 30_000);
    if (!back.ok) throw new Error();
    expect(tick(back.state, T0 + HOST_GRACE_MS * 5).hostId).toBe(1);
  });

  it("a returning host rejoins as a regular player", () => {
    let state = tick(disconnect(tableWith("Dave", "Sue"), 1, T0), T0 + HOST_GRACE_MS);
    const back = resume(state, "token-1", T0 + HOST_GRACE_MS + 1);
    if (!back.ok) throw new Error();
    expect(back.state.hostId).toBe(2);
    expect(snapshot(back.state, 1).isHost).toBe(false);
  });

  it("doesn't hand the role to a player who has also dropped", () => {
    let state = disconnect(disconnect(tableWith("Dave", "Sue"), 1, T0), 2, T0);
    expect(tick(state, T0 + HOST_GRACE_MS * 2).hostId).toBe(1);
  });

  it("doesn't wake for a handoff when nobody connected could take the role", () => {
    // A host alone at the table, and a host whose players have all dropped too.
    for (const state of [disconnect(tableWith("Dave"), 1, T0), disconnect(disconnect(tableWith("Dave", "Sue"), 2, T0), 1, T0)]) {
      const later = tick(state, T0 + HOST_GRACE_MS * 2);
      expect(nextAlarm(later)).toBe(later.lastActivity + CLOSE_AFTER_MS);
    }
  });

  it("wakes for the handoff once someone who could take the role connects", () => {
    let state = disconnect(disconnect(tableWith("Dave", "Sue"), 2, T0), 1, T0 + 1);
    const back = resume(state, "token-2", T0 + HOST_GRACE_MS * 2);
    if (!back.ok) throw new Error();
    expect(nextAlarm(back.state)).toBe(T0 + 1 + HOST_GRACE_MS);
    expect(tick(back.state, T0 + HOST_GRACE_MS * 2).hostId).toBe(2);
  });

  it("closes the table 2 hours after its last activity", () => {
    const state = tableWith("Dave");
    expect(nextAlarm(state)).toBe(state.lastActivity + CLOSE_AFTER_MS);
    expect(isClosed(state, state.lastActivity + CLOSE_AFTER_MS - 1)).toBe(false);
    expect(isClosed(state, state.lastActivity + CLOSE_AFTER_MS)).toBe(true);
    expect(isClosed(act(state, 1, { type: "start" }, [], state.lastActivity + 3_600_000), state.lastActivity + CLOSE_AFTER_MS)).toBe(false);
  });
});

describe("snapshots (ADR-0004)", () => {
  it("give each phone its own round, and only a summary of everyone else's", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = act(act(state, 1, { type: "roll", dice: 2 }, [6, 3]), 1, { type: "shut", tiles: [9] });
    const dave = snapshot(state, 1);
    const sue = snapshot(state, 2);
    expect(dave.yourRound?.openTiles).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(sue.yourRound?.openTiles).toHaveLength(9);
    expect(sue.players[0]).toEqual({ id: 1, name: "Dave", host: true, status: "playing", connected: true, tilesLeft: 8, score: null, wins: 0 });
    expect(JSON.stringify(sue.players)).not.toContain("openTiles");
    expect(dave.isHost).toBe(true);
    expect(sue.isHost).toBe(false);
  });

  it("show a finished player's score", () => {
    let state = act(tableWith("Dave", "Sue"), 1, { type: "start" });
    state = finishWith(state, 1, DAVE_TEN, [6, 6]);
    expect(snapshot(state, 2).players[0]).toMatchObject({ status: "finished", score: 10, tilesLeft: 4 });
  });
});
