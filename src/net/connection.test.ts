import { describe, expect, it } from "vitest";
import { tableSocketUrl } from "./connection";

describe("tableSocketUrl", () => {
  it("uses wss on the live site and ws in local development", () => {
    expect(tableSocketUrl("BCDH", { protocol: "https:", host: "shutbox.99credits.games" })).toBe(
      "wss://shutbox.99credits.games/api/tables/BCDH/ws",
    );
    expect(tableSocketUrl("BCDH", { protocol: "http:", host: "localhost:8787" })).toBe("ws://localhost:8787/api/tables/BCDH/ws");
  });
});
