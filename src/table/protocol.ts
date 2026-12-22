// Messages between phones and a table (ADR-0004). Every message is JSON with `v`
// (the protocol version) and `type`. Phones send intents; the table answers with
// snapshots. Anything a phone sends is checked strictly before the table sees it.
import type { Intent, TableError, TableSnapshot } from "./table";

export const PROTOCOL_VERSION = 1;

/** The first message on a new connection: a seat token to come back, or a name to join. */
export interface Hello {
  type: "hello";
  seat?: string;
  name?: string;
}

export type ClientMessage = Hello | Intent;

export type ErrorCode = TableError | "closed" | "version" | "malformed";

export type ServerMessage =
  | { v: typeof PROTOCOL_VERSION; type: "welcome"; seat: string }
  | { v: typeof PROTOCOL_VERSION; type: "state"; table: TableSnapshot }
  | { v: typeof PROTOCOL_VERSION; type: "error"; code: ErrorCode; message: string };

export type Parsed = { ok: true; message: ClientMessage } | { ok: false; error: "version" | "malformed" };

const MAX_TEXT = 64;
const MAX_TILES = 12;

/** Parses and checks one message from a phone. Unknown fields are ignored; wrong ones are rejected. */
export function parseClientMessage(text: string): Parsed {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return { ok: false, error: "malformed" };
  const message = data as Record<string, unknown>;
  if (message.v !== PROTOCOL_VERSION) return { ok: false, error: "version" };

  switch (message.type) {
    case "hello": {
      const { seat, name } = message;
      if (seat !== undefined && !isShortText(seat)) break;
      if (name !== undefined && !isShortText(name)) break;
      if (seat === undefined && name === undefined) break;
      return { ok: true, message: { type: "hello", ...(seat !== undefined && { seat }), ...(name !== undefined && { name }) } as Hello };
    }
    case "start":
    case "endRound":
    case "leave":
      return { ok: true, message: { type: message.type } };
    case "roll":
      if (message.dice !== 1 && message.dice !== 2) break;
      return { ok: true, message: { type: "roll", dice: message.dice } };
    case "shut": {
      const { tiles } = message;
      if (!Array.isArray(tiles) || tiles.length === 0 || tiles.length > MAX_TILES) break;
      if (!tiles.every((t) => Number.isInteger(t))) break;
      return { ok: true, message: { type: "shut", tiles: tiles as number[] } };
    }
  }
  return { ok: false, error: "malformed" };
}

function isShortText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT;
}

/** What each error says to the player. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  closed: "This table has closed.",
  full: "This table is full.",
  badName: "Names can be 1 to 16 characters.",
  unknownSeat: "That seat isn't at this table anymore.",
  notHost: "Only the host can do that.",
  illegal: "That move isn't allowed right now.",
  version: "Shutbox has been updated. Reload the page to keep playing.",
  malformed: "Something went wrong sending that. Try again.",
};

export function errorMessage(code: ErrorCode): ServerMessage {
  return { v: PROTOCOL_VERSION, type: "error", code, message: ERROR_MESSAGES[code] };
}
