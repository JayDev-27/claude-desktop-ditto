// The footer's voxel DITTO with a cat on every letter. Point at a letter and it
// ripples through Ditto's colours; point at a cat and it looks up; click it to
// hear a meow and a line.
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  OrthographicCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
} from "three";
import { sceneRenderer, animateCat, block, hoverPalette, makeCat, meow, tintCat } from "./kit.js";

const glyphs = {
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
};
const word = "DITTO";
const perches = ["miso", "tofu", "ember", "pebble", "moss"];
const letterColors = ["#e8a27c", "#f0b48f", "#e8a27c", "#f0b48f", "#e8a27c"];

export function mountFooter(host) {
  const canvas = host.querySelector("canvas");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let view;
  try {
    view = sceneRenderer(canvas);
  } catch {
    return;
  }
  const { renderer, size } = view;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  scene.add(new HemisphereLight("#ffe9d6", "#3b2a33", 1.7));
  scene.add(new AmbientLight("#ffd9c0", 0.3));
  const sun = new DirectionalLight("#ffd8b0", 2.2);
  sun.position.set(-8, 14, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 12, bottom: -6, near: 1, far: 50 });
  scene.add(sun);

  // Deck under the letters.
  scene.add(block(38, 0.6, 5, 0, -0.3, 0, "#5a3a2e"));
  scene.add(block(38.4, 0.2, 5.3, 0, -0.7, 0, "#3d271f"));
  for (let x = -18.5; x <= 18.5; x += 1.25) {
    const dash = block(0.6, 0.08, 0.05, x, -0.3, 2.53, new MeshLambertMaterial({ color: "#f3cf9a", emissive: "#f3cf9a" }));
    dash.castShadow = false;
    scene.add(dash);
  }

  // Letter blocks as one instanced mesh; each remembers its letter.
  const cells = [];
  const width = 5;
  const gap = 1.6;
  const total = word.length * width + (word.length - 1) * gap;
  [...word].forEach((ch, li) => {
    const left = -total / 2 + li * (width + gap);
    glyphs[ch].forEach((row, r) =>
      [...row].forEach((bit, c) => {
        if (bit === "1") cells.push({ letter: li, x: left + c + 0.5, y: 6 - r + 0.5, lift: 0 });
      }),
    );
  });
  const letters = new InstancedMesh(new BoxGeometry(0.94, 0.94, 1.4), new MeshLambertMaterial(), cells.length);
  letters.castShadow = letters.receiveShadow = true;
  scene.add(letters);
  const tops = word.split("").map((_, li) => Math.max(...cells.filter((c) => c.letter === li).map((c) => c.y)));
  const centers = word.split("").map((_, li) => -total / 2 + li * (width + gap) + width / 2);

  const cats = perches.map((key, li) => {
    const cat = makeCat(key, { mood: key === "ember" ? "sleep" : "awake" });
    cat.scale.setScalar(1.35);
    const y = tops[li] + 0.47;
    cat.position.set(centers[li] + (li % 2 ? 0.6 : -0.6), y, 0);
    cat.rotation.y = li < 2 ? -0.9 : li === 2 ? -1.57 : -2.2;
    Object.assign(cat.userData, { letter: li, baseY: y, turn: cat.rotation.y, level: 0, activity: key === "ember" ? "sleep" : "idle" });
    scene.add(cat);
    return cat;
  });
  const owners = new Map();
  const pickables = [letters];
  for (const cat of cats)
    cat.traverse((o) => {
      if (o.isMesh) {
        pickables.push(o);
        owners.set(o, cat);
      }
    });

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let inside = false;
  let hoverLetter = -1;
  let hoverCat = null;
  let focusCat = null;
  let pointerX = null;

  function pick() {
    hoverLetter = -1;
    let cat = focusCat;
    if (inside) {
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(pickables, false)[0];
      if (hit?.object === letters) hoverLetter = cells[hit.instanceId].letter;
      else if (hit) cat = owners.get(hit.object);
      const plane = raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(30));
      pointerX = plane.x;
    } else pointerX = null;
    if (cat !== hoverCat) {
      if (cat) hop(cat);
      hoverCat = cat;
    }
    canvas.style.cursor = hoverCat ? "pointer" : hoverLetter >= 0 ? "crosshair" : "";
    wake();
  }

  function hop(cat) {
    if (motion.matches || cat.userData.hop) return;
    cat.userData.hop = clock();
    cat.userData.baseY = cat.position.y;
  }

  const dialog = host.querySelector("#footer-cat-dialog");
  const nameEl = dialog.querySelector("[data-footer-cat-name]");
  const lineEl = dialog.querySelector("[data-footer-cat-line]");
  const buttons = new Map();
  let talking = null;
  for (const button of host.querySelectorAll("[data-footer-cat]")) {
    const cat = cats.find((c) => c.userData.key === button.dataset.footerCat);
    button.hidden = false;
    buttons.set(cat, button);
    button.addEventListener("focus", () => {
      focusCat = cat;
      pick();
    });
    button.addEventListener("blur", () => {
      focusCat = null;
      pick();
    });
    button.addEventListener("click", () => activate(cat));
  }
  function activate(cat) {
    const button = buttons.get(cat);
    meow(cat.userData.key);
    hop(cat);
    if (talking) buttons.get(talking).setAttribute("aria-expanded", "false");
    talking = cat;
    button.setAttribute("aria-expanded", "true");
    nameEl.textContent = button.dataset.name;
    lineEl.textContent = button.dataset.message;
    dialog.hidden = false;
    // A letter that hears its cat lights up too.
    flash[cat.userData.letter] = clock();
    place();
    wake();
  }
  function close(returnFocus) {
    if (!talking) return;
    buttons.get(talking).setAttribute("aria-expanded", "false");
    if (returnFocus) buttons.get(talking).focus({ preventScroll: true });
    talking = null;
    dialog.hidden = true;
  }
  dialog.querySelector("[data-footer-cat-close]").addEventListener("click", () => close(true));
  host.addEventListener("keydown", (e) => e.key === "Escape" && close(true));
  document.addEventListener("pointerdown", (e) => {
    if (talking && !host.contains(e.target)) close(false);
  });

  const v = new Vector3();
  function project(cat) {
    cat.userData.head.getWorldPosition(v).project(camera);
    return [((v.x + 1) / 2) * host.clientWidth, ((1 - v.y) / 2) * host.clientHeight];
  }
  function place() {
    for (const [cat, button] of buttons) {
      const [x, y] = project(cat);
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
    }
    if (talking) {
      const [x, y] = project(talking);
      const w = dialog.offsetWidth;
      const left = Math.max(8, Math.min(host.clientWidth - w - 8, x - w / 2));
      dialog.style.setProperty("--bubble-tail", `${Math.max(12, Math.min(w - 12, x - left))}px`);
      dialog.style.left = `${left}px`;
      dialog.style.top = `${y - 26}px`;
    }
  }

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    inside = true;
    pick();
  });
  canvas.addEventListener("pointerleave", () => {
    inside = false;
    pick();
  });
  canvas.addEventListener("click", () => {
    if (hoverCat) activate(hoverCat);
    else if (hoverLetter >= 0) {
      flash[hoverLetter] = clock();
      hop(cats[hoverLetter]);
    }
  });

  const flash = word.split("").map(() => -10);
  const start = performance.now();
  const clock = () => (performance.now() - start) / 1000;
  const m = new Matrix4();
  const c = new Color();
  let last = 0;

  function frameCamera() {
    const aspect = size.w / size.h;
    let w = total + 4;
    let h = w / aspect;
    if (h < 12) {
      h = 12;
      w = h * aspect;
    }
    Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
    camera.updateProjectionMatrix();
    camera.position.set(0, 12, 30);
    camera.lookAt(0, 4.1, 0);
  }

  function render() {
    const now = clock();
    const dt = Math.min(0.05, now - last);
    last = now;
    const still = motion.matches;
    frameCamera();
    cells.forEach((cell, i) => {
      const hovered = cell.letter === hoverLetter || cell.letter === hoverCat?.userData.letter;
      const sinceFlash = now - flash[cell.letter];
      const near = pointerX === null ? 0 : Math.max(0, 1 - Math.abs(pointerX - cell.x) / 2.2);
      const wave = hovered && !still ? Math.max(0, Math.sin(now * 7 - cell.x * 0.9 + cell.y * 0.5)) * 0.35 : 0;
      const pop = sinceFlash < 0.7 && !still ? Math.sin((sinceFlash / 0.7) * Math.PI) * 0.8 : 0;
      const target = (still ? 0 : near * 0.25) + wave + pop;
      cell.lift += (target - cell.lift) * Math.min(1, dt * 10);
      m.makeTranslation(cell.x, cell.y + cell.lift, cell.lift * 0.6);
      letters.setMatrixAt(i, m);
      const base = c.set(letterColors[cell.letter]).offsetHSL(0, 0, ((i * 7) % 5) * 0.012 - 0.024);
      if (hovered || sinceFlash < 0.9) {
        const k = Math.floor(still ? cell.letter : now * 2 + cell.x * 0.25 + cell.y * 0.15) % hoverPalette.length;
        base.set(hoverPalette[k]);
      } else if (near > 0 && !still) base.lerp(new Color(hoverPalette[cell.letter % hoverPalette.length]), near * 0.5);
      letters.setColorAt(i, base);
    });
    letters.instanceMatrix.needsUpdate = true;
    letters.instanceColor.needsUpdate = true;

    for (const cat of cats) {
      const u = cat.userData;
      const hovered = cat === hoverCat;
      u.level = hovered ? 1 : Math.max(0, u.level - dt * 4);
      tintCat(cat, u.level > 0 ? (still ? 0.34 : (now * 0.5) % 2) : 0);
      const activity = hovered && u.activity !== "sleep" ? "attend" : u.activity;
      cat.rotation.y += ((hovered ? -Math.PI / 2 : u.turn) - cat.rotation.y) * Math.min(1, dt * 5);
      animateCat(cat, still ? 0 : now, activity);
      // Letters lift under their cat, so the cat rides the wave.
      const under = cells.filter((cell) => cell.letter === u.letter && cell.y === tops[u.letter]);
      const ride = under.reduce((a, cell) => a + cell.lift, 0) / under.length;
      if (!u.hop) cat.position.y = u.baseY + ride;
    }
    renderer.render(scene, camera);
    place();
  }

  let visible = false;
  let frame = 0;
  const busy = () => hoverCat || hoverLetter >= 0 || pointerX !== null || cats.some((cat) => cat.userData.hop || cat.userData.level > 0);
  function loop() {
    frame = 0;
    if (!visible || document.hidden) return;
    render();
    if (!motion.matches || busy()) frame = requestAnimationFrame(loop);
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(loop);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(host);
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(() => {
    view.resize();
    wake();
  }).observe(host);
  render();
  host.setAttribute("data-rendered", "");
}
