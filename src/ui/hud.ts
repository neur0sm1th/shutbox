// The controls under the board (whose turn, the other players, a message, and the
// action buttons), plus a card that fades in over the board for menus, the end of a
// round, results, and tables. The dice themselves are 3D, on the board.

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
  | "menu"
  // Table play (PRD-0002)
  | "startTable"
  | "joinTable"
  | "joinCode"
  | "name"
  | "startRound"
  | "endRound"
  | "leaveAsk"
  | "shareLink"
  | "leaveTable"
  | "back"
  | "retry"
  | "reload";

export interface CardRow {
  name: string;
  value: string;
  highlight?: boolean;
  dim?: boolean;
}

export interface CardView {
  title: string;
  score?: number;
  note?: string;
  best?: { text: string; highlight: boolean };
  /** Standings, or players with their wins. */
  rows?: CardRow[];
  /** Short plain lines, such as who's still playing. */
  lines?: string[];
  /** An SVG string, such as the table's QR code. */
  qr?: string;
  /** A text box; buttons marked `submit` send its value, and so does Enter. */
  input?: { label: string; value: string; maxLength: number; placeholder?: string; uppercase?: boolean; error?: string };
  stepper?: { label: string; value: number; canDecrease: boolean; canIncrease: boolean };
  actions: { id: CardAction; label: string; secondary?: boolean; submit?: boolean }[];
}

export interface HudView {
  /** A short label above the message: whose turn it is, or which table this is. */
  turn: string;
  /** Other players at a table, one short line each; empty otherwise. */
  roster?: string[];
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
  onCard(action: CardAction, value?: string): void;
  onToggleSound(): void;
}

export interface Hud {
  update(view: HudView): void;
}

export function createHud(root: HTMLElement, handlers: HudHandlers): Hud {
  const panel = element("div", "hud");
  const turn = element("p", "turn");
  const roster = element("ul", "roster");
  const message = element("p", "message");
  const detail = element("p", "detail");
  const actions = element("div", "actions");
  const rollTwo = button("Roll", () => handlers.onRoll(2));
  const rollOne = button("Roll one die", () => handlers.onRoll(1), "secondary");
  const shut = button("Shut", () => handlers.onShut());
  actions.append(rollTwo, rollOne, shut);
  panel.append(turn, roster, message, detail, actions);

  const leave = button("Menu", () => handlers.onCard("leave"), "corner");
  const sound = button("", () => handlers.onToggleSound(), "corner right");

  const overlay = element("div", "end");
  const card = element("div", "end-card");
  overlay.append(card);

  root.append(panel, leave, sound, overlay);

  // Rebuilding the card on every update would lose what's being typed, so a card
  // with a text box is only rebuilt when its content changes.
  let lastCard = "";

  return {
    update(view) {
      turn.textContent = view.turn;
      roster.replaceChildren(...(view.roster ?? []).map((line) => text("li", "", line)));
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
      if (view.card) {
        const key = JSON.stringify(view.card);
        if (key !== lastCard || !view.card.input) renderCard(card, view.card, handlers.onCard);
        lastCard = key;
      } else {
        lastCard = "";
      }
    },
  };
}

function renderCard(card: HTMLElement, view: CardView, onAction: (action: CardAction, value?: string) => void): void {
  card.replaceChildren(text("h2", "end-title", view.title));
  if (view.score !== undefined) card.append(text("p", "end-score", `Score: ${view.score}`));
  if (view.note) card.append(text("p", "end-note", view.note));
  if (view.best) {
    const best = text("p", "end-best", view.best.text);
    best.classList.toggle("new", view.best.highlight);
    card.append(best);
  }

  if (view.qr) {
    const qr = element("div", "qr");
    qr.innerHTML = view.qr; // Generated locally by src/ui/qr.ts, never from the network.
    card.append(qr);
  }

  if (view.rows) {
    const list = element("ol", "standings");
    for (const row of view.rows) {
      const item = element("li", [row.highlight ? "winner" : "", row.dim ? "dim" : ""].filter(Boolean).join(" "));
      item.append(text("span", "name", row.name), text("span", "points", row.value));
      list.append(item);
    }
    card.append(list);
  }

  if (view.lines && view.lines.length > 0) {
    const list = element("ul", "card-lines");
    for (const line of view.lines) list.append(text("li", "", line));
    card.append(list);
  }

  let input: HTMLInputElement | null = null;
  if (view.input) {
    const field = element("label", "field");
    field.append(text("span", "field-label", view.input.label));
    input = element("input", "field-input");
    input.value = view.input.value;
    input.maxLength = view.input.maxLength;
    input.placeholder = view.input.placeholder ?? "";
    input.autocomplete = "off";
    input.spellcheck = false;
    if (view.input.uppercase) {
      input.autocapitalize = "characters";
      input.addEventListener("input", () => (input!.value = input!.value.toUpperCase()));
    }
    field.append(input);
    if (view.input.error) field.append(text("span", "field-error", view.input.error));
    card.append(field);
    setTimeout(() => input?.focus(), 50);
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
  const submit = view.actions.find((a) => a.submit);
  for (const action of view.actions) {
    actions.append(
      button(action.label, () => onAction(action.id, action.submit ? input?.value : undefined), action.secondary ? "secondary" : "primary"),
    );
  }
  if (input && submit) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") onAction(submit.id, input!.value);
    });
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
