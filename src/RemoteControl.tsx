import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Check, Copy, RefreshCw, Smartphone } from "lucide-react";
import { desktop, native, type Approval } from "./bridge";
import type { Message, Thread } from "./model";
import { Modal } from "./UI";

export type Pairing = { url: string; host: string; port: number; qr: string };
type Action =
  | { kind: "send"; thread: string; text: string }
  | { kind: "decide"; thread: string; request: string; allow: boolean }
  | { kind: "stop"; thread: string };

/** What the phone sees of one message. */
const shown = (m: Message) => ({
  id: m.id,
  role: m.role,
  text: m.content.length > 20_000 ? m.content.slice(0, 20_000) + "…" : m.content,
  steps: m.activity?.slice(-6),
});

/**
 * Remote Control, like Claude's: while any session is shared, Ditto serves a
 * small web app on your Wi-Fi and keeps it up to date; what you do on the
 * phone comes back here as a message, an approval or Stop.
 */
export function useRemoteControl(opts: {
  threads: Thread[];
  all: boolean;
  running: Record<string, string | undefined>;
  permissions: Record<string, Approval[]>;
  act: (a: Action) => void;
  notify: (s: string) => void;
}) {
  const { threads, all, running, permissions } = opts;
  const shared = useMemo(
    () =>
      threads
        .filter((t) => !t.archived && !t.incognito && (t.remote || all))
        .sort((a, b) => b.at - a.at)
        .slice(0, 30),
    [threads, all],
  );
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [phones, setPhones] = useState(0);
  const on = shared.length > 0;
  const act = useRef(opts.act);
  act.current = opts.act;
  const notify = useRef(opts.notify);
  notify.current = opts.notify;

  // Serve while something is shared; stop when nothing is.
  useEffect(() => {
    if (!desktop) return;
    if (on)
      native<Pairing>("remote_start", { fresh: false })
        .then(setPairing)
        .catch((e) => notify.current("Remote Control: " + String(e).replace(/^Error: /, "")));
    else {
      setPairing(null);
      setPhones(0);
      void native("remote_stop").catch(() => {});
    }
  }, [on]);

  // Publish the shared sessions, a moment after they change.
  const snapshot = useMemo(
    () =>
      JSON.stringify({
        app: "Ditto",
        sessions: shared.map((t) => ({
          id: t.id,
          title: t.title,
          mode: t.mode,
          busy: !!running[t.id],
          at: t.at,
          messages: t.messages
            .filter((m) => m.role !== "tool")
            .slice(-40)
            .map(shown),
          approvals: (permissions[t.id] ?? []).map((a) => ({
            id: a.id,
            name: a.name,
            title: "Allow " + a.name + "?",
            detail: JSON.stringify(a.input, null, 2)?.slice(0, 1500),
          })),
        })),
      }),
    [shared, running, permissions],
  );
  useEffect(() => {
    if (!desktop || !pairing) return;
    const t = window.setTimeout(() => void native("remote_publish", { snapshot }).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [snapshot, pairing]);

  useEffect(() => {
    if (!desktop) return;
    const offs = [
      listen<Action>("remote-action", (e) => {
        // Only sessions that are shared can be steered.
        if (shared.some((t) => t.id === e.payload.thread)) act.current(e.payload);
      }),
      listen<number>("remote-clients", (e) => setPhones(e.payload)),
    ];
    return () => offs.forEach((p) => void p.then((f) => f()));
  }, [shared]);

  const newLink = async () => {
    try {
      setPairing(await native<Pairing>("remote_start", { fresh: true }));
      setPhones(0);
    } catch (e) {
      notify.current(String(e));
    }
  };
  return { pairing, phones, shared, newLink };
}

/** Scan to pair: the code, the link, and who is following along. */
export function RemoteDialog({
  pairing,
  phones,
  thread,
  close,
  newLink,
  turnOff,
}: {
  pairing: Pairing | null;
  phones: number;
  thread?: Thread;
  close: () => void;
  newLink: () => void;
  turnOff?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Remote Control" close={close}>
      <div className="remote">
        <p className="remote-lede">
          {thread ? (
            <>
              Follow <strong>{thread.title}</strong> from your phone: read along, reply, approve tools and stop it.
            </>
          ) : (
            "Follow and steer your sessions from your phone."
          )}
        </p>
        {pairing ? (
          <>
            {/* Ditto draws the code itself, from the pairing link. */}
            <div
              className="remote-qr"
              role="img"
              aria-label="Pairing code"
              dangerouslySetInnerHTML={{ __html: pairing.qr }}
            />
            <p className="remote-how">
              Scan with your phone's camera. Your phone and this Mac need to be on the same Wi-Fi.
            </p>
            <div className="remote-link">
              <code>{pairing.url.replace(/#t=.*/, "")}</code>
              <button
                className="plain"
                onClick={() => {
                  void navigator.clipboard.writeText(pairing.url);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <p className={"remote-status" + (phones ? " on" : "")} role="status">
              <Smartphone size={14} />
              {phones
                ? phones === 1
                  ? "A phone is connected"
                  : phones + " phones are connected"
                : "Waiting for your phone…"}
            </p>
          </>
        ) : (
          <p className="remote-how">Starting…</p>
        )}
        <div className="actions end">
          <button className="plain remote-new" onClick={newLink} title="Phones with the old link are signed out">
            <RefreshCw size={13} /> New link
          </button>
          <span className="spacer" />
          {turnOff && <button onClick={turnOff}>Turn off for this session</button>}
          <button className="primary" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
