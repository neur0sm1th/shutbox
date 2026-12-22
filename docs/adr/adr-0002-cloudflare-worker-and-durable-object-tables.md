# ADR-0002: Host on a Cloudflare Worker, with one Durable Object per table

- **Status:** Accepted
- **Date:** 2026-12-21
- **Related:** PRD-0001 Shutbox, ADR-0001

## Decision

A Cloudflare Worker serves Shutbox at shutbox.99credits.games. Table play (phase 2) uses one Durable Object per table. The Durable Object holds the players, rolls the dice, checks each move with the shared rules engine, and talks to every phone over a WebSocket. An alarm closes a table and deletes its data after 2 hours with no activity.

## Context

Moondust Mission and the Controller Playground already run as Cloudflare Workers, and the 99credits.games zone is on Cloudflare. Table play needs one place per table that every phone connects to, that keeps state between messages, and that lasts about as long as a night at the bar.

## Why a Worker and Durable Objects

- **Same hosting as the other web games:** no new servers to run, and deploys work the same way.
- **One table, one instance:** every phone at a table reaches the same Durable Object, so there's no shared database and no locking.
- **Cheap when idle:** with the WebSocket Hibernation API, phones stay connected between rolls while the table sleeps.
- **Fair rolls:** the table generates the dice with `crypto.getRandomValues()`, so no phone can fake a roll.
- **Cleanup built in:** the alarm sets the table's lifetime, and a table deletes its own data when it closes.

## Consequences

- Phase 1 (solo and pass-and-play) is static assets only and never touches a Durable Object.
- The rules engine must run in the Workers runtime as well as the browser: no DOM or Node APIs.
- A table's short code maps to its Durable Object by name. Codes must not repeat while a table is still open.
- Messages between phones and the table (join, roll, shut, done, score) carry a protocol version, so an old browser tab fails cleanly after an update.
- Table storage uses the SQLite backend, which Cloudflare recommends for new Durable Object classes.
- Before phase 2, confirm what the Cloudflare plan allows for Durable Objects and what it costs.

## Alternatives considered

- **ASP.NET Core SignalR on the VPS:** familiar, but it puts a phone game on the server that runs Encore, Verdex, VinFile, and 99 Credits, and adds one more thing to watch.
- **Peer to peer over WebRTC:** no server needed, but one player's phone would host the table, could fake rolls, and would drop everyone if it left.
- **Workers KV with polling:** eventually consistent, too slow for live play, and wasteful.

## Amendments

### Amendment 1: Plan check (Dec 22, 2026)

SQLite-backed Durable Objects are available on the Workers Free plan (since April 2025), and table play fits well inside its limits: 100,000 requests and 13,000 GB-s per day, plus 5 GB of storage. Expected use is under 1,000 requests a day. Exceeding a free limit fails rather than bills, so the worst case is table play pausing until the next day. The SQLite backend this ADR chose is the only kind the Free plan allows.
