// Pass-and-play match: players take turns on one phone, each playing one round.
// Pure, like the rules engine: plain data in, new data out, never changed in place.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export interface Match {
  /** One entry per player: their round's score, or null until they've played. */
  readonly scores: readonly (number | null)[];
  /** Index of the player whose turn it is. */
  readonly current: number;
  /** True when the game was ended early, before every player had a turn. */
  readonly ended: boolean;
}

export interface Standing {
  player: number;
  name: string;
  score: number;
  /** True for every player with the lowest score. Ties stand. */
  winner: boolean;
}

export function newMatch(players: number): Match {
  if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) {
    throw new RangeError(`A match needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players.`);
  }
  return { scores: Array<number | null>(players).fill(null), current: 0, ended: false };
}

export function playerName(index: number): string {
  return `Player ${index + 1}`;
}

/** Records the current player's score. Their turn stays current until advance. */
export function recordScore(match: Match, score: number): Match {
  if (match.ended) throw new Error("The game has ended.");
  if (match.scores[match.current] !== null) throw new Error(`${playerName(match.current)} already has a score.`);
  const scores = match.scores.map((s, i) => (i === match.current ? score : s));
  return { ...match, scores };
}

/** Passes the phone to the next player once the current one has a score. */
export function advance(match: Match): Match {
  if (match.ended) throw new Error("The game has ended.");
  if (match.scores[match.current] === null) throw new Error(`${playerName(match.current)} hasn't finished.`);
  if (match.current >= match.scores.length - 1) throw new Error("Every player has played.");
  return { ...match, current: match.current + 1 };
}

export function isLastPlayer(match: Match): boolean {
  return match.current === match.scores.length - 1;
}

export function isMatchOver(match: Match): boolean {
  return match.ended || match.scores.every((s) => s !== null);
}

function playedCount(match: Match): number {
  return match.scores.filter((s) => s !== null).length;
}

/** A game can end early once at least two players have played, so there's someone to compare. */
export function canEndMatch(match: Match): boolean {
  return !isMatchOver(match) && playedCount(match) >= 2;
}

/** Ends the game early: only players who played are ranked (for when someone walks away). */
export function endMatch(match: Match): Match {
  if (!canEndMatch(match)) throw new Error("The game can't end yet.");
  return { ...match, ended: true };
}

/** Players who never got a turn because the game ended early. */
export function skippedPlayers(match: Match): number[] {
  return match.scores.flatMap((s, player) => (s === null ? [player] : []));
}

/** Players who played, lowest score first; equal scores keep their turn order. */
export function standings(match: Match): Standing[] {
  if (!isMatchOver(match)) throw new Error("The match isn't over.");
  const played = match.scores.flatMap((score, player) => (score === null ? [] : [{ player, score }]));
  const low = Math.min(...played.map((p) => p.score));
  return played
    .map(({ player, score }) => ({ player, name: playerName(player), score, winner: score === low }))
    .sort((a, b) => a.score - b.score || a.player - b.player);
}
