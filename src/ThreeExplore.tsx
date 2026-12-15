import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  Link2,
  Maximize2,
  Play,
  Search,
  X,
} from "lucide-react";
import { Modal } from "./UI";
import catalog from "./explore/three-catalog.json";
import terrainCover from "./explore/example-terrain.webp";
import oceanCover from "./explore/example-ocean.webp";
import hdrCover from "./explore/example-hdr.webp";
import keyframesCover from "./explore/example-keyframes.webp";

export type ThreeCollection = "showcase" | "examples" | "awwwards";

const three = "https://threejs.org/";
const awards = "https://www.awwwards.com/awwwards/collections/three-js/";
const pageSize = 24;
const showcaseInterval = 8000;
const prefersReducedMotion = () =>
  document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;

type Project = {
  id: string;
  title: string;
  url: string;
  cover: string;
  credit: string;
  video?: string;
  group?: string;
  keywords?: string;
  source?: string;
  canPreview?: boolean;
};

const proper: Record<string, string> = {
  css2d: "CSS2D",
  css3d: "CSS3D",
  gltf: "glTF",
  svg: "SVG",
  vr: "VR",
  ar: "AR",
  fps: "FPS",
  webgl: "WebGL",
  webgpu: "WebGPU",
  webxr: "WebXR",
  webaudio: "Web Audio",
  lightmap: "Lightmap",
  pbr: "PBR",
  tsl: "TSL",
  "3d": "3D",
};
const words = (value: string) =>
  value
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => proper[word] ?? word[0].toUpperCase() + word.slice(1))
    .join(" ");

const projectTitles: Record<string, string> = {
  "2126341282570391875.jpg": "Shopify BFCM 2026",
  "2118463431817007439.jpg": "Mechanical Pianist",
  "2112340376086515715.jpg": "Hublot",
  "2111790397173424431.jpg": "Lost Marbles",
  "2107735439679615295.jpg": "Endless Drive",
  "anumberfromtheghost.png": "A Number From the Ghost",
};

const discoverArtwork: Record<string, string> = {
  "2126341282570391875.jpg": "https://bfcm.shopify.com/cdn/shopifycloud/data_stories_website/assets/share-CULONpUG.jpg",
  "2111790397173424431.jpg": "https://meticulai.com/room/shots/lost-marbles.jpg",
  "2107735439679615295.jpg": "https://mamimumeme.com/endless-drive/og-image.jpg",
  "anumberfromtheghost.png": "https://www.anumberfromtheghost.com/images/meta/home.jpg",
};

const exampleArtwork: Record<string, string> = {
  webgl_geometry_terrain: terrainCover,
  webgl_shaders_ocean: oceanCover,
  webgl_materials_envmaps_hdr: hdrCover,
  webgl_animation_keyframes: keyframesCover,
};

const liveShowcaseUrls = new Set([
  "https://bfcm.shopify.com/",
  "https://csimpkins22.github.io/mechanical-pianist/",
  "https://hublot.darkroom.engineering/",
  "https://meticulai.com/games/lost-marbles/",
]);

const projects: Project[] = catalog.projects.map(([id, url]) => {
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/^www\./, "");
  const path = pathname.split("/").filter(Boolean);
  const slug = path.at(-1)?.replace(/\.(html?|php)$/, "");
  const coded = path.find((item) => item.startsWith("codevember-"));
  return {
    id,
    title:
      projectTitles[id] ??
      (coded && slug
        ? `${words(coded)} · ${slug}`
        : slug && /[a-z]/i.test(slug) && /^[\w-]+$/.test(slug)
          ? words(slug)
          : words(host.split(".")[0])),
    credit: host,
    url,
    cover: three + "files/projects/" + id,
    canPreview: liveShowcaseUrls.has(url),
  };
});

const examples: Project[] = Object.entries(catalog.examples).flatMap(([group, entries]) =>
  entries.map((id) => ({
    id,
    title: words(id.replace(/^[^_]+_/, "")),
    group,
    credit: group.split(" / ").map(words).join(" / "),
    url: `${three}examples/${id}.html`,
    cover: `${three}examples/screenshots/${id}.jpg`,
    source: `https://github.com/mrdoob/three.js/blob/master/examples/${id}.html`,
    canPreview: true,
  })),
);

const awardProjects: Project[] = catalog.awards.map(({ title, url, creator, media, tags }) => {
  const asset = media && "https://assets.awwwards.com/awards/" + media;
  const video = /\.(mp4|webm)$/i.test(asset) ? asset : undefined;
  return {
    id: url,
    title,
    url,
    cover: video ? video.replace(/\.(mp4|webm)$/i, "_static.jpeg") : asset,
    video,
    credit: creator || "Awwwards",
    keywords: tags.join(" "),
  };
});

const collections = {
  showcase: {
    items: projects,
    name: "Three.js showcase",
    search: "Search projects",
    browse: three,
    featured: Object.keys(discoverArtwork),
  },
  examples: {
    items: examples,
    name: "Three.js examples",
    search: "Search examples",
    browse: three + "examples/",
    featured: Object.keys(exampleArtwork),
  },
  awwwards: {
    items: awardProjects,
    name: "Awwwards collection",
    search: "Search Awwwards",
    browse: awards,
    featured: [
      "https://www.awwwards.com/inspiration/globe-switch-mark-clennon",
      "https://www.awwwards.com/inspiration/3d-planet-slider-astral-frontier",
      "https://www.awwwards.com/inspiration/environment-transition-schumacher-house",
      "https://www.awwwards.com/inspiration/expo-dubai-2020-virtual-tour",
      "https://www.awwwards.com/inspiration/the-race-interparfums-car-racing-game",
    ],
  },
};

function ProjectMedia({
  project,
  canPlay = false,
  featured = false,
}: {
  project: Project;
  canPlay?: boolean;
  featured?: boolean;
}) {
  const artwork =
    exampleArtwork[project.id] ?? (featured || canPlay ? discoverArtwork[project.id] : undefined) ?? project.cover;
  return (
    <div className="three-media">
      <Box className="three-media-placeholder" aria-hidden="true" />
      {canPlay && project.video ? (
        <video
          src={project.video}
          poster={artwork}
          preload="none"
          playsInline
          controls
          aria-label={project.title + " video preview"}
        />
      ) : (
        artwork && (
          <img
            key={artwork}
            src={artwork}
            loading={featured || canPlay ? "eager" : "lazy"}
            fetchPriority={featured ? "high" : undefined}
            decoding="async"
            alt=""
            referrerPolicy="no-referrer"
            onError={(event) => {
              const image = event.currentTarget;
              if (image.src !== project.cover) image.src = project.cover;
              else image.hidden = true;
            }}
          />
        )
      )}
    </div>
  );
}

function ProjectPreview({
  project,
  collection,
  close,
  openWeb,
  remix,
  copy,
}: {
  project: Project;
  collection: ThreeCollection;
  close: () => void;
  openWeb: (url: string) => void;
  remix: (prompt: string) => void;
  copy: (text: string) => Promise<boolean>;
}) {
  const [scene, setScene] = useState<"poster" | "loading" | "frame" | "error">(
    project.canPreview ? "loading" : "poster",
  );
  const [copyResult, setCopyResult] = useState<"copied" | "error" | null>(null);
  const running = scene === "loading" || scene === "frame";
  useEffect(() => {
    if (scene !== "loading") return;
    const timeout = window.setTimeout(() => setScene("error"), 15_000);
    return () => clearTimeout(timeout);
  }, [scene]);
  return (
    <Modal title={project.title} close={close} wide>
      <div className="three-preview">
        <div className="three-preview-stage" role="region" aria-label="Project preview" aria-busy={scene === "loading"}>
          {scene !== "frame" && <ProjectMedia project={project} canPlay />}
          {running && (
            <iframe
              className="three-live"
              title={project.title + (project.source ? " live example" : " live project")}
              src={project.url}
              sandbox="allow-scripts allow-same-origin allow-pointer-lock"
              allowFullScreen
              referrerPolicy="no-referrer"
              style={{ visibility: scene === "frame" ? "visible" : "hidden" }}
              onLoad={() => setScene("frame")}
              onError={() => setScene("error")}
            />
          )}
          {scene === "loading" && <span className="three-preview-loading">Loading live preview</span>}
        </div>
        <aside aria-label="Project details">
          <div className="three-preview-credit">
            <p className="three-overline">{collections[collection].name}</p>
            {collection !== "showcase" && <p>{project.credit}</p>}
            {project.keywords && <p className="three-tags">{project.keywords}</p>}
          </div>
          <div className="three-preview-links">
            {project.canPreview && (
              <button className="three-detail-button" onClick={() => setScene(running ? "poster" : "loading")}>
                {running ? <X /> : <Play />}{" "}
                {running ? "Stop preview" : project.source ? "Run live example" : "Run live project"}
              </button>
            )}
            {scene === "error" && <p role="status">The live preview couldn’t load. Open the original to try it.</p>}
            <button
              className={project.canPreview ? "three-detail-button" : "three-open"}
              onClick={() => openWeb(project.url)}
            >
              <ExternalLink />{" "}
              {collection === "awwwards" ? "Open on Awwwards" : project.source ? "Open in browser" : "Visit project"}
            </button>
            {project.source && (
              <button className="three-detail-button" onClick={() => openWeb(project.source!)}>
                <Code2 /> View source
              </button>
            )}
            <button
              className="three-detail-button"
              onClick={async () => setCopyResult((await copy(project.url)) ? "copied" : "error")}
            >
              {copyResult === "copied" ? <Check /> : <Link2 />} Copy link
            </button>
            {copyResult && <p role="status">{copyResult === "copied" ? "Link copied" : "Couldn’t copy the link"}</p>}
          </div>
          <button
            className="three-preview-remix three-detail-button"
            onClick={() =>
              remix(
                `${project.title} is a Three.js reference. Help me plan an original interactive project informed by it.\n\n${project.source ?? project.url}`,
              )
            }
          >
            Try in chat <ArrowRight />
          </button>
        </aside>
      </div>
    </Modal>
  );
}

export function ThreeExplore({
  collection,
  expanded,
  openWeb,
  remix,
  copy,
}: {
  collection: ThreeCollection;
  expanded: boolean;
  openWeb: (url: string) => void;
  remix: (prompt: string) => void;
  copy: (text: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [pick, setPick] = useState(0);
  const [preview, setPreview] = useState<Project | null>(null);
  const previewOpener = useRef<HTMLButtonElement>(null);
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const [hovering, setHovering] = useState(false);
  const [showcaseFocused, setShowcaseFocused] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const { items, name, search, browse, featured } = collections[collection];
  const curated = featured.flatMap((id) => items.find((item) => item.id === id) ?? []);
  const picks = curated.length ? curated : items.slice(0, 4);
  const current = picks[pick];
  const rotating =
    !expanded && !preview && !reducedMotion && !hovering && !showcaseFocused && visible && picks.length > 1;
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const motionChanged = () => setReducedMotion(prefersReducedMotion());
    const observer = new MutationObserver(motionChanged);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    motionChanged();
    const visibilityChanged = () => setVisible(!document.hidden);
    motion.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      motion.removeEventListener("change", motionChanged);
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, []);
  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => setPick((index) => (index + 1) % picks.length), showcaseInterval);
    return () => window.clearInterval(timer);
  }, [rotating, picks.length]);
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = items.filter((item) => {
    if (group && item.group !== group) return false;
    const haystack = [item.title, item.credit, item.url, item.keywords].join(" ").toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
  const remixPrompt = (project: Project) =>
    `${project.title} is a Three.js reference. Help me plan an original interactive project informed by it.\n\n${project.source ?? project.url}`;
  const [starter, setStarter] = useState(0);
  const start = picks[starter % Math.max(picks.length, 1)];
  const [startDraft, setStartDraft] = useState<string | null>(null);
  // The mosaic shows the next projects after the featured picks; any side tile moves to the middle.
  const mosaic = items.filter((item) => !picks.includes(item)).slice(0, 5);
  const [mosaicPick, setMosaicPick] = useState(2);
  const centreAt = Math.min(mosaicPick, mosaic.length - 1);
  const centre = mosaic[centreAt];
  const sides = ["a", "b", "d", "e"];
  const mosaicAreas = mosaic.map((_, index) => (index === centreAt ? "m" : sides.shift()!));
  const previous = picks[(pick - 1 + picks.length) % picks.length];
  const following = picks[(pick + 1) % picks.length];
  // The spotlight shows the first project after the mosaic's.
  const spotlight = items.find((item) => !picks.includes(item) && !mosaic.includes(item));
  const [mosaicTitle, mosaicLede] = {
    showcase: ["Places you can step into", "Wander in and look around."],
    examples: ["Scenes to take apart", "See how each one is made, then change it."],
    awwwards: ["Sites that won the room", "Award-winning work built with Three.js."],
  }[collection];
  const step = (by: number) => setPick((index) => (index + by + picks.length) % picks.length);
  const openPreview = (project: Project, opener: HTMLButtonElement) => {
    previewOpener.current = opener;
    setPreview(project);
  };
  const closePreview = () => {
    setPreview(null);
    const opener = previewOpener.current;
    window.requestAnimationFrame(() => opener?.focus({ preventScroll: true }));
  };
  return (
    <>
      {!expanded && current && picks.length > 1 && (
        // Claude's carousel lets the slides before and after peek in at the sides.
        <div className="three-peeks" aria-hidden="true">
          <ProjectMedia key={"prev-" + previous.id} project={previous} />
          <ProjectMedia key={"next-" + following.id} project={following} />
        </div>
      )}
      {!expanded && current && (
        <section
          className="three-feature"
          aria-label="Featured projects"
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
          onFocus={() => setShowcaseFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowcaseFocused(false);
          }}
        >
          {/* Like the top of Claude's Explore: a large picture, then its name, the arrows and Open. */}
          <button
            className="three-hero-image"
            aria-label={"Preview " + current.title}
            onClick={(event) => openPreview(current, event.currentTarget)}
          >
            <ProjectMedia key={current.id} project={current} featured />
          </button>
          <div className="three-feature-footer">
            <div>
              <p className="three-overline">{name}</p>
              <h2>{current.title}</h2>
              {collection !== "showcase" && <p className="three-credit">{current.credit}</p>}
            </div>
            {picks.length > 1 && (
              <div className="three-steps">
                <button className="three-step" aria-label="Previous project" onClick={() => step(-1)}>
                  <ChevronLeft />
                </button>
                <button className="three-step" aria-label="Next project" onClick={() => step(1)}>
                  <ChevronRight />
                </button>
              </div>
            )}
            <button className="three-open" onClick={(event) => openPreview(current, event.currentTarget)}>
              Open
            </button>
          </div>
        </section>
      )}
      {!expanded && mosaic.length >= 3 && centre && (
        // Claude's collection mosaic: a large tile between smaller ones, its name and Open below.
        <section className="three-mosaic" aria-label={mosaicTitle}>
          <p className="three-overline">Collection</p>
          <h2>{mosaicTitle}</h2>
          <p className="three-mosaic-lede">{mosaicLede}</p>
          <div className="three-mosaic-grid">
            {mosaic.map((project, index) => (
              <button
                key={project.id}
                className={"three-mosaic-tile" + (index === centreAt ? " centre" : "")}
                style={{ gridArea: mosaicAreas[index] }}
                aria-label={(index === centreAt ? "Preview " : "Show ") + project.title}
                onClick={(event) =>
                  index === centreAt ? openPreview(project, event.currentTarget) : setMosaicPick(index)
                }
              >
                <ProjectMedia project={project} />
              </button>
            ))}
          </div>
          <div className="three-mosaic-caption">
            <span>
              <strong>{centre.title}</strong>
              {collection !== "showcase" && <small>{centre.credit}</small>}
            </span>
            <button className="three-open small" onClick={(event) => openPreview(centre, event.currentTarget)}>
              Open
            </button>
          </div>
        </section>
      )}
      {!expanded && spotlight && (
        // Claude's featured artifact: the words and buttons on the left, the picture on the right.
        <section className="three-spotlight" aria-label="Featured project">
          <div className="three-spotlight-words">
            <p className="three-overline">Featured project</p>
            <h2>{spotlight.title}</h2>
            <p className="three-credit">{spotlight.credit}</p>
            <div className="three-feature-actions">
              <button className="three-open" onClick={(event) => openPreview(spotlight, event.currentTarget)}>
                Open
              </button>
              <button className="three-own" onClick={() => remix(remixPrompt(spotlight))}>
                Make your own
              </button>
            </div>
          </div>
          <button
            className="three-spotlight-image"
            aria-label={"Preview " + spotlight.title}
            onClick={(event) => openPreview(spotlight, event.currentTarget)}
          >
            <ProjectMedia project={spotlight} />
          </button>
        </section>
      )}
      {!expanded && start && (
        // Claude's "Make yours next": a creator's prompt you can change, then send to chat.
        <section className="three-make" aria-label="Make yours next">
          <h2>
            Make <em>yours</em> next
          </h2>
          <p>Start from a project and change what you like.</p>
          <form
            className="three-make-card"
            onSubmit={(event) => {
              event.preventDefault();
              remix(startDraft ?? remixPrompt(start));
            }}
          >
            <textarea
              aria-label="Starting prompt"
              value={startDraft ?? remixPrompt(start)}
              onChange={(event) => setStartDraft(event.target.value)}
            />
            <button type="submit" className="three-make-send" aria-label="Try in chat">
              <ArrowUp />
            </button>
          </form>
          <div className="three-make-from">
            <button
              className="three-make-source"
              aria-label={"Preview " + start.title}
              onClick={(event) => openPreview(start, event.currentTarget)}
            >
              <ProjectMedia project={start} />
              <span>
                <strong>{start.title}</strong>
                <small>{collection === "showcase" ? name : start.credit}</small>
              </span>
              <Maximize2 />
            </button>
            <div className="three-make-picks" role="group" aria-label="Other starting points">
              {picks.map((project, index) =>
                index === starter % picks.length ? null : (
                  <button
                    key={project.id}
                    aria-label={"Start from " + project.title}
                    onClick={() => {
                      setStarter(index);
                      setStartDraft(null);
                    }}
                  >
                    <ProjectMedia project={project} />
                  </button>
                ),
              )}
            </div>
          </div>
        </section>
      )}
      <section className="explore-collection three-catalog" aria-label={name}>
        <header className="three-catalog-header">
          <div>
            <p className="three-overline">Collection</p>
            <h2>{name}</h2>
            <p>
              {results.length.toLocaleString()} {results.length === 1 ? "entry" : "entries"}
            </p>
          </div>
          <button className="three-detail-button" onClick={() => openWeb(browse)}>
            Browse source <ExternalLink />
          </button>
        </header>
        <div className="three-filters">
          <div className="explore-search">
            <Search />
            <input
              type="search"
              aria-label={search}
              placeholder={search}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(pageSize);
              }}
            />
            {!!query && (
              <button
                aria-label="Clear project search"
                onClick={() => {
                  setQuery("");
                  setLimit(pageSize);
                }}
              >
                <X />
              </button>
            )}
          </div>
          {collection === "examples" && (
            <select
              aria-label="Example category"
              value={group}
              onChange={(event) => {
                setGroup(event.target.value);
                setLimit(pageSize);
              }}
            >
              <option value="">All categories</option>
              {Object.keys(catalog.examples).map((key) => (
                <option key={key} value={key}>
                  {key.split(" / ").map(words).join(" / ")}
                </option>
              ))}
            </select>
          )}
          {(query || group) && (
            <button
              className="three-detail-button"
              onClick={() => {
                setQuery("");
                setGroup("");
                setLimit(pageSize);
              }}
            >
              Reset filters
            </button>
          )}
        </div>
        {results.length ? (
          <div className="three-project-grid">
            {results.slice(0, limit).map((project) => (
              <button
                key={project.id}
                className="three-card"
                onClick={(event) => openPreview(project, event.currentTarget)}
              >
                <ProjectMedia project={project} />
                <span className="three-card-text">
                  <strong>{project.title}</strong>
                  {collection !== "showcase" && <small>{project.credit}</small>}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="explore-empty">No projects match these filters.</p>
        )}
        {limit < results.length && (
          <button className="three-more" onClick={() => setLimit((visible) => visible + pageSize)}>
            Show more
          </button>
        )}
      </section>
      {preview && (
        <ProjectPreview
          project={preview}
          collection={collection}
          close={closePreview}
          openWeb={openWeb}
          remix={(prompt) => {
            setPreview(null);
            remix(prompt);
          }}
          copy={copy}
        />
      )}
    </>
  );
}
