import { playCatMeow } from "./cat-meows.js";

export function mountFooterCats(scene, motion) {
  const cats = [...scene.querySelectorAll("[data-footer-pair]")].map((pair) => ({
    button: pair.querySelector("[data-footer-cat]"),
    pet: pair.querySelector(".footer-pet"),
    letter: pair.querySelector(".footer-letter"),
    impact: pair.querySelector(".footer-impact"),
    sparks: [...pair.querySelectorAll(".footer-spark")],
  }));
  const dialog = scene.querySelector("#footer-cat-dialog");
  const name = dialog.querySelector("[data-footer-cat-name]");
  const line = dialog.querySelector("[data-footer-cat-line]");
  const close = dialog.querySelector("[data-footer-cat-close]");
  const header = document.querySelector(".site-header");
  let active;
  let animations = [];
  let idleTimer;
  let visible = false;
  let nextCat = 0;

  const hop = () => Math.max(15, scene.clientWidth * 0.048);
  const movement = (y) => `translateY(${y}px)`;

  function stopAnimation() {
    for (const animation of animations) animation.cancel();
    animations = [];
  }

  function bounce(cat) {
    stopAnimation();
    if (motion.matches) return;
    const height = hop();
    const dip = height * 0.24;
    const rebound = height * 0.09;
    const catFrames = [
      { transform: movement(0), offset: 0, easing: "ease-out" },
      { transform: movement(-height), offset: 0.25, easing: "ease-in" },
      { transform: movement(0), offset: 0.51 },
      { transform: movement(dip), offset: 0.63 },
      { transform: movement(-rebound), offset: 0.79 },
      { transform: movement(0), offset: 1 },
    ];
    const letterFrames = [
      { transform: movement(0), filter: "brightness(1)", offset: 0 },
      { transform: movement(0), filter: "brightness(1)", offset: 0.51 },
      {
        transform: movement(dip),
        filter: "brightness(1.24) drop-shadow(0 0 8px #f5b3889c)",
        offset: 0.63,
      },
      {
        transform: movement(-rebound),
        filter: "brightness(1.1) drop-shadow(0 0 4px #f5b38845)",
        offset: 0.79,
      },
      { transform: movement(0), filter: "brightness(1)", offset: 1 },
    ];
    animations = [
      cat.pet.animate(catFrames, 920),
      cat.button.animate(catFrames, 920),
      cat.letter.animate(letterFrames, 920),
    ];
    const spread = Math.max(15, scene.clientWidth * 0.038);
    const landing = { duration: 445, delay: 462, easing: "ease-out" };
    animations.push(
      cat.impact.animate(
        [
          { opacity: 0, transform: "scale(0.26)" },
          { opacity: 0.86, transform: "scale(0.65)", offset: 0.16 },
          { opacity: 0, transform: "scale(1.4)" },
        ],
        landing,
      ),
    );
    cat.sparks.forEach((spark, i) => {
      const x = (i % 2 === 0 ? -1 : 1) * spread * (i < 2 ? 1 : 0.58);
      const y = -spread * (i < 2 ? 0.38 : 0.76);
      animations.push(
        spark.animate(
          [
            { opacity: 0, transform: "translate(0, 0) scale(0.25)" },
            {
              opacity: 1,
              transform: `translate(${x * 0.34}px, ${y * 0.5}px) scale(1)`,
              offset: 0.24,
            },
            { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.5)` },
          ],
          landing,
        ),
      );
    });
    if (active === cat) animations.push(dialog.animate(catFrames, 920));
  }

  function positionDialog() {
    if (!active) return;
    const center = active.button.offsetLeft;
    const width = dialog.offsetWidth;
    const left = Math.max(
      8,
      Math.min(scene.clientWidth - width - 8, center - width / 2),
    );
    dialog.style.left = `${left}px`;
    dialog.style.top = `${active.pet.offsetTop - 8}px`;
    const tail = Math.max(12, Math.min(width - 12, center - left));
    dialog.style.setProperty("--bubble-tail", `${tail}px`);
  }

  function syncIdle() {
    clearInterval(idleTimer);
    if (visible && !document.hidden && !active && !motion.matches) {
      idleTimer = setInterval(() => {
        bounce(cats[nextCat]);
        nextCat = (nextCat + 1) % cats.length;
      }, 1500);
    }
  }

  function hideDialog() {
    active?.button.setAttribute("aria-expanded", "false");
    active?.button.focus({ preventScroll: true });
    active = undefined;
    dialog.hidden = true;
    syncIdle();
  }

  for (const cat of cats) {
    cat.button.hidden = false;
    cat.button.addEventListener("click", () => {
      playCatMeow(cat.button.dataset.footerCat);
      scene.dataset.interacted = "";
      stopAnimation();
      active?.button.setAttribute("aria-expanded", "false");
      active = cat;
      cat.button.setAttribute("aria-expanded", "true");
      name.textContent = cat.button.dataset.name;
      line.textContent = cat.button.dataset.message;
      dialog.hidden = false;
      positionDialog();
      const clearance = (header?.getBoundingClientRect().bottom ?? 0) + 6;
      const top = dialog.getBoundingClientRect().top - (motion.matches ? 0 : hop());
      if (top < clearance) window.scrollBy(0, top - clearance);
      syncIdle();
      bounce(cat);
    });
  }

  close.addEventListener("click", hideDialog);
  scene.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && active) hideDialog();
  });
  motion.addEventListener("change", () => {
    stopAnimation();
    positionDialog();
    syncIdle();
  });
  document.addEventListener("visibilitychange", syncIdle);
  new ResizeObserver(positionDialog).observe(scene);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncIdle();
  }).observe(scene);
}
