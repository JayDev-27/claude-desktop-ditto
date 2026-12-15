import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build as bundle } from "rolldown";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import { homeTour, homeEcosystem, homeFooter, homeProviders, homeWhatsNew } from "./home.mjs";
import { pages as productPages, pageBody, siteHeader } from "./pages.mjs";

const out = new URL("./dist/", import.meta.url);
const repo = "https://github.com/JayDev-27/claude-desktop-ditto";
const repoApi = repo.replace("https://github.com/", "https://api.github.com/repos/");
const starSnapshot = process.env.DITTO_SITE_STARS;
const siteUrl = "https://jaydev-27.github.io/claude-desktop-ditto/";
const previewImage = "ditto-landing-preview.jpg";
const previewUrl = new URL("media/" + previewImage, siteUrl).href;
const previewAlt = "Ditto’s homepage showing Your models. Your workspace. above the animated cat workshop.";
const groups = [
  [
    "Get started",
    [
      [
        "",
        "Overview",
        "One workspace for your models",
        "Chat, code, and run tasks on your Mac with local or hosted models.",
        "overview",
      ],
      [
        "quickstart",
        "Quickstart",
        "Start your first session",
        "Install Ditto 0.1.0, connect a model, and run your first Code session.",
      ],
      [
        "installation",
        "Installation",
        "Install Ditto on macOS",
        "Download the app, build it from source, and install coding harnesses.",
      ],
    ],
  ],
  [
    "Models & runtimes",
    [
      [
        "providers",
        "Model providers",
        "Bring your own model",
        "Connect a local model server or a hosted provider and choose a compatible route.",
      ],
      [
        "provider-ollama",
        "Ollama",
        "Connect Ollama",
        "Run local models with Ollama and connect them to Chat and coding harnesses.",
      ],
      [
        "provider-lmstudio",
        "LM Studio",
        "Connect LM Studio",
        "Start LM Studio's local API server and use loaded models in Ditto.",
      ],
      [
        "provider-openrouter",
        "OpenRouter & Free",
        "Connect OpenRouter",
        "Use OpenRouter or OpenRouter Free with zero price ceilings in Ditto.",
      ],
      [
        "provider-nim",
        "NVIDIA NIM",
        "Connect NVIDIA NIM",
        "Connect NVIDIA NIM hosted models with your API key.",
      ],
      [
        "provider-gemini",
        "Gemini",
        "Connect Gemini",
        "Use Google Gemini models in Ditto via Google AI Studio.",
      ],
      [
        "provider-deepseek",
        "DeepSeek",
        "Connect DeepSeek",
        "Connect DeepSeek models and DeepSeek Harness in Ditto.",
      ],
      [
        "harness",
        "Coding harnesses",
        "Choose your coding harness",
        "Run OpenCode, Claude Code, Codex, DeepSeek Harness or Ditto Code in the Code tab.",
      ],
    ],
  ],
  [
    "Desktop workflows",
    [
      [
        "workspace",
        "The workspace",
        "Work inside a project",
        "Open a project, review and comment on diffs, restore code, dictate, and browse.",
      ],
      [
        "extensions",
        "Plugins & pets",
        "Make the workspace yours",
        "Add plugins, skills, connectors, artifacts and a companion.",
      ],
      [
        "cloud",
        "Cloud & Remote Control",
        "Work beyond your Mac",
        "Run sessions on your SSH server or a Codespace, and steer them from your phone.",
      ],
    ],
  ],
  [
    "Reference",
    [
      [
        "troubleshooting",
        "Troubleshooting",
        "Troubleshoot Ditto",
        "Find out where to look when a provider, harness, or local feature fails.",
      ],
      [
        "release-notes",
        "Release notes",
        "What's new in Ditto",
        "See the latest source changes and what ships in the current download.",
      ],
    ],
  ],
];
const pages = groups.flatMap(([group, entries]) =>
  entries.map(([path, name, title, description, file]) => ({
    group,
    path,
    name,
    title,
    description,
    file: file ?? path,
  })),
);
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const href = (from, to) =>
  (from.path ? "../" : "./") + (to.path ? to.path + "/" : "");
const logo = JSON.parse(
  await readFile(new URL("../src/brand.json", import.meta.url), "utf8"),
);
const appStyle = await readFile(
  new URL("../src/style.css", import.meta.url),
  "utf8",
);
const darkTheme = appStyle.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
const themeNames = [
  "bg",
  "side",
  "rail",
  "surface",
  "float",
  "hover",
  "selected",
  "text",
  "muted",
  "quiet",
  "line",
  "border",
  "accent",
  "send",
  "field",
  "font-sans",
  "font-mono",
];
const theme = Object.fromEntries(
  themeNames.map((name) => {
    const value = darkTheme
      .match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]
      .trim();
    if (!value) throw new Error(`Missing desktop dark theme token: ${name}`);
    return [name, value];
  }),
);
const mark = `<svg class="mark" aria-hidden="true" width="28" height="28" viewBox="${logo.viewBox}" fill="currentColor">${logo.columns.flatMap((x) => logo.rows.map((y) => `<rect x="${x}" y="${y}" width="${logo.tile.width}" height="${logo.tile.height}" rx="${logo.tile.rx}" />`)).join("")}</svg>`;
const arrow = '<span aria-hidden="true">↗</span>';
const brand = (root) =>
  `<a class="brand" href="${root}" target="_self" aria-label="Ditto home">${mark}<strong>Ditto</strong></a>`;
const header = (base, current) => siteHeader(base, brand, repo, repoApi, current, starSnapshot);
const head = (
  title,
  description,
  base,
  path,
) => {
  const canonical = path === undefined ? "" : new URL(path, siteUrl).href;
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${theme.bg}"><meta name="description" content="${escape(description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Ditto">
${canonical ? `<meta property="og:url" content="${canonical}"><link rel="canonical" href="${canonical}">` : ""}
<meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${previewUrl}">
<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(previewAlt)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(description)}"><meta name="twitter:image" content="${previewUrl}"><meta name="twitter:image:alt" content="${escape(previewAlt)}">
<title>${escape(title)}</title><link rel="icon" href="${base}media/icon.png"><link rel="stylesheet" href="${base}style.css">${canonical ? `<link rel="preload" href="${base}fonts/silkscreen-bold.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${base}fonts/silkscreen.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${base}home.css"><link rel="stylesheet" href="${base}pages.css">` : ""}
<script type="module" src="${base}site.js"></script></head>`;
};
const previews = [
  [
    "code",
    "Code",
    "code-home.png",
    "Ditto Code’s new session: a composer with folder, environment and harness pickers",
    "Pick a folder and start a coding session.",
  ],
  [
    "chat",
    "Chat",
    "chat-workspace.png",
    "Ditto Chat composer",
    "Give local and hosted models a clean place to think.",
  ],
  [
    "local",
    "Local model",
    "local-conversation.png",
    "A local Qwen model answering with a Python prime sieve in Ditto Chat",
    "See a local Qwen model answer directly in Ditto.",
  ],
];
// Each letter is its own span, so hovering the headline ripples colour through it.
const pixelLetters = (text, offset = 0) => {
  let i = offset;
  return text
    .split(" ")
    .map((word) => `<span class="px-w">${[...word].map((ch) => `<i class="px-l" style="--i:${i++}">${escape(ch)}</i>`).join("")}</span>`)
    .join(" ");
};
const landing = `${head("Ditto — Your models. Your workspace.", "An open source macOS workspace for chat, coding, and project work with the models you choose.", "./", "")}
<body class="landing" id="top">
<a href="#main" class="skip">Skip to content</a>
${header("./")}
<main id="main">
<section class="hero" aria-labelledby="hero-title">
<div class="hero-content"><a class="eyebrow release-pill" href="download/"><span class="status-dot"></span> LATEST DOWNLOAD · DITTO 0.1.0 <span aria-hidden="true">→</span></a>
<h1 id="hero-title" aria-label="Your models. Your workspace."><span class="headline-line" aria-hidden="true"><span>${pixelLetters("Your models.")}</span></span> <span class="headline-line" aria-hidden="true"><em>${pixelLetters("Your workspace.", 12)}</em></span></h1>
<p>Chat, code, and work on local projects in one macOS app. Pick the model and coding harness that fit the task.</p>
<div class="actions"><a class="button primary" href="download/">Download for Mac <span aria-hidden="true">↓</span></a><a class="button secondary" href="docs/" target="_self">Read the docs <span aria-hidden="true">→</span></a></div></div>
<figure class="hero-studio" data-studio>
<div class="studio-stage" data-workshop-stage>
<img class="studio-poster" src="media/cat-room.webp" alt="Blocky voxel cats cook, read, nap, write code and water plants in a cosy room" width="1920" height="769" fetchpriority="high">
<canvas class="hero-scene" data-scene aria-hidden="true"></canvas>
<div class="cat-targets" data-cat-targets role="group" aria-label="Meet the workshop cats"></div>
</div>
</figure>
<span class="hero-peek" aria-hidden="true"></span>
<div class="cat-dialog" id="studio-cat-dialog" data-cat-dialog hidden>
  <div class="cat-dialog-copy" aria-live="polite"><strong data-cat-name></strong><p data-cat-line></p></div>
  <span class="cat-thought" aria-hidden="true"><i></i><i></i><i></i></span>
  <div class="cat-dialog-actions"><button type="button" data-cat-close aria-label="Dismiss cat message" title="Close message"><span aria-hidden="true">×</span></button></div>
</div>
</section>
${homeProviders()}
${homeWhatsNew()}
${homeTour()}
<section class="content-width showcase" id="workspace">
<div class="section-heading" data-reveal><div><div class="kicker">THE DESKTOP</div><h2>A place to get to work.</h2></div><p>Start in Chat, open a project in Code, or hand off a task in Ditto Duet.</p></div>
<div class="product" data-reveal="panel"><div class="product-top">
<div role="tablist" aria-label="Workspace previews">${previews.map(([id, label], i) => `<button type="button" id="tab-${id}" role="tab" aria-controls="preview-${id}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${label}</button>`).join("")}</div><span class="product-caption">DITTO ON MACOS</span></div>
${previews.map(([id, label, file, alt, caption], i) => `<figure id="preview-${id}" role="tabpanel" aria-labelledby="tab-${id}"${i ? " hidden" : ""}><img src="media/${file}" alt="${alt}" loading="lazy" decoding="async"><figcaption>${caption}</figcaption></figure>`).join("")}</div></section>
${homeEcosystem(repo, mark)}
<section class="content-width faq"><div data-reveal><div class="kicker">GOOD TO KNOW</div><h2>Before you start.</h2></div><div>
<details data-reveal><summary>Can I run Ditto with a local model?</summary><p>Yes. Start an Ollama or LM Studio server on your Mac and connect to it in Settings → Providers.</p></details>
<details data-reveal><summary>Does Ditto include Codex or Claude Code?</summary><p>Install the CLI for the harness you want to use. Ditto connects to the executable and uses your selected connection for model inference when configured.</p></details>
<details data-reveal><summary>How do I install Ditto?</summary><p><a href="download/">Download Ditto 0.1.0</a> for Apple silicon, open the disk image and drag Ditto into Applications. The app isn’t notarized yet, so the first time, right-click it and choose Open. You can also <a href="docs/installation/">build it from source</a>.</p></details>
<details data-reveal><summary>Which coding agents does Ditto run?</summary><p>OpenCode (free models, no account needed), Claude Code, Codex, DeepSeek Harness and Ditto Code. Claude Code and Codex use the CLI and sign-in already on your Mac.</p></details>
<details data-reveal><summary>Is Ditto available on Windows?</summary><p>Windows source builds are checked in CI. The packaged download is for macOS. <a href="docs/installation/#windows">See platform availability.</a></p></details></div></section>
${homeFooter(repo, mark, brand)}
</body></html>`;

await mkdir(out, { recursive: true });
await writeFile(new URL("index.html", out), landing);
await writeFile(new URL(".nojekyll", out), "");
// The voxel scenes are bundled with only the parts of three.js they use.
await rm(new URL("voxel/", out), { recursive: true, force: true });
await bundle({
  input: {
    hero: fileURLToPath(new URL("voxel/hero.js", import.meta.url)),
    footer: fileURLToPath(new URL("voxel/footer.js", import.meta.url)),
  },
  logLevel: "warn",
  output: {
    dir: fileURLToPath(new URL("voxel/", out)),
    format: "esm",
    minify: true,
    entryFileNames: "[name].js",
    chunkFileNames: "[name]-[hash].js",
  },
});
for (const file of [
  "site.js",
  "pixel-bg.js",
  "home.js",
  "home.css",
  "pages.js",
  "pages.css",
])
  await cp(new URL(file, import.meta.url), new URL(file, out));
const stylesheet = await readFile(
  new URL("style.css", import.meta.url),
  "utf8",
);
await writeFile(
  new URL("style.css", out),
  `:root {
${Object.entries(theme)
  .map(([key, value]) => `  --${key}: ${value};`)
  .join("\n")}
}
${stylesheet}`,
);
await mkdir(new URL("media/", out), { recursive: true });
for (const asset of [
  "cat-room.webp",
  "ditto-footer-wordmark.webp",
  "workshop-meow.mp3",
  "workshop-meow-soft.mp3",
  "workshop-meow-long.mp3",
  "github-mark.png",
  previewImage,
])
  await cp(new URL(asset, import.meta.url), new URL("media/" + asset, out));
await cp(new URL("fonts/", import.meta.url), new URL("fonts/", out), {
  recursive: true,
});
for (const path of [
  "docs/images/code-home.png",
  "assets/chat-workspace.png",
  "assets/local-conversation.png",
  "src-tauri/icons/icon.png",
]) {
  await cp(
    new URL("../" + path, import.meta.url),
    new URL("media/" + path.split("/").at(-1), out),
  );
}

await cp(new URL("art/", import.meta.url), new URL("art/", out), { recursive: true });
await cp(new URL("video/", import.meta.url), new URL("video/", out), { recursive: true }).catch(() => {});
for (const p of productPages) {
  const folder = new URL(p.slug + "/", out);
  await mkdir(folder, { recursive: true });
  await writeFile(
    new URL("index.html", folder),
    `${head(p.title, p.description, "../", p.slug + "/")}
<body class="landing product-page" id="top" data-page="${p.slug}">
<a href="#main" class="skip">Skip to content</a>
${header("../", p.slug)}
<main id="main">
${pageBody(p, "../")}
${homeFooter(repo, mark, brand, "../").replaceAll('src="media/', 'src="../media/')}
</body></html>`,
  );
}
const index = [];
// Cowork was removed from Ditto; its old page points to Ditto Duet.
await mkdir(new URL("cowork/", out), { recursive: true });
await writeFile(
  new URL("cowork/index.html", out),
  `<!doctype html><meta charset="utf-8"><title>Ditto Duet</title><link rel="canonical" href="../duet/"><meta http-equiv="refresh" content="0; url=../duet/"><p><a href="../duet/">Cowork is now part of Ditto Duet.</a></p>`,
);
for (const [i, page] of pages.entries()) {
  const root = page.path ? "../../" : "../";
  const docsRoot = page.path ? "../" : "./";
  const markdown = await readFile(
    new URL(`content/${page.file}.md`, import.meta.url),
    "utf8",
  );
  const sections = [...markdown.matchAll(/^## (.+)$/gm)].map((m) => [
    slug(m[1]),
    m[1],
  ]);
  const rendered = renderToStaticMarkup(
    h(
      Markdown,
      {
        remarkPlugins: [gfm],
        components: {
          h2: ({ children }) => {
            const id = slug(String(children));
            return h(
              "h2",
              { id },
              children,
              h(
                "a",
                {
                  className: "anchor",
                  href: "#" + id,
                  "aria-label": "Link to " + children,
                },
                "#",
              ),
            );
          },
          table: ({ children }) =>
            h(
              "div",
              {
                className: "table-wrap",
                role: "region",
                "aria-label": "Reference table",
                tabIndex: 0,
              },
              h("table", null, children),
            ),
        },
      },
      markdown,
    ),
  );
  const crumbs = `<a href="${docsRoot}">Docs</a><span>/</span><span>${escape(page.group)}</span><span>/</span><b>${escape(page.name)}</b>`;
  const path = `docs/${page.path ? page.path + "/" : ""}`;
  const html = `${head(page.title + " · Ditto Docs", page.description, root, path)}
  <body class="docs" data-catalog="${docsRoot}search.json" data-docs-root="${docsRoot}">
  <a href="#main" class="skip">Skip to content</a>
  ${header(root, "docs")}
  <aside id="docs-sidebar" class="docs-sidebar">
  <button class="search-button" type="button" data-search>⌕ <span>Search docs</span><kbd>⌘ K</kbd></button>
  <div class="docs-product"><span class="docs-product-icon" aria-hidden="true">⌘</span><div>Ditto Desktop<small>macOS · Open source</small></div></div>
  <nav aria-label="Documentation navigation">${groups
    .map(
      ([group]) =>
        `<details${page.group === group ? " open" : ""}><summary>${group}</summary><div>${pages
          .filter((p) => p.group === group)
          .map(
            (p) =>
              `<a href="${href(page, p)}"${page === p ? ' aria-current="page"' : ""}>${p.name}</a>`,
          )
          .join("")}</div></details>`,
    )
    .join("")}</nav>
  <div class="sidebar-footer"><a href="${root}" target="_self">Website <span aria-hidden="true">→</span></a><a href="${repo}">GitHub ${arrow}</a><a href="${docsRoot}llms.txt">llms.txt ${arrow}</a></div></aside>
  <div class="docs-shell">
  <header class="docs-top"><nav aria-label="Breadcrumb">${crumbs}</nav><div class="docs-mobile-actions"><button class="icon-button" type="button" data-menu aria-expanded="false" aria-controls="docs-sidebar">Docs menu</button><button class="icon-button" type="button" data-search>Search docs</button></div><button type="button" class="icon-button" data-copy-page="${docsRoot}${page.file}.md">Copy page</button></header>
  <div class="docs-layout"><main id="main" class="docs-main">
  <header class="doc-hero"><span class="eyebrow"><span class="status-dot"></span> ${page.group}</span><h1>${page.title}</h1><p>${page.description}</p></header>
  <article class="prose">${rendered}</article>
  <nav class="page-links" aria-label="Previous and next documentation pages">${[pages[i - 1], pages[i + 1]].map((p, n) => (p ? `<a href="${href(page, p)}"><small>${n ? "Next" : "Previous"}</small><strong>${n ? "" : "← "}${p.name}${n ? " →" : ""}</strong></a>` : "<span></span>")).join("")}</nav>
  </main><aside class="toc"><nav aria-label="On this page"><p>On this page</p>${sections.map(([id, title]) => `<a href="#${id}">${escape(title)}</a>`).join("")}</nav><a class="markdown-link" href="${docsRoot}${page.file}.md">View as Markdown ${arrow}</a></aside></div></div>
  <dialog class="search-dialog" aria-labelledby="search-title"><div class="search-dialog-top"><label id="search-title" for="query">Search docs</label><button type="button" data-close aria-label="Close search">×</button></div><input id="query" type="search" placeholder="Try Ollama, Codex, or browser…" autocomplete="off"><div data-results class="search-results" aria-live="polite"></div></dialog>
  </body></html>`;
  const folder = new URL(path, out);
  await mkdir(folder, { recursive: true });
  await writeFile(new URL("index.html", folder), html);
  const absoluteMarkdown = markdown.replace(
    /\]\((?!https?:|#)([^)]+)\)/g,
    (_, url) =>
      `](${new URL(url, siteUrl + "docs/" + (page.path ? page.path + "/" : ""))})`,
  );
  await writeFile(
    new URL(`docs/${page.file}.md`, out),
    `# ${page.title}\n\n${page.description}\n\n${absoluteMarkdown}`,
  );
  index.push({
    title: page.title,
    name: page.name,
    group: page.group,
    description: page.description,
    path: page.path ? page.path + "/" : "./",
    sections,
    text: markdown,
  });
}
await writeFile(new URL("docs/search.json", out), JSON.stringify(index));
await writeFile(
  new URL("docs/llms.txt", out),
  "# Ditto Desktop\n\n> Open source macOS workspace for local and hosted models.\n\n## Documentation\n\n" +
    pages
      .map(
        (p) => `- [${p.name}](${siteUrl}docs/${p.file}.md): ${p.description}`,
      )
      .join("\n") +
    "\n",
);
await writeFile(
  new URL("404.html", out),
  `${head("Page unavailable · Ditto", "Return to the Ditto website or the docs.", siteUrl)}<body class="landing"><main class="missing"><h1>Page unavailable</h1><p>Find a guide in the documentation or return to the workspace overview.</p><div class="actions"><a class="button primary" href="${siteUrl}">Ditto home →</a><a class="button secondary" href="${siteUrl}docs/">Docs</a></div></main></body></html>`,
);
console.log(
  `Built the Ditto landing page and ${pages.length} docs pages in site/dist.`,
);
