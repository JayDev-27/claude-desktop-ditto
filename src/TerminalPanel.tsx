import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Channel } from "@tauri-apps/api/core";
import { TerminalSquare, X } from "lucide-react";
import { native } from "./bridge";
import { leaf, uid } from "./model";
import { IconButton } from "./UI";
/** Claude's terminal colours: white text on near black, in SF Mono. */
export const claudeTerminalTheme = {
  background: "#0c0c0c",
  foreground: "#f2f2f2",
  cursor: "#f2f2f2",
  cursorAccent: "#0c0c0c",
  selectionBackground: "#ffffff33",
  black: "#1c1c1c",
  red: "#ff7b72",
  green: "#7ee787",
  yellow: "#e3b341",
  blue: "#79c0ff",
  magenta: "#d2a8ff",
  cyan: "#76e3ea",
  white: "#e6e6e6",
  brightBlack: "#8b8b8b",
  brightRed: "#ffa198",
  brightGreen: "#56d364",
  brightYellow: "#f0c75e",
  brightBlue: "#a5d6ff",
  brightMagenta: "#e2c5ff",
  brightCyan: "#b3f0ff",
  brightWhite: "#ffffff",
};
export default function TerminalPanel({
  root,
  close,
  docked = false,
  visible = true,
}: {
  root: string;
  close: () => void;
  /** In Claude Code's side panel: a tab of its own, no title row or resize bar. */
  docked?: boolean;
  /** A docked terminal keeps its shell while another tab is in front. */
  visible?: boolean;
}) {
  const view = useRef<HTMLDivElement>(null),
    [error, setError] = useState(""),
    // Drag the top edge up or down to resize, like Claude's terminal pane.
    [height, setHeight] = useState(() => Number(localStorage.getItem("ditto-terminal-height")) || 240);
  const clampHeight = (v: number) => Math.round(Math.min(window.innerHeight - 160, Math.max(110, v)));
  const saveHeight = (v: number) => localStorage.setItem("ditto-terminal-height", String(v));
  useEffect(() => {
    if (!view.current) return;
    const id = uid(),
      channel = new Channel<{ bytes?: number[]; exit?: number }>(),
      term = new Terminal({
        fontFamily: '"SF Mono", ui-monospace, Menlo, Consolas, monospace',
        fontSize: docked ? 13 : 12.5,
        lineHeight: 1.2,
        cursorBlink: false,
        cursorStyle: "block",
        theme: claudeTerminalTheme,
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
    const send = (data: string) => {
      queue = queue
        .then(() => native<void>("terminal_input", { id, data }))
        .catch((e) => {
          if (alive) setError(String(e));
        });
    };
    const input = term.onData((data) => {
      if (started) send(data);
    });
    // A command from a code block's Run button: typed into this shell and run.
    const w = window as unknown as { dittoRunQueue?: string[] };
    const pending: string[] = w.dittoRunQueue?.splice(0) ?? [];
    const run = (e: Event) => {
      const cmd = (e as CustomEvent<string>).detail;
      if (!cmd) return;
      if (started) send(cmd.replace(/\n+$/, "") + "\r");
      else pending.push(cmd);
    };
    window.addEventListener("ditto:terminal-run", run);
    native("start_terminal", { root, id, events: channel })
      .then(() => {
        started = true;
        if (alive) {
          resize();
          term.focus();
          for (const cmd of pending.splice(0)) send(cmd.replace(/\n+$/, "") + "\r");
        } else native("close_terminal", { id }).catch(() => {});
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
      window.removeEventListener("ditto:terminal-run", run);
      input.dispose();
      observer.disconnect();
      term.dispose();
      if (started) native("close_terminal", { id }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);
  if (docked)
    return (
      <section className="terminal-pane docked" hidden={!visible} aria-label="Terminal">
        {error && <small className="notice">{error}</small>}
        <div ref={view} className="terminal-output" />
      </section>
    );
  return (
    <section className="terminal-pane" style={{ height }}>
      <div
        className="row-divider"
        role="separator"
        aria-label="Resize terminal"
        aria-orientation="horizontal"
        aria-valuenow={height}
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          const startY = e.clientY,
            startH = height;
          let h = startH;
          document.body.classList.add("resizing-row");
          const move = (m: PointerEvent) => {
            h = clampHeight(startH + (startY - m.clientY));
            setHeight(h);
          };
          const up = () => {
            document.body.classList.remove("resizing-row");
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            saveHeight(h);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          const h = clampHeight(height + (e.key === "ArrowUp" ? 24 : -24));
          setHeight(h);
          saveHeight(h);
        }}
      />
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
