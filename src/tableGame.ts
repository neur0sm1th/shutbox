// Table play on this phone (PRD-0002): starting or joining a table, the name prompt,
// the lobby and results, playing a round against everyone at once, and leaving.
// The table decides everything (ADR-0004); this file sends intents and draws the
// snapshots it gets back, tossing the 3D dice to land on rolls the table made.
import type { Sound } from "./audio/sound";
import { createTable as postTable, type CreateResult } from "./net/api";
import { TableConnection, tableSocketUrl, type ConnectionStatus } from "./net/connection";
import type { SeatStore } from "./net/seat";
import { DEFAULT_OPTIONS, canRollOneDie, canShut, isBoxShut, rollTotal, score, type RoundState } from "./rules";
import type { Board, TileView } from "./scene/board";
import { rollSeconds } from "./scene/dice3d";
import type { ServerMessage } from "./table/protocol";
import { NAME_LIMIT, normalizeName, type TableSnapshot } from "./table/table";
import { hostName, inviteLink, inviteText, me, others, resultsTitle, rosterLine, winsLine } from "./table/view";
import type { CardAction, CardView, Hud, HudView } from "./ui/hud";
import { qrSvg } from "./ui/qr";

type Screen = "starting" | "naming" | "connecting" | "live" | "leaving" | "ended";

/** Leaving is offered on every table card, since the corner Menu only shows during play. */
const LEAVE = { id: "leaveAsk", label: "Leave table", secondary: true } as const;

export interface TableDeps {
  board: Board;
  hud: Hud;
  sound: Sound;
  seats: SeatStore;
  location: Pick<Location, "protocol" | "host" | "origin">;
  /** Puts this path in the address bar, so a reload or a shared link comes back here. */
  navigate(path: string): void;
  /** Back to the menu on this phone. */
  onExit(): void;
  reload(): void;
  createTable?: () => Promise<CreateResult>;
  /** True on phones with a share sheet: the invite button shares instead of copying. */
  canShare: boolean;
  share(data: { title: string; text: string; url: string }): Promise<void>;
  copy(text: string): Promise<void>;
}

/** How long "Link copied." stays on the card. */
const LINK_NOTE_MS = 3000;

export class TableGame {
  private code = "";
  private screen: Screen = "starting";
  private table: TableSnapshot | null = null;
  private connection: TableConnection | null = null;
  private status: ConnectionStatus = "connecting";
  private name = "";
  private nameError = "";
  private ended: CardView | null = null;
  private selected = new Set<number>();
  /** True while the 3D dice tumble; the result is revealed when they land. */
  private tossing = false;
  /** The round as the board shows it, which lags behind the table during a toss. */
  private shown: RoundState | null = null;
  /** A short note after copying the invite link, such as "Link copied." */
  private linkNote = "";
  private linkTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: TableDeps) {}

  /** Starts a new table, then asks for a name. */
  async startNew(): Promise<void> {
    this.reset();
    this.screen = "starting";
    this.render();
    const result = await (this.deps.createTable ?? postTable)();
    if (result.ok) return this.open(result.code);
    this.end({
      title: "Couldn't start a table",
      note: result.message,
      actions: [
        { id: "startTable", label: "Try again" },
        { id: "menu", label: "Menu", secondary: true },
      ],
    });
  }

  /** Joins the table with this code, or goes straight back to a seat this phone already holds there. */
  open(code: string): void {
    this.reset();
    this.code = code;
    this.deps.navigate(`/t/${code}`);
    const seat = this.deps.seats.seatFor(code);
    if (seat) {
      this.name = seat.name;
      this.connect();
    } else {
      this.name = this.deps.seats.lastName();
      this.screen = "naming";
      this.render();
    }
  }

  /** The phone came back to the foreground: an away player says hello to come back. */
  onVisible(): void {
    if (this.table && me(this.table)?.status === "away") this.connection?.sayHello();
  }

  roll(count: 1 | 2): void {
    const round = this.playableRound();
    if (!round || round.roll !== null) return;
    if (count === 1 && !canRollOneDie(round)) return;
    this.connection?.send({ type: "roll", dice: count });
  }

  toggle(tile: number): void {
    const round = this.playableRound();
    if (!round || round.roll === null || !round.openTiles.includes(tile)) return;
    if (!this.selected.delete(tile)) this.selected.add(tile);
    this.deps.sound.select();
    this.render();
  }

  shutSelected(): void {
    const round = this.playableRound();
    const tiles = [...this.selected];
    if (!round || !canShut(round, tiles)) return;
    this.connection?.send({ type: "shut", tiles });
  }

  onCard(action: CardAction, value?: string): void {
    switch (action) {
      case "name": {
        const name = normalizeName(value ?? "");
        if (name === null) {
          this.nameError = `Names can be 1 to ${NAME_LIMIT} characters.`;
          this.name = value ?? "";
          break;
        }
        this.name = name;
        this.nameError = "";
        this.connect();
        return;
      }
      case "startRound":
        this.connection?.send({ type: "start" });
        return;
      case "endRound":
        this.connection?.send({ type: "endRound" });
        return;
      case "back":
        this.connection?.sayHello();
        return;
      case "shareLink":
        void this.shareLink();
        return;
      case "leave":
      case "leaveAsk":
        if (this.screen === "live") this.screen = "leaving";
        break;
      case "resume":
        if (this.screen === "leaving") this.screen = "live";
        break;
      case "leaveTable":
        this.connection?.send({ type: "leave" });
        this.deps.seats.clear();
        return this.exit();
      case "retry":
        this.connect();
        return;
      case "startTable":
        void this.startNew();
        return;
      case "reload":
        this.deps.reload();
        return;
      case "menu":
        return this.exit();
    }
    this.render();
  }

  render(): void {
    const round = this.shown;
    const tiles = new Map<number, TileView>();
    for (let n = 1; n <= DEFAULT_OPTIONS.tileCount; n++) {
      tiles.set(n, { open: round ? round.openTiles.includes(n) : true, selected: this.selected.has(n) });
    }
    this.deps.board.update(tiles);
    this.deps.hud.update(this.view());
  }

  /** Opens the share sheet on a phone, or copies the link elsewhere (or when sharing isn't possible). */
  private async shareLink(): Promise<void> {
    const url = inviteLink(this.deps.location.origin, this.code);
    if (this.deps.canShare) {
      try {
        await this.deps.share({ title: "Shutbox", text: inviteText(this.code), url });
        return;
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return; // The player closed the share sheet.
      }
    }
    try {
      await this.deps.copy(url);
      this.showLinkNote("Link copied. Paste it into a text.");
    } catch {
      this.showLinkNote(`Couldn't copy the link. The code is ${this.code}.`);
    }
  }

  private showLinkNote(text: string): void {
    this.linkNote = text;
    if (this.linkTimer) clearTimeout(this.linkTimer);
    this.linkTimer = setTimeout(() => {
      this.linkNote = "";
      this.render();
    }, LINK_NOTE_MS);
    this.render();
  }

  private linkAction(): CardView["actions"][number] {
    return { id: "shareLink", label: this.deps.canShare ? "Share link" : "Copy link", secondary: true };
  }

  // ---- Connection ----

  private connect(): void {
    this.connection?.close();
    this.ended = null;
    this.screen = "connecting";
    this.connection = new TableConnection(tableSocketUrl(this.code, this.deps.location), {
      hello: () => {
        const seat = this.deps.seats.seatFor(this.code);
        // A name rides along, so an unrecognized seat joins as a new player (PRD-0002).
        return seat ? { type: "hello", seat: seat.seat, name: this.name || seat.name } : { type: "hello", name: this.name };
      },
      onMessage: (message) => this.onMessage(message),
      onStatus: (status, closeCode) => this.onStatus(status, closeCode),
    });
    this.connection.open();
    this.render();
  }

  private onMessage(message: ServerMessage): void {
    switch (message.type) {
      case "welcome":
        this.deps.seats.save({ code: this.code, seat: message.seat, name: this.name });
        return;
      case "state":
        return this.onState(message.table);
      case "error":
        switch (message.code) {
          case "closed":
            this.deps.seats.clear();
            return this.end({
              title: "This table has closed",
              note: "Tables close 2 hours after their last activity.",
              actions: [
                { id: "startTable", label: "Start a table" },
                { id: "menu", label: "Menu", secondary: true },
              ],
            });
          case "full":
            return this.end({ title: "This table is full", note: "A table seats 12 players.", actions: [{ id: "menu", label: "Menu" }] });
          case "version":
            return this.end({ title: "Shutbox has been updated", note: message.message, actions: [{ id: "reload", label: "Reload" }] });
          case "badName":
            this.connection?.close();
            this.nameError = message.message;
            this.screen = "naming";
            return this.render();
          case "unknownSeat":
            if (!this.table) {
              this.connection?.close();
              this.deps.seats.clear();
              this.screen = "naming";
              return this.render();
            }
            return;
          default:
            // A move the table didn't accept; the last snapshot still stands.
            return;
        }
    }
  }

  private onStatus(status: ConnectionStatus, closeCode?: number): void {
    this.status = status;
    if (status === "ended" && closeCode === 4002) {
      return this.end({
        title: "This seat is open somewhere else",
        note: "This table was opened on another tab or phone.",
        actions: [
          { id: "retry", label: "Play here" },
          { id: "menu", label: "Menu", secondary: true },
        ],
      });
    }
    this.render();
  }

  private onState(next: TableSnapshot): void {
    const before = this.table;
    this.table = next;
    if (this.screen !== "leaving") this.screen = "live";
    const round = next.yourRound;

    if (!before || before.roundNumber !== next.roundNumber) {
      // A new round, or arriving at the table: start fresh.
      this.selected.clear();
      this.deps.board.clearDice();
      this.tossing = false;
      this.shown = round;
    } else if (round && round.roll !== null && (before.yourRound?.roll ?? null) === null && !this.tossing) {
      // The table rolled for us: toss the dice to land on it, then reveal.
      void this.toss(round);
      return;
    } else if (!this.tossing) {
      const was = this.shown;
      if (was && round && round.openTiles.length < was.openTiles.length) {
        this.deps.sound.shut(was.openTiles.length - round.openTiles.length);
        if (isBoxShut(round)) this.deps.sound.shutTheBox();
        this.selected.clear();
      }
      this.shown = round;
    }
    this.render();
  }

  private async toss(round: RoundState): Promise<void> {
    this.tossing = true;
    this.selected.clear();
    this.render();
    this.deps.sound.rattle(rollSeconds(), round.roll!.length);
    await this.deps.board.tossDice(round.roll!);
    if (!this.tossing) return; // A new round started mid toss.
    this.tossing = false;
    this.shown = this.table?.yourRound ?? round;
    if (this.shown?.over && !isBoxShut(this.shown)) this.deps.sound.roundOver();
    this.render();
  }

  private end(card: CardView): void {
    this.connection?.close();
    this.connection = null;
    this.ended = card;
    this.screen = "ended";
    this.render();
  }

  private exit(): void {
    this.reset();
    this.deps.navigate("/");
    this.deps.onExit();
  }

  private reset(): void {
    this.connection?.close();
    this.connection = null;
    this.table = null;
    this.shown = null;
    this.tossing = false;
    this.ended = null;
    this.nameError = "";
    this.selected.clear();
    this.deps.board.clearDice();
  }

  /** This phone's round, while it's still being played and the dice aren't tumbling. */
  private playableRound(): RoundState | null {
    const t = this.table;
    if (this.screen !== "live" || this.tossing || !t || t.phase !== "round" || me(t)?.status !== "playing") return null;
    const round = this.shown;
    return round && !round.over ? round : null;
  }

  // ---- What the phone shows ----

  private view(): HudView {
    const t = this.table;
    const round = this.shown;
    const selection = [...this.selected];
    const reconnecting = this.status === "reconnecting" ? " · reconnecting…" : "";
    const base: HudView = {
      turn: this.code ? `Table ${this.code}${reconnecting}` : "",
      roster: [],
      message: "",
      detail: "",
      busy: false,
      rolling: round?.roll === null,
      canRollOneDie: round ? canRollOneDie(round) : false,
      canShut: round ? canShut(round, selection) : false,
      canLeave: this.screen === "live",
      soundOn: this.deps.sound.enabled,
      card: null,
    };

    switch (this.screen) {
      case "starting":
        return { ...base, card: { title: "Starting a table…", actions: [{ id: "menu", label: "Cancel", secondary: true }] } };
      case "naming":
        return { ...base, card: this.nameCard() };
      case "connecting":
        return { ...base, card: { title: `Joining table ${this.code}…`, actions: [{ id: "menu", label: "Cancel", secondary: true }] } };
      case "ended":
        return { ...base, card: this.ended };
      case "leaving":
        return {
          ...base,
          card: {
            title: "Leave this table?",
            note: "Your seat is given up. Any wins stay on the tally.",
            actions: [
              { id: "resume", label: "Keep playing" },
              { id: "leaveTable", label: "Leave", secondary: true },
            ],
          },
        };
    }

    if (!t) return base;
    const roster = others(t).map(rosterLine);
    if (this.tossing) return { ...base, roster, busy: true, canShut: false, message: "Rolling…" };
    if (t.phase === "lobby") return { ...base, card: this.lobbyCard(t) };
    if (t.phase === "results") return { ...base, card: this.resultsCard(t) };

    const status = me(t)?.status;
    if (status === "playing" && round && !round.over) {
      if (round.roll === null) {
        const fresh = round.openTiles.length === DEFAULT_OPTIONS.tileCount;
        return {
          ...base,
          roster,
          message: fresh ? "Roll to start." : "Roll again.",
          detail: base.canRollOneDie ? "7, 8, and 9 are shut, so you may roll one die." : "",
        };
      }
      const total = rollTotal(round.roll);
      return {
        ...base,
        roster,
        message: `You rolled ${total}.`,
        detail: selection.length === 0 ? `Tap tiles that add up to ${total}.` : `Selected ${rollTotal(selection)} of ${total}.`,
      };
    }

    // Finished, not playing this round, or waiting for the next one.
    const stillPlaying = others(t).filter((p) => p.status === "playing");
    const hostActions: CardView["actions"] = t.isHost ? [{ id: "endRound", label: "End round", secondary: true }] : [];
    if (status === "finished" && round) {
      return {
        ...base,
        card: {
          title: isBoxShut(round) ? "You shut the box!" : "Your round is over",
          score: score(round),
          note: stillPlaying.length > 0 ? "Waiting for the others to finish." : "",
          lines: others(t).map(rosterLine),
          actions: [...(stillPlaying.length > 0 ? hostActions : []), LEAVE],
        },
      };
    }
    return {
      ...base,
      card: {
        title: "You'll play next round",
        note: status === "away" ? "You were marked away, so this round goes on without you." : "This round started before you joined.",
        lines: others(t).map(rosterLine),
        actions: [...(status === "away" ? [{ id: "back" as const, label: "I'm back" }] : []), ...hostActions, LEAVE],
      },
    };
  }

  private nameCard(): CardView {
    return {
      title: `Table ${this.code}`,
      note: "What should the table call you?",
      input: { label: "Your name", value: this.name, maxLength: NAME_LIMIT, placeholder: "Dave", error: this.nameError || undefined },
      actions: [
        { id: "name", label: "Join", submit: true },
        { id: "menu", label: "Cancel", secondary: true },
      ],
    };
  }

  private seatedRows(t: TableSnapshot): CardView["rows"] {
    return t.players
      .filter((p) => p.status !== "left")
      .map((p) => ({
        name: `${p.name}${p.id === t.you ? " (you)" : ""}${p.host ? " · host" : ""}`,
        value: p.wins === 0 ? "" : p.wins === 1 ? "1 win" : `${p.wins} wins`,
        dim: p.status === "away" || !p.connected,
      }));
  }

  private lobbyCard(t: TableSnapshot): CardView {
    return {
      title: `Table ${t.code}`,
      note: t.isHost
        ? "Have everyone scan this, or type the code at shutbox.99credits.games. Start when everyone's in."
        : `Waiting for ${hostName(t) ?? "the host"} to start.`,
      qr: t.isHost ? qrSvg(inviteLink(this.deps.location.origin, t.code)) : undefined,
      best: this.linkNote ? { text: this.linkNote, highlight: true } : undefined,
      rows: this.seatedRows(t),
      // Anyone at the table can invite someone; the host also starts the round.
      actions: [...(t.isHost ? [{ id: "startRound" as const, label: "Start round" }] : []), this.linkAction(), LEAVE],
    };
  }

  private resultsCard(t: TableSnapshot): CardView {
    const wins = winsLine(t);
    return {
      title: resultsTitle(t),
      note: [wins && `${wins}.`, t.isHost ? "" : `Waiting for ${hostName(t) ?? "the host"} to start the next round.`].filter(Boolean).join(" "),
      rows: (t.standings ?? []).map((s) => ({
        name: `${s.name}${s.id === t.you ? " (you)" : ""}${s.left ? " (left)" : ""}`,
        value: s.score === null ? "didn't finish" : String(s.score),
        highlight: s.winner,
        dim: s.left,
      })),
      qr: t.isHost ? qrSvg(inviteLink(this.deps.location.origin, t.code), 120) : undefined,
      best: this.linkNote ? { text: this.linkNote, highlight: true } : undefined,
      actions: [...(t.isHost ? [{ id: "startRound" as const, label: "Next round" }, this.linkAction()] : []), LEAVE],
    };
  }
}
