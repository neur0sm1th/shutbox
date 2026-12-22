import { describe, expect, it } from "vitest";
import { ERROR_MESSAGES, PROTOCOL_VERSION, errorMessage, parseClientMessage } from "./protocol";

const send = (message: object) => parseClientMessage(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));

describe("parseClientMessage", () => {
  it("accepts every intent in ADR-0004", () => {
    expect(send({ type: "hello", name: "Dave" })).toEqual({ ok: true, message: { type: "hello", name: "Dave" } });
    expect(send({ type: "hello", seat: "abc" })).toEqual({ ok: true, message: { type: "hello", seat: "abc" } });
    expect(send({ type: "start" })).toEqual({ ok: true, message: { type: "start" } });
    expect(send({ type: "roll", dice: 2 })).toEqual({ ok: true, message: { type: "roll", dice: 2 } });
    expect(send({ type: "roll", dice: 1 })).toEqual({ ok: true, message: { type: "roll", dice: 1 } });
    expect(send({ type: "shut", tiles: [3, 4] })).toEqual({ ok: true, message: { type: "shut", tiles: [3, 4] } });
    expect(send({ type: "endRound" })).toEqual({ ok: true, message: { type: "endRound" } });
    expect(send({ type: "leave" })).toEqual({ ok: true, message: { type: "leave" } });
  });

  it("drops fields that don't belong to the message", () => {
    expect(send({ type: "start", dice: 2, extra: true })).toEqual({ ok: true, message: { type: "start" } });
  });

  it("asks for a reload when the version doesn't match", () => {
    expect(parseClientMessage(JSON.stringify({ v: 0, type: "start" }))).toEqual({ ok: false, error: "version" });
    expect(parseClientMessage(JSON.stringify({ type: "start" }))).toEqual({ ok: false, error: "version" });
  });

  it("rejects anything malformed", () => {
    const bad = [
      "not json",
      "null",
      "[1]",
      JSON.stringify({ v: PROTOCOL_VERSION }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "cheat" }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "hello" }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "hello", name: "" }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "hello", name: "x".repeat(65) }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "hello", seat: 42 }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "roll", dice: 3 }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "roll", dice: "2" }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "shut", tiles: [] }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "shut", tiles: [2.5] }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "shut", tiles: "3,4" }),
      JSON.stringify({ v: PROTOCOL_VERSION, type: "shut", tiles: Array(13).fill(1) }),
    ];
    for (const text of bad) expect(parseClientMessage(text), text).toEqual({ ok: false, error: "malformed" });
  });
});

describe("errorMessage", () => {
  it("has words for every error code", () => {
    for (const [code, text] of Object.entries(ERROR_MESSAGES)) {
      expect(text.length).toBeGreaterThan(0);
      expect(errorMessage(code as keyof typeof ERROR_MESSAGES)).toEqual({ v: PROTOCOL_VERSION, type: "error", code, message: text });
    }
  });
});
