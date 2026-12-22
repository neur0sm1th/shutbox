# ADR-0005: Testing table play

- **Status:** Accepted
- **Date:** 2026-12-22
- **Related:** PRD-0002 Table play, ADR-0002, ADR-0003, ADR-0004

## Decision

Table play is split into two layers and each is tested the way that suits it:

1. **Pure table logic** in `src/table`: seats, rounds, away players, leaving, host handoff, standings, the wins tally, and building each phone's snapshot. Plain data in and out, like the rules engine and `match.ts`, tested with plain Vitest, exhaustively where possible.
2. **A thin Durable Object** in `worker/`: it accepts WebSockets, parses messages, calls the pure logic, saves the result, sends snapshots, and sets the alarm. It has no game rules of its own and gets a small set of integration tests with Cloudflare's Vitest pool for Workers, which runs Durable Objects locally in the Workers runtime.

## Context

The rules engine's tests check every possible case in under a second (ADR-0003), and that habit has caught real bugs before they shipped. Table play adds timing (away players, host handoff, closing after 2 hours), several players at once, and Durable Object storage and alarms. Testing all of that only through a running Durable Object would be slow and hard to make exhaustive.

## How the pure logic stays testable

- **Time is passed in:** functions take `now` as an argument, so a test can move an hour ahead by passing a bigger number. No fake timers, no waiting.
- **Randomness is passed in:** dice values and room codes come from the caller, as in ADR-0003. The Durable Object uses `crypto.getRandomValues()`; tests pass fixed values.
- **Messages are plain data:** each ADR-0004 intent is a function taking the table state and returning the new state, or a rejection with an `error` code.

## What gets tested where

| Layer | Tool | Examples |
| --- | --- | --- |
| Pure table logic | Vitest | Every intent from every phase; host-only actions rejected for others; round ends when every player who isn't away has finished; away after two unfinished rounds; handoff after a minute or at once on Leave; snapshots never include another player's round state |
| Invariants | Vitest, seeded random play | Thousands of random tables (joins, moves, drops, leaves, time passing) from fixed seeds, checking after every step that the table has at most one host, the host is seated and hasn't left, and scores match the rules engine |
| Durable Object | Vitest pool for Workers | Create a table and join two phones; a roll reaches both as snapshots; reconnect with a seat token; an unknown code is refused; the alarm closes the table and deletes its storage |

## Consequences

- Most phase 2 tests run in plain Vitest alongside the existing 53, just as fast.
- The Durable Object tests need their own Vitest project and configuration, since they run in the Workers runtime rather than Node. `npm test` runs both, so Workers Builds still blocks a deploy on any failure.
- Before writing code, confirm the current version of Cloudflare's Vitest pool works with the project's Vitest version and runs in the Workers Builds environment.
- Seeded random tests are repeatable: a failure prints its seed, and that seed replays the exact same game.

## Alternatives considered

- **Test everything through the Durable Object:** closest to production, but slower, and timing cases would need fake timers or real waits.
- **Mock the Durable Object APIs by hand:** fast, but the mocks drift from how Cloudflare actually behaves, especially storage and alarms.
- **Only test the pure logic:** leaves the WebSocket, storage, and alarm code untested until production.

## Amendments

### Amendment 1: Package rename (Dec 22, 2026)

Cloudflare renamed the Workers Vitest integration from `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin` (version 1, August 2026). The old name supports only Vitest 4; this project is on Vitest 5.1.2, which the new package supports (1.13.2: Vitest ^4.1.0 or ^5.0.0). The Durable Object tests use `@cloudflare/vitest-plugin`, configured with its `cloudflareTest()` Vite plugin. The approach in this ADR is unchanged.
