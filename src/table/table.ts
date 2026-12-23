// Table play (PRD-0002), as pure logic (ADR-0005): plain data in, new data out.
// Time (`now`, in milliseconds) and randomness (seat tokens, dice) are passed in,
// so tests can move the clock and pick exact dice. The Durable Object only stores
// this state, calls these functions, and sends each phone its snapshot (ADR-0004).
import {
  DEFAULT_OPTIONS,
  RulesError,
  applyRoll,
  canShut,
  newRound,
  score,
  shut as shutTiles,
  type RoundState,
  type RulesOptions,
} from "../rules";

export const MAX_PLAYERS = 12;
export const NAME_LIMIT = 16;
/** How long a dropped host keeps the role before it passes on. */
export const HOST_GRACE_MS = 60_000;
/** A table closes this long after its last activity. */
export const CLOSE_AFTER_MS = 2 * 60 * 60 * 1000;
/** Unfinished rounds in a row, while seated, before a player is marked away. */
export const AWAY_AFTER_MISSED = 2;

export type Phase = "lobby" | "round" | "results";

/** A player's part in the current or most recent round. */
export type RoundStatus =
  | "playing"
  | "finished"
  | "notFinished"
  /** Seated but not playing this round: away, or their phone wasn't connected when it started. */
  | "sittingOut"
  /** Joined during this round; plays from the next one. */
  | "waiting";

export interface Player {
  readonly id: number;
  /** The seat token: a secret only this player's phone knows. */
  readonly token: string;
  readonly name: string;
  readonly joinedAt: number;
  readonly connected: boolean;
  readonly disconnectedAt: number | null;
  readonly left: boolean;
  readonly away: boolean;
  /** Rounds in a row this player was in but didn't finish. */
  readonly missed: number;
  readonly wins: number;
  readonly status: RoundStatus | null;
  readonly round: RoundState | null;
}

export interface Standing {
  id: number;
  name: string;
  /** Null when the player didn't finish. */
  score: number | null;
  winner: boolean;
  left: boolean;
}

export interface TableState {
  readonly code: string;
  readonly options: RulesOptions;
  readonly phase: Phase;
  readonly roundNumber: number;
  readonly hostId: number | null;
  readonly players: readonly Player[];
  readonly nextId: number;
  readonly lastActivity: number;
  /** The last round's results; null until a round has ended. */
  readonly standings: readonly Standing[] | null;
}

export type TableError = "full" | "badName" | "unknownSeat" | "notHost" | "illegal";

export type Outcome = { ok: true; state: TableState } | { ok: false; error: TableError };
export type SeatOutcome = { ok: true; state: TableState; playerId: number } | { ok: false; error: TableError };

/** What a seated player can ask for, after the first hello (ADR-0004). */
export type Intent =
  | { type: "start" }
  | { type: "roll"; dice: 1 | 2 }
  | { type: "shut"; tiles: number[] }
  | { type: "endRound" }
  | { type: "leave" };

export function createTable(code: string, now: number, options: RulesOptions = DEFAULT_OPTIONS): TableState {
  return {
    code,
    options,
    phase: "lobby",
    roundNumber: 0,
    hostId: null,
    players: [],
    nextId: 1,
    lastActivity: now,
    standings: null,
  };
}

/** Collapses spaces and trims; null if the result is empty or longer than 16 characters. */
export function normalizeName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  const length = [...name].length;
  return length >= 1 && length <= NAME_LIMIT ? name : null;
}

/** Adds " 2", " 3", and so on when someone seated already has the name. Doesn't count toward the 16. */
export function uniqueName(state: TableState, name: string): string {
  const taken = new Set(seated(state).map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** A new player takes a seat. `token` is the random seat token the caller made for them. */
export function join(state: TableState, rawName: string, token: string, now: number): SeatOutcome {
  const name = normalizeName(rawName);
  if (name === null) return { ok: false, error: "badName" };
  if (seated(state).length >= MAX_PLAYERS) return { ok: false, error: "full" };

  const player: Player = {
    id: state.nextId,
    token,
    name: uniqueName(state, name),
    joinedAt: now,
    connected: true,
    disconnectedAt: null,
    left: false,
    away: false,
    missed: 0,
    wins: 0,
    status: state.phase === "round" ? "waiting" : null,
    round: null,
  };
  return {
    ok: true,
    playerId: player.id,
    state: {
      ...state,
      players: [...state.players, player],
      nextId: state.nextId + 1,
      hostId: state.hostId ?? player.id,
      lastActivity: now,
    },
  };
}

/** A phone comes back with its seat token. Coming back also ends being away. */
export function resume(state: TableState, token: string, now: number): SeatOutcome {
  const player = state.players.find((p) => p.token === token && !p.left);
  if (!player) return { ok: false, error: "unknownSeat" };
  return {
    ok: true,
    playerId: player.id,
    state: {
      ...update(state, player.id, { connected: true, disconnectedAt: null, away: false }),
      lastActivity: now,
    },
  };
}

/** A phone's connection dropped. The seat stays; a dropped host keeps the role for a minute. */
export function disconnect(state: TableState, playerId: number, now: number): TableState {
  const player = find(state, playerId);
  if (!player || player.left || !player.connected) return state;
  return update(state, playerId, { connected: false, disconnectedAt: now });
}

/** Applies a seated player's intent. `roll` supplies dice values: the table rolls, never the phone. */
export function applyIntent(
  state: TableState,
  playerId: number,
  intent: Intent,
  input: { now: number; roll: (count: 1 | 2) => number[] },
): Outcome {
  const player = find(state, playerId);
  if (!player || player.left) return { ok: false, error: "unknownSeat" };

  // Any tap counts as being back (PRD-0002, Away).
  const touched = { ...update(state, playerId, { away: false }), lastActivity: input.now };

  switch (intent.type) {
    case "start":
      return startRound(touched, playerId);
    case "roll":
      return roll(touched, playerId, input.roll(intent.dice));
    case "shut":
      return shut(touched, playerId, intent.tiles);
    case "endRound":
      if (touched.hostId !== playerId) return { ok: false, error: "notHost" };
      if (touched.phase !== "round") return { ok: false, error: "illegal" };
      return { ok: true, state: finishRound(touched) };
    case "leave":
      return { ok: true, state: leave(touched, playerId) };
  }
}

function startRound(state: TableState, playerId: number): Outcome {
  if (state.hostId !== playerId) return { ok: false, error: "notHost" };
  if (state.phase === "round") return { ok: false, error: "illegal" };
  // A round nobody can play would never end by itself.
  if (!state.players.some((p) => !p.left && p.connected && !p.away)) return { ok: false, error: "illegal" };
  const players = state.players.map((p): Player => {
    if (p.left) return { ...p, status: null, round: null };
    const plays = p.connected && !p.away;
    return { ...p, status: plays ? "playing" : "sittingOut", round: plays ? newRound(state.options) : null };
  });
  return {
    ok: true,
    state: { ...state, players, phase: "round", roundNumber: state.roundNumber + 1, standings: null },
  };
}

function roll(state: TableState, playerId: number, dice: number[]): Outcome {
  const player = find(state, playerId)!;
  if (state.phase !== "round" || player.status !== "playing" || !player.round) return { ok: false, error: "illegal" };
  let round: RoundState;
  try {
    round = applyRoll(player.round, dice);
  } catch (error) {
    if (error instanceof RulesError) return { ok: false, error: "illegal" };
    throw error;
  }
  return { ok: true, state: afterMove(state, playerId, round) };
}

function shut(state: TableState, playerId: number, tiles: number[]): Outcome {
  const player = find(state, playerId)!;
  if (state.phase !== "round" || player.status !== "playing" || !player.round) return { ok: false, error: "illegal" };
  if (!canShut(player.round, tiles)) return { ok: false, error: "illegal" };
  return { ok: true, state: afterMove(state, playerId, shutTiles(player.round, tiles)) };
}

function afterMove(state: TableState, playerId: number, round: RoundState): TableState {
  const changed = update(state, playerId, round.over ? { round, status: "finished", missed: 0 } : { round });
  return finishIfDone(changed);
}

/** The player leaves for good: their seat and name are freed, and their wins stay in the tally. */
function leave(state: TableState, playerId: number): TableState {
  const player = find(state, playerId)!;
  let next = update(state, playerId, {
    left: true,
    connected: false,
    away: false,
    status: player.status === "playing" ? "notFinished" : player.status,
  });
  if (next.hostId === playerId) next = { ...next, hostId: successor(next, playerId, false) };
  return finishIfDone(next);
}

/** A round ends by itself once no one is still playing. */
function finishIfDone(state: TableState): TableState {
  if (state.phase !== "round") return state;
  const stillPlaying = state.players.some((p) => !p.left && p.status === "playing");
  return stillPlaying ? state : finishRound(state);
}

/** Ends the round: unfinished players are marked, standings are set, and winners get a win. */
function finishRound(state: TableState): TableState {
  const ended = state.players.map((p): Player => {
    if (p.status !== "playing") return p;
    const missed = p.missed + 1;
    return { ...p, status: "notFinished", missed, away: p.left ? false : missed >= AWAY_AFTER_MISSED };
  });

  const inRound = ended.filter((p) => p.status === "finished" || p.status === "notFinished");
  const finishedScores = inRound.filter((p) => p.status === "finished").map((p) => score(p.round!));
  const low = finishedScores.length > 0 ? Math.min(...finishedScores) : null;

  const standings: Standing[] = inRound
    .map((p) => {
      const points = p.status === "finished" ? score(p.round!) : null;
      return { id: p.id, name: p.name, score: points, winner: points !== null && points === low, left: p.left };
    })
    .sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity) || a.id - b.id);

  const winners = new Set(standings.filter((s) => s.winner).map((s) => s.id));
  const players = ended.map((p) => (winners.has(p.id) ? { ...p, wins: p.wins + 1 } : p));
  return { ...state, players, phase: "results", standings };
}

/**
 * The player seated longest, other than `exceptId`. Connected players come first;
 * with `connectedOnly`, a dropped player is never chosen.
 */
function successor(state: TableState, exceptId: number, connectedOnly: boolean): number | null {
  const candidates = seated(state)
    .filter((p) => p.id !== exceptId && (p.connected || !connectedOnly))
    .sort((a, b) => Number(b.connected) - Number(a.connected) || a.joinedAt - b.joinedAt || a.id - b.id);
  return candidates[0]?.id ?? null;
}

/** Applies anything that happens with time: a dropped host's role passes on after a minute. */
export function tick(state: TableState, now: number): TableState {
  const host = state.hostId === null ? undefined : find(state, state.hostId);
  if (!host || host.connected || host.disconnectedAt === null) return state;
  if (now - host.disconnectedAt < HOST_GRACE_MS) return state;
  const next = successor(state, host.id, true);
  return next === null ? state : { ...state, hostId: next };
}

export function isClosed(state: TableState, now: number): boolean {
  return now - state.lastActivity >= CLOSE_AFTER_MS;
}

/**
 * When the table next needs waking: to close it, or to hand off a dropped host's role.
 * The handoff only counts while someone connected could take the role. Otherwise the
 * handoff time stays in the past, and the alarm would fire again and again until the
 * table closes. When a player connects later, saving the table sets the alarm again.
 */
export function nextAlarm(state: TableState): number {
  const close = state.lastActivity + CLOSE_AFTER_MS;
  const host = state.hostId === null ? undefined : find(state, state.hostId);
  if (host && !host.connected && host.disconnectedAt !== null && successor(state, host.id, true) !== null) {
    return Math.min(close, host.disconnectedAt + HOST_GRACE_MS);
  }
  return close;
}

// ---- Snapshots (ADR-0004) ----

export type PlayerStatus = "seated" | "playing" | "finished" | "notFinished" | "waiting" | "away" | "left";

export interface PlayerView {
  id: number;
  name: string;
  host: boolean;
  status: PlayerStatus;
  connected: boolean;
  /** Tiles still open in this player's current or last round. */
  tilesLeft: number | null;
  /** Shown once the player has finished a round. */
  score: number | null;
  wins: number;
}

export interface TableSnapshot {
  code: string;
  phase: Phase;
  roundNumber: number;
  you: number;
  isHost: boolean;
  /** Everyone seated, plus anyone who left with wins on the tally. */
  players: PlayerView[];
  standings: Standing[] | null;
  /** This phone's own round. Other players' rounds are only ever summarized. */
  yourRound: RoundState | null;
}

export function snapshot(state: TableState, playerId: number): TableSnapshot {
  const players = state.players
    .filter((p) => !p.left || p.wins > 0)
    .map(
      (p): PlayerView => ({
        id: p.id,
        name: p.name,
        host: p.id === state.hostId,
        status: viewStatus(state.phase, p),
        connected: p.connected,
        tilesLeft: p.round ? p.round.openTiles.length : null,
        score: p.status === "finished" && p.round ? score(p.round) : null,
        wins: p.wins,
      }),
    );
  return {
    code: state.code,
    phase: state.phase,
    roundNumber: state.roundNumber,
    you: playerId,
    isHost: state.hostId === playerId,
    players,
    standings: state.standings ? [...state.standings] : null,
    yourRound: find(state, playerId)?.round ?? null,
  };
}

function viewStatus(phase: Phase, p: Player): PlayerStatus {
  if (p.left) return "left";
  if (phase === "round") {
    if (p.status === "sittingOut") return "away";
    if (p.status === "playing" || p.status === "finished" || p.status === "notFinished" || p.status === "waiting") {
      return p.status;
    }
  }
  if (phase === "results" && (p.status === "finished" || p.status === "notFinished")) return p.status;
  return p.away ? "away" : "seated";
}

// ---- Helpers ----

function seated(state: TableState): Player[] {
  return state.players.filter((p) => !p.left);
}

function find(state: TableState, id: number): Player | undefined {
  return state.players.find((p) => p.id === id);
}

function update(state: TableState, id: number, changes: Partial<Player>): TableState {
  return { ...state, players: state.players.map((p) => (p.id === id ? { ...p, ...changes } : p)) };
}
