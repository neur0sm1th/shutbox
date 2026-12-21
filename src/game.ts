// Connects the rules engine (ADR-0003) to the board and the controls.
// The rules decide what's legal; this file only keeps the round and the current selection.
import { rollDice } from "./dice";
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
import type { ScoreResult, ScoreStore } from "./scores";
import type { Board, TileView } from "./scene/board";
import type { Hud, HudView } from "./ui/hud";

export class Game {
  private state: RoundState = newRound();
  private selected = new Set<number>();
  /** True while the dice are tumbling. */
  private busy = false;
  /** The best score result for the round that just ended, once it's recorded. */
  private result: ScoreResult | null = null;

  constructor(
    private readonly board: Board,
    private readonly hud: Hud,
    private readonly scores: ScoreStore,
  ) {
    board.onTileTap((tile) => this.toggle(tile));
    this.render();
  }

  async roll(count: 1 | 2): Promise<void> {
    if (this.busy || this.state.over || this.state.roll !== null) return;
    if (count === 1 && !canRollOneDie(this.state)) return;
    const dice = rollDice(count);
    // The result is chosen first; the dice land on it, and only then is it revealed.
    this.busy = true;
    this.selected.clear();
    this.render();
    await this.board.tossDice(dice);
    this.state = applyRoll(this.state, dice);
    this.busy = false;
    this.recordIfOver();
    this.render();
  }

  toggle(tile: number): void {
    const { state } = this;
    if (this.busy || state.over || state.roll === null || !state.openTiles.includes(tile)) return;
    if (!this.selected.delete(tile)) this.selected.add(tile);
    this.render();
  }

  shutSelected(): void {
    if (this.busy) return;
    const tiles = [...this.selected];
    if (!canShut(this.state, tiles)) return;
    this.state = shut(this.state, tiles);
    this.selected.clear();
    this.recordIfOver();
    this.render();
  }

  playAgain(): void {
    if (this.busy) return;
    this.board.clearDice();
    this.state = newRound(this.state.options);
    this.result = null;
    this.selected.clear();
    this.render();
  }

  private recordIfOver(): void {
    if (this.state.over && this.result === null) this.result = this.scores.record(score(this.state));
  }

  private render(): void {
    const tiles = new Map<number, TileView>();
    for (let n = 1; n <= this.state.options.tileCount; n++) {
      tiles.set(n, { open: this.state.openTiles.includes(n), selected: this.selected.has(n) });
    }
    this.board.update(tiles);
    this.hud.update(this.view());
  }

  private bestLine(): { best: number | null; newBest: boolean } {
    return { best: this.result?.best ?? this.scores.best(), newBest: this.result?.isNewBest ?? false };
  }

  private view(): HudView {
    const { state } = this;
    const selection = [...this.selected];
    const base = {
      busy: false,
      rolling: state.roll === null,
      canRollOneDie: canRollOneDie(state),
      canShut: canShut(state, selection),
    };

    if (this.busy) {
      return { ...base, busy: true, canShut: false, message: "Rolling…", detail: "", end: null };
    }

    if (isBoxShut(state)) {
      return {
        ...base,
        message: "",
        detail: "",
        end: { title: "Shut the box!", score: 0, note: "Every tile is down. That's an automatic win.", ...this.bestLine() },
      };
    }

    if (state.over) {
      const total = rollTotal(state.roll ?? []);
      return {
        ...base,
        message: "",
        detail: "",
        end: { title: "Round over", score: score(state), note: `No open tiles add up to ${total}.`, ...this.bestLine() },
      };
    }

    if (state.roll === null) {
      const fresh = state.openTiles.length === state.options.tileCount;
      return {
        ...base,
        message: fresh ? "Roll to start." : "Roll again.",
        detail: base.canRollOneDie
          ? `${formatList(state.options.oneDieAfterShut)} are shut, so you may roll one die.`
          : "",
        end: null,
      };
    }

    const total = rollTotal(state.roll);
    const picked = rollTotal(selection);
    return {
      ...base,
      message: `You rolled ${total}.`,
      detail:
        selection.length === 0
          ? `Tap tiles that add up to ${total}.`
          : `Selected ${picked} of ${total}.`,
      end: null,
    };
  }
}

/** "7, 8, and 9" */
function formatList(items: readonly number[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
