import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AudioLines, PenLine } from "lucide-react";
import type { DictationPartial } from "./bridge";

/** "Ditto, …" asks for a draft rather than typing the words as said. */
export const asksDitto = (text: string) => /^\s*(?:hey\s+)?ditto\b/i.test(text);

/** Quick write's listening pill, like Claude's: live words while you hold the
 * shortcut, then what Ditto is doing with them. It never takes focus. */
export function QuickWritePill() {
  const [state, setState] = useState<{ phase: "listening" | "typing" | "writing"; words: string }>({
    phase: "listening",
    words: "",
  });
  useEffect(() => {
    document.documentElement.classList.add("pill-window");
    const offs = [
      listen<{ phase: string; text?: string }>("quick-write", (e) => {
        const { phase, text = "" } = e.payload;
        if (phase === "listening") setState({ phase: "listening", words: "" });
        else if (phase === "text") setState({ phase: asksDitto(text) ? "writing" : "typing", words: text });
      }),
      listen<DictationPartial>("dictation-partial", (e) => {
        if (e.payload.owner === "quick-write") setState((s) => ({ ...s, words: e.payload.text }));
      }),
    ];
    return () => offs.forEach((off) => void off.then((f) => f()));
  }, []);
  const label =
    state.phase === "writing"
      ? "Writing…"
      : state.phase === "typing"
        ? "Typing…"
        : // The newest words, as they're said.
          (state.words.length > 40 ? "…" + state.words.slice(-40) : state.words) || "Listening…";
  return (
    <div className={"quick-write-pill " + state.phase} role="status" aria-live="polite">
      <span className="quick-write-mark">{state.phase === "writing" ? <PenLine /> : <AudioLines />}</span>
      <span className="quick-write-words">{label}</span>
    </div>
  );
}
