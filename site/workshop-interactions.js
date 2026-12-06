import { characters } from "./workshop-cats.js";

export function mountCatInteractions(stage, onAction) {
  const hotzones = stage.querySelector("[data-cat-targets]");
  const hero = stage.closest(".hero");
  const header = document.querySelector(".site-header");
  const dialog = hero.querySelector("[data-cat-dialog]");
  const name = dialog.querySelector("[data-cat-name]");
  const line = dialog.querySelector("[data-cat-line]");
  const listen = dialog.querySelector("[data-cat-listen]");
  const close = dialog.querySelector("[data-cat-close]");
  const targets = new Map();
  const linesSeen = new Map();
  let current;
  let utterance;

  listen.hidden = !(
    "speechSynthesis" in window && "SpeechSynthesisUtterance" in window
  );

  function hide(returnFocus = false) {
    const prior = current;
    dialog.hidden = true;
    current = undefined;
    targets.get(prior)?.button.setAttribute("aria-expanded", "false");
    if (utterance) speechSynthesis.cancel();
    utterance = undefined;
    if (returnFocus)
      targets.get(prior)?.button.focus({ preventScroll: true });
  }

  function positionDialog() {
    const target = targets.get(current)?.area;
    if (!target || dialog.hidden) return;
    const bounds = stage.getBoundingClientRect();
    const origin = hero.getBoundingClientRect();
    const width = dialog.offsetWidth;
    const left = Math.max(
      8,
      Math.min(stage.clientWidth - width - 8, target.x - width / 2),
    );
    const tail = Math.max(12, Math.min(width - 12, target.x - left));
    dialog.style.setProperty("--bubble-tail", `${tail}px`);
    dialog.style.left = `${bounds.left - origin.left + left}px`;
    dialog.style.top = `${bounds.top - origin.top + target.headY - 9}px`;
  }

  function show(id) {
    const character = characters[id];
    if (utterance) speechSynthesis.cancel();
    utterance = undefined;
    const count = linesSeen.get(id) ?? 0;
    linesSeen.set(id, count + 1);
    targets.get(current)?.button.setAttribute("aria-expanded", "false");
    current = id;
    targets.get(id).button.setAttribute("aria-expanded", "true");
    name.textContent = character.name;
    line.textContent = character.lines[count % character.lines.length];
    dialog.hidden = false;
    positionDialog();
    onAction(id, character.duration);
    const clearance = (header?.getBoundingClientRect().bottom ?? 0) + 6;
    const top = dialog.getBoundingClientRect().top;
    if (top < clearance) window.scrollBy(0, top - clearance);
  }

  function nearestCat(event, id) {
    if (event.detail === 0) return id;
    const { left, top } = stage.getBoundingClientRect();
    const x = event.clientX - left;
    const y = event.clientY - top;
    let nearest = id;
    let distance = Infinity;
    for (const [candidate, { area }] of targets) {
      if (!area) continue;
      const dx = Math.abs(area.x - x);
      const dy = Math.abs(area.y - y);
      if (dx > area.width / 2 || dy > area.height / 2) continue;
      const square = dx * dx + dy * dy;
      if (square >= distance) continue;
      nearest = candidate;
      distance = square;
    }
    return nearest;
  }

  for (const [id, character] of Object.entries(characters)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cat-target";
    button.dataset.cat = id;
    button.hidden = true;
    button.setAttribute("aria-label", `${character.name}: ${character.action}`);
    button.setAttribute("aria-controls", "studio-cat-dialog");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", (event) => show(nearestCat(event, id)));
    hotzones.append(button);
    targets.set(id, { button, area: null });
  }

  close.addEventListener("click", () => hide(true));
  hero.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !dialog.hidden) hide(true);
  });
  listen.addEventListener("click", () => {
    if (utterance) speechSynthesis.cancel();
    utterance = new SpeechSynthesisUtterance(line.textContent);
    utterance.rate = 0.94;
    utterance.pitch = 1.12;
    speechSynthesis.speak(utterance);
  });

  return {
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
