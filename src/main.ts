import "./style.css";
import { createSound } from "./audio/sound";
import { Game } from "./game";
import { createSeatStore } from "./net/seat";
import { DEFAULT_OPTIONS } from "./rules";
import { createBoard } from "./scene/board";
import { bestScoreKey, browserStorage, createScoreStore } from "./scores";
import { isValidCode, normalizeCode } from "./table/codes";
import { TableGame } from "./tableGame";
import { createHud } from "./ui/hud";

const app = document.getElementById("app")!;
const board = createBoard(app, DEFAULT_OPTIONS.tileCount);
const storage = browserStorage();
const sound = createSound(storage);

/** Whichever mode has the board right now: solo and pass and play, or a table. */
interface Controller {
  roll(count: 1 | 2): void | Promise<void>;
  shutSelected(): void;
  toggle(tile: number): void;
  onCard: Game["onCard"];
  render(): void;
}
let active: Controller;

const hud = createHud(document.body, {
  onRoll: (count) => void active.roll(count),
  onShut: () => active.shutSelected(),
  onCard: (action, value) => active.onCard(action, value),
  onToggleSound: () => {
    sound.setEnabled(!sound.enabled);
    active.render();
  },
});

const local: Game = new Game(board, hud, createScoreStore(storage, bestScoreKey(DEFAULT_OPTIONS)), sound, (code) => {
  active = table;
  if (code) table.open(code);
  else void table.startNew();
});

const table: TableGame = new TableGame({
  board,
  hud,
  sound,
  seats: createSeatStore(storage),
  location: window.location,
  navigate: (path) => {
    if (window.location.pathname !== path) history.pushState(null, "", path);
  },
  onExit: () => {
    active = local;
    local.showMenu();
  },
  reload: () => window.location.reload(),
  // Phones get the share sheet (Messages, AirDrop, Copy); computers just copy.
  canShare: typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches,
  share: (data) => navigator.share(data),
  copy: (text) => navigator.clipboard.writeText(text),
});

board.onTileTap((tile) => active.toggle(tile));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && active === table) table.onVisible();
});

// A QR code or shared link opens /t/CODE straight into that table.
const route = /^\/t\/([A-Za-z]{4})\/?$/.exec(window.location.pathname);
const code = route ? normalizeCode(route[1]) : null;
if (code && isValidCode(code)) {
  active = table;
  table.open(code);
} else {
  active = local;
  local.showMenu();
}
