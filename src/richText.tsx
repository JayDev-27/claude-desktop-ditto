import { useEffect, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// ---- Secrets: API keys and tokens are masked in the transcript, like Claude
// Desktop. The eye button shows the real value. ----

const SECRET =
  /\b(?:sk-(?:ant-|proj-|or-v1-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{10,}|glpat-[A-Za-z0-9_-]{20}|hf_[A-Za-z0-9]{30,})\b/g;

export const hasSecret = (text: string) => {
  SECRET.lastIndex = 0;
  const found = SECRET.test(text);
  // A global regex remembers where it stopped; matchAll would start there.
  SECRET.lastIndex = 0;
  return found;
};
/** Keeps a short recognisable prefix and hides the rest. */
export const maskSecret = (s: string) => s.slice(0, s.startsWith("sk-") ? 3 : 4) + "•".repeat(12);
export const maskSecrets = (text: string) => text.replace(SECRET, maskSecret);

/** One masked secret with an eye button to reveal it. */
export function Secret({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="secret">
      <code>{shown ? value : maskSecret(value)}</code>
      <button
        type="button"
        aria-label={shown ? "Hide secret" : "Show secret"}
        title={shown ? "Hide" : "Show"}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? <EyeOff /> : <Eye />}
      </button>
    </span>
  );
}

type Node = { type: string; value?: string; tagName?: string; properties?: Record<string, unknown>; children?: Node[] };

/** A rehype plugin that wraps secrets in prose and inline code in <span data-secret>. */
export function rehypeSecrets() {
  const walk = (node: Node, inPre: boolean) => {
    if (!node.children) return;
    const pre = inPre || node.tagName === "pre";
    const out: Node[] = [];
    for (const child of node.children) {
      if (child.type === "text" && !pre && child.value && hasSecret(child.value)) {
        let last = 0;
        for (const m of child.value.matchAll(SECRET)) {
          if (m.index! > last) out.push({ type: "text", value: child.value.slice(last, m.index) });
          out.push({ type: "element", tagName: "span", properties: { dataSecret: m[0] }, children: [] });
          last = m.index! + m[0].length;
        }
        if (last < child.value.length) out.push({ type: "text", value: child.value.slice(last) });
        continue;
      }
      walk(child, pre);
      out.push(child);
    }
    node.children = out;
  };
  return (tree: Node) => walk(tree, false);
}

// ---- Mermaid diagrams: ```mermaid blocks render as diagrams. The library
// loads only when a reply contains one. ----

let mermaidReady: Promise<typeof import("mermaid").default> | undefined;
const loadMermaid = () =>
  (mermaidReady ??= import("mermaid").then(({ default: m }) => {
    const dark =
      document.documentElement.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches;
    m.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: dark ? "dark" : "neutral",
      fontFamily: "inherit",
    });
    return m;
  }));

/** Renders Mermaid source to SVG, or reports why it couldn't. */
export function useMermaid(source: string, enabled: boolean) {
  const id = "mmd" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!enabled || !source.trim()) return;
    let live = true;
    // Wait for the block to stop streaming before parsing it.
    const t = setTimeout(() => {
      loadMermaid()
        .then((m) => m.render(id, source))
        .then((r) => live && (setSvg(r.svg), setError(undefined)))
        .catch((e) => {
          document.getElementById("d" + id)?.remove();
          if (live) setError(String(e?.message ?? e).split("\n")[0]);
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [source, enabled, id]);
  return { svg, error };
}
