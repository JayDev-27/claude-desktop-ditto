import { characters } from "./workshop-cats.js";

export function mountCatInteractions(stage, onAction) {
  const hotzones = stage.querySelector("[data-cat-targets]");
  const dialog = stage.querySelector("[data-cat-dialog]");
  const name = dialog.querySelector("[data-cat-name]");
  const line = dialog.querySelector("[data-cat-line]");
  const listen = dialog.querySelector("[data-cat-listen]");
  const close = dialog.querySelector("[data-cat-close]");
  const targets = new Map();
  const linesSeen = new Map();
  let pinned = false;
  let current;
  let utterance;
  let restoringFocus = false;

  listen.hidden = !(
    "speechSynthesis" in window && "SpeechSynthesisUtterance" in window
  );

  function hide(returnFocus = false) {
    const prior = current;
    dialog.hidden = true;
    current = undefined;
    pinned = false;
    if (utterance) speechSynthesis.cancel();
    utterance = undefined;
    if (returnFocus) {
      restoringFocus = true;
      targets.get(prior)?.button.focus({ preventScroll: true });
      restoringFocus = false;
    }
  }

  function positionDialog() {
    const target = targets.get(current)?.area;
    if (!target || dialog.hidden) return;
    const { width, height } = stage.getBoundingClientRect();
    const margin = 9;
    const w = dialog.offsetWidth;
    const h = dialog.offsetHeight;
    const above = target.y - target.height / 2 - h - 8;
    const below = target.y + target.height / 2 + 8;
    const y = above >= margin ? above : below;
    dialog.style.left = `${Math.max(margin, Math.min(width - w - margin, target.x - w / 2))}px`;
    dialog.style.top = `${Math.max(margin, Math.min(height - h - margin, y))}px`;
  }

  function show(id, pin) {
    if (pinned && !pin) return;
    const character = characters[id];
    if (utterance) speechSynthesis.cancel();
    utterance = undefined;
    const count = linesSeen.get(id) ?? 0;
    if (pin) linesSeen.set(id, count + 1);
    pinned = pin;
    current = id;
    name.textContent = character.name;
    line.textContent = character.lines[count % character.lines.length];
    dialog.hidden = false;
    dialog.toggleAttribute("data-pinned", pin);
    positionDialog();
    if (pin) onAction(id, character.duration);
  }

  for (const [id, character] of Object.entries(characters)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cat-target";
    button.dataset.cat = id;
    button.hidden = true;
    button.setAttribute("aria-label", `${character.name}: ${character.action}`);
    button.setAttribute("aria-controls", "studio-cat-dialog");
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") show(id, false);
    });
    button.addEventListener("pointerleave", () => {
      if (!pinned && button !== document.activeElement) hide();
    });
    button.addEventListener("focus", () => {
      if (!restoringFocus) show(id, false);
    });
    button.addEventListener("blur", () => {
      if (!pinned) hide();
    });
    button.addEventListener("click", () => show(id, true));
    hotzones.append(button);
    targets.set(id, { button, area: null });
  }

  close.addEventListener("click", () => hide(true));
  stage.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !dialog.hidden) hide(pinned);
  });
  listen.addEventListener("click", () => {
    if (utterance) speechSynthesis.cancel();
    utterance = new SpeechSynthesisUtterance(line.textContent);
    utterance.rate = 0.94;
    utterance.pitch = 1.12;
    speechSynthesis.speak(utterance);
  });

  return {
    hide,
    layout(areas) {
      for (const [id, target] of targets) {
        const area = areas.get(id);
        target.area = area;
        target.button.hidden = !area;
        if (!area) continue;
        target.button.style.width = `${area.width}px`;
        target.button.style.height = `${area.height}px`;
        target.button.style.transform = `translate(${area.x - area.width / 2}px, ${area.y - area.height / 2}px)`;
        target.button.style.zIndex = area.layer;
      }
      if (current && !targets.get(current)?.area) hide();
      else positionDialog();
    },
  };
}
