/** Read aloud: the Mac's own voices through the web view's speech synthesis.
 * Premium and Enhanced voices (System Settings → Accessibility → Spoken Content)
 * sound the most natural, so they are picked first. */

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

/** Speaks text; resolves when it finishes or is stopped. */
export function speak(
  markdown: string,
  opts: { kind: VoiceKind; rate?: number; onEnd?: () => void },
): { stop: () => void } {
  const synth = speechSynthesis;
  synth.cancel();
  const voice = pickVoice(opts.kind);
  const chunks = sentences(speakable(markdown));
  let stopped = false;
  chunks.forEach((chunk, i) => {
    const u = new SpeechSynthesisUtterance(chunk);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = opts.rate ?? 1;
    if (i === chunks.length - 1) u.onend = () => !stopped && opts.onEnd?.();
    u.onerror = () => {
      if (!stopped) {
        stopped = true;
        opts.onEnd?.();
      }
    };
    synth.speak(u);
  });
  if (!chunks.length) opts.onEnd?.();
  return {
    stop: () => {
      stopped = true;
      synth.cancel();
      opts.onEnd?.();
    },
  };
}
