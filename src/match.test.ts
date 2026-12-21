import { describe, expect, it } from "vitest";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  advance,
  canEndMatch,
  endMatch,
  isLastPlayer,
  isMatchOver,
  newMatch,
  playerName,
  recordScore,
  skippedPlayers,
  standings,
  type Match,
} from "./match";

/** Plays a whole match with these scores, in turn order. */
function play(scores: number[]): Match {
  let match = newMatch(scores.length);
  scores.forEach((score, i) => {
    match = recordScore(match, score);
    if (i < scores.length - 1) match = advance(match);
  });
  return match;
}

describe("newMatch", () => {
  it("starts with Player 1 and no scores", () => {
    expect(newMatch(3)).toEqual({ scores: [null, null, null], current: 0, ended: false });
    expect(playerName(0)).toBe("Player 1");
  });

  it("allows 2 to 8 players only", () => {
    expect(() => newMatch(MIN_PLAYERS)).not.toThrow();
    expect(() => newMatch(MAX_PLAYERS)).not.toThrow();
    for (const bad of [0, 1, 9, 2.5]) expect(() => newMatch(bad)).toThrow(RangeError);
  });
});

describe("turns", () => {
  it("records each player's score and passes the phone in order", () => {
    let match = recordScore(newMatch(2), 14);
    expect(match.scores).toEqual([14, null]);
    expect(isLastPlayer(match)).toBe(false);
    match = advance(match);
    expect(match.current).toBe(1);
    expect(isLastPlayer(match)).toBe(true);
    expect(isMatchOver(match)).toBe(false);
    match = recordScore(match, 9);
    expect(isMatchOver(match)).toBe(true);
  });

  it("refuses to pass the phone before the current player finishes", () => {
    expect(() => advance(newMatch(2))).toThrow();
  });

  it("refuses a second score for the same turn", () => {
    expect(() => recordScore(recordScore(newMatch(2), 5), 6)).toThrow();
  });

  it("refuses to pass the phone after the last player", () => {
    expect(() => advance(play([3, 4]))).toThrow();
  });

  it("never changes the match it is given", () => {
    const match = newMatch(2);
    recordScore(match, 7);
    expect(match.scores).toEqual([null, null]);
  });
});

describe("standings", () => {
  it("ranks the lowest score first and marks the winner", () => {
    expect(standings(play([17, 4, 22]))).toEqual([
      { player: 1, name: "Player 2", score: 4, winner: true },
      { player: 0, name: "Player 1", score: 17, winner: false },
      { player: 2, name: "Player 3", score: 22, winner: false },
    ]);
  });

  it("lets ties stand, in turn order", () => {
    const rows = standings(play([9, 12, 9]));
    expect(rows.map((r) => [r.name, r.winner])).toEqual([
      ["Player 1", true],
      ["Player 3", true],
      ["Player 2", false],
    ]);
  });

  it("treats a shut box as a score of 0 that can be tied", () => {
    expect(standings(play([0, 0])).every((r) => r.winner)).toBe(true);
  });

  it("isn't available until everyone has played", () => {
    expect(() => standings(recordScore(newMatch(2), 3))).toThrow();
  });
});

describe("ending a game early", () => {
  /** Players 1 and 2 have played; it's Player 3's turn. */
  function waitingOnPlayer3(): Match {
    return advance(recordScore(advance(recordScore(newMatch(3), 14)), 9));
  }

  it("isn't allowed until two players have played", () => {
    expect(canEndMatch(newMatch(3))).toBe(false);
    expect(canEndMatch(recordScore(newMatch(3), 5))).toBe(false);
    expect(() => endMatch(recordScore(newMatch(3), 5))).toThrow();
    expect(canEndMatch(waitingOnPlayer3())).toBe(true);
  });

  it("isn't needed once everyone has played", () => {
    expect(canEndMatch(play([3, 4]))).toBe(false);
  });

  it("ranks only the players who played and names who didn't", () => {
    const ended = endMatch(waitingOnPlayer3());
    expect(isMatchOver(ended)).toBe(true);
    expect(standings(ended).map((r) => [r.name, r.score, r.winner])).toEqual([
      ["Player 2", 9, true],
      ["Player 1", 14, false],
    ]);
    expect(skippedPlayers(ended)).toEqual([2]);
  });

  it("takes no more scores or turns once ended", () => {
    const ended = endMatch(waitingOnPlayer3());
    expect(() => recordScore(ended, 3)).toThrow();
    expect(() => advance(ended)).toThrow();
  });
});
