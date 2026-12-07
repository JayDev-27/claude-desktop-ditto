/** Development only: `?selftest=<folder>` runs the parts of Ditto that mocks
 * can't cover inside the real macOS web view, then saves a JSON report to that
 * folder. It is never bundled into release builds. */
import { native } from "./bridge";
import { loadNaturalVoice } from "./speech";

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
  await step("systemVoices", async () => speechSynthesis.getVoices().length);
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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
