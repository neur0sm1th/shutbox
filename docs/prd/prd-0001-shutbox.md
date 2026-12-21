# PRD-0001 Shutbox

Dec 21, 2026 · @Matt Mutz

**Status:** Phase 1 shipped on Dec 21, 2026. Amendments 1 to 3, at the end, record what changed from this plan.

## Summary

Shutbox is a free 3D version of Shut the Box, the dice game that sits on tavern bars across rural Wisconsin, built for phones and hosted at shutbox.99credits.games. It plays solo, pass-and-play, or at a shared table where friends join by scanning a QR code and everyone plays their round at once. Like Moondust Mission, it is a TypeScript web build listed on 99 Credits as an externally hosted game.

## Goals and non-goals

Shutbox should feel like the wooden box on the bar: learned in a minute, played in a minute or two, and fun with a group.

**Goals**

- Play well on a phone in a dim bar: portrait layout, one hand, large tap targets.
- Let a group play together without passing one phone around.
- Learn simple 3D on the web: one camera, one light, flipping tiles, and rolling dice.
- Keep the rules engine pure, so the same code runs in the browser and on the server.

**Non-goals**

- No wagers, pots, payments, ads, or purchases. What players bet across the bar is up to them.
- No accounts. Players at a table just type a name.
- No house rule settings in v1; common defaults only (settings come in phase 3).
- No app store builds.

## Play modes

Shutbox has three modes. Players never affect each other’s rounds, so table play needs no turn order: everyone rolls at once and the lowest score wins.

| Mode | Players | How it works |
| --- | --- | --- |
| Solo | 1 | Play a round and try to beat your best score, kept on the phone. |
| Pass-and-play | 2 to 8 on one phone | Players take rounds in order; the phone shows the standings after each. |
| Table | 2 or more, each on their own phone | One player starts a table and shows a QR code and short room code. Others scan, type a name, and play their rounds at the same time. The table shows live progress (“Dave: 4 tiles left”) and a final leaderboard. “Play again” keeps the group together. |

## Rules (v1 defaults)

Version 1 uses the most common tavern rules: nine tiles, two dice, and the lowest sum wins.

1. Tiles 1 through 9 start open. Roll two dice.
2. Shut any open tiles that add up to the roll (an 8 can shut the 8, the 5 and 3, the 1, 3, and 4, and so on).
3. Once the 7, 8, and 9 are shut, the player may choose to roll one die instead of two.
4. The round ends when no combination of open tiles matches the roll.
5. Score is the sum of the open tiles. Lowest score wins.
6. Shutting all nine tiles (“shutting the box”) scores 0 and wins outright. Tied scores stand as a tie; there is no roll-off.

## Look and feel

The board is a wooden box lined with green felt, seen from above at an angle, and kept deliberately simple: one orthographic camera, one light, and alpha fades.

- Tiles flip down with a short animation and a wooden click.
- Dice tumble and land on a result chosen before the animation starts (by the phone in solo play, by the table in table play), so the animation never decides the outcome.
- Portrait layout: board at the top, the roll button within reach of a thumb.
- Tapping a tile selects it; the shut button lights up only when the selected tiles add up to the roll. The game never points out valid combinations; players find them as they would at the bar.

## Architecture and hosting

Shutbox runs entirely on Cloudflare, like Moondust Mission and the Controller Playground: a Worker serves the game, and table play adds one Durable Object per table.

- **Client:** TypeScript and three.js, served as static assets by a Cloudflare Worker at shutbox.99credits.games. The code lives in its own public GitHub repo, neur0sm1th/shutbox.
- **Rules engine:** a pure TypeScript module (no DOM, no randomness of its own) with unit tests. The browser and the Worker run the same code.
- **Tables:** one Durable Object per table holds the players, rolls the dice, checks each move with the rules engine, and sends progress and scores to every phone over WebSockets. Server rolls keep table play fair. A Durable Object alarm closes a table and deletes its data after 2 hours with no activity.
- **Joining:** the QR code links to shutbox.99credits.games/t/CODE; the same short code can be typed in.
- **Privacy:** no accounts and no tracking. Names exist only while the table does.

## Phases

Each phase ships on its own; phase 1 is a complete game.

1. **Solo and pass-and-play:** the 3D board, dice, tile flips, rules engine, and best score kept on the phone. Listed on 99 Credits.
2. **Table play:** Durable Object tables, QR join, server rolls, and the live leaderboard.
3. **Settings:** house rules such as 10 or 12 tiles, digit scoring, when one die is allowed, tie breakers, and hints that point out valid combinations.
4. **Shake to roll:** shaking the phone rolls the dice, and the dice tumble with simulated physics. The result is still chosen first (by the phone, or by the table in table play), and the physics lands on it.

## Open questions

None at this stage.

## Amendments

### Amendment 1: Pass and play, as built (Dec 21, 2026)

Pass and play shipped with a start menu, numbered players, and a way to end a game early.

- **Start menu:** the game opens on a menu with Play solo and Pass and play. Pass and play asks for 2 to 8 players.
- **Numbered players:** players are Player 1 to Player 8, not named. Typing names on a phone at a bar adds friction; names may return with table play.
- **Turns:** each player plays one round. Between turns, the card shows that player's score and "Pass to Player N"; after the last player, "See results" opens the standings. This replaces "the phone shows the standings after each" in the Play modes table.
- **Winning:** low score wins and ties stand. A shut box scores 0, which can be tied but not beaten.
- **Ending early:** once at least two players have played, "End game" appears between turns. Only players who played are ranked, the results name anyone who didn't play, and Play again continues with just the players who were still there.
- **Best score:** solo only, since one shared phone can't tell players apart. Each set of rules keeps its own best, so phase 3 house rules won't mix with the defaults.

### Amendment 2: Playing on a phone in a bar (Dec 21, 2026)

Four additions make the game easier to play one handed, in the dark, and in a noisy room.

- **Tap targets:** a tap anywhere in a tile's column of the board selects that tile. On a 390 px wide phone, each target is about 37 by 230 px instead of the tile's own 32 px width. This is how the goal of large tap targets was met.
- **Leaving mid round:** a Menu button in the corner during play asks before leaving, with Keep playing as the main button, so a mis-tap doesn't throw away a round.
- **Dice reveal:** the roll is shown only after the 3D dice come to rest, and the buttons hide while they tumble. When the phone asks for reduced motion, the dice appear already settled.
- **Sound:** every sound is generated in code, with no audio files: a dice rattle timed to the bounces, a wooden clunk for each tile shut, a tick for each tile selected, two low notes when a round ends, and a rising arpeggio for a shut box. A Sound on or off button sits in the corner and is remembered on the phone. Where Safari supports it, the game plays as ambient audio, so it follows the silent switch and doesn't stop music already playing.

### Amendment 3: Delivery (Dec 21, 2026)

Every push to `main` now deploys, after the tests pass.

- **Continuous deployment:** Cloudflare Workers Builds watches the repo. On each push to `main` it runs `npm test && npm run build`, then `npx wrangler deploy`, and a failing test stops the deploy.
- **Branches:** work in progress goes on a branch, which pushes without deploying, and merging to `main` releases it. `npm run deploy` remains as a manual fallback (see [common commands](../ops/common-commands.md)).
