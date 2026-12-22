// One phone's WebSocket to its table (ADR-0004). It says hello on every connect, so
// a dropped connection comes back to the same seat by itself, and it retries with
// growing waits. It stops for good when the table says the seat is over.
import { PROTOCOL_VERSION, type ServerMessage } from "../table/protocol";

/** Close codes from worker/table-object.ts that mean "don't reconnect". */
export const FINAL_CLOSES = new Set([4000, 4001, 4002, 4003]);
const RETRY_MS = [500, 1000, 2000, 4000, 8000];

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "ended";

export interface ConnectionHandlers {
  hello(): object;
  onMessage(message: ServerMessage): void;
  onStatus(status: ConnectionStatus, closeCode?: number): void;
}

export class TableConnection {
  private ws: WebSocket | null = null;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ended = false;

  constructor(
    private readonly url: string,
    private readonly handlers: ConnectionHandlers,
  ) {}

  open(): void {
    this.ended = false;
    this.connect("connecting");
  }

  /** Sends an intent; quietly dropped while reconnecting, since the next snapshot resyncs. */
  send(message: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
  }

  /** Says hello again on the open connection, as an away player coming back does. */
  sayHello(): void {
    this.send(this.handlers.hello());
  }

  close(): void {
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close(1000, "bye");
    this.ws = null;
  }

  private connect(status: ConnectionStatus): void {
    this.handlers.onStatus(status);
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.addEventListener("open", () => {
      this.retries = 0;
      this.handlers.onStatus("open");
      this.sayHello();
    });
    ws.addEventListener("message", (event) => {
      try {
        this.handlers.onMessage(JSON.parse(String(event.data)) as ServerMessage);
      } catch {
        // Not a message we understand; the next snapshot will do.
      }
    });
    ws.addEventListener("close", (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.ended || FINAL_CLOSES.has(event.code)) {
        this.ended = true;
        this.handlers.onStatus("ended", event.code);
        return;
      }
      const wait = RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)];
      this.handlers.onStatus("reconnecting");
      this.timer = setTimeout(() => this.connect("reconnecting"), wait);
    });
  }
}

/** The WebSocket address for a table, on the same host as the page. */
export function tableSocketUrl(code: string, location: Pick<Location, "protocol" | "host">): string {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/api/tables/${encodeURIComponent(code)}/ws`;
}
