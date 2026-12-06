const motion = matchMedia("(prefers-reduced-motion: reduce)");
const hero = document.querySelector(".hero");
const nav = document.querySelector(".chapter-nav");
const chapters = [...document.querySelectorAll("[data-chapter]")];
const chapterLinks = [...nav.querySelectorAll("a")];
const rail = nav.querySelector(".chapter-progress");
let scheduled = 0;
let active = -1;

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

  if (motion.matches) {
    hero.style.removeProperty("--hero-lift");
    rail.style.removeProperty("--progress");
    return;
  }

  const top = hero.getBoundingClientRect().top;
  hero.style.setProperty(
    "--hero-lift",
    `${Math.min(34, Math.max(0, -top * 0.09))}px`,
  );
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

if ("IntersectionObserver" in window) {
  const reveals = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.setAttribute("data-revealed", "");
          reveals.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -7% 0px" },
  );
  for (const item of document.querySelectorAll("[data-reveal]"))
    reveals.observe(item);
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
