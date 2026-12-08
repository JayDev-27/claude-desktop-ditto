import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowDownToLine, ChevronLeft, ChevronRight, Copy, X } from "lucide-react";
import { desktop, native } from "./bridge";
import type { Artifact } from "./model";
import { IconButton, Modal } from "./UI";
import { highlightCode } from "./highlight";

const extension: Record<string, string> = {
  javascript: "js",
  typescript: "ts",
  python: "py",
  markdown: "md",
  html: "html",
  svg: "svg",
};

/** What kind of live preview an artifact gets, if any. */
export function previewKind(a: Pick<Artifact, "language" | "content">): "web" | "svg" | "markdown" | null {
  const l = a.language.toLowerCase();
  if (["html", "htm", "xhtml"].includes(l)) return "web";
  if (l === "svg" || (l === "xml" && /^\s*<svg[\s>]/.test(a.content))) return "svg";
  if (["markdown", "md"].includes(l)) return "markdown";
  return null;
}

const svgPage = (svg: string) =>
  "<!doctype html><meta charset=utf-8><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:#fff}svg{max-width:100%;max-height:100vh}</style>" +
  svg;

const previewUrl = (id: string) =>
  navigator.userAgent.includes("Windows") ? `http://ditto-preview.localhost/${id}` : `ditto-preview://localhost/${id}`;

/** A sandboxed live page: its own origin, no network, no access to Ditto. */
function LivePage({ html, title }: { html: string; title: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    setSrc(null);
    native<string>("preview_html", { html })
      .then((id) => live && setSrc(previewUrl(id)))
      .catch((e) => live && setProblem(String(e)));
    return () => {
      live = false;
    };
  }, [html]);
  if (problem) return <p className="muted">{problem}</p>;
  return src ? (
    <iframe className="artifact-frame" title={title + " preview"} src={src} sandbox="allow-scripts allow-modals" />
  ) : (
    <div className="artifact-frame loading" aria-label="Loading preview" />
  );
}

/**
 * The picture on an artifact's card, like Claude's library: pages render small
 * and inert, pictures show as pictures, everything else as a faded excerpt.
 */
export function ArtifactThumb({ art }: { art: Pick<Artifact, "language" | "content" | "title"> }) {
  const kind = previewKind(art);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== "web" || !desktop) return;
    let live = true;
    native<string>("preview_html", { html: art.content })
      .then((id) => live && setSrc(previewUrl(id)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [kind, art.content]);
  if (kind === "svg")
    return (
      <div className="art-thumb picture">
        <img alt="" src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(art.content)} />
      </div>
    );
  if (kind === "web" && src)
    return (
      <div className="art-thumb page" aria-hidden="true">
        <iframe title={art.title + " thumbnail"} src={src} sandbox="allow-scripts" tabIndex={-1} />
      </div>
    );
  if (kind === "markdown")
    return (
      <div className="art-thumb text" aria-hidden="true">
        {art.content.replace(/[#*_`>]/g, "").slice(0, 320)}
      </div>
    );
  return (
    <div className="art-thumb code" aria-hidden="true">
      <pre>{art.content.slice(0, 400)}</pre>
    </div>
  );
}

export function ArtifactView({
  art,
  close,
  copy,
  save,
  openChat,
  docked = false,
}: {
  art: Artifact;
  close: () => void;
  copy: (text: string) => void;
  save: (name: string, content: string) => void;
  openChat: () => void;
  /** Beside its chat, as Claude opens artifacts, instead of over everything. */
  docked?: boolean;
}) {
  const [version, setVersion] = useState(art.versions.length - 1);
  const content = art.versions[version] ?? art.content;
  const kind = previewKind({ language: art.language, content });
  const canPreview = !!kind && (kind === "markdown" || desktop);
  const [tab, setTab] = useState<"preview" | "code">(canPreview ? "preview" : "code");
  const showing = canPreview ? tab : "code";
  const count = art.versions.length;
  useEffect(() => {
    if (!docked) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".modal, .menu") && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [docked, close]);
  const body = (
    <div className="form artifact-view">
      <div className="artifact-bar">
        <small>{art.language}</small>
        {canPreview && (
          <div className="segmented" role="group" aria-label="Artifact view">
            <button className="plain" aria-pressed={showing === "preview"} onClick={() => setTab("preview")}>
              Preview
            </button>
            <button className="plain" aria-pressed={showing === "code"} onClick={() => setTab("code")}>
              Code
            </button>
          </div>
        )}
        {count > 1 && (
          <div className="artifact-versions">
            <button
              aria-label="Previous version"
              disabled={version === 0}
              onClick={() => setVersion((v) => Math.max(0, v - 1))}
            >
              <ChevronLeft />
            </button>
            <span>
              Version {version + 1} of {count}
            </span>
            <button
              aria-label="Next version"
              disabled={version === count - 1}
              onClick={() => setVersion((v) => Math.min(count - 1, v + 1))}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      {showing === "preview" && kind === "markdown" && (
        <div className="message-text artifact-preview">
          <Markdown
            remarkPlugins={[remarkGfm]}
            components={{
              img: ({ alt }) => <span>{alt}</span>,
              a: ({ children }) => <span>{children}</span>,
            }}
          >
            {content}
          </Markdown>
        </div>
      )}
      {showing === "preview" && (kind === "web" || kind === "svg") && (
        <LivePage html={kind === "svg" ? svgPage(content) : content} title={art.title} />
      )}
      {showing === "code" && <ArtifactCode content={content} language={art.language} />}
      <div className="actions">
        <button onClick={() => copy(content)}>
          <Copy />
          Copy
        </button>
        <button
          onClick={() =>
            save(
              "artifact." +
                (extension[art.language.toLowerCase()] ||
                  art.language.replace(/[^a-z0-9]/gi, "").slice(0, 10) ||
                  "txt"),
              content,
            )
          }
        >
          <ArrowDownToLine />
          Save file
        </button>
        {!docked && <button onClick={openChat}>Open chat</button>}
      </div>
    </div>
  );
  return docked ? (
    <aside className="artifact-panel" aria-label={art.title}>
      <header>
        <strong>{art.title}</strong>
        <IconButton label="Close artifact" onClick={close}>
          <X />
        </IconButton>
      </header>
      {body}
    </aside>
  ) : (
    <Modal title={art.title} close={close} wide>
      {body}
    </Modal>
  );
}

/** The code view, like Claude's: coloured like the chat's code blocks, with line numbers in a gutter. */
function ArtifactCode({ content, language }: { content: string; language: string }) {
  const html = highlightCode(content, language.toLowerCase());
  const lines = content.replace(/\n$/, "").split("\n").length;
  return (
    <div className="artifact-code">
      <pre className="artifact-gutter" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => i + 1).join("\n")}
      </pre>
      <pre>
        {html !== undefined ? (
          <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <code>{content}</code>
        )}
      </pre>
    </div>
  );
}
