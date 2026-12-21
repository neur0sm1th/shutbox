// The controls under the board (whose turn, a message, and the action buttons),
// plus a card that fades in over the board for menus, the end of a round, and results.
// The dice themselves are 3D, on the board.

export type CardAction =
  | "solo"
  | "pass"
  | "fewer"
  | "more"
  | "start"
  | "next"
  | "end"
  | "results"
  | "again"
  | "leave"
  | "resume"
  | "menu";

export interface CardView {
  title: string;
  score?: number;
  note?: string;
  best?: { text: string; highlight: boolean };
  standings?: { name: string; score: number; winner: boolean }[];
  stepper?: { label: string; value: number; canDecrease: boolean; canIncrease: boolean };
  actions: { id: CardAction; label: string; secondary?: boolean }[];
}

export interface HudView {
  /** Whose turn it is in pass and play; empty in solo play. */
  turn: string;
  message: string;
  detail: string;
  /** True while the dice are tumbling: every button hides until they land. */
  busy: boolean;
  /** True while waiting for a roll. */
  rolling: boolean;
  canRollOneDie: boolean;
  canShut: boolean;
  /** True mid round, when the corner Menu button can offer to leave. */
  canLeave: boolean;
  soundOn: boolean;
  /** A card over the board, or null while playing. */
  card: CardView | null;
}

export interface HudHandlers {
  onRoll(count: 1 | 2): void;
  onShut(): void;
  onCard(action: CardAction): void;
  onToggleSound(): void;
}

export interface Hud {
  update(view: HudView): void;
}

export function createHud(root: HTMLElement, handlers: HudHandlers): Hud {
  const panel = element("div", "hud");
  const turn = element("p", "turn");
  const message = element("p", "message");
  const detail = element("p", "detail");
  const actions = element("div", "actions");
  const rollTwo = button("Roll", () => handlers.onRoll(2));
  const rollOne = button("Roll one die", () => handlers.onRoll(1), "secondary");
  const shut = button("Shut", () => handlers.onShut());
  actions.append(rollTwo, rollOne, shut);
  panel.append(turn, message, detail, actions);

  const leave = button("Menu", () => handlers.onCard("leave"), "corner");
  const sound = button("", () => handlers.onToggleSound(), "corner right");

  const overlay = element("div", "end");
  const card = element("div", "end-card");
  overlay.append(card);

  root.append(panel, leave, sound, overlay);

  return {
    update(view) {
      turn.textContent = view.turn;
      message.textContent = view.message;
      detail.textContent = view.detail;

      const playing = view.card === null && !view.busy;
      rollTwo.hidden = !(playing && view.rolling);
      rollOne.hidden = !(playing && view.rolling && view.canRollOneDie);
      shut.hidden = !(playing && !view.rolling);
      shut.disabled = !view.canShut;
      leave.hidden = !(view.canLeave && view.card === null);
      sound.textContent = view.soundOn ? "Sound on" : "Sound off";
      sound.setAttribute("aria-pressed", String(view.soundOn));
      sound.classList.toggle("off", !view.soundOn);

      overlay.classList.toggle("visible", view.card !== null);
      if (view.card) renderCard(card, view.card, handlers.onCard);
    },
  };
}

function renderCard(card: HTMLElement, view: CardView, onAction: (action: CardAction) => void): void {
  card.replaceChildren(text("h2", "end-title", view.title));
  if (view.score !== undefined) card.append(text("p", "end-score", `Score: ${view.score}`));
  if (view.note) card.append(text("p", "end-note", view.note));
  if (view.best) {
    const best = text("p", "end-best", view.best.text);
    best.classList.toggle("new", view.best.highlight);
    card.append(best);
  }

  if (view.standings) {
    const list = element("ol", "standings");
    for (const row of view.standings) {
      const item = element("li", row.winner ? "winner" : "");
      item.append(text("span", "name", row.name), text("span", "points", String(row.score)));
      list.append(item);
    }
    card.append(list);
  }

  if (view.stepper) {
    const { label, value, canDecrease, canIncrease } = view.stepper;
    const stepper = element("div", "stepper");
    const fewer = button("−", () => onAction("fewer"), "step");
    fewer.disabled = !canDecrease;
    fewer.setAttribute("aria-label", `Fewer ${label.toLowerCase()}`);
    const more = button("+", () => onAction("more"), "step");
    more.disabled = !canIncrease;
    more.setAttribute("aria-label", `More ${label.toLowerCase()}`);
    const count = text("span", "step-value", `${value} ${label.toLowerCase()}`);
    count.setAttribute("aria-live", "polite");
    stepper.append(fewer, count, more);
    card.append(stepper);
  }

  const actions = element("div", "card-actions");
  for (const action of view.actions) {
    actions.append(button(action.label, () => onAction(action.id), action.secondary ? "secondary" : "primary"));
  }
  card.append(actions);
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function text<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, content: string) {
  const node = element(tag, className);
  node.textContent = content;
  return node;
}

function button(label: string, onClick: () => void, className = "primary"): HTMLButtonElement {
  const node = element("button", className);
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}
