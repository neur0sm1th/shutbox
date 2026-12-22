# PRD-0002 Table play

Dec 22, 2026 · Matt Mutz

**Status:** Draft. Phase 2 of [PRD-0001](prd-0001-shutbox.md). Architecture in [ADR-0002](../adr/adr-0002-cloudflare-worker-and-durable-object-tables.md); rules in [ADR-0003](../adr/adr-0003-pure-shared-rules-engine.md).

## Summary

Table play lets a group at the bar play Shutbox together, each on their own phone. One player starts a table and shows a QR code; everyone else scans it, types a name, and joins. The host starts each round, everyone plays at the same time, and the table shows who's done and who won. No accounts, no downloads, and nothing kept after the table closes.

## Goals and non-goals

**Goals**

- Get a group playing within a minute: scan, type a name, play.
- Keep each phone to the same few taps as solo play. The host gets one extra button per round.
- Survive a bar: phones lock, people wander off, and Wi-Fi drops.
- Keep rolls fair: the table rolls the dice and checks every move (ADR-0002).

**Non-goals**

- No accounts, profiles, or saved history. A table and its names are gone 2 hours after its last activity.
- No name filter. Names are shown only to the people at the same table, who are standing together, the way names work on a bowling alley lane. A filter mostly teaches people to misspell.
- No table lock. It would add a step for every host to guard against something unlikely; invisible rate limits on joining cover it.
- No wagers, pots, or payments, as in PRD-0001.

## How a table works

1. **Start:** a player taps "Start a table" and becomes the host. Their phone shows a QR code and a 4-letter room code, and the host joins as a player too.
2. **Join:** others scan the code, or type it at shutbox.99credits.games, enter a name, and take a seat. Up to 12 players per table.
3. **Round:** the host taps "Start round." Everyone plays a normal round on their own phone at the same time; the table rolls each player's dice.
4. **Round end:** the round ends when every player who isn't away has finished (see Away). If someone stalls, the host can tap "End round"; anyone unfinished is listed as not finished.
5. **Results:** every phone shows the round's standings. Low score wins and ties stand, as in PRD-0001.
6. **Again:** the host taps "Start round" again. The table keeps a wins tally for as long as it's open.
7. **Close:** a table closes and deletes everything 2 hours after its last activity.

## Players, names, and seats

- **Names:** up to 16 characters as typed. A duplicate gets a number added by the table ("Dave 2"), which doesn't count toward the 16.
- **Late joiners:** someone who joins during a round waits and plays from the next round.
- **Seats:** joining gives the phone a random seat token. A phone keeps one seat at a time; joining another table replaces it.
- **Coming back:** reopening the table's link sends the token, and the table answers with where things stand:

| Situation | What the player sees |
| --- | --- |
| Table closed | "This table has closed," with Start a table and Play solo |
| Seat found, their round still going | Their round, exactly where they left it |
| Seat found, the table moved on | That round's results (listed as not finished), then the next round |
| Token not recognized | Joins as a new player and waits for the next round |

The phone never works out what happened; it shows the table's answer. The token also means nobody can take a seat by typing someone else's name.

- **Leaving:** the corner Menu asks "Leave this table?", with Keep playing as the main button, as in phase 1. Leaving is immediate and final. A player who leaves during a round is listed as not finished for it. Their seat is released: they drop off later rounds, their name becomes available, and the phone forgets its seat token, so reopening the link joins them as a new player. Their past wins stay in the tally, marked as left.
- **Leaving vs. dropping:** a phone that locks or loses its connection keeps its seat (see Coming back). Only tapping Leave gives a seat up.
- **Away:** a player who joins and then pockets their phone shouldn't stall the table. A player whose phone isn't connected when a round starts sits that round out as away. A player who is connected but doesn't finish two rounds in a row is marked away from then on. The table doesn't wait for away players, and lists them dimmed at the bottom. Opening the phone or tapping anything brings them back for the next round, with their seat and past wins kept. No one has to remove them.

## What players see

- **While playing:** their own board as in solo play, plus a short text list of everyone else ("Dave: 4 tiles left," "Sue: done, 12").
- **After finishing:** the same list, live, until the round ends.
- **Between rounds:** the round's standings and the wins tally. The host also sees "Start round" and the QR code, for anyone arriving late.

## Room codes

- 4 letters from an alphabet without look-alikes (no O, 0, I, or 1), easy to read aloud across a bar. About 160,000 codes.
- A code can be reused once its table closes.
- Join attempts are rate limited on the server, which discourages guessing codes and protects the Workers Free plan's daily limits (ADR-0002 Amendment 1).

## Candidates for later

- Bar TV scoreboard: a view-only page showing a table's live standings. Phase 5 or later.
- Host "remove player," if names ever become a problem.
- Small live boards for other players, instead of the text list.

## Open questions

- **Host leaves:** who can start the next round when the host is gone? Suggested: a host who taps Leave hands the role at once to the player who has been seated longest; a host whose phone drops keeps the role for a minute, then hands it off the same way.
- **Message protocol:** the messages between phones and the table (join, start round, roll, shut, end round, snapshot). An ADR, before code.
- **Testing the table:** Cloudflare's Vitest pool for Workers can run Durable Objects locally, so table logic can be tested like the rules engine. An ADR, before code.
