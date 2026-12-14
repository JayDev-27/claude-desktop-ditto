import { keyLabel } from "./shortcuts";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

type Highlights = { set(name: string, h: unknown): void; delete(name: string): void };
const highlights = (): Highlights | undefined =>
  (globalThis as unknown as { CSS?: { highlights?: Highlights } }).CSS?.highlights;
const Highlight = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

/** Every case-insensitive match of `query` in the text under `root`. */
function search(root: HTMLElement, query: string): Range[] {
  const needle = query.toLowerCase();
  const found: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest("button, svg, .find-bar, [aria-hidden=true]")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.nodeValue ?? "").toLowerCase();
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + needle.length);
      found.push(r);
    }
  }
  return found;
}

/**
 * ⌘F find in the open conversation, like Claude Desktop's: matches are
 * highlighted, Enter / ⇧Enter step through them and Esc closes the bar.
 */
export function FindBar({ root, close }: { root: () => HTMLElement | null; close: () => void }) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Range[]>([]);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  // Re-run the search as the query or the transcript changes.
  useEffect(() => {
    const el = root();
    if (!el) return;
    const run = () => {
      const found = query ? search(el, query) : [];
      setMatches(found);
      setAt((i) => (found.length ? Math.min(i, found.length - 1) : 0));
    };
    run();
    const watch = new MutationObserver(run);
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [query, root]);

  useEffect(() => {
    const css = highlights();
    if (css && Highlight) {
      css.set("find", new Highlight(...matches));
      css.set("find-current", new Highlight(...(matches[at] ? [matches[at]] : [])));
    }
    const box = matches[at]?.getBoundingClientRect();
    const view = root()?.getBoundingClientRect();
    if (box && view && (box.top < view.top + 40 || box.bottom > view.bottom - 40))
      root()?.scrollBy({ top: box.top - view.top - view.height / 3 });
  }, [matches, at, root]);

  useEffect(
    () => () => {
      highlights()?.delete("find");
      highlights()?.delete("find-current");
    },
    [],
  );

  const step = (d: number) => matches.length && setAt((i) => (i + d + matches.length) % matches.length);
  // ⌘G / ⌘⇧G find the next and previous match from anywhere, like Claude Desktop.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "g") return;
      e.preventDefault();
      if (matches.length) setAt((i) => (i + (e.shiftKey ? -1 : 1) + matches.length) % matches.length);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [matches.length]);
  return (
    <div className="find-bar" role="search" aria-label="Find in conversation">
      <input
        ref={input}
        value={query}
        placeholder="Find in conversation"
        aria-label="Find in conversation"
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      />
      <span className="find-count" aria-live="polite">
        {query ? (matches.length ? `${at + 1} of ${matches.length}` : "No results") : ""}
      </span>
      <button
        type="button"
        aria-label="Previous match"
        title={"Previous (" + keyLabel("⇧Enter or ⌘⇧G") + ")"}
        disabled={!matches.length}
        onClick={() => step(-1)}
      >
        <ChevronUp />
      </button>
      <button
        type="button"
        aria-label="Next match"
        title={"Next (Enter or " + keyLabel("⌘G") + ")"}
        disabled={!matches.length}
        onClick={() => step(1)}
      >
        <ChevronDown />
      </button>
      <button type="button" aria-label="Close find" title="Close (Esc)" onClick={close}>
        <X />
      </button>
    </div>
  );
}
