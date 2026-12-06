import { useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { native } from "./bridge";
import { getArt, type PetArt } from "./petArt";
import { X, ArrowUp } from "lucide-react";
const rows = [
  "    oo       oo    ",
  "    occo   occo    ",
  "    occco occco    ",
  "   occccccccccco   ",
  "  occccccccccccco  ",
  "  occpcccccpc cco  ",
  "  occdcccccdcccco  ",
  "   ocwwcp cwwcco   ",
  "    owwwwwwwwwo    ",
  "   occcwwwwwccco   ",
  "  occccwwwwwccccoo ",
  "  occccwwwwwcccccoc",
  "   occccwwwccccooc ",
  "    ooooccooooo    ",
];
export function Pet({
  kind = "miso",
  busy = false,
  size,
}: {
  kind?: string;
  busy?: boolean;
  size?: number;
}) {
  const [jump, setJump] = useState(false);
  const [art, setArt] = useState<PetArt>();
  useEffect(() => {
    let alive = true;
    setArt(undefined);
    if (kind.startsWith("custom-"))
      getArt(kind)
        .then((v) => alive && setArt(v))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [kind]);
  const colors: Record<string, string> = {
    o: "#453334",
    c: kind === "ember" ? "#d27a52" : kind === "moon" ? "#a7a0c4" : "#d9ac75",
    w: "#f8e3c0",
    d: "#292729",
    p: "#865550",
  };
  return (
    <button
      className={"pet " + (busy ? "busy " : "") + (jump ? "jump" : "")}
      style={size ? { width: size, height: size * 0.9 } : undefined}
      aria-label={"Play with " + (art?.name || kind)}
      onClick={() => {
        setJump(true);
        window.setTimeout(() => setJump(false), 550);
      }}
    >
      {art ? (
        <span
          className="sprite-sheet"
          style={{
            backgroundImage: "url(" + art.url + ")",
            backgroundPositionY: jump ? "62.5%" : busy ? "12.5%" : "0%",
          }}
        />
      ) : (
        <svg viewBox="0 0 20 15" shapeRendering="crispEdges" aria-hidden="true">
          {rows.flatMap((row, y) =>
            [...row].map((c, x) =>
              colors[c] ? (
                <rect
                  key={x + "," + y}
                  x={x}
                  y={y}
                  width="1"
                  height="1"
                  fill={colors[c]}
                />
              ) : null,
            ),
          )}
        </svg>
      )}
    </button>
  );
}
export function PetWindow({ kind }: { kind: string }) {
  const [visibleKind, setKind] = useState(kind),
    [status, setStatus] = useState("Ready"),
    [prompt, setPrompt] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    const off = [
      listen<string>("pet-status", (e) => setStatus(e.payload)),
      listen<string>("pet-kind", (e) => setKind(e.payload)),
    ];
    Promise.all(off).then(() => emit("pet-ready", true));
    return () => {
      off.forEach((p) => p.then((f) => f()));
    };
  }, []);
  return (
    <div className="pet-window" data-tauri-drag-region>
      <button
        className="pet-close"
        aria-label="Close companion"
        onClick={async () => {
          await emit("pet-hidden", true);
          await getCurrentWindow().close();
        }}
      >
        <X size={12} />
      </button>
      <Pet kind={visibleKind} busy={status === "Working"} />
      <span data-tauri-drag-region>{status}</span>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!prompt.trim()) return;
          try {
            await native("pet_request", { prompt: prompt.trim() });
            setPrompt("");
            setError("");
          } catch (e) {
            setError(String(e));
          }
        }}
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="Quick chat"
          placeholder="Quick chat"
        />
        <button aria-label="Send quick chat" disabled={!prompt.trim()}>
          <ArrowUp />
        </button>
      </form>
      {error && <small>{error}</small>}
    </div>
  );
}
export const floatPet = (kind: string) => native<void>("float_pet", { kind });
