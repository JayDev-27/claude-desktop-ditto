import { characters } from "./workshop-cats.js";

const clips = {
  quick: { file: "workshop-meow.mp3", volume: 0.45 },
  soft: { file: "workshop-meow-soft.mp3", volume: 0.76 },
  long: { file: "workshop-meow-long.mp3", volume: 0.88 },
};
const sounds = new Map();
let active;

export function playCatMeow(id) {
  const sound = characters[id]?.sound;
  const clip = clips[sound];
  if (!clip) return;

  if (!sounds.has(sound)) {
    const audio = new Audio(new URL("./media/" + clip.file, import.meta.url));
    audio.preload = "none";
    audio.volume = clip.volume;
    sounds.set(sound, audio);
  }

  active?.pause();
  active = sounds.get(sound);
  active.currentTime = 0;
  void active.play().catch(() => {});
}
