import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Square, X, Maximize2 } from "lucide-react";
import type { Thread } from "./model";
import { IconButton, Mark } from "./UI";
import { ApprovalCard, TodoList } from "./ClaudeCode";
import type { Approval } from "./bridge";

/**
 * The second session in Claude's split view: its own transcript, approvals
 * and composer, side by side with the main session.
 */
export function SplitPane({
  thread,
  busy,
  approvals,
  decide,
  send,
  stop,
  close,
  focus,
}: {
  thread: Thread;
  busy: boolean;
  approvals: Approval[];
  decide: (req: Approval, allow: boolean, input?: unknown, always?: boolean) => Promise<void>;
  send: (text: string) => void;
  stop: () => void;
  close: () => void;
  focus: () => void;
}) {
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [thread.messages]);
  const submit = () => {
    if (!draft.trim() || busy) return;
    send(draft.trim());
    setDraft("");
  };
  return (
    <section className="split-pane" aria-label={"Split view: " + thread.title}>
      <div className="split-head">
        <strong title={thread.title}>{thread.title}</strong>
        <span className="spacer" />
        <IconButton label="Open as main session" onClick={focus}>
          <Maximize2 />
        </IconButton>
        <IconButton label="Close split view" onClick={close}>
          <X />
        </IconButton>
      </div>
      <div className="split-messages">
        {thread.messages
          .filter((m) => m.role !== "tool")
          .map((m, i, all) => (
            <article key={m.id} className={"message " + m.role}>
              {m.role === "assistant" && (
                <div className="assistant-label">
                  <Mark size={18} />
                  {m.model && <span>{m.model}</span>}
                </div>
              )}
              <div className="message-text">
                {m.role === "user" ? (
                  m.content
                ) : (
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{ a: ({ children }) => <span>{children}</span>, img: ({ alt }) => <span>{alt}</span> }}
                  >
                    {m.content || (busy && i === all.length - 1 ? "…" : "")}
                  </Markdown>
                )}
              </div>
              {m.todos?.length ? <TodoList todos={m.todos} /> : null}
              {m.error && <div className="notice">{m.error}</div>}
              {i === all.length - 1 &&
                approvals.map((req) => (
                  <ApprovalCard
                    key={req.id}
                    req={req}
                    decide={(allow, input, always) => decide(req, allow, input, always)}
                  />
                ))}
            </article>
          ))}
        <div ref={end} />
      </div>
      <div className="split-composer composer">
        <textarea
          aria-label={"Message " + thread.title}
          rows={2}
          value={draft}
          placeholder="Reply…"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          className={"send " + (busy ? "stop" : "")}
          aria-label={busy ? "Stop " + thread.title : "Send to " + thread.title}
          disabled={!busy && !draft.trim()}
          onClick={busy ? stop : submit}
        >
          {busy ? <Square size={12} fill="currentColor" /> : <ArrowUp size={17} />}
        </button>
      </div>
    </section>
  );
}
