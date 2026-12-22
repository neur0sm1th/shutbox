import { describe, expect, it } from "vitest";
import type { PlayerView, TableSnapshot } from "./table";
import { hostName, inviteLink, inviteText, others, resultsTitle, rosterLine, winsLine } from "./view";

const player = (over: Partial<PlayerView>): PlayerView => ({
  id: 1,
  name: "Dave",
  host: false,
  status: "seated",
  connected: true,
  tilesLeft: null,
  score: null,
  wins: 0,
  ...over,
});

const table = (over: Partial<TableSnapshot>): TableSnapshot => ({
  code: "BCDH",
  phase: "results",
  roundNumber: 1,
  you: 1,
  isHost: true,
  players: [],
  standings: null,
  yourRound: null,
  ...over,
});

describe("invites", () => {
  it("link straight to the table, with the code in the message", () => {
    expect(inviteLink("https://shutbox.99credits.games", "KCBK")).toBe("https://shutbox.99credits.games/t/KCBK");
    expect(inviteText("KCBK")).toBe("Join my Shutbox table (code KCBK):");
  });
});

describe("rosterLine", () => {
  it("says where each player stands, in a few words", () => {
    expect(rosterLine(player({ status: "playing", tilesLeft: 4 }))).toBe("Dave: 4 tiles left");
    expect(rosterLine(player({ status: "playing", tilesLeft: 1 }))).toBe("Dave: 1 tile left");
    expect(rosterLine(player({ status: "finished", score: 12 }))).toBe("Dave: done, 12");
    expect(rosterLine(player({ status: "notFinished" }))).toBe("Dave: didn't finish");
    expect(rosterLine(player({ status: "waiting" }))).toBe("Dave: plays next round");
    expect(rosterLine(player({ status: "away" }))).toBe("Dave: away");
    expect(rosterLine(player({ status: "seated" }))).toBe("Dave");
    expect(rosterLine(player({ status: "seated", connected: false }))).toBe("Dave (dropped)");
  });
});

describe("table summaries", () => {
  const players = [
    player({ id: 1, name: "Dave", host: true, wins: 1 }),
    player({ id: 2, name: "Sue", wins: 2 }),
    player({ id: 3, name: "Al", status: "left" }),
  ];

  it("lists everyone else still at the table", () => {
    expect(others(table({ players })).map((p) => p.name)).toEqual(["Sue"]);
  });

  it("names the host and tallies wins, most first", () => {
    expect(hostName(table({ players }))).toBe("Dave");
    expect(winsLine(table({ players }))).toBe("Wins: Sue (2), Dave (1)");
    expect(winsLine(table({ players: [player({})] }))).toBe("");
  });

  it("titles the results", () => {
    const standing = (id: number, name: string, winner: boolean) => ({ id, name, score: winner ? 5 : 9, winner, left: false });
    expect(resultsTitle(table({ standings: [standing(2, "Sue", true), standing(1, "Dave", false)] }))).toBe("Sue wins!");
    expect(resultsTitle(table({ standings: [standing(1, "Dave", true)] }))).toBe("You win!");
    expect(resultsTitle(table({ standings: [standing(1, "Dave", true), standing(2, "Sue", true)] }))).toBe("It's a tie!");
    expect(resultsTitle(table({ standings: [] }))).toBe("Round over");
  });
});
