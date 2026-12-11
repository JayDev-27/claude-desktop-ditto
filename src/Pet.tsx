import { useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { native } from "./bridge";
import { getArt, getBundledPetArt, type PetArt } from "./petArt";
import { X, ArrowUp, Check, PawPrint, Settings2 } from "lucide-react";
import { scenes, type Activity, type Px } from "./petScenes";
import { builtInPets, getDesign, getPetPreset, type PetDesign } from "./petDesign";

/** Codex pet atlas contract: 192×208 cells, 8 columns, rows in this order. */
export type PetState =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running"
  | "review"
  | Activity;
export const petRows: Record<PetState, { row: number; frames: number; ms: number }> = {
  idle: { row: 0, frames: 6, ms: 180 },
  "running-right": { row: 1, frames: 8, ms: 90 },
  "running-left": { row: 2, frames: 8, ms: 90 },
  waving: { row: 3, frames: 4, ms: 160 },
  jumping: { row: 4, frames: 5, ms: 110 },
  failed: { row: 5, frames: 8, ms: 140 },
  waiting: { row: 6, frames: 6, ms: 170 },
  running: { row: 7, frames: 6, ms: 120 },
  review: { row: 8, frames: 6, ms: 170 },
  // Built-in companions draw these scenes; imported sheets use the nearest row.
  coding: { row: 7, frames: 6, ms: 120 },
  cooking: { row: 7, frames: 6, ms: 120 },
  browsing: { row: 7, frames: 6, ms: 120 },
  reading: { row: 8, frames: 6, ms: 170 },
  sleeping: { row: 0, frames: 6, ms: 260 },
};
const oneShot: PetState[] = ["jumping", "waving"];
/**
 * Map the workspace status to an animation. While working, the pet types on a
 * laptop in Code and cooks in Chat and Cowork; it reads when a turn finishes.
 */
export const stateFor = (status: string, mode = "chat"): PetState =>
  (
    ({
      Working: mode === "code" ? "coding" : "cooking",
      "Needs input": "waiting",
      Blocked: "failed",
      Done: "reading",
    }) as Record<string, PetState>
  )[status] ?? "idle";
const SLEEP_AFTER = 90_000;

/**
 * The body, without the parts that move: ears, eyes, paws and tail are drawn
 * on top each frame so the pet can blink, look around, twitch, wag and step.
 */
const rows = [
  "",
  "",
  "",
  "   occccccccccco   ",
  "  occccccccccccco  ",
  "  occccccccccccco  ",
  "  occccccccccccco  ",
  "   ocwwcpdcwwcco   ",
  "    owwwwwwwwwo    ",
  "   occcwwwwwccco   ",
  "  occccwwwwwcccco  ",
  "  occccwwwwwcccco  ",
  "   occccwwwcccco   ",
];
/** Tail positions, from raised to low: a line with a fluffy tip. */
const tails: [number, number][][] = [
  [
    [16, 11],
    [17, 10],
    [18, 9],
    [18, 8],
  ],
  [
    [16, 11],
    [17, 11],
    [18, 10],
    [19, 9],
  ],
  [
    [16, 12],
    [17, 12],
    [18, 11],
    [19, 11],
  ],
];
/** Tapping plays the next activity for a while. */
const playOrder = ["cooking", "browsing", "reading", "coding"] as const;
const PLAY_MS = 6500;
const reducedMotion = () =>
  document.documentElement.dataset.motion === "reduce" ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Advance through a state's frames. One-shot states call `done` after a full pass. */
function useFrame(state: PetState, timing: { frames: number; ms: number }, animated: boolean, done?: () => void) {
  const [frame, setFrame] = useState(0);
  const finish = useRef(done);
  finish.current = done;
  useEffect(() => {
    setFrame(0);
    if (!animated || reducedMotion()) {
      if (oneShot.includes(state)) {
        const t = window.setTimeout(() => finish.current?.(), 300);
        return () => clearTimeout(t);
      }
      return;
    }
    const { frames, ms } = timing;
    let n = 0;
    const t = window.setInterval(() => {
      n++;
      if (oneShot.includes(state) && n >= frames) {
        clearInterval(t);
        finish.current?.();
        return;
      }
      setFrame(n % frames);
    }, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, timing.frames, timing.ms, animated]);
  return frame;
}

type Life = { blink: boolean; look: number; wag: number; twitch: "" | "left" | "right" };
const still: Life = { blink: false, look: 0, wag: 1, twitch: "" };
/** Small signs of life on their own clocks: blinks, glances, ear twitches and tail wags. */
function useLife(on: boolean, eager: boolean): Life {
  const [life, setLife] = useState<Life>(still);
  useEffect(() => {
    if (!on || reducedMotion()) {
      setLife(still);
      return;
    }
    const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));
    let t = 0,
      nextBlink = rand(12, 30),
      blinkEnd = -1,
      nextLook = rand(30, 60),
      lookEnd = -1,
      look = 0,
      nextTwitch = rand(40, 90),
      twitchEnd = -1,
      side: Life["twitch"] = "left",
      wagUntil = rand(6, 20);
    const id = window.setInterval(() => {
      t++;
      if (t >= nextBlink) {
        blinkEnd = t + 1;
        // Now and then a quick double blink.
        nextBlink = Math.random() < 0.2 ? t + 4 : t + rand(25, 55);
      }
      if (t >= nextLook) {
        look = Math.random() < 0.5 ? -1 : 1;
        lookEnd = t + rand(8, 18);
        nextLook = t + rand(40, 80);
      }
      if (t >= lookEnd) look = 0;
      if (t >= nextTwitch) {
        side = Math.random() < 0.5 ? "left" : "right";
        twitchEnd = t + 2;
        nextTwitch = t + rand(50, 110);
      }
      if (t >= wagUntil + (eager ? 6 : 40)) wagUntil = t + rand(10, 22);
      const wagging = t < wagUntil;
      setLife({
        blink: t <= blinkEnd,
        look,
        wag: wagging ? [0, 1, 2, 1][Math.floor(t / 2) % 4] : 1,
        twitch: t <= twitchEnd ? side : "",
      });
    }, 110);
    return () => clearInterval(id);
  }, [on, eager]);
  return life;
}

export function Pet({
  kind = "miso",
  busy = false,
  state,
  size,
  onPointerDown,
  onKeyDown,
  interactive = true,
  animated = true,
  design: given,
}: {
  /** Draw this design instead of looking `kind` up (the pet maker's live preview). */
  design?: PetDesign;
  kind?: string;
  busy?: boolean;
  state?: PetState;
  size?: number;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  interactive?: boolean;
  animated?: boolean;
}) {
  const requested: PetState = state ?? (busy ? "running" : "idle");
  // Doze off after a long idle, like a real companion.
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    setAsleep(false);
    if (!animated || requested !== "idle") return;
    const t = window.setTimeout(() => setAsleep(true), SLEEP_AFTER);
    return () => clearTimeout(t);
  }, [requested, animated]);
  const base: PetState = requested === "idle" && asleep ? "sleeping" : requested;
  const [burst, setBurst] = useState<PetState | null>(null);
  // What a tap started: cooking, browsing, reading or coding, for a while.
  const [play, setPlay] = useState<Activity | null>(null);
  const [happy, setHappy] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => setPlay(null), [base]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const shown = oneShot.includes(base) ? base : (burst ?? play ?? base);
  const [importedArt, setImportedArt] = useState<PetArt>();
  const art = given ? undefined : (getBundledPetArt(kind) ?? (importedArt?.id === kind ? importedArt : undefined));
  const scene = !art && shown in scenes ? scenes[shown as Activity] : undefined;
  const frame = useFrame(shown, scene ?? petRows[shown], animated, () => setBurst(null));
  const life = useLife(animated && !art && shown !== "sleeping", shown !== "idle");
  const tap = () => {
    if (!interactive) return;
    const at = playOrder.indexOf(play as (typeof playOrder)[number]);
    timers.current.forEach(clearTimeout);
    setBurst(null);
    setPlay(playOrder[(at + 1) % playOrder.length]);
    setHappy(true);
    timers.current = [window.setTimeout(() => setHappy(false), 800), window.setTimeout(() => setPlay(null), PLAY_MS)];
  };
  useEffect(() => {
    let alive = true;
    if (!given && kind.startsWith("custom-"))
      getArt(kind)
        .then((v) => alive && setImportedArt(v))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [given, kind]);
  // Pets made in Settings: redraw when one is saved or changed in another window.
  const [designRev, setDesignRev] = useState(0);
  useEffect(() => {
    if (given || !kind.startsWith("made-")) return;
    const bump = () => setDesignRev((n) => n + 1);
    window.addEventListener("pet-designs", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("pet-designs", bump);
      window.removeEventListener("storage", bump);
    };
  }, [given, kind]);
  const design =
    given ?? getPetPreset(kind) ?? (kind.startsWith("made-") && designRev >= 0 ? getDesign(kind) : undefined);
  const colors: Record<string, string> = design
    ? { o: design.outline, c: design.body, w: design.belly, d: design.eye, p: design.accent }
    : {
        o: "#453334",
        c: kind === "ember" ? "#d27a52" : kind === "moon" ? "#a7a0c4" : "#d9ac75",
        w: "#f8e3c0",
        d: "#292729",
        p: "#865550",
      };
  const row = shown === "sleeping" ? (art?.sleepRow ?? petRows[shown].row) : petRows[shown].row;
  const total = art?.rows ?? 9;
  const box = scene?.box ?? [0, 0, 20, 15];
  const unit = (size ?? 50) / 20;
  const body = colors.c;
  const o = colors.o;
  // Eyes: open, looking down at a book or laptop, blinking, asleep, or happy (^ ^) after a tap.
  const sleeping = scene?.eyes === "closed";
  const eyeState = sleeping
    ? "asleep"
    : happy
      ? "happy"
      : life.blink
        ? "blink"
        : scene?.eyes === "down"
          ? "down"
          : "open";
  const look = scene || shown !== "idle" ? 0 : life.look;
  const eye = (x: number): Px[] =>
    eyeState === "asleep"
      ? [
          [x - 1, 6, 1, 1, o],
          [x, 7, 1, 1, o],
          [x + 1, 6, 1, 1, o],
        ]
      : eyeState === "happy"
        ? [
            [x - 1, 6, 1, 1, o],
            [x, 5, 1, 1, o],
            [x + 1, 6, 1, 1, o],
          ]
        : eyeState === "blink"
          ? [[x - 1, 6, 3, 1, o]]
          : eyeState === "down"
            ? [[x, 6, 1, 1, colors.d]]
            : [
                [x, 5, 1, 1, colors.p],
                [x, 6, 1, 1, colors.d],
              ];
  const eyes = [...eye(5 + look), ...eye(11 + look)];
  // Ears: one folds for a moment now and then.
  const earKind = design?.ears ?? "pointy";
  const ear = (left: boolean): Px[] => {
    const flat = life.twitch === (left ? "left" : "right");
    // Mirror a left-side shape onto the right.
    const side = (px: Px[]): Px[] => (left ? px : px.map(([x, y, w, h, c]) => [19 - x - w, y, w, h, c] as Px));
    if (earKind === "none") return [];
    if (earKind === "round")
      return side(
        flat
          ? [[4, 2, 4, 1, o]]
          : [
              [5, 1, 2, 1, o],
              [4, 2, 1, 1, o],
              [5, 2, 2, 1, colors.p],
              [7, 2, 1, 1, o],
            ],
      );
    if (earKind === "floppy")
      // Dog ears hang at the sides of the head and lift a little on a twitch.
      return side([
        [1, flat ? 3 : 4, 1, 4, o],
        [2, flat ? 3 : 3, 2, 1, o],
        [2, flat ? 4 : 4, 2, 4, design?.marking ?? body],
        [2, flat ? 8 : 8, 2, 1, o],
      ]);
    if (earKind === "bunny")
      return side(
        flat
          ? [
              [3, 2, 5, 1, o],
              [4, 1, 3, 1, o],
            ]
          : [
              [5, 0, 1, 3, o],
              [6, 0, 1, 3, colors.p],
              [7, 0, 1, 3, o],
              [6, 0, 1, 1, o],
            ],
      );
    return left
      ? [
          ...((flat
            ? [[4, 1, 4, 1, o]]
            : [
                [4, 0, 2, 1, o],
                [4, 1, 1, 1, o],
                [5, 1, 2, 1, body],
                [7, 1, 1, 1, o],
              ]) as Px[]),
          [4, 2, 1, 1, o],
          [5, 2, 3, 1, body],
          [6, 2, 1, 1, colors.p],
          [8, 2, 1, 1, o],
        ]
      : [
          ...((flat
            ? [[11, 1, 4, 1, o]]
            : [
                [13, 0, 2, 1, o],
                [11, 1, 1, 1, o],
                [12, 1, 2, 1, body],
                [14, 1, 1, 1, o],
              ]) as Px[]),
          [10, 2, 1, 1, o],
          [11, 2, 3, 1, body],
          [12, 2, 1, 1, colors.p],
          [14, 2, 1, 1, o],
        ];
  };
  // Paws step in turn while it moves, and both tuck up in a hop.
  const walking = shown === "running" || shown === "running-left" || shown === "running-right";
  const lifted = walking ? (frame % 2 ? "left" : "right") : shown === "jumping" ? "both" : "";
  const paw = (x: number, up: boolean): Px[] =>
    up
      ? [[x, 13, 4, 1, o]]
      : [
          [x, 13, 1, 1, o],
          [x + 1, 13, 2, 1, body],
          [x + 3, 13, 1, 1, o],
          [x, 14, 4, 1, o],
        ];
  const paws: Px[] = [
    [8, 13, 2, 1, o],
    ...paw(4, lifted === "left" || lifted === "both"),
    ...paw(10, lifted === "right" || lifted === "both"),
  ];
  // The tail perks up when happy, droops when something failed, and wags otherwise.
  const tailAt = happy || shown === "jumping" || shown === "waving" ? 0 : shown === "failed" ? 2 : life.wag;
  const tailKind = design?.tail ?? "cat";
  const tail: Px[] =
    tailKind === "none"
      ? []
      : tailKind === "stub"
        ? [
            [16, 11 - (tailAt === 0 ? 1 : 0), 2, 2, o],
            [16, 11 - (tailAt === 0 ? 1 : 0), 1, 1, body],
          ]
        : tails[tailAt].flatMap(([x, y], i, all): Px[] =>
            i < all.length - 1
              ? [[x, y, 1, 1, o]]
              : tailKind === "fluffy"
                ? [
                    [x - 1, y - 1, 2, 2, o],
                    [x - 1, y - 1, 1, 1, body],
                    [x, y - 1, 1, 1, colors.w],
                  ]
                : [[x, y, 1, 1, body]],
          );
  // Markings sit on the fur, under the face; the accessory goes on top of everything but props.
  const mark = design?.marking ?? body;
  const markings: Px[] =
    design?.markings === "stripes"
      ? [
          [7, 3, 1, 2, mark],
          [9, 3, 1, 1, mark],
          [11, 3, 1, 2, mark],
          [3, 10, 2, 1, mark],
          [15, 10, 2, 1, mark],
          [3, 5, 1, 1, mark],
          [15, 5, 1, 1, mark],
        ]
      : design?.markings === "spots"
        ? [
            [4, 4, 2, 1, mark],
            [13, 3, 2, 2, mark],
            [3, 10, 2, 2, mark],
            [15, 11, 1, 1, mark],
          ]
        : design?.markings === "patch"
          ? [[9, 3, 6, 4, mark]]
          : design?.markings === "mask"
            ? [
                [3, 5, 5, 2, mark],
                [11, 5, 5, 2, mark],
              ]
            : [];
  const a = design?.accessoryColor ?? "#d6544f";
  const accessory: Px[] = (() => {
    switch (design?.accessory) {
      case "bow":
        return [
          [14, 3, 1, 3, a],
          [15, 4, 1, 1, o],
          [16, 3, 1, 3, a],
        ];
      case "glasses":
        return [
          [4, 4, 3, 1, a],
          [4, 7, 3, 1, a],
          [3, 5, 1, 2, a],
          [7, 5, 1, 2, a],
          [10, 4, 3, 1, a],
          [10, 7, 3, 1, a],
          [9, 5, 1, 2, a],
          [13, 5, 1, 2, a],
          [8, 5, 1, 1, a],
        ];
      case "scarf":
        return [
          [4, 8, 11, 1, a],
          [11, 9, 2, 3, a],
          [11, 12, 2, 1, o],
        ];
      case "hat":
        return [
          [9, 0, 1, 1, colors.w],
          [8, 1, 3, 1, a],
          [7, 2, 5, 1, a],
          [6, 3, 7, 1, o],
        ];
      case "crown":
        return [
          [7, 1, 1, 1, a],
          [9, 0, 1, 1, a],
          [11, 1, 1, 1, a],
          [7, 2, 5, 1, a],
          [9, 2, 1, 1, "#e0565b"],
        ];
      case "headphones":
        return [
          [4, 2, 11, 1, o],
          [3, 3, 1, 1, o],
          [15, 3, 1, 1, o],
          [2, 4, 2, 3, a],
          [15, 4, 2, 3, a],
        ];
      case "flower":
        return [
          [13, 2, 3, 1, a],
          [14, 1, 1, 3, a],
          [14, 2, 1, 1, "#f7d154"],
        ];
      case "sprout":
        return [
          [9, 1, 1, 2, "#5fa35a"],
          [7, 0, 2, 1, "#7cc46f"],
          [10, 0, 2, 1, "#7cc46f"],
        ];
      default:
        return [];
    }
  })();
  const draw = (px: Px[], prefix: string) =>
    px.map(([x, y, w, h, fill], i) => <rect key={prefix + i} x={x} y={y} width={w} height={h} fill={fill} />);
  const portrait = {
    className: "pet state-" + shown + (art ? " sprite" : "") + (scene ? " scene" : "") + (!animated ? " still" : ""),
    "data-state": shown,
    "data-frame": frame,
    "data-eyes": art ? undefined : eyeState,
    style: art
      ? size
        ? { width: size, height: size * (208 / 192) }
        : undefined
      : { width: box[2] * unit, height: box[3] * unit },
  };
  // A portrait (inside another control, or just for show) is a picture, not a button.
  const Tag = interactive ? "button" : "span";
  return (
    <Tag
      {...portrait}
      {...(interactive
        ? {
            type: "button" as const,
            "aria-label": "Play with " + (art?.name || design?.name || kind),
            onPointerDown,
            onKeyDown,
            onMouseEnter: () => !burst && base === "idle" && setBurst("waving"),
            onClick: tap,
          }
        : { "aria-hidden": true })}
    >
      {art ? (
        <span
          className="sprite-sheet"
          style={{
            backgroundImage: "url(" + art.url + ")",
            backgroundSize: `800% ${total * 100}%`,
            backgroundPosition: `${(frame / 7) * 100}% ${(row / (total - 1)) * 100}%`,
          }}
        />
      ) : (
        <svg viewBox={box.join(" ")} shapeRendering="crispEdges" aria-hidden="true">
          {scene?.back && draw(scene.back(frame, body), "b")}
          {rows.flatMap((r, y) =>
            [...r].map((c, x) =>
              colors[c] ? <rect key={x + "," + y} x={x} y={y} width="1" height="1" fill={colors[c]} /> : null,
            ),
          )}
          {draw(markings, "m")}
          {draw(ear(true), "l")}
          {draw(ear(false), "r")}
          {draw(tail, "t")}
          {draw(paws, "p")}
          {draw(eyes, "e")}
          {draw(accessory, "a")}
          {scene && draw(scene.front(frame, body), "f")}
        </svg>
      )}
    </Tag>
  );
}

const statusText: Partial<Record<PetState, string>> = {
  running: "Working…",
  coding: "Writing code…",
  cooking: "Cooking up a reply…",
  waiting: "Needs your input",
  failed: "Something went wrong",
  review: "Done — take a look",
  reading: "Done — take a look",
};
const known = new Set(Object.keys(petRows));
export const defaultDesktopPetSize = 92;
export function PetWindow({ kind }: { kind: string }) {
  const [visibleKind, setKind] = useState(kind),
    [size, setSize] = useState(defaultDesktopPetSize),
    [custom, setCustom] = useState<{ id: string; name: string }[]>([]),
    [choosing, setChoosing] = useState(false),
    [status, setStatus] = useState("Ready"),
    [moving, setMoving] = useState<PetState | null>(null),
    [chat, setChat] = useState(false),
    [prompt, setPrompt] = useState(""),
    [error, setError] = useState("");
  const changePet = useRef<HTMLButtonElement>(null);
  const selectedPet = useRef<HTMLButtonElement>(null);
  const closePicker = () => {
    setChoosing(false);
    requestAnimationFrame(() => changePet.current?.focus());
  };
  useEffect(() => {
    document.documentElement.classList.add("companion");
    const off = [
      listen<string>("pet-status", (e) => setStatus(e.payload)),
      listen<string>("pet-kind", (e) => setKind(e.payload)),
      listen<number>("pet-size", (e) => setSize(e.payload)),
      listen<{ id: string; name: string }[]>("pet-catalog", (e) => setCustom(e.payload)),
    ];
    Promise.all(off).then(() => emit("pet-ready", true));
    return () => {
      off.forEach((p) => p.then((f) => f()));
    };
  }, []);
  useEffect(() => {
    if (choosing) selectedPet.current?.focus();
  }, [choosing]);
  // Face the direction the companion is being dragged, like the Codex pet.
  useEffect(() => {
    let last: number | undefined,
      settle = 0;
    const w = getCurrentWindow();
    const un = w.onMoved(({ payload }) => {
      if (last !== undefined && payload.x !== last) setMoving(payload.x > last ? "running-right" : "running-left");
      last = payload.x;
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        setMoving(null);
        void native("pet_remember_position").catch(() => {});
      }, 260);
    });
    return () => {
      clearTimeout(settle);
      un.then((f) => f());
    };
  }, []);
  const state = moving ?? (known.has(status) ? (status as PetState) : stateFor(status));
  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const x = e.clientX,
      y = e.clientY;
    const move = (m: PointerEvent) => {
      if (Math.hypot(m.clientX - x, m.clientY - y) < 4) return;
      cleanup();
      getCurrentWindow()
        .startDragging()
        .catch(() => {});
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", cleanup);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", cleanup);
  };
  const choose = (id: string) => {
    setError("");
    if (id === visibleKind) return closePicker();
    native("pet_choose", { kind: id }).then(closePicker, (cause) => setError(String(cause)));
  };
  if (choosing) {
    return (
      <section
        className="pet-window-picker"
        aria-label="Choose desktop pet"
        onKeyDown={(event) => {
          if (event.key === "Escape") closePicker();
        }}
      >
        <header>
          <strong>Desktop pet</strong>
          <button aria-label="Close pet picker" onClick={closePicker}>
            <X />
          </button>
        </header>
        <div className="pet-window-options">
          {[...builtInPets.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })), ...custom].map(
            ({ id, name }) => (
              <button
                key={id}
                ref={id === visibleKind ? selectedPet : undefined}
                aria-pressed={id === visibleKind}
                onClick={() => choose(id)}
              >
                <Pet kind={id} size={25} animated={false} interactive={false} />
                <span>{name}</span>
                {id === visibleKind && <Check />}
              </button>
            ),
          )}
        </div>
        {error && <small role="alert">{error}</small>}
        <button
          className="pet-window-settings"
          onClick={() => native("pet_open_settings").then(closePicker, (cause) => setError(String(cause)))}
        >
          <Settings2 /> Pet settings
        </button>
      </section>
    );
  }
  return (
    <div className={"pet-window" + (chat ? " chatting" : "")}>
      {statusText[state] && (
        <div className="pet-bubble" role="status">
          {statusText[state]}
        </div>
      )}
      <div className="pet-stage">
        <Pet
          kind={visibleKind}
          state={state}
          size={size}
          onPointerDown={startDrag}
          onKeyDown={(event) => {
            if (
              !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey
            )
              return;
            event.preventDefault();
            void native("pet_move", { direction: event.key.slice(5).toLowerCase() }).catch((cause) =>
              setError(String(cause)),
            );
          }}
        />
        <div className="pet-actions">
          <button aria-label="Quick chat" title="Quick chat" onClick={() => setChat((v) => !v)}>
            <ArrowUp size={11} />
          </button>
          <button
            ref={changePet}
            aria-label="Choose desktop pet"
            title="Choose desktop pet"
            onClick={() => {
              setError("");
              setChoosing(true);
            }}
          >
            <PawPrint size={11} />
          </button>
          <button
            aria-label="Close companion"
            title="Close companion"
            onClick={() => native("pet_hide").catch((cause) => setError(String(cause)))}
          >
            <X size={11} />
          </button>
        </div>
      </div>
      {chat && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!prompt.trim()) return;
            try {
              await native("pet_request", { prompt: prompt.trim() });
              setPrompt("");
              setError("");
              setChat(false);
            } catch (e) {
              setError(String(e));
            }
          }}
        >
          <input
            autoFocus
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setChat(false)}
            aria-label="Quick chat message"
            placeholder="Ask Ditto…"
          />
          <button aria-label="Send quick chat" disabled={!prompt.trim()}>
            <ArrowUp />
          </button>
        </form>
      )}
      {error && <small>{error}</small>}
    </div>
  );
}
export const floatPet = (kind: string) => native<void>("float_pet", { kind });
