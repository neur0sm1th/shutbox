// The Worker in front of table play (ADR-0002, ADR-0004). It creates tables, hands
// each WebSocket to its table's Durable Object, and serves everything else from the
// built game files. It has no game rules of its own (ADR-0005).
import { isValidCode, makeCode, normalizeCode } from "../src/table/codes";

export { TableObject } from "./table-object";

const TABLE_SOCKET = /^\/api\/tables\/([^/]+)\/ws$/;
const CREATE_ATTEMPTS = 10;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/tables") {
      if (request.method !== "POST") return text("Use POST to start a table.", 405);
      if (!(await allowed(request, env))) return text("Too many tries. Wait a minute.", 429);
      return createTable(env);
    }

    const match = TABLE_SOCKET.exec(url.pathname);
    if (match) {
      const code = normalizeCode(decodeURIComponent(match[1]));
      if (!isValidCode(code)) return text("No table has that code.", 404);
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return text("Expected a WebSocket.", 426);
      if (!(await allowed(request, env))) return text("Too many tries. Wait a minute.", 429);
      return env.TABLES.get(env.TABLES.idFromName(code)).fetch(request);
    }

    if (url.pathname.startsWith("/api/")) return text("Not found.", 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** Picks unused room codes until one claims a fresh table. */
async function createTable(env: Env): Promise<Response> {
  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++) {
    const code = makeCode(randomIndex);
    if (await env.TABLES.get(env.TABLES.idFromName(code)).claim(code)) {
      return Response.json({ code }, { status: 201 });
    }
  }
  return text("Couldn't find a free table code. Try again.", 503);
}

/** One count per visitor (by IP address), per minute, for starting or joining tables. */
async function allowed(request: Request, env: Env): Promise<boolean> {
  const visitor = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.JOIN_LIMITER.limit({ key: visitor });
  return success;
}

/** A whole number from 0 to n - 1, without bias. */
function randomIndex(n: number): number {
  const limit = 256 - (256 % n);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= limit);
  return byte[0] % n;
}

function text(body: string, status: number): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}
