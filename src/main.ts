import "./style.css";
import { Game } from "./game";
import { DEFAULT_OPTIONS } from "./rules";
import { createBoard } from "./scene/board";
import { createHud } from "./ui/hud";

const app = document.getElementById("app")!;
const board = createBoard(app, DEFAULT_OPTIONS.tileCount);

let game: Game | undefined;
const hud = createHud(document.body, {
  onRoll: (count) => void game?.roll(count),
  onShut: () => game?.shutSelected(),
  onPlayAgain: () => game?.playAgain(),
});
game = new Game(board, hud);
