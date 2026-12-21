import "./style.css";
import { createSound } from "./audio/sound";
import { Game } from "./game";
import { DEFAULT_OPTIONS } from "./rules";
import { bestScoreKey, browserStorage, createScoreStore } from "./scores";
import { createBoard } from "./scene/board";
import { createHud } from "./ui/hud";

const app = document.getElementById("app")!;
const board = createBoard(app, DEFAULT_OPTIONS.tileCount);

let game: Game | undefined;
const hud = createHud(document.body, {
  onRoll: (count) => void game?.roll(count),
  onShut: () => game?.shutSelected(),
  onCard: (action) => game?.onCard(action),
  onToggleSound: () => game?.toggleSound(),
});
const scores = createScoreStore(browserStorage(), bestScoreKey(DEFAULT_OPTIONS));
game = new Game(board, hud, scores, createSound(browserStorage()));
