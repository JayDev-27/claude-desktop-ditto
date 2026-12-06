import { mountFooterCats } from "./footer-cats.js";

const motion = matchMedia("(prefers-reduced-motion: reduce)");
const hero = document.querySelector(".hero");
const banner = document.querySelector(".final-banner");
const nav = document.querySelector(".chapter-nav");
const chapters = [...document.querySelectorAll("[data-chapter]")];
const chapterLinks = [...nav.querySelectorAll("a")];
const rail = nav.querySelector(".chapter-progress");
let scheduled = 0;
let active = -1;

const footer = document.querySelector("[data-footer-playground]");
if (footer) mountFooterCats(footer, motion);

let pointerFrame = 0;
function hideHeroGlow() {
  cancelAnimationFrame(pointerFrame);
  delete hero.dataset.pointer;
}
hero.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || motion.matches) return;
  cancelAnimationFrame(pointerFrame);
  pointerFrame = requestAnimationFrame(() => {
    const { left, top } = hero.getBoundingClientRect();
    hero.style.setProperty("--hero-pointer-x", `${event.clientX - left}px`);
    hero.style.setProperty("--hero-pointer-y", `${event.clientY - top}px`);
    hero.dataset.pointer = "";
  });
});
hero.addEventListener("pointerleave", hideHeroGlow);
motion.addEventListener("change", hideHeroGlow);

const stackMap = document.querySelector(".stack-map");
if (stackMap) mountStackRoutes(stackMap);

function mountStackRoutes(map) {
  let hovered;
  let focused;
  let tapped;
  let navigationTimer;

  function lightRoute() {
    const side = tapped ?? hovered ?? focused;
    if (side) map.dataset.route = side;
    else delete map.dataset.route;
  }

  for (const branch of map.querySelectorAll(".stack-branch")) {
    const { side } = branch.dataset;
    const link = branch.querySelector("a");
    let pressedByTouch = false;
    link.addEventListener("pointerdown", (event) => {
      pressedByTouch = event.pointerType === "touch";
    });
    link.addEventListener("pointercancel", () => {
      pressedByTouch = false;
    });
    link.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      hovered = side;
      lightRoute();
    });
    link.addEventListener("pointerleave", () => {
      if (hovered === side) hovered = undefined;
      lightRoute();
    });
    link.addEventListener("focus", () => {
      if (!link.matches(":focus-visible")) return;
      focused = side;
      lightRoute();
    });
    link.addEventListener("blur", () => {
      if (focused === side) focused = undefined;
      lightRoute();
    });
    link.addEventListener("click", (event) => {
      // WebKit can report a touch-generated click as a mouse event.
      const touchTap = pressedByTouch || event.pointerType === "touch";
      pressedByTouch = false;
      if (!touchTap || !event.detail || motion.matches || event.defaultPrevented ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      tapped = side;
      lightRoute();
      clearTimeout(navigationTimer);
      // Let the light reach Ditto before following the guide link.
      navigationTimer = setTimeout(() => window.location.assign(link.href), 390);
    });
  }
  window.addEventListener("pagehide", () => {
    clearTimeout(navigationTimer);
    tapped = hovered = focused = undefined;
    lightRoute();
  });
}

function updatePosition() {
  scheduled = 0;
  const trigger =
    nav.getBoundingClientRect().height + Math.min(innerHeight * 0.28, 210);
  const positions = chapters.map((chapter) => chapter.getBoundingClientRect());
  const current = Math.max(
    0,
    positions.findLastIndex((position) => position.top <= trigger),
  );
  if (current !== active) {
    chapterLinks.forEach((link, i) => {
      if (i === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    active = current;
  }

  const previews = [...document.querySelectorAll(".station-preview")];
  const showcase = document.querySelector(".product");

  if (motion.matches) {
    hero.style.removeProperty("--hero-lift");
    hero.style.removeProperty("--hero-scale");
    hero.style.removeProperty("--hero-fade");
    rail.style.removeProperty("--progress");
    banner.style.removeProperty("--banner-scroll");
    showcase?.style.removeProperty("--showcase-lift");
    for (const p of previews) p.style.removeProperty("--card-shift");
    return;
  }

  const heroRect = hero.getBoundingClientRect();
  const top = heroRect.top;
  const scrollRatio = Math.min(1, Math.max(0, -top / Math.max(260, heroRect.height)));
  const bounds = banner.getBoundingClientRect();
  const journey = Math.max(
    0,
    Math.min(1, (innerHeight - bounds.top) / (innerHeight + bounds.height)),
  );
  banner.style.setProperty(
    "--banner-scroll",
    `${Math.round((journey - 0.5) * 80)}px`,
  );
  hero.style.setProperty(
    "--hero-lift",
    `${Math.min(34, Math.max(0, -top * 0.09)).toFixed(1)}px`,
  );
  hero.style.setProperty("--hero-scale", (1 - scrollRatio * 0.035).toFixed(4));
  hero.style.setProperty("--hero-fade", (1 - scrollRatio * 0.38).toFixed(3));
  if (showcase) {
    const sr = showcase.getBoundingClientRect();
    const sk = (sr.top + sr.height / 2 - innerHeight / 2) / Math.max(1, innerHeight);
    showcase.style.setProperty("--showcase-lift", `${Math.max(-18, Math.min(18, sk * -22)).toFixed(1)}px`);
  }
  for (const p of previews) {
    const pr = p.getBoundingClientRect();
    if (pr.bottom < 0 || pr.top > innerHeight) continue;
    const pk = (pr.top + pr.height / 2 - innerHeight / 2) / Math.max(1, innerHeight);
    p.style.setProperty("--card-shift", `${(pk * -18).toFixed(1)}px`);
  }
  const first = positions[0].top;
  const last = positions.at(-1).bottom;
  const progress = Math.min(
    1,
    Math.max(0, (trigger - first) / Math.max(1, last - first)),
  );
  rail.style.setProperty("--progress", progress);
}
function schedule() {
  if (!scheduled) scheduled = requestAnimationFrame(updatePosition);
}
document.addEventListener("scroll", schedule, { passive: true });
window.addEventListener("resize", schedule);
motion.addEventListener("change", schedule);
schedule();

function observeReveals() {
  const reveals = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.setAttribute("data-revealed", "");
          reveals.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -6% 0px" },
  );
  for (const item of document.querySelectorAll("[data-reveal]"))
    reveals.observe(item);
}

if ("IntersectionObserver" in window) {
  document.body.setAttribute("data-reveal-ready", "");
  observeReveals();
}

const status = document.createElement("span");
status.className = "copy-status";
status.setAttribute("role", "status");
document.body.append(status);

for (const button of document.querySelectorAll("[data-copy-text]")) {
  button.addEventListener("click", async () => {
    const code = document.getElementById(button.dataset.copyText);
    const previous = button.textContent;
    button.disabled = true;
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      button.textContent = "Copied";
      status.textContent = "Copied to clipboard.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = "Text selected";
      status.textContent =
        "Clipboard unavailable. The text is selected so you can copy it.";
    }
    setTimeout(() => {
      button.textContent = previous;
      button.disabled = false;
      status.textContent = "";
    }, 1400);
  });
}

const strip = document.querySelector("[data-provider-strip]");
if (strip) mountProviderStrip(strip);

function mountProviderStrip(strip) {
  const viewport = strip.querySelector(".provider-viewport");
  const track = strip.querySelector(".provider-track");
  const group = strip.querySelector(".provider-group");
  let repeat;
  let frame = 0;
  let previous = 0;
  let position = 0;
  let period = 0;
  let visible = false;
  let hovering = false;
  let touchPointer;

  function advance(now) {
    // Keep fractional movement between frames on browsers that round scrollLeft.
    position = (position + Math.min(now - previous, 50) * 0.032) % period;
    previous = now;
    viewport.scrollLeft = position;
    frame = requestAnimationFrame(advance);
  }

  function syncPlayback() {
    cancelAnimationFrame(frame);
    if (
      !repeat ||
      !period ||
      !visible ||
      hovering ||
      touchPointer !== undefined ||
      document.hidden ||
      viewport.contains(document.activeElement)
    )
      return;
    position = viewport.scrollLeft % period;
    previous = performance.now();
    frame = requestAnimationFrame(advance);
  }

  function resize() {
    viewport.style.setProperty("--provider-width", `${viewport.clientWidth}px`);
    period = group.getBoundingClientRect().width;
    syncPlayback();
  }

  function setMotion() {
    if (motion.matches) {
      if (repeat) {
        const offset = viewport.scrollLeft % period;
        repeat.remove();
        repeat = undefined;
        viewport.scrollLeft = offset;
      }
    } else if (!repeat) {
      repeat = group.cloneNode(true);
      repeat.setAttribute("aria-hidden", "true");
      repeat.querySelectorAll("a").forEach((link) => {
        link.tabIndex = -1;
        // A visible repeat remains pointer clickable without receiving focus.
        link.addEventListener("pointerdown", (event) => event.preventDefault());
      });
      track.append(repeat);
    }
    viewport.toggleAttribute("data-autoscroll", Boolean(repeat));
    resize();
  }

  viewport.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") {
      hovering = true;
      syncPlayback();
    }
  });
  viewport.addEventListener("pointerleave", () => {
    hovering = false;
    syncPlayback();
  });
  viewport.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    touchPointer = event.pointerId;
    syncPlayback();
  });
  function endTouch(event) {
    if (event.pointerId !== touchPointer) return;
    touchPointer = undefined;
    syncPlayback();
  }
  window.addEventListener("pointerup", endTouch);
  window.addEventListener("pointercancel", endTouch);
  viewport.addEventListener("focusin", syncPlayback);
  viewport.addEventListener("focusout", () => queueMicrotask(syncPlayback));
  document.addEventListener("visibilitychange", syncPlayback);
  motion.addEventListener("change", setMotion);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(strip);
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  observer.observe(group);
  setMotion();
}
