// Scroll and pointer animations for Ditto's product pages (and the shared header).
// Everything is skipped or reduced when the visitor prefers reduced motion.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Header: Product drop-down.
for (const btn of $$("[data-drop]")) {
  const dropdown = btn.parentElement;
  const panel = document.getElementById(btn.getAttribute("aria-controls"));
  const hoverMenu = matchMedia("(min-width: 861px) and (hover: hover)");
  let pinned = false;
  const set = (open) => {
    btn.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
  };
  const close = () => {
    pinned = false;
    set(false);
  };
  btn.addEventListener("click", () => {
    pinned = !pinned;
    set(pinned);
  });
  dropdown.addEventListener("pointerenter", (event) => {
    if (hoverMenu.matches && event.pointerType === "mouse") set(true);
  });
  dropdown.addEventListener("pointerleave", () => {
    if (!pinned && !panel.contains(document.activeElement)) set(false);
  });
  document.addEventListener("click", (event) => {
    if (!dropdown.contains(event.target)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    if (panel.contains(document.activeElement)) btn.focus();
    close();
  });
}

// Copy buttons for install commands.
for (const b of $$("[data-copy]"))
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Select and copy";
    }
    setTimeout(() => (b.textContent = "Copy"), 1600);
  });

// Reveal on scroll (pages without home.js).
const reveal = new IntersectionObserver(
  (entries) => {
    for (const en of entries)
      if (en.isIntersecting) {
        en.target.setAttribute("data-revealed", "");
        reveal.unobserve(en.target);
      }
  },
  { rootMargin: "0px 0px -8% 0px" },
);
if (document.body.classList.contains("product-page")) for (const el of $$("[data-reveal]")) reveal.observe(el);
requestAnimationFrame(() => document.body.setAttribute("data-ready", ""));

// Count-up numbers.
const counter = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    counter.unobserve(en.target);
    const el = en.target;
    const raw = el.dataset.count;
    const n = parseFloat(raw);
    if (reduce || Number.isNaN(n)) continue;
    const suffix = raw.replace(/^[\d.]+/, "");
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 1100);
      el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))) + suffix;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
});
for (const el of $$("[data-count]")) counter.observe(el);

// Bars grow when they come into view.
const bars = new IntersectionObserver((entries) => {
  for (const en of entries)
    if (en.isIntersecting) {
      en.target.setAttribute("data-grown", "");
      bars.unobserve(en.target);
    }
}, { threshold: 0.35 });
for (const el of $$("[data-bars]")) bars.observe(el);

// Videos play only while visible.
const videos = new IntersectionObserver((entries) => {
  for (const en of entries) {
    const v = en.target;
    if (en.isIntersecting && !reduce) {
      v.preload = "auto";
      v.play().catch(() => {});
    } else v.pause();
  }
}, { threshold: 0.2 });
for (const v of $$("video[data-autoplay]")) videos.observe(v);

// Sticky story: the step nearest the middle of the screen is active.
for (const story of $$("[data-story]")) {
  const steps = $$("[data-step]", story);
  const dots = $$("[data-dot]", story);
  const caption = story.querySelector("[data-story-caption]");
  const img = story.querySelector(".story-img");
  const activate = (i) => {
    steps.forEach((s, j) => s.toggleAttribute("data-active", i === j));
    dots.forEach((d, j) => d.toggleAttribute("data-active", i === j));
    if (caption) caption.textContent = steps[i].querySelector("h3").textContent;
    if (img) img.style.setProperty("--k", String(i / Math.max(1, steps.length - 1)));
  };
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) activate(steps.indexOf(en.target));
  }, { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach((s) => io.observe(s));
  activate(0);
}

// Progress bar and parallax, batched per frame.
const progress = document.querySelector("[data-progress]");
const parallax = $$("[data-parallax]");
const hero = document.querySelector("[data-page-hero]");
let queued = false;
function frame() {
  queued = false;
  const max = document.documentElement.scrollHeight - innerHeight;
  if (progress) progress.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
  if (reduce) return;
  for (const el of parallax) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
    el.style.setProperty("--py", (k * -40).toFixed(1) + "px");
  }
  if (hero) hero.style.setProperty("--hy", Math.min(1, scrollY / innerHeight).toFixed(3));
}
const schedule = () => {
  if (!queued) {
    queued = true;
    requestAnimationFrame(frame);
  }
};
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", schedule);
frame();

// Hero art tilts toward the pointer; cards glow where the pointer is; subtle paw-boop ripple on click.
if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
  for (const art of $$("[data-tilt]")) {
    art.addEventListener("pointermove", (e) => {
      const r = art.getBoundingClientRect();
      art.style.setProperty("--rx", (((e.clientY - r.top) / r.height - 0.5) * -6).toFixed(2) + "deg");
      art.style.setProperty("--ry", (((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(2) + "deg");
    });
    art.addEventListener("pointerleave", () => {
      art.style.setProperty("--rx", "0deg");
      art.style.setProperty("--ry", "0deg");
    });
  }
  for (const card of $$("[data-glow], .layer-card, .stack-node, .station-preview, .setup-actions details"))
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--gx", e.clientX - r.left + "px");
      card.style.setProperty("--gy", e.clientY - r.top + "px");
    });
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const boop = document.createElement("span");
    boop.className = "paw-boop";
    boop.style.left = `${e.clientX}px`;
    boop.style.top = `${e.clientY}px`;
    document.body.append(boop);
    boop.addEventListener("animationend", () => boop.remove(), { once: true });
    setTimeout(() => boop.remove(), 400);
  });
}

// Footer cats on product pages.
if (document.body.classList.contains("product-page")) {
  const footer = document.querySelector("[data-footer-playground]");
  if (footer)
    import("./footer-cats.js").then(({ mountFooterCats }) =>
      mountFooterCats(footer, matchMedia("(prefers-reduced-motion: reduce)")),
    );
}
