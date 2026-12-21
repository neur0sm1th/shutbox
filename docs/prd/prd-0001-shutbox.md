# PRD-0001 Shutbox

Dec 21, 2026 · @Matt Mutz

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
