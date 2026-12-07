/** Text → phoneme tokens in the web view (espeak through kokoro-js), then
 * tokens → audio natively in Rust (`tts_speak`). Nothing here touches the network. */
import { PreTrainedTokenizer } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import tokenizerJson from "./tokenizer.json";
import { native } from "../bridge";

// The bundled voices (about 0.5 MB each): Kokoro's American and British voices graded C or better.
const bundled = import.meta.glob(
  "../../node_modules/kokoro-js/voices/{af_heart,af_bella,af_nicole,af_aoede,af_kore,af_sarah,am_fenrir,am_michael,am_puck,bf_emma,bf_isabella,bm_george,bm_fable}.bin",
  { query: "?url", import: "default", eager: true },
) as Record<string, string>;
const voiceFiles: Record<string, string> = Object.fromEntries(
  Object.entries(bundled).map(([path, url]) => [path.split("/").pop()!.replace(".bin", ""), url]),
);
const styles = new Map<string, Promise<Float32Array>>();
const style = (voice: string) => {
  if (!styles.has(voice))
    styles.set(
      voice,
      fetch(voiceFiles[voice] ?? voiceFiles.af_heart).then(async (r) => new Float32Array(await r.arrayBuffer())),
    );
  return styles.get(voice)!;
};

export type Speech = { audio: Float32Array; rate: number };

let engine: KokoroTTS | undefined;

export function createEngine() {
  if (engine) return engine;
  const tokenizer = new PreTrainedTokenizer(tokenizerJson, {
    model_max_length: 512,
    pad_token: "$",
    tokenizer_class: "PreTrainedTokenizer",
    unk_token: "$",
  });
  engine = new KokoroTTS(null as never, tokenizer);
  // The model runs in Rust: replace the step that would run it in the web view.
  engine.generate_from_ids = (async (
    ids: { data: ArrayLike<bigint | number> },
    opts: { voice?: string; speed?: number },
  ) => {
    const tokens = Array.from(ids.data, Number);
    const voice = opts.voice ?? "af_heart";
    const at = 256 * Math.min(Math.max(tokens.length - 2, 0), 509);
    const all = await style(voice);
    const bytes = await native<ArrayBuffer>("tts_speak", {
      tokens,
      style: Array.from(all.slice(at, at + 256)),
      speed: opts.speed ?? 1,
    });
    return { audio: new Float32Array(bytes), sampling_rate: 24000 };
  }) as never;
  return engine;
}

export async function synthesize(text: string, voice: string, speed: number): Promise<Speech> {
  const out = (await createEngine().generate(text, { voice: voice as "af_heart", speed })) as unknown as {
    audio: Float32Array;
    sampling_rate: number;
  };
  return { audio: out.audio, rate: out.sampling_rate };
}
