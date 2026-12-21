# ADR-0001: Use three.js for rendering

- **Status:** Accepted
- **Date:** 2026-12-21
- **Related:** PRD-0001 Shutbox

## Decision

Shutbox draws its 3D board, tiles, and dice with three.js.

## Context

Shutbox needs a small 3D scene that runs well in a phone browser: one orthographic camera, one light, a felt-lined box, nine tiles that flip, two dice, and alpha fades. The choices were hand-written WebGL, three.js, or a full engine such as Babylon.js or PlayCanvas.

## Why three.js

- It covers everything the scene needs (orthographic camera, directional light, meshes, materials, and transparency) with very little code.
- It stays light: Vite bundles only the parts Shutbox imports.
- It's the most widely used way to do 3D on the web, so examples are easy to find and the skills carry over to later games.
- TypeScript types are available, which fits the rest of the codebase.

## Consequences

- three.js becomes one runtime dependency. Pin its version and update on purpose, not by accident.
- Only the client imports three.js. The rules engine and the Worker never do, so they stay free of rendering code.
- Through phase 3, dice are animated, not simulated: each roll's result is chosen first, and the animation lands on it. Phase 4 adds physics, still landing on the chosen result, and will get its own ADR.

## Alternatives considered

- **Hand-written WebGL:** more code to write and maintain, with no benefit at this scale.
- **Babylon.js or PlayCanvas:** full game engines, far more than a dice tray needs.
