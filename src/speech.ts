/** Read aloud. With the natural voice model downloaded (Settings → General),
 * replies are spoken by Kokoro, a neural voice that runs on this Mac. Until then,
 * or if it fails, the Mac's own voices read them through speech synthesis. */
import { desktop, native } from "./bridge";

export type VoiceKind = "female" | "male";

const female =
  /^(Ava|Zoe|Allison|Samantha|Susan|Serena|Karen|Moira|Tessa|Kate|Victoria|Joelle|Nicky|Noelle|Isha|Fiona|Kathy|Veena|Siri Female)\b/i;
const male = /^(Evan|Nathan|Tom|Alex|Daniel|Aaron|Arthur|Oliver|Lee|Rishi|Gordon|Jamie|Malcolm|Siri Male)\b/i;
/** Novelty and robotic voices never read replies. */
const novelty =
  /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley|Junior|Ralph)\b/i;

const quality = (v: SpeechSynthesisVoice) =>
  /premium/i.test(v.voiceURI + v.name) ? 2 : /enhanced/i.test(v.voiceURI + v.name) ? 1 : 0;

export function voices(): SpeechSynthesisVoice[] {
  return typeof speechSynthesis === "undefined" ? [] : speechSynthesis.getVoices();
}

export function localVoices(): SpeechSynthesisVoice[] {
  const best = new Map<string, SpeechSynthesisVoice>();
  for (const voice of voices()) {
    if (!voice.localService || novelty.test(voice.name)) continue;
    const label = voice.name + " · " + voice.lang;
    const previous = best.get(label);
    if (!previous || quality(voice) > quality(previous)) best.set(label, voice);
  }
  return [...best.values()];
}

/** The best installed voice of a kind, preferring the user's language and Premium quality. */
export function pickVoice(kind: VoiceKind, list = voices()): SpeechSynthesisVoice | undefined {
  const lang = (navigator.language || "en-US").toLowerCase();
  const base = lang.split("-")[0];
  const pattern = kind === "female" ? female : male;
  const score = (v: SpeechSynthesisVoice) => {
    const l = v.lang.toLowerCase().replace("_", "-");
    return quality(v) * 10 + (l === lang ? 3 : l.startsWith(base) ? 2 : 0);
  };
  return list
    .filter((v) => pattern.test(v.name) && !novelty.test(v.name) && v.lang.toLowerCase().startsWith(base))
    .sort((a, b) => score(b) - score(a))[0];
}

export const voiceQuality = (v?: SpeechSynthesisVoice) =>
  !v ? "" : quality(v) === 2 ? "Premium" : quality(v) === 1 ? "Enhanced" : "Standard";

/** Markdown to plain speech: no code, links read as their text, no symbols. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|~~|\*|_)(\S[\s\S]*?\S|\S)\1/g, "$2")
    .replace(/\|/g, ", ")
    .replace(/https?:\/\/\S+/g, "link")
    .replace(/[ \t]+/g, " ")
    .replace(/([^.!?:;\s])[ \t]*\n{2,}/g, "$1.\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Sentences of at most ~220 characters, so speech starts at once and long replies don't stall. */
export function sentences(text: string): string[] {
  const parts = text.match(/[^.!?\n]+[.!?]*["')\]]*\s*|\n/g) ?? [text];
  const out: string[] = [];
  for (const p of parts.map((x) => x.trim()).filter((x) => x && x !== ".")) {
    if (p.length <= 220) out.push(p);
    else for (let i = 0; i < p.length; i += 200) out.push(p.slice(i, i + 200));
  }
  return out;
}

/** The natural voices: Heart (female) and Michael (male). */
/** Every natural voice Ditto bundles, best first within each accent. */
export const naturalVoiceList: { id: string; name: string; kind: VoiceKind; accent: "American" | "British" }[] = [
  { id: "af_heart", name: "Heart", kind: "female", accent: "American" },
  { id: "af_bella", name: "Bella", kind: "female", accent: "American" },
  { id: "af_nicole", name: "Nicole", kind: "female", accent: "American" },
  { id: "af_aoede", name: "Aoede", kind: "female", accent: "American" },
  { id: "af_kore", name: "Kore", kind: "female", accent: "American" },
  { id: "af_sarah", name: "Sarah", kind: "female", accent: "American" },
  { id: "am_michael", name: "Michael", kind: "male", accent: "American" },
  { id: "am_fenrir", name: "Fenrir", kind: "male", accent: "American" },
  { id: "am_puck", name: "Puck", kind: "male", accent: "American" },
  { id: "bf_emma", name: "Emma", kind: "female", accent: "British" },
  { id: "bf_isabella", name: "Isabella", kind: "female", accent: "British" },
  { id: "bm_george", name: "George", kind: "male", accent: "British" },
  { id: "bm_fable", name: "Fable", kind: "male", accent: "British" },
];
export const naturalVoices: Record<VoiceKind, { id: string; name: string }> = {
  female: { id: "af_heart", name: "Heart" },
  male: { id: "am_michael", name: "Michael" },
};

let engine: Promise<typeof import("./kokoro/engine") | null> | undefined;

/** Loads the natural voice engine; resolves false when the model isn't downloaded. */
export function loadNaturalVoice(): Promise<boolean> {
  if (!desktop) return Promise.resolve(false);
  engine ??= (async () => {
    if (!(await native<boolean>("tts_model_ready").catch(() => false))) return null;
    return import("./kokoro/engine");
  })().catch(() => null);
  return engine.then((e) => {
    if (!e) engine = undefined;
    modelReady = !!e;
    return !!e;
  });
}

/** Whether the model is downloaded, known ahead of time: WebKit only lets speech
 * start inside the click that asked for it, so speak() must choose at once. */
let modelReady: boolean | undefined;
export function setNaturalVoiceReady(ready: boolean) {
  modelReady = ready;
  if (!ready) engine = undefined;
}
if (desktop)
  void native<boolean>("tts_model_ready")
    .then((ready) => (modelReady ??= ready))
    .catch(() => (modelReady ??= false));

/** Forgets the engine, after the model is deleted. */
export function unloadNaturalVoice() {
  setNaturalVoiceReady(false);
}

async function synthesize(text: string, voice: string, speed: number): Promise<Reply> {
  try {
    const e = await engine;
    if (!e) throw new Error("not loaded");
    const r = await e.synthesize(text, voice, speed);
    return { type: "audio", ...r };
  } catch (err) {
    return { type: "error", message: String(err) };
  }
}

type Reply = { type: "audio"; audio: Float32Array; rate: number } | { type: "error"; message: string };

/** Sentences joined into chunks: a short first one so speech starts fast, then
 * longer ones so the voice keeps a natural flow. */
export function chunksForVoice(text: string): string[] {
  const out: string[] = [];
  for (const s of sentences(text)) {
    const last = out.at(-1);
    const limit = out.length < 2 ? 120 : 300;
    if (last && last.length + s.length < limit && !/\n$/.test(last)) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

/** Plays text in the natural voice; generation runs a chunk ahead of playback. */
let audio: AudioContext | undefined;
/** One audio context for the app, unlocked by the first click or key press so
 * replies read automatically (with no click of their own) can still play. */
function audioContext() {
  if (!audio) {
    audio = new AudioContext();
    const unlock = () => void audio?.resume();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
  }
  void audio.resume();
  return audio;
}
if (typeof window !== "undefined" && desktop) {
  const early = () => audioContext();
  window.addEventListener("pointerdown", early, { capture: true, once: true });
}

function speakNatural(
  markdown: string,
  opts: { kind: VoiceKind; natural?: string; rate?: number; onEnd?: () => void; onFail: () => void },
): { stop: () => void } {
  const chunks = chunksForVoice(speakable(markdown));
  const ctx = audioContext();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  let stopped = false;
  let at = 0;
  let playing = 0;
  let queued = false;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    out.disconnect();
    opts.onEnd?.();
  };
  const voice = naturalVoiceList.some((v) => v.id === opts.natural) ? opts.natural! : naturalVoices[opts.kind].id;
  const jobs = chunks.map(() => null as Promise<Reply> | null);
  const job = (i: number) => (jobs[i] ??= synthesize(chunks[i], voice, opts.rate ?? 1));
  (async () => {
    for (let i = 0; i < chunks.length && !stopped; i++) {
      const r = await job(i);
      if (i + 1 < chunks.length) void job(i + 1);
      if (stopped) return;
      if (r.type !== "audio" || !r.audio.length) {
        if (i === 0 && r.type !== "audio") {
          stopped = true;
          out.disconnect();
          return opts.onFail();
        }
        continue;
      }
      const buffer = ctx.createBuffer(1, r.audio.length, r.rate);
      buffer.copyToChannel(r.audio as Float32Array<ArrayBuffer>, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      at = Math.max(at, ctx.currentTime + 0.03);
      source.start(at);
      at += buffer.duration;
      playing++;
      source.onended = () => {
        playing--;
        if (!playing && queued) finish();
      };
    }
    queued = true;
    if (!playing) finish();
  })();
  return { stop: finish };
}

/** Speaks text in the chosen voice; onEnd runs when it finishes or is stopped. */
export function speak(
  markdown: string,
  opts: {
    kind: VoiceKind;
    natural?: string;
    system?: string;
    naturalOnly?: boolean;
    rate?: number;
    onEnd?: () => void;
    onFail?: () => void;
  },
): { stop: () => void } {
  let current: { stop: () => void } | null = null;
  let stopped = false;
  let settled = false;
  const complete = () => {
    if (settled) return;
    settled = true;
    opts.onEnd?.();
  };
  const system = () => {
    if (stopped || settled) return;
    if (!opts.naturalOnly && typeof speechSynthesis !== "undefined")
      current = speakSystem(markdown, { ...opts, onEnd: complete });
    else {
      opts.onFail?.();
      complete();
    }
  };
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  if ((!modelReady && !opts.naturalOnly) || opts.system !== undefined) {
    // Mac voice, started right away while the click still allows sound.
    system();
  } else {
    // Unlock audio now, inside the click; the engine may need a moment to load.
    audioContext();
    if (typeof speechSynthesis !== "undefined") {
      const unlock = new SpeechSynthesisUtterance(" ");
      unlock.volume = 0;
      speechSynthesis.speak(unlock);
    }
    void loadNaturalVoice()
      .then((ok) => {
        if (stopped) return;
        if (ok) current = speakNatural(markdown, { ...opts, onEnd: complete, onFail: system });
        else system();
      })
      .catch(system);
  }
  return {
    stop: () => {
      if (stopped || settled) return;
      stopped = true;
      if (current) current.stop();
      complete();
    },
  };
}

function speakSystem(
  markdown: string,
  opts: { kind: VoiceKind; system?: string; rate?: number; onEnd?: () => void; onFail?: () => void },
): { stop: () => void } {
  const synth = speechSynthesis;
  synth.cancel();
  const voice = voices().find((v) => v.localService && v.voiceURI === opts.system) ?? pickVoice(opts.kind);
  const chunks = sentences(speakable(markdown));
  let stopped = false;
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = opts.rate ?? 1;
    if (i === chunks.length - 1)
      u.onend = () => {
        if (stopped) return;
        stopped = true;
        opts.onEnd?.();
      };
    u.onerror = () => {
      if (!stopped) {
        stopped = true;
        synth.cancel();
        opts.onFail?.();
        opts.onEnd?.();
      }
    };
    synth.speak(u);
  });
  if (!chunks.length) {
    stopped = true;
    opts.onEnd?.();
  }
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      synth.cancel();
      opts.onEnd?.();
    },
  };
}
