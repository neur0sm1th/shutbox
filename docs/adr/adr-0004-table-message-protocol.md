# ADR-0004: Table message protocol

- **Status:** Proposed
- **Date:** 2026-12-22
- **Related:** PRD-0002 Table play, ADR-0002, ADR-0003

## Decision

Each phone at a table holds one WebSocket to the table's Durable Object and exchanges small JSON messages. Phones send **intents** (what the player wants to do); the table checks each one and answers by sending every phone a full **snapshot** of the table as that phone should see it. Phones never send dice values and never decide what's legal.

## Context

PRD-0002 needs live progress, host controls, reconnecting to a seat, leaving, and away players, all over flaky bar Wi-Fi. The table is the source of truth (ADR-0002), and the rules engine is shared by the phone and the table (ADR-0003).

## Endpoints

- `POST /api/tables` creates a table and returns its room code. The Worker picks a random 4-letter code and asks that code's Durable Object to claim it; if the code is already in use, it tries another.
- `GET /api/tables/{code}/ws` opens the WebSocket. The Worker routes it to the Durable Object named by the code.
- `/t/{code}` is the page a QR code opens; it's the game itself, which then opens the WebSocket.

## Messages

Every message is a JSON object with `v` (the protocol version, starting at 1) and `type`.

**Phone to table**

| Type | Carries | Who |
| --- | --- | --- |
| `hello` | `seat` token to return to a seat, or `name` to join | Anyone, first message |
| `start` | | Host |
| `roll` | `dice`: 1 or 2 | Player in a round |
| `shut` | `tiles` | Player in a round |
| `endRound` | | Host |
| `leave` | | Anyone seated |

**Table to phone**

| Type | Carries |
| --- | --- |
| `welcome` | The phone's `seat` token, sent once after joining |
| `state` | A snapshot: room code, round number, phase (lobby, round, or results), who the host is, every player's name, status, tiles left, score, and wins, the last round's standings, and this phone's own round state |
| `error` | A `code` (such as `closed`, `full`, `notHost`, `illegal`, or `version`) and a message to show |

## Why snapshots

- **One path for everything:** joining, reconnecting, and every move end the same way, with the phone drawing the latest snapshot. Reconnecting needs no special catch-up logic, which is what PRD-0002's Coming back table relies on.
- **No ordering bugs:** a lost or late message can't leave a phone out of step, because the next snapshot replaces everything.
- **Small enough:** with 12 players at most, a snapshot is a few kilobytes at most.

## Consequences

- Each phone gets its own snapshot: everyone's summary plus that phone's own round state. Other players' rounds are only summarized.
- A `roll` is answered with a snapshot that already holds the dice values. The phone tosses its 3D dice to those values and reveals the result when they land, as in solo play.
- Anything invalid (a move the rules engine rejects, a host action from someone who isn't host, an unknown seat) gets an `error` back and changes nothing.
- When the protocol changes in a breaking way, `v` goes up. A table that receives an older `v` answers `error` with code `version`, and the phone asks the player to reload.
- The seat token lives on the phone in `localStorage` as one record, the room code and token, so a phone holds one seat at a time (PRD-0002).
- One Durable Object alarm serves two timers, whichever comes first: closing the table 2 hours after its last activity, and the one-minute host handoff.
- The Worker limits how fast one client can try room codes; the exact mechanism is an implementation detail.

## Alternatives considered

- **Events instead of snapshots** (send only what changed): smaller messages, but every phone must apply every event in order, and reconnecting needs a separate catch-up path.
- **Phones sending results** (dice values or final scores): simpler for the table, but any player could fake a roll or a score.
- **HTTP polling instead of WebSockets:** simpler to debug, but slower to show progress, and every poll counts against the Workers Free plan's daily requests.
