import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowUp } from "lucide-react";
import { native } from "./bridge";

/**
 * Claude Desktop's Quick entry: ⌥Space from any app opens this floating
 * prompt. Enter starts a new chat in Ditto's window; Esc dismisses it.
 */
export function QuickEntry() {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    document.documentElement.classList.add("quick-window");
    input.current?.focus();
    const off = listen("quick-open", () => {
      setText("");
      setTimeout(() => input.current?.focus(), 20);
    });
    const blur = () =>
      void getCurrentWindow()
        .hide()
        .catch(() => {});
    window.addEventListener("blur", blur);
    return () => {
      void off.then((f) => f());
      window.removeEventListener("blur", blur);
    };
  }, []);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    void native("quick_entry_send", { text: t });
  };
  return (
    <form
      className="quick-entry"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="quick-drag" data-tauri-drag-region />
      <textarea
        ref={input}
        rows={2}
        value={text}
        aria-label="Quick entry"
        placeholder="How can I help you today?"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setText("");
            void getCurrentWindow().hide();
          }
        }}
      />
      <div className="quick-foot">
        <span className="muted">⌥Space to toggle · Enter to send · Esc to close</span>
        <button type="submit" className="send" aria-label="Send to Ditto" disabled={!text.trim()}>
          <ArrowUp />
        </button>
      </div>
    </form>
  );
}
