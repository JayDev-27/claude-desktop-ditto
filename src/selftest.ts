/** Development only: `?selftest=<folder>` runs the parts of Ditto that mocks
 * can't cover inside the real macOS web view, then saves a JSON report to that
 * folder. It is never bundled into release builds. */
import { native } from "./bridge";
import { loadNaturalVoice, setNaturalVoiceReady, speak } from "./speech";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function selftest(folder: string) {
  const report: Record<string, unknown> = { at: new Date().toISOString(), userAgent: navigator.userAgent };
  const step = async (name: string, run: () => Promise<unknown>) => {
    const t = performance.now();
    try {
      report[name] = { ok: true, value: await run(), ms: Math.round(performance.now() - t) };
    } catch (e) {
      report[name] = { ok: false, error: String(e), ms: Math.round(performance.now() - t) };
    }
  };
  await step("naturalVoiceLoads", () => loadNaturalVoice());
  await step("naturalVoiceSpeaks", async () => {
    const { synthesize } = await import("./kokoro/engine");
    const short = await synthesize("Hello there.", "af_heart", 1);
    const long = await synthesize(
      "Here is a quick summary of what changed in the build today, and why it matters for you.",
      "am_michael",
      1,
    );
    const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return {
      shortSeconds: short.audio.length / short.rate,
      longSeconds: long.audio.length / long.rate,
      peak: peak(long.audio),
    };
  });
  await step("audioContext", async () => {
    const ctx = new AudioContext();
    const state = ctx.state;
    await ctx.close();
    return state;
  });
  await step("systemVoices", async () => {
    await wait(500);
    return speechSynthesis.getVoices().length;
  });
  // Does sound actually play? Resume an audio context with no click and play a
  // natural-voice clip; the clock only moves while audio is being output.
  await step("naturalVoicePlays", async () => {
    const { synthesize } = await import("./kokoro/engine");
    const clip = await synthesize("Testing.", "af_heart", 1);
    const ctx = new AudioContext();
    await Promise.race([ctx.resume(), wait(1500)]);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(ctx.destination);
    const buffer = ctx.createBuffer(1, clip.audio.length, clip.rate);
    buffer.copyToChannel(clip.audio as Float32Array<ArrayBuffer>, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    const ended = new Promise((r) => (source.onended = r));
    const start = ctx.currentTime;
    source.start();
    await Promise.race([ended, wait(4000)]);
    const result = {
      state: ctx.state,
      advanced: +(ctx.currentTime - start).toFixed(2),
      clip: +buffer.duration.toFixed(2),
    };
    await ctx.close();
    return result;
  });
  // The Mac-voice fallback: does an utterance start and finish with no click?
  await step(
    "systemVoiceSpeaks",
    () =>
      new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance("Test.");
        u.volume = 0.01;
        const seen: string[] = [];
        u.onstart = () => seen.push("start");
        u.onend = () => resolve([...seen, "end"]);
        u.onerror = (e) => resolve([...seen, "error:" + e.error]);
        speechSynthesis.speak(u);
        setTimeout(() => resolve([...seen, "timeout"]), 5000);
      }),
  );
  // Ditto's own read-aloud function, both ways. Speech that is dropped ends at once.
  const readAloud = (natural: boolean) => () =>
    new Promise((resolve) => {
      setNaturalVoiceReady(natural);
      const t = performance.now();
      speak("Hello there. This is the second sentence of the test.", {
        kind: natural ? "male" : "female",
        onEnd: () => resolve({ endedAfterMs: Math.round(performance.now() - t) }),
      });
      setTimeout(() => resolve("timeout"), 15000);
    });
  await step("readAloudSystem", readAloud(false));
  await step("readAloudNatural", readAloud(true));
  await step("livePreview", async () => {
    const html =
      "<!doctype html><title>Probe</title><script>" +
      "let net='blocked';fetch('https://example.com').then(()=>net='open').catch(()=>{}).finally(()=>" +
      "parent.postMessage({title:document.title,tauri:typeof window.__TAURI_INTERNALS__,ipc:typeof window.ipc,net},'*'))" +
      "</script>";
    const id = await native<string>("preview_html", { html });
    const frame = document.createElement("iframe");
    frame.sandbox.add("allow-scripts");
    frame.style.cssText = "position:fixed;width:10px;height:10px;opacity:0";
    const answer = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("the preview never ran its script")), 8000);
      addEventListener("message", (e) => {
        if (e.source !== frame.contentWindow) return;
        clearTimeout(timer);
        resolve(e.data);
      });
    });
    frame.src = `ditto-preview://localhost/${id}`;
    document.body.append(frame);
    try {
      return await answer;
    } finally {
      frame.remove();
    }
  });
  await native("save_download", {
    name: "ditto-selftest.json",
    content: JSON.stringify(report, null, 2),
    folder,
  });
  if (new URLSearchParams(location.search).get("tour")) await tour(folder);
}

/** Clicks the first visible button whose label or text matches. */
function press(name: string | RegExp, scope: ParentNode = document) {
  const match = (v: string | null | undefined) =>
    !!v && (typeof name === "string" ? v.trim() === name : name.test(v.trim()));
  const el = [...scope.querySelectorAll<HTMLElement>("button")].find(
    (b) => b.offsetParent !== null && (match(b.getAttribute("aria-label")) || match(b.textContent)),
  );
  if (!el) throw new Error(`No button named ${name}`);
  el.click();
}

/** Walks a few screens and saves a marker after each, so a script can capture
 * the window at every step (`npm run selftest -- --tour`). */
async function tour(folder: string) {
  const steps: [string, () => void][] = [
    ["wellbeing", () => (press("Open settings"), setTimeout(() => press("Wellbeing"), 300))],
    ["voices", () => press("General")],
    ["project", () => (press("Close dialog"), setTimeout(() => press("Projects"), 300))],
    ["project-page", () => document.querySelector<HTMLElement>(".project-card")?.click()],
    ["artifacts", () => press("Artifacts")],
    ["artifact-preview", () => document.querySelector<HTMLElement>(".card.artifact")?.click()],
  ];
  for (const [name, run] of steps) {
    try {
      run();
    } catch (e) {
      await native("save_download", { name: `step-${name}.error`, content: String(e), folder });
    }
    await wait(2500);
    await native("save_download", { name: `step-${name}`, content: "", folder });
    await wait(2500);
  }
  await native("save_download", { name: "tour-done", content: "", folder });
}
