// One Durable Object per table (ADR-0002), kept deliberately thin (ADR-0005): it
// accepts hibernating WebSockets, parses messages (src/table/protocol.ts), calls the
// pure table logic (src/table/table.ts), saves the result, sends every phone its
// snapshot, and sets the alarm. Every game rule lives in src/table and src/rules.
import { DurableObject } from "cloudflare:workers";
import { rollDice } from "../src/dice";
import { PROTOCOL_VERSION, errorMessage, parseClientMessage, type ErrorCode, type ServerMessage } from "../src/table/protocol";
import {
  applyIntent,
  createTable,
  disconnect,
  isClosed,
  join,
  nextAlarm,
  resume,
  snapshot,
  tick,
  type SeatOutcome,
  type TableState,
} from "../src/table/table";

const STATE_KEY = "table";

/** WebSocket close codes the game understands. */
export const CLOSE = { closed: 4000, version: 4001, replaced: 4002, left: 4003 } as const;

/** What each socket remembers across hibernation: whose seat it holds, if any yet. */
interface Attachment {
  playerId: number | null;
}

export class TableObject extends DurableObject<Env> {
  /** Starts a table under this code. False if a table here is still open. */
  async claim(code: string): Promise<boolean> {
    const now = Date.now();
    const existing = await this.load();
    if (existing && !isClosed(existing, now)) return false;
    await this.ctx.storage.deleteAll();
    await this.save(createTable(code, now));
    return true;
  }

  /** The Worker forwards each phone's WebSocket here. */
  async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);

    const state = await this.load();
    if (!state || isClosed(state, Date.now())) this.refuse(server, "closed", CLOSE.closed);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    let state = await this.load();
    if (!state || isClosed(state, now)) return this.refuse(ws, "closed", CLOSE.closed);

    const parsed = parseClientMessage(typeof data === "string" ? data : new TextDecoder().decode(data));
    if (!parsed.ok) {
      if (parsed.error === "version") return this.refuse(ws, "version", CLOSE.version);
      return this.send(ws, errorMessage(parsed.error));
    }

    const message = parsed.message;
    const { playerId } = ws.deserializeAttachment() as Attachment;

    if (message.type === "hello") {
      // A seat token comes back to its seat; otherwise a name takes a new one.
      let outcome: SeatOutcome | null = message.seat ? resume(state, message.seat, now) : null;
      let newToken: string | null = null;
      if ((!outcome || !outcome.ok) && message.name) {
        newToken = crypto.randomUUID();
        outcome = join(state, message.name, newToken, now);
      }
      if (!outcome) return this.send(ws, errorMessage("unknownSeat"));
      if (!outcome.ok) return this.send(ws, errorMessage(outcome.error));

      this.replaceOtherSockets(ws, outcome.playerId);
      ws.serializeAttachment({ playerId: outcome.playerId } satisfies Attachment);
      if (newToken) this.send(ws, { v: PROTOCOL_VERSION, type: "welcome", seat: newToken });
      return this.commit(outcome.state);
    }

    if (playerId === null) return this.send(ws, errorMessage("unknownSeat"));
    const outcome = applyIntent(state, playerId, message, { now, roll: rollDice });
    if (!outcome.ok) return this.send(ws, errorMessage(outcome.error));
    state = outcome.state;
    await this.commit(state);

    if (message.type === "leave") {
      ws.serializeAttachment({ playerId: null } satisfies Attachment);
      ws.close(CLOSE.left, "left");
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    await this.dropped(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Already closed.
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  /** Wakes the table for whatever comes next: a host handoff, or closing for good. */
  async alarm(): Promise<void> {
    const now = Date.now();
    const state = await this.load();
    if (!state) return;
    if (isClosed(state, now)) {
      for (const ws of this.ctx.getWebSockets()) this.refuse(ws, "closed", CLOSE.closed);
      this.state = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.commit(tick(state, now));
  }

  // ---- Plumbing ----

  private state: TableState | null | undefined;

  private async load(): Promise<TableState | null> {
    if (this.state === undefined) this.state = (await this.ctx.storage.get<TableState>(STATE_KEY)) ?? null;
    return this.state;
  }

  private async save(state: TableState): Promise<void> {
    this.state = state;
    await this.ctx.storage.put(STATE_KEY, state);
    await this.ctx.storage.setAlarm(nextAlarm(state));
  }

  /** Saves the new state and sends every connected phone its own snapshot. */
  private async commit(state: TableState): Promise<void> {
    await this.save(state);
    for (const ws of this.ctx.getWebSockets()) {
      const { playerId } = ws.deserializeAttachment() as Attachment;
      if (playerId !== null) this.send(ws, { v: PROTOCOL_VERSION, type: "state", table: snapshot(state, playerId) });
    }
  }

  /** A phone's connection ended: its seat stays, marked as dropped, unless it has another open socket. */
  private async dropped(ws: WebSocket): Promise<void> {
    const { playerId } = ws.deserializeAttachment() as Attachment;
    if (playerId === null) return;
    ws.serializeAttachment({ playerId: null } satisfies Attachment);
    const stillOpen = this.ctx.getWebSockets().some((other) => other !== ws && (other.deserializeAttachment() as Attachment).playerId === playerId);
    const state = await this.load();
    if (!state || stillOpen) return;
    await this.commit(disconnect(state, playerId, Date.now()));
  }

  /** A seat is held by one phone at a time: an older tab for the same seat is closed. */
  private replaceOtherSockets(current: WebSocket, playerId: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === current || (ws.deserializeAttachment() as Attachment).playerId !== playerId) continue;
      ws.serializeAttachment({ playerId: null } satisfies Attachment);
      ws.close(CLOSE.replaced, "replaced");
    }
  }

  private refuse(ws: WebSocket, code: ErrorCode, closeCode: number): void {
    this.send(ws, errorMessage(code));
    try {
      ws.close(closeCode, code);
    } catch {
      // Already closed.
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The phone is gone; its close event will mark the seat as dropped.
    }
  }
}
