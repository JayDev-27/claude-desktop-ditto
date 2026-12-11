import builtInPetCatalog from "./petCatalog.json";

/**
 * Pets you create: a description (and optionally a reference picture) goes to
 * the chat model, which answers with a design: colours, ears, tail, markings
 * and an accessory. The design is drawn by the same pixel body as the
 * built-in pets, so a created pet blinks, walks, cooks, browses, reads and
 * codes like they do. Designs live in localStorage so the desktop companion
 * window (same origin) can draw them too.
 */
export const earKinds = ["pointy", "round", "floppy", "bunny", "none"] as const;
export const tailKinds = ["cat", "fluffy", "stub", "none"] as const;
export const markingKinds = ["none", "stripes", "spots", "patch", "mask"] as const;
export const accessoryKinds = [
  "none",
  "bow",
  "glasses",
  "scarf",
  "hat",
  "crown",
  "headphones",
  "flower",
  "sprout",
] as const;

export type PetDesign = {
  id: string;
  name: string;
  /** Fur, belly and muzzle, markings, inner ears and nose, eyes, outline. */
  body: string;
  belly: string;
  marking: string;
  accent: string;
  eye: string;
  outline: string;
  ears: (typeof earKinds)[number];
  tail: (typeof tailKinds)[number];
  markings: (typeof markingKinds)[number];
  accessory: (typeof accessoryKinds)[number];
  accessoryColor: string;
  /** What it was made from, so changes can build on it. */
  prompt?: string;
};

const baseDesign: Omit<PetDesign, "id" | "name"> = {
  body: "#d9ac75",
  belly: "#f8e3c0",
  marking: "#b4824f",
  accent: "#865550",
  eye: "#292729",
  outline: "#453334",
  ears: "pointy",
  tail: "cat",
  markings: "none",
  accessory: "none",
  accessoryColor: "#d6544f",
};

export const blankDesign = (): PetDesign => ({
  ...baseDesign,
  id: "made-" + Math.random().toString(36).slice(2, 10),
  name: "New pet",
});

const presets = new Map<string, PetDesign>([
  [
    "clover",
    {
      ...baseDesign,
      id: "clover",
      name: "Clover",
      body: "#e6d8c9",
      belly: "#fff0d9",
      marking: "#c0a999",
      accent: "#b66c77",
      outline: "#523d4b",
      ears: "bunny",
      tail: "stub",
      accessory: "flower",
      accessoryColor: "#ed9fa3",
    },
  ],
  [
    "kumo",
    {
      ...baseDesign,
      id: "kumo",
      name: "Kumo",
      body: "#7797b6",
      belly: "#deebf2",
      marking: "#506b91",
      accent: "#ba809d",
      outline: "#2d344e",
      tail: "fluffy",
      markings: "mask",
      accessory: "scarf",
      accessoryColor: "#eaa576",
    },
  ],
  [
    "fig",
    {
      ...baseDesign,
      id: "fig",
      name: "Fig",
      body: "#9e633f",
      belly: "#eac48e",
      marking: "#74453d",
      accent: "#cf8c79",
      outline: "#453030",
      ears: "round",
      tail: "stub",
      accessory: "glasses",
      accessoryColor: "#eec780",
    },
  ],
  [
    "dune",
    {
      ...baseDesign,
      id: "dune",
      name: "Dune",
      body: "#ddb77e",
      belly: "#f7e5bb",
      marking: "#805343",
      accent: "#ad6663",
      outline: "#483336",
      ears: "floppy",
      tail: "stub",
      markings: "patch",
      accessory: "bow",
      accessoryColor: "#7daa9c",
    },
  ],
  [
    "fern",
    {
      ...baseDesign,
      id: "fern",
      name: "Fern",
      body: "#94af74",
      belly: "#dae3a8",
      marking: "#63834e",
      eye: "#29372f",
      accent: "#c97872",
      outline: "#334334",
      ears: "none",
      tail: "none",
      markings: "spots",
      accessory: "sprout",
      accessoryColor: "#6d905c",
    },
  ],
  [
    "orbit",
    {
      ...baseDesign,
      id: "orbit",
      name: "Orbit",
      body: "#877bb0",
      belly: "#ded8f5",
      marking: "#584f87",
      accent: "#8fd2c7",
      outline: "#39304f",
      ears: "round",
      tail: "none",
      markings: "mask",
      accessory: "headphones",
      accessoryColor: "#78c8bd",
    },
  ],
]);
export const builtInPets = builtInPetCatalog;
export const getPetPreset = (id: string) => presets.get(id);

const hex = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : fallback;
const pick = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] =>
  typeof v === "string" && (list as readonly string[]).includes(v.toLowerCase())
    ? (v.toLowerCase() as T[number])
    : fallback;

/** Keep only what the renderer understands; anything odd falls back to `base`. */
export function cleanDesign(raw: Record<string, unknown>, base: PetDesign): PetDesign {
  const name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim().slice(0, 24) : "";
  return {
    ...base,
    name: name || base.name,
    body: hex(raw.body, base.body),
    belly: hex(raw.belly, base.belly),
    marking: hex(raw.marking, base.marking),
    accent: hex(raw.accent, base.accent),
    eye: hex(raw.eye, base.eye),
    outline: hex(raw.outline, base.outline),
    ears: pick(earKinds, raw.ears, base.ears),
    tail: pick(tailKinds, raw.tail, base.tail),
    markings: pick(markingKinds, raw.markings, base.markings),
    accessory: pick(accessoryKinds, raw.accessory, base.accessory),
    accessoryColor: hex(raw.accessoryColor, base.accessoryColor),
  };
}

/** The first JSON object in a model reply (models like to wrap it in prose or fences). */
export function parseDesign(text: string, base: PetDesign): PetDesign {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start)
    throw new Error("The model's reply wasn't a pet design. Try again, or describe it differently.");
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("The model's reply wasn't a pet design. Try again, or describe it differently.");
  }
  if (!raw || typeof raw !== "object") throw new Error("The model's reply wasn't a pet design.");
  return cleanDesign(raw as Record<string, unknown>, base);
}

export const designSystem = `You design tiny pixel-art pets for a desktop app. The pet is a small, round, chibi animal seen from the front (about 20 by 15 pixels), with two eyes, a nose, paws and a tail. Pick values that make it look like what the user describes. If they give a reference picture or its colours, match its colours and character.

Reply with only one JSON object, no other text:
{
  "name": "a short cute name, 1 or 2 words",
  "body": "#rrggbb main fur or skin colour",
  "belly": "#rrggbb lighter belly and muzzle colour",
  "marking": "#rrggbb colour for stripes, spots, patch or mask",
  "accent": "#rrggbb inner ears and nose",
  "eye": "#rrggbb eye colour, usually very dark",
  "outline": "#rrggbb outline, a dark shade that suits the body",
  "ears": one of ${earKinds.map((v) => `"${v}"`).join(", ")},
  "tail": one of ${tailKinds.map((v) => `"${v}"`).join(", ")},
  "markings": one of ${markingKinds.map((v) => `"${v}"`).join(", ")},
  "accessory": one of ${accessoryKinds.map((v) => `"${v}"`).join(", ")},
  "accessoryColor": "#rrggbb"
}
Floppy ears suit dogs, bunny ears suit rabbits, round ears suit bears, mice and pandas, pointy ears suit cats and foxes.`;

/** The user turn: what they asked for, what to change, and the reference picture's colours. */
export function designRequest(opts: { describe: string; change?: string; current?: PetDesign; palette?: string[] }) {
  return [
    opts.current
      ? "Here is the current design:\n" + JSON.stringify({ ...opts.current, id: undefined, prompt: undefined })
      : "",
    opts.describe.trim() ? "The pet: " + opts.describe.trim() : "",
    opts.change?.trim() ? "Change this: " + opts.change.trim() + "\nKeep everything else the same." : "",
    opts.palette?.length ? "Main colours of the reference picture, most common first: " + opts.palette.join(", ") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The picture's most common colours, ignoring near-transparent and near-white background pixels. */
export async function paletteOf(dataUrl: string, count = 5): Promise<string[]> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128 || (r > 240 && g > 240 && b > 240)) continue;
    const key = [r >> 5, g >> 5, b >> 5].join();
    const v = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    v.n++;
    v.r += r;
    v.g += g;
    v.b += b;
    buckets.set(key, v);
  }
  const to = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return [...buckets.values()]
    .sort((x, y) => y.n - x.n)
    .slice(0, count)
    .map((v) => "#" + to(v.r / v.n) + to(v.g / v.n) + to(v.b / v.n));
}

const KEY = "ditto.petDesigns";
const read = (): Record<string, PetDesign> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};
export const getDesign = (id: string): PetDesign | undefined => read()[id];
export function saveDesign(d: PetDesign) {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), [d.id]: d }));
  window.dispatchEvent(new Event("pet-designs"));
}
export function deleteDesign(id: string) {
  const all = read();
  delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
  window.dispatchEvent(new Event("pet-designs"));
}
