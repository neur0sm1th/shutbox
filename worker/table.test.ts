// Integration tests for the thin Durable Object layer (ADR-0005), run in the Workers
// runtime by @cloudflare/vitest-plugin (ADR-0005 Amendment 1). Game rules are tested
// in src/table and src/rules; these check sockets, storage, and the alarm.
import { env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, type ServerMessage } from "../src/table/protocol";
import { CLOSE_AFTER_MS } from "../src/table/table";

const BASE = "https://shutbox.test";

async function newTable(): Promise<string> {
  const response = await exports.default.fetch(`${BASE}/api/tables`, { method: "POST" });
  expect(response.status).toBe(201);
  const { code } = (await response.json()) as { code: string };
  return code;
}

/** A phone: an open WebSocket to a table, collecting every message it receives. */
async function connect(code: string) {
  const response = await exports.default.fetch(`${BASE}/api/tables/${code}/ws`, { headers: { Upgrade: "websocket" } });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  const inbox: ServerMessage[] = [];
  let closed: number | null = null;
  ws.addEventListener("message", (event) => inbox.push(JSON.parse(event.data as string)));
  ws.addEventListener("close", (event) => (closed = event.code));
  ws.accept();
  return {
    inbox,
    closedWith: () => closed,
    send: (message: object) => ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message })),
    close: () => ws.close(1000, "bye"),
    /** Waits until a message of this type arrives after `from`, and returns it. */
    async next<T extends ServerMessage["type"]>(type: T, from = 0): Promise<Extract<ServerMessage, { type: T }>> {
      for (let i = 0; i < 200; i++) {
        const found = inbox.slice(from).find((m) => m.type === type);
        if (found) return found as Extract<ServerMessage, { type: T }>;
        await new Promise((r) => setTimeout(r, 5));
      }
      throw new Error(`No ${type} message; got ${JSON.stringify(inbox)}`);
    },
    /** Waits for the next state snapshot after the current inbox. */
    async nextState() {
      return (await this.next("state", inbox.length)).table;
    },
  };
}

describe("table play through the Worker and Durable Object", () => {
  it("creates a table, seats two phones, and sends both the host's start", async () => {
    const code = await newTable();
    const dave = await connect(code);
    dave.send({ type: "hello", name: "Dave" });
    const welcome = await dave.next("welcome");
    expect(welcome.seat).toMatch(/^[0-9a-f-]{36}$/);

    const sue = await connect(code);
    sue.send({ type: "hello", name: "Sue" });
    await sue.next("welcome");
    const seen = await dave.next("state", dave.inbox.length - 1);
    expect(seen.table.code).toBe(code);

    const mark = sue.inbox.length;
    dave.send({ type: "start" });
    const table = (await sue.next("state", mark)).table;
    expect(table.phase).toBe("round");
    expect(table.players.map((p) => p.name)).toEqual(["Dave", "Sue"]);
    expect(table.yourRound?.openTiles).toHaveLength(9);
  });

  it("rolls on the table, and both phones see it", async () => {
    const code = await newTable();
    const dave = await connect(code);
    dave.send({ type: "hello", name: "Dave" });
    await dave.next("welcome");
    const sue = await connect(code);
    sue.send({ type: "hello", name: "Sue" });
    await sue.next("welcome");
    dave.send({ type: "start" });
    await dave.next("state", dave.inbox.length);

    let mark = sue.inbox.length;
    dave.send({ type: "roll", dice: 2 });
    const forDave = await dave.nextState();
    const dice = forDave.yourRound?.roll ?? [];
    expect(dice).toHaveLength(2);
    for (const die of dice) expect(die).toBeGreaterThanOrEqual(1);
    const forSue = (await sue.next("state", mark)).table;
    expect(forSue.yourRound?.roll).toBeNull();
    expect(JSON.stringify(forSue.players)).not.toContain("openTiles");
  });

  it("puts a phone back in its seat with its token, and refuses moves from a stranger", async () => {
    const code = await newTable();
    const first = await connect(code);
    first.send({ type: "hello", name: "Dave" });
    const { seat } = await first.next("welcome");
    first.close();

    const again = await connect(code);
    again.send({ type: "hello", seat });
    const table = await again.nextState();
    expect(table.players).toHaveLength(1);
    expect(table.isHost).toBe(true);

    const stranger = await connect(code);
    stranger.send({ type: "start" });
    expect((await stranger.next("error")).code).toBe("unknownSeat");
  });

  it("closes an older tab when the same seat connects again", async () => {
    const code = await newTable();
    const tab1 = await connect(code);
    tab1.send({ type: "hello", name: "Dave" });
    const { seat } = await tab1.next("welcome");
    const tab2 = await connect(code);
    tab2.send({ type: "hello", seat });
    await tab2.nextState();
    for (let i = 0; i < 100 && tab1.closedWith() === null; i++) await new Promise((r) => setTimeout(r, 5));
    expect(tab1.closedWith()).toBe(4002);
  });

  it("refuses codes with no table, and asks old versions to reload", async () => {
    const nowhere = await connect("ZZZZ");
    expect((await nowhere.next("error")).code).toBe("closed");

    expect((await exports.default.fetch(`${BASE}/api/tables/OOOO/ws`, { headers: { Upgrade: "websocket" } })).status).toBe(404);
    expect((await exports.default.fetch(`${BASE}/api/tables`)).status).toBe(405);

    const code = await newTable();
    const old = await connect(code);
    old.inbox.length = 0;
    old.send({ v: 0, type: "hello", name: "Dave" });
    expect((await old.next("error")).code).toBe("version");
  });

  it("closes the table and deletes its storage once the alarm finds it idle for 2 hours", async () => {
    const code = await newTable();
    const dave = await connect(code);
    dave.send({ type: "hello", name: "Dave" });
    await dave.next("welcome");

    const stub = env.TABLES.get(env.TABLES.idFromName(code));
    // Move the table's last activity back past the close time, then fire its alarm.
    await runInDurableObject(stub, async (_instance, state) => {
      const table = (await state.storage.get<{ lastActivity: number }>("table"))!;
      await state.storage.put("table", { ...table, lastActivity: Date.now() - CLOSE_AFTER_MS - 1 });
      (_instance as unknown as { state?: unknown }).state = undefined;
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);

    expect((await dave.next("error", 1)).code).toBe("closed");
    const empty = await runInDurableObject(stub, (_instance, state) => state.storage.get("table"));
    expect(empty).toBeUndefined();

    // The code can be used for a new table now.
    expect(await stub.claim(code)).toBe(true);
  });
});
