import { useRef, useState } from "react";
import { ArrowLeft, Maximize2 } from "lucide-react";
import { ThreeExplore, type ThreeCollection } from "./ThreeExplore";

const collections: [ThreeCollection, string][] = [
  ["showcase", "Discover"],
  ["examples", "Examples"],
  ["awwwards", "Awwwards"],
];

export function Explore({
  openWeb,
  remix,
  copy,
}: {
  openWeb: (url: string) => void;
  remix: (prompt: string) => void;
  copy: (text: string) => Promise<boolean>;
}) {
  const [collection, setCollection] = useState<ThreeCollection>("showcase");
  const [expanded, setExpanded] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const date = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  return (
    <section ref={scroller} className="explore" aria-label="Explore library">
      <div className={"explore-content" + (expanded ? " library-expanded" : "")}>
        <header className="explore-header">
          <div className="explore-heading">
            <h1>{expanded ? "Explore library" : "Explore"}</h1>
            {collection === "showcase" && !expanded && <span>{date}</span>}
          </div>
          <nav className="explore-views" aria-label="Explore collections">
            {collections.map(([id, label]) => (
              <button
                key={id}
                aria-pressed={collection === id}
                onClick={() => {
                  setCollection(id);
                  setExpanded(false);
                  scroller.current?.scrollTo({ top: 0 });
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          <button
            className="explore-library-toggle explore-pill"
            onClick={() => {
              setExpanded((value) => !value);
              scroller.current?.scrollTo({ top: 0 });
            }}
          >
            {expanded ? <ArrowLeft /> : <Maximize2 />}
            {expanded ? "Back to Explore" : "Expand library"}
          </button>
        </header>
        <ThreeExplore
          key={collection}
          collection={collection}
          expanded={expanded}
          openWeb={openWeb}
          remix={remix}
          copy={copy}
        />
      </div>
    </section>
  );
}
