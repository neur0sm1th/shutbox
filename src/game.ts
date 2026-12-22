// Connects the rules engine (ADR-0003) to the board and the controls, and runs the
// menus: solo play, or pass and play on one phone (src/match.ts).
// The rules decide what's legal; this file keeps the round, the selection, and the match.
import type { Sound } from "./audio/sound";
import { rollDice } from "./dice";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  advance,
  canEndMatch,
  endMatch,
  isLastPlayer,
  newMatch,
  playerName,
  recordScore,
  skippedPlayers,
  standings,
  type Match,
} from "./match";
import {
  applyRoll,
  canRollOneDie,
  canShut,
  isBoxShut,
  newRound,
  rollTotal,
  score,
  shut,
  type RoundState,
} from "./rules";
import type { Board, TileView } from "./scene/board";
import { rollSeconds } from "./scene/dice3d";
import type { ScoreResult, ScoreStore } from "./scores";
import { isValidCode, normalizeCode } from "./table/codes";
import type { CardAction, CardView, Hud, HudView } from "./ui/hud";

type Screen = "menu" | "setup" | "play" | "leaving" | "results" | "joinCode";

export class Game {
  private state: RoundState = newRound();
  private selected = new Set<number>();
  /** True while the dice are tumbling. */
  private busy = false;
  private screen: Screen = "menu";
  /** The pass-and-play match, or null in solo play. */
  private match: Match | null = null;
  private playerCount = MIN_PLAYERS;
  /** Solo only: the best score result for the round that just ended. */
  private result: ScoreResult | null = null;

  constructor(
    private readonly board: Board,
    private readonly hud: Hud,
    private readonly scores: ScoreStore,
    private readonly sound: Sound,
    /** Hands off to table play (PRD-0002): a room code to join, or null to start a new table. */
    private readonly onTable: (code: string | null) => void,
  ) {}

  /** Shows the menu, for when the game opens or a player comes back from a table. */
  showMenu(): void {
    this.match = null;
    this.screen = "menu";
    this.joinError = "";
    this.resetBoard();
    this.render();
  }

  private joinError = "";
  private joinValue = "";

  async roll(count: 1 | 2): Promise<void> {
    if (this.screen !== "play" || this.busy || this.state.over || this.state.roll !== null) return;
    if (count === 1 && !canRollOneDie(this.state)) return;
    const dice = rollDice(count);
    // The result is chosen first; the dice land on it, and only then is it revealed.
    this.busy = true;
    this.selected.clear();
    this.render();
    this.sound.rattle(rollSeconds(), dice.length);
    await this.board.tossDice(dice);
    this.state = applyRoll(this.state, dice);
    this.busy = false;
    if (this.state.over) this.sound.roundOver();
    this.recordIfOver();
    this.render();
  }

  toggle(tile: number): void {
    const { state } = this;
    if (this.screen !== "play" || this.busy || state.over || state.roll === null) return;
    if (!state.openTiles.includes(tile)) return;
    if (!this.selected.delete(tile)) this.selected.add(tile);
    this.sound.select();
    this.render();
  }

  shutSelected(): void {
    if (this.screen !== "play" || this.busy) return;
    const tiles = [...this.selected];
    if (!canShut(this.state, tiles)) return;
    this.state = shut(this.state, tiles);
    this.selected.clear();
    this.sound.shut(tiles.length);
    if (isBoxShut(this.state)) this.sound.shutTheBox();
    this.recordIfOver();
    this.render();
  }

  /** Handles a button on the card over the board: menus, between turns, and results. */
  onCard(action: CardAction, value?: string): void {
    if (this.busy) return;
    switch (action) {
      case "startTable":
        this.onTable(null);
        return;
      case "joinTable":
        this.screen = "joinCode";
        this.joinError = "";
        break;
      case "joinCode": {
        const code = normalizeCode(value ?? "");
        this.joinValue = code;
        if (!isValidCode(code)) {
          this.joinError = "Room codes are 4 letters, like KXRB.";
          break;
        }
        this.onTable(code);
        return;
      }
      case "solo":
        this.match = null;
        this.startRound();
        break;
      case "pass":
        this.screen = "setup";
        break;
      case "fewer":
        this.playerCount = Math.max(MIN_PLAYERS, this.playerCount - 1);
        break;
      case "more":
        this.playerCount = Math.min(MAX_PLAYERS, this.playerCount + 1);
        break;
      case "start":
        this.match = newMatch(this.playerCount);
        this.startRound();
        break;
      case "next":
        if (this.match) this.match = advance(this.match);
        this.startRound();
        break;
      case "results":
        this.screen = "results";
        break;
      case "end":
        if (this.match && canEndMatch(this.match)) {
          this.match = endMatch(this.match);
          this.screen = "results";
        }
        break;
      case "leave":
        if (this.screen === "play" && !this.state.over) this.screen = "leaving";
        break;
      case "resume":
        if (this.screen === "leaving") this.screen = "play";
        break;
      case "again":
        // After an early end, play again with just the players who were still there.
        // Only later turns can be skipped, so those players keep their numbers.
        if (this.match) {
          const players = this.match.scores.length - skippedPlayers(this.match).length;
          this.match = newMatch(players);
        }
        this.startRound();
        break;
      case "menu":
        this.match = null;
        this.screen = "menu";
        this.resetBoard();
        break;
    }
    this.render();
  }

  private startRound(): void {
    this.screen = "play";
    this.resetBoard();
  }

  private resetBoard(): void {
    this.board.clearDice();
    this.state = newRound(this.state.options);
    this.selected.clear();
    this.result = null;
  }

  private recordIfOver(): void {
    if (!this.state.over) return;
    const points = score(this.state);
    if (this.match) {
      if (this.match.scores[this.match.current] === null) this.match = recordScore(this.match, points);
    } else if (this.result === null) {
      this.result = this.scores.record(points);
    }
  }

  render(): void {
    const tiles = new Map<number, TileView>();
    for (let n = 1; n <= this.state.options.tileCount; n++) {
      tiles.set(n, { open: this.state.openTiles.includes(n), selected: this.selected.has(n) });
    }
    this.board.update(tiles);
    this.hud.update(this.view());
  }

  private view(): HudView {
    const { state } = this;
    const selection = [...this.selected];
    const base: HudView = {
      turn: this.match && this.screen === "play" ? `${playerName(this.match.current)}'s turn` : "",
      message: "",
      detail: "",
      busy: false,
      rolling: state.roll === null,
      canRollOneDie: canRollOneDie(state),
      canShut: canShut(state, selection),
      canLeave: this.screen === "play" && !this.busy && !state.over,
      soundOn: this.sound.enabled,
      card: null,
    };

    if (this.screen === "menu") return { ...base, card: this.menuCard() };
    if (this.screen === "joinCode") return { ...base, card: this.joinCard() };
    if (this.screen === "setup") return { ...base, card: this.setupCard() };
    if (this.screen === "results") return { ...base, card: this.resultsCard() };
    if (this.screen === "leaving") return { ...base, turn: "", card: this.leavingCard() };
    if (this.busy) return { ...base, busy: true, canShut: false, message: "Rolling…" };
    if (state.over) return { ...base, card: this.roundOverCard() };

    if (state.roll === null) {
      const fresh = state.openTiles.length === state.options.tileCount;
      return {
        ...base,
        message: fresh ? "Roll to start." : "Roll again.",
        detail: base.canRollOneDie
          ? `${formatList(state.options.oneDieAfterShut.map(String))} are shut, so you may roll one die.`
          : "",
      };
    }

    const total = rollTotal(state.roll);
    return {
      ...base,
      message: `You rolled ${total}.`,
      detail:
        selection.length === 0 ? `Tap tiles that add up to ${total}.` : `Selected ${rollTotal(selection)} of ${total}.`,
    };
  }

  private menuCard(): CardView {
    return {
      title: "Shutbox",
      note: "Roll the dice, shut tiles that add up to the roll, and try to shut the box. Low score wins.",
      actions: [
        { id: "solo", label: "Play solo" },
        { id: "pass", label: "Pass and play", secondary: true },
        { id: "startTable", label: "Start a table", secondary: true },
        { id: "joinTable", label: "Join a table", secondary: true },
      ],
    };
  }

  private joinCard(): CardView {
    return {
      title: "Join a table",
      note: "Type the 4-letter code from the host's phone, or scan their QR code.",
      input: {
        label: "Room code",
        value: this.joinValue,
        maxLength: 4,
        placeholder: "KXRB",
        uppercase: true,
        error: this.joinError || undefined,
      },
      actions: [
        { id: "joinCode", label: "Join", submit: true },
        { id: "menu", label: "Back", secondary: true },
      ],
    };
  }

  private setupCard(): CardView {
    return {
      title: "Pass and play",
      note: "Take turns on this phone. Everyone plays one round, and low score wins.",
      stepper: {
        label: "Players",
        value: this.playerCount,
        canDecrease: this.playerCount > MIN_PLAYERS,
        canIncrease: this.playerCount < MAX_PLAYERS,
      },
      actions: [
        { id: "start", label: "Start" },
        { id: "menu", label: "Back", secondary: true },
      ],
    };
  }

  private roundOverCard(): CardView {
    const { state } = this;
    const points = score(state);
    const boxShut = isBoxShut(state);
    const note = boxShut ? "Every tile is down." : `No open tiles add up to ${rollTotal(state.roll ?? [])}.`;

    if (!this.match) {
      return {
        title: boxShut ? "Shut the box!" : "Round over",
        score: points,
        note: boxShut ? "Every tile is down. That's an automatic win." : note,
        best: this.result
          ? this.result.isNewBest
            ? { text: "New best score!", highlight: true }
            : { text: `Best: ${this.result.best}`, highlight: false }
          : undefined,
        actions: [
          { id: "again", label: "Play again" },
          { id: "menu", label: "Menu", secondary: true },
        ],
      };
    }

    const name = playerName(this.match.current);
    return {
      title: boxShut ? `${name} shut the box!` : `${name}'s round is over`,
      score: points,
      note,
      actions: isLastPlayer(this.match)
        ? [{ id: "results", label: "See results" }]
        : [
            { id: "next", label: `Pass to ${playerName(this.match.current + 1)}` },
            ...(canEndMatch(this.match) ? [{ id: "end" as const, label: "End game", secondary: true }] : []),
          ],
    };
  }

  private leavingCard(): CardView {
    return this.match
      ? {
          title: "Leave this game?",
          note: "The game ends here, and no one wins.",
          actions: [
            { id: "resume", label: "Keep playing" },
            { id: "menu", label: "Leave", secondary: true },
          ],
        }
      : {
          title: "Leave this round?",
          note: "This round's score won't count.",
          actions: [
            { id: "resume", label: "Keep playing" },
            { id: "menu", label: "Leave", secondary: true },
          ],
        };
  }

  private resultsCard(): CardView {
    const match = this.match!;
    const rows = standings(match);
    const winners = rows.filter((row) => row.winner);
    const skipped = skippedPlayers(match).map(playerName);
    const outcome =
      winners.length === 1
        ? `Low score of ${winners[0].score}.`
        : `${formatList(winners.map((w) => w.name))} tie at ${winners[0].score}.`;
    const absent = skipped.length === 0 ? "" : ` ${formatList(skipped)} didn't play.`;
    return {
      title: winners.length === 1 ? `${winners[0].name} wins!` : "It's a tie!",
      note: outcome + absent,
      rows: rows.map((row) => ({ name: row.name, value: String(row.score), highlight: row.winner })),
      actions: [
        { id: "again", label: "Play again" },
        { id: "menu", label: "Menu", secondary: true },
      ],
    };
  }
}

/** "7, 8, and 9" */
function formatList(items: readonly string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
