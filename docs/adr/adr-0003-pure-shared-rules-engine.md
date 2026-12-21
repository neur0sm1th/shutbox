# ADR-0003: One pure rules engine, shared by the browser and the Worker

- **Status:** Accepted
- **Date:** 2026-12-21
- **Related:** PRD-0001 Shutbox, ADR-0001, ADR-0002

## Decision

All of Shutbox's game rules live in one pure TypeScript module, `src/rules`. It has no DOM, Node APIs, three.js, clock, or random numbers of its own. The browser and the Worker import the same module.

## Context

The rules run on the phone in phase 1, and the table's Durable Object checks every move in phase 2 (ADR-0002). Phase 3 adds house rules. One set of rules has to behave the same in all of those places and be easy to test.

## Design

- **State is plain data:** open tiles, the current roll, how many dice may be rolled, and whether the round is over. It serializes to JSON, so it can go over a WebSocket and into Durable Object storage unchanged.
- **Functions return new state and never change the old:** for example `newRound(options)`, `applyRoll(state, dice)`, `canShut(state, tiles)`, `shut(state, tiles)`, `canRollOneDie(state)`, `isOver(state)`, and `score(state)`.
- **Dice come from the caller:** the phone rolls its own dice in solo play, and the table rolls with `crypto.getRandomValues()`. The engine only checks and applies the values it's given, which keeps tests repeatable.
- **Options exist from day one:** a rules options object (tile count, when one die is allowed, scoring method) is passed in from the start, holding the v1 defaults. Phase 3 adds choices without changing callers.
- **Tests with Vitest:** nine tiles make only 512 possible sets of open tiles, so the tests can check every set against every roll.

## Consequences

- Rendering, input, and networking all call the engine. Nothing else decides what's legal.
- The engine knows nothing about players or turn order. Pass-and-play and tables handle that themselves.
- A table sends its rules options to each phone when it joins, so every phone and the table play by the same rules.

## Alternatives considered

- **Rules only on the phone, with the table trusting what it's told:** simpler, but any player could fake a move or a score.
- **Separate rules code for the browser and the Worker:** two copies would drift apart over time.
