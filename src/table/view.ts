// How a table snapshot reads on a phone: one line per other player, the results
// title, and the wins tally. Pure, so the wording is easy to test.
import type { PlayerView, TableSnapshot } from "./table";

/** The link a QR code opens, for sharing a table by text message. */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/t/${code}`;
}

/** What goes with the link in a text message or share sheet. */
export function inviteText(code: string): string {
  return `Join my Shutbox table (code ${code}):`;
}

export function rosterLine(p: PlayerView): string {
  switch (p.status) {
    case "playing":
      return `${p.name}: ${p.tilesLeft === 1 ? "1 tile" : `${p.tilesLeft ?? 9} tiles`} left`;
    case "finished":
      return `${p.name}: done, ${p.score}`;
    case "notFinished":
      return `${p.name}: didn't finish`;
    case "waiting":
      return `${p.name}: plays next round`;
    case "away":
      return `${p.name}: away`;
    case "left":
      return `${p.name}: left`;
    default:
      return p.connected ? p.name : `${p.name} (dropped)`;
  }
}

/** Everyone else still at the table, in seat order. */
export function others(table: TableSnapshot): PlayerView[] {
  return table.players.filter((p) => p.id !== table.you && p.status !== "left");
}

export function me(table: TableSnapshot): PlayerView | undefined {
  return table.players.find((p) => p.id === table.you);
}

export function hostName(table: TableSnapshot): string | null {
  return table.players.find((p) => p.host)?.name ?? null;
}

/** "Sue wins!", "It's a tie!", or "Round over" when nobody finished. */
export function resultsTitle(table: TableSnapshot): string {
  const winners = (table.standings ?? []).filter((s) => s.winner);
  if (winners.length === 1) return winners[0].id === table.you ? "You win!" : `${winners[0].name} wins!`;
  if (winners.length > 1) return "It's a tie!";
  return "Round over";
}

/** "Wins: Sue (2), Dave (1)", most first; empty before anyone has won. Parentheses keep "Dave 2 (1)" readable. */
export function winsLine(table: TableSnapshot): string {
  const winners = table.players.filter((p) => p.wins > 0).sort((a, b) => b.wins - a.wins || a.id - b.id);
  return winners.length === 0 ? "" : `Wins: ${winners.map((p) => `${p.name} (${p.wins})`).join(", ")}`;
}
