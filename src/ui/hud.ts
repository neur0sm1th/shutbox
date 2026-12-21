// The controls under the board: dice, a message, and the action buttons,
// plus the end of round card, which fades in over the board.

export interface HudView {
  message: string;
  detail: string;
  /** Dice of the current or last roll, or null before the first roll. */
  dice: readonly number[] | null;
  /** True while waiting for a roll. */
  rolling: boolean;
  canRollOneDie: boolean;
  canShut: boolean;
  end: { title: string; score: number; note: string } | null;
}

export interface HudHandlers {
  onRoll(count: 1 | 2): void;
  onShut(): void;
  onPlayAgain(): void;
}

export interface Hud {
  update(view: HudView): void;
}

export function createHud(root: HTMLElement, handlers: HudHandlers): Hud {
  const panel = element("div", "hud");
  const dice = element("div", "dice");
  const dieFaces = [element("div", "die"), element("div", "die")];
  dice.append(...dieFaces);
  const message = element("p", "message");
  const detail = element("p", "detail");
  const actions = element("div", "actions");
  const rollTwo = button("Roll", () => handlers.onRoll(2));
  const rollOne = button("Roll one die", () => handlers.onRoll(1), "secondary");
  const shut = button("Shut", () => handlers.onShut());
  actions.append(rollTwo, rollOne, shut);
  panel.append(dice, message, detail, actions);

  const end = element("div", "end");
  const card = element("div", "end-card");
  const endTitle = element("h2", "end-title");
  const endScore = element("p", "end-score");
  const endNote = element("p", "end-note");
  const playAgain = button("Play again", () => handlers.onPlayAgain());
  card.append(endTitle, endScore, endNote, playAgain);
  end.append(card);

  root.append(panel, end);

  return {
    update(view) {
      dieFaces.forEach((face, i) => {
        const value = view.dice?.[i];
        face.textContent = value === undefined ? "" : String(value);
        face.hidden = view.dice !== null && value === undefined;
        face.classList.toggle("empty", value === undefined);
      });
      message.textContent = view.message;
      detail.textContent = view.detail;

      const playing = view.end === null;
      rollTwo.hidden = !(playing && view.rolling);
      rollOne.hidden = !(playing && view.rolling && view.canRollOneDie);
      shut.hidden = !(playing && !view.rolling);
      shut.disabled = !view.canShut;

      end.classList.toggle("visible", !playing);
      if (view.end) {
        endTitle.textContent = view.end.title;
        endScore.textContent = `Score: ${view.end.score}`;
        endNote.textContent = view.end.note;
      }
    },
  };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function button(label: string, onClick: () => void, className = "primary"): HTMLButtonElement {
  const node = element("button", className);
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}
