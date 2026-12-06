import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Channel } from "@tauri-apps/api/core";
import { TerminalSquare, X } from "lucide-react";
import { native } from "./bridge";
import { leaf, uid } from "./model";
import { IconButton } from "./UI";
export default function TerminalPanel({
  root,
  close,
}: {
  root: string;
  close: () => void;
}) {
  const view = useRef<HTMLDivElement>(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (!view.current) return;
    const id = uid(),
      channel = new Channel<{ bytes?: number[]; exit?: number }>(),
      term = new Terminal({
        fontFamily: "Menlo, monospace",
        fontSize: 12,
        cursorBlink: true,
        theme: { background: "#1c1b1a", foreground: "#e7e3df" },
      }),
      fit = new FitAddon();
    term.loadAddon(fit);
    term.open(view.current);
    fit.fit();
    let alive = true,
      started = false,
      queue = Promise.resolve();
    channel.onmessage = (v) => {
      if (!alive) return;
      if (v.bytes) term.write(Uint8Array.from(v.bytes));
      else term.writeln("\r\n[Shell exited]");
    };
    const resize = () => {
      if (!alive) return;
      fit.fit();
      if (started)
        native("terminal_resize", {
          id,
          cols: term.cols,
          rows: term.rows,
        }).catch(() => {});
    };
    const observer = new ResizeObserver(resize);
    observer.observe(view.current);
    const input = term.onData((data) => {
      if (started)
        queue = queue
          .then(() => native<void>("terminal_input", { id, data }))
          .catch((e) => {
            if (alive) setError(String(e));
          });
    });
    native("start_terminal", { root, id, events: channel })
      .then(() => {
        started = true;
        if (alive) {
          resize();
          term.focus();
        } else native("close_terminal", { id }).catch(() => {});
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
      input.dispose();
      observer.disconnect();
      term.dispose();
      if (started) native("close_terminal", { id }).catch(() => {});
    };
  }, [root]);
  return (
    <section className="terminal-pane">
      <div className="panel-title">
        <TerminalSquare size={15} />
        <b>Terminal</b>
        <small>{leaf(root)}</small>
        <span className="spacer" />
        <IconButton label="Close terminal" onClick={close}>
          <X />
        </IconButton>
      </div>
      {error && <small className="notice">{error}</small>}
      <div ref={view} className="terminal-output" />
    </section>
  );
}
