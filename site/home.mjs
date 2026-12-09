import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import {
  Box,
  CircuitBoard,
  FolderOpen,
  Workflow,
  Terminal,
  Plug,
  GitPullRequest,
  GitFork,
  CircleDot,
  Check,
  Laptop,
} from "lucide-react";

const icon = (Icon, size = 18) =>
  renderToStaticMarkup(
    createElement(Icon, { size, "aria-hidden": true, focusable: false }),
  );
// lucide-react no longer ships brand marks, so the GitHub mark is drawn here.
const githubIcon = (size = 18) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>`;
const footerArt = JSON.parse(
  readFileSync(new URL("footer-sprites.json", import.meta.url), "utf8"),
);
const footerCats = [
  ["miso", "Miso", "D", "Meow! Fresh from the oven, and I climbed the D to tell you."],
  ["tofu", "Tofu", "I", "Mrrp. I bookmarked every letter on the way up."],
  ["ember", "Ember", "the first T", "Prrr… I nap on whichever letter is warmest."],
  ["pebble", "Pebble", "the second T", "Boop. Climb check passed. Paws still clean."],
  ["moss", "Moss", "O", "The O is my favorite. It\u2019s round, like me."],
];
const percent = (part, whole) => `${((part / whole) * 100).toFixed(4)}%`;

function footerSprite(key, className) {
  const [x, y, width, height, spriteX, spriteY] = footerArt.sprites[key];
  const [sceneWidth, sceneHeight] = footerArt.scene;
  const [atlasWidth, atlasHeight] = footerArt.atlas;
  const frame = `left:${percent(x, sceneWidth)};top:${percent(y, sceneHeight)};width:${percent(width, sceneWidth)};height:${percent(height, sceneHeight)}`;
  const crop = `left:${percent(-spriteX, width)};top:${percent(-spriteY, height)};width:${percent(atlasWidth, width)};height:${percent(atlasHeight, height)}`;
  return `<span class="footer-sprite ${className}" style="${frame}" aria-hidden="true"><img src="media/ditto-footer-wordmark.webp" style="${crop}" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
}

function footerPlayground() {
  const [width, height] = footerArt.scene;
  return `<div class="footer-art"><div class="footer-scene" data-footer-playground data-reveal="footer" role="group" aria-label="Play with the Ditto cats" style="aspect-ratio:${width}/${height}">
    ${footerSprite("platform", "footer-platform")}
    <canvas class="footer-cats-canvas" aria-hidden="true"></canvas>
    ${footerCats.map(([id, name, letter, message], index) => {
      const [x, y, w, h] = footerArt.sprites[id + "-cat"];
      const center = percent(x + w / 2, width);
      const position = `left:${center};top:${percent(y + h / 2, height)}`;
      const perch = percent(y + h - 9, height);
      return `<div data-footer-pair style="--reveal-order:${index}">
        ${footerSprite(id + "-letter", "footer-letter")}
        ${footerSprite(id + "-cat", "footer-pet")}
        <span class="footer-glow" style="${position}" aria-hidden="true"></span>
        <span class="footer-effects" style="left:${center};top:${perch}" aria-hidden="true">
          <i class="footer-impact"></i><i class="footer-spark"></i><i class="footer-spark"></i><i class="footer-spark"></i><i class="footer-spark"></i>
        </span>
        <button type="button" class="footer-cat-target" data-footer-cat="${id}" data-name="${name}" data-message="${message}" aria-label="${name}, the cat on ${letter}: say hi" aria-controls="footer-cat-dialog" aria-expanded="false" style="${position}" hidden></button>
      </div>`;
    }).join("")}
    <div id="footer-cat-dialog" class="cat-dialog footer-cat-dialog" hidden>
      <div aria-live="polite"><strong data-footer-cat-name></strong><p data-footer-cat-line></p></div>
      <div class="cat-dialog-actions"><button type="button" data-footer-cat-close aria-label="Dismiss footer cat message" title="Close message"><span aria-hidden="true">×</span></button></div>
    </div>
  </div></div>`;
}
const providers = [
  {
    name: "Ollama",
    location: "Local",
    endpoint: "http://127.0.0.1:11434/v1",
    detail:
      "Run an installed model on your Mac. Ditto can discover models from the Ollama server.",
  },
  {
    name: "LM Studio",
    location: "Local",
    endpoint: "http://127.0.0.1:1234/v1",
    detail:
      "Load a model and start LM Studio’s local API server before connecting.",
  },
  {
    name: "OpenRouter",
    location: "Hosted",
    endpoint: "https://openrouter.ai/api/v1",
    detail:
      "Use your own API key and select a model. OpenRouter Free uses zero price ceilings.",
  },
  {
    name: "Custom",
    location: "Your endpoint",
    endpoint: "https://your-endpoint.example/v1",
    detail: "Enter the base URL and the model ID supported by your API.",
  },
];
const recipe =
  "Read this project’s instructions and inspect the relevant tests. Propose one small improvement. Show the files you would change before editing.";
const preview = (label, content) =>
  `<div class="station-preview"><div class="station-window"><div class="station-bar"><span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${label}</span><span class="sample-tag">Example</span></div><div class="station-body">${content}</div></div></div>`;
const copyButton = (target, label) =>
  `<button type="button" class="icon-button sample-copy" data-copy-text="${target}">${label}</button>`;
const chapters = [
  {
    id: "connect",
    short: "Connect",
    title: "Pick a model.",
    icon: CircuitBoard,
    tone: "peach",
    description:
      "Choose a server on your Mac or bring a key for a hosted model. Start with a short chat to check the connection.",
    link: "docs/providers/",
    action: "Compare model providers",
    display: preview(
      "Settings / Providers",
      `<div class="provider-tabs" role="tablist" aria-label="Model connection examples">${providers.map((p, i) => `<button id="provider-tab-${i}" type="button" role="tab" aria-controls="provider-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${p.name}</button>`).join("")}</div>
    ${providers.map((p, i) => `<div id="provider-${i}" class="provider-sample" role="tabpanel" aria-labelledby="provider-tab-${i}"${i ? " hidden" : ""}><div class="sample-row"><strong>${p.name}</strong><span class="sample-tag">${p.location}</span></div><p>${p.detail}</p><div class="copy-row"><code id="endpoint-${i}">${p.endpoint}</code>${copyButton("endpoint-" + i, "Copy URL")}</div></div>`).join("")}`,
    ),
  },
  {
    id: "open-project",
    short: "Open",
    title: "Open a project.",
    icon: FolderOpen,
    tone: "sage",
    description:
      "Point Ditto at a folder, choose Codex or Claude Code, and open a session in the project or a separate Git worktree.",
    link: "docs/harness/",
    action: "Choose a coding harness",
    display: preview(
      "Code / New session",
      `<div class="sample-project"><div class="sample-row"><strong>${icon(FolderOpen)} <span>example-project</span></strong><span class="sample-tag">Local folder</span></div><div class="sample-divider"></div><div class="sample-row"><span>Project instructions</span><code>AGENTS.md</code></div><div class="sample-row"><span>Harness</span><code>Codex</code></div><div class="sample-row"><span>Permission mode</span><code>Plan</code></div></div><div class="sample-prompts"><p id="project-starter">${recipe}</p>${copyButton("project-starter", "Copy starter prompt")}</div>`,
    ),
  },
  {
    id: "review",
    short: "Review",
    title: "See what changed.",
    icon: GitPullRequest,
    tone: "amber",
    description:
      "Review the diff and check the files before approving work. Keep the terminal and browser beside your session when they help.",
    link: "docs/workspace/",
    action: "Explore the side panel",
    display: preview(
      "Side panel / Changes",
      `<div class="sample-row file-row"><strong>${icon(GitPullRequest)} <span>src/greeting.ts</span></strong><span class="diff-count">+1 −1</span></div><pre class="diff-example"><code><span>  export function greet(name: string) {</span><del>−   return "Hello";</del><ins>+   return "Hello, " + name + "!";</ins><span>  }</span></code></pre><details class="sample-disclosure"><summary>What happens during review?</summary><p>Approval goes back to the active harness. Available permissions depend on the harness and permission mode you selected.</p></details>`,
    ),
  },
  {
    id: "extend",
    short: "Extend",
    title: "Bring your tools.",
    icon: Plug,
    tone: "rose",
    description:
      "Reuse skills, connect local MCP tools, and give the workspace a companion that responds to session activity.",
    link: "docs/extensions/",
    action: "Set up extensions and pets",
    display: preview(
      "Workspace / Plugins & companions",
      `<div class="tool-list"><div>${icon(Terminal)}<strong>Skills</strong><code>SKILL.md</code></div><div>${icon(Plug)}<strong>MCP tools</strong><code>stdio</code></div><div>${icon(Box)}<strong>Local plugins</strong><span class="sample-tag">Manifest</span></div><div>${icon(Laptop)}<strong>Mini &amp; Pets</strong><span class="sample-tag">Companions</span></div></div>`,
    ),
  },
];

export function homeProviders() {
  const brands = [
    ["ollama", "Ollama", "docs/providers/"],
    ["openrouter", "OpenRouter", "docs/providers/"],
    ["lm-studio", "LM Studio", "docs/providers/"],
    ["codex", "Codex", "docs/harness/"],
    ["claude-code", "Claude", "docs/harness/"],
    ["deepseek", "DeepSeek", "docs/providers/"],
    ["nvidia", "NVIDIA", "docs/providers/"],
    ["gemini", "Gemini", "docs/providers/"],
    ["opencode", "OpenCode", "docs/providers/"],
  ];
  return `<section class="provider-strip" data-provider-strip aria-labelledby="provider-strip-title"><div class="provider-strip-inner content-width" data-reveal="providers">
  <h2 id="provider-strip-title">Connects with</h2>
  <div class="provider-viewport" tabindex="0" role="region" aria-label="Model providers and coding harnesses">
    <div class="provider-track"><ul class="provider-group">${brands.map(([style, name, link]) => {
      const label = style === "nvidia" ? '<span><span class="provider-nvidia-initial">N</span>VIDIA</span>' : name;
      const accessibleName = style === "nvidia" ? ' aria-label="NVIDIA"' : "";
      return `<li><a class="provider-name provider-${style}" href="${link}"${accessibleName}>${label}</a></li>`;
    }).join("")}</ul></div>
  </div>
</div></section>`;
}

export function homeTour() {
  return `<section class="feature-section content-width" id="features">
  <div class="section-heading" data-reveal><div><div class="kicker">THE DITTO WORKSPACE</div><h2>Four parts. One desktop.</h2></div><p>Choose your own model, runtime, and tools. Keep the work in a project you control.</p></div>
  <div class="layer-grid">${chapters.map((c) => `<a class="layer-card tone-${c.tone}" data-reveal href="#${c.id}"><span class="layer-icon">${icon(c.icon, 25)}</span><strong>${c.short}</strong><span>${c.title}</span><span class="layer-arrow" aria-hidden="true">↘</span></a>`).join("")}</div>
</section>
<section class="content-width walkthrough" id="walkthrough" aria-labelledby="walkthrough-title">
 <div class="section-heading" data-reveal><div><div class="kicker">A WALKTHROUGH</div><h2 id="walkthrough-title">From first prompt to first change.</h2></div><p>Try the model picker, copy a starter prompt, and open a sample review.</p></div>
 <nav class="chapter-nav" aria-label="Walkthrough sections">${chapters.map((c, i) => `<a class="tone-${c.tone}" href="#${c.id}"${i === 0 ? ' aria-current="location"' : ""}><span>0${i + 1}</span> ${c.short}</a>`).join("")}<span class="chapter-progress" aria-hidden="true"></span></nav>
 <div class="chapter-list">${chapters.map((c, i) => `<article class="chapter tone-${c.tone}" id="${c.id}" data-chapter><div class="chapter-copy" data-reveal><div class="chapter-label"><span>0${i + 1}</span> ${c.short}</div><h3>${c.title}</h3><p>${c.description}</p><a class="button secondary" href="${c.link}">${c.action} <span aria-hidden="true">→</span></a></div><div class="chapter-demo" data-reveal="panel">${c.display}</div></article>`).join("")}</div>
</section>`;
}

export function homeEcosystem(repo, mark) {
  const node = (label, href, graphic) =>
    `<a class="stack-node" href="${href}">${graphic}<span>${label}</span><span aria-hidden="true">↗</span></a>`;
  return `<section class="stack-section" aria-labelledby="stack-title">
    <div class="content-width stack-inner">
     <div class="section-heading" data-reveal><div><div class="kicker">YOUR SETUP</div><h2 id="stack-title">Keep the tools you already like.</h2></div><p>One desktop workspace connects the pieces you choose.</p></div>
     <div class="stack-map" data-reveal><div class="stack-branches">
       <div class="stack-branch" data-side="left">${node("Model providers", "docs/providers/", icon(CircuitBoard))}</div>
       <div class="stack-branch" data-side="center">${node("Coding harnesses", "docs/harness/", icon(Workflow))}</div>
       <div class="stack-branch" data-side="right">${node("Skills & MCP", "docs/extensions/", icon(Plug))}</div>
     </div><div class="stack-hub">${mark}<span>Ditto Desktop</span></div></div>
     <div class="setup-actions"><details data-reveal><summary>Build Ditto from source</summary><pre><code id="source-setup">git clone ${repo}.git
cd claude-desktop-ditto
npm ci
npm run desktop</code></pre>${copyButton("source-setup", "Copy setup commands")}</details><details data-reveal><summary>See where your data goes</summary><p>Workspaces and conversation history live on your Mac. Hosted inference sends the prompt and selected context to the configured endpoint.</p><a href="docs/providers/#credentials-and-data">Read about providers and data →</a></details></div>
    </div>
  </section>
  <section class="community content-width" aria-labelledby="community-title"><div data-reveal><div class="kicker">OPEN SOURCE</div><h2 id="community-title">Build with us.</h2><p>Explore the MIT-licensed source, report an issue, or propose a change.</p></div>
  <div class="community-links" data-reveal>
    ${node("Explore the repository", repo, githubIcon())}
    ${node("Report an issue", repo + "/issues", icon(CircleDot))}
    ${node("Fork Ditto", repo + "/fork", icon(GitFork))}
  </div></section>`;
}

export function homeFooter(repo, mark, brand, base = "./") {
  const at = (url) => (/^(https?:|#)/.test(url) ? (url.startsWith("#") && base !== "./" ? base + url : url) : base + url);
  const groups = [
    [
      "Explore",
      [
        ["Workspace", "#workspace"],
        ["Walkthrough", "#walkthrough"],
        ["Get started", "docs/quickstart/"],
      ],
    ],
    [
      "Product",
      [
        ["Overview", "product/"],
        ["Code & harnesses", "code/"],
        ["Cowork", "cowork/"],
        ["Artifacts", "artifacts/"],
        ["Plugins & skills", "plugins/"],
      ],
    ],
    [
      "Ditto",
      [
        ["Pricing", "pricing/"],
        ["Download", "download/"],
        ["Privacy", "privacy/"],
        ["Community", "community/"],
      ],
    ],
    [
      "Documentation",
      [
        ["Installation", "docs/installation/"],
        ["Model providers", "docs/providers/"],
        ["Coding harnesses", "docs/harness/"],
      ],
    ],
    [
      "Open source",
      [
        ["GitHub", repo],
        ["Issues", repo + "/issues"],
        ["MIT license", repo + "/blob/main/LICENSE"],
      ],
    ],
  ];
  return `<section class="final-banner" data-reveal><div class="content-width final-cta"><div class="banner-copy"><div class="kicker">DITTO FOR MACOS</div><h2><span>Make it your</span> <span>workspace.</span></h2><p>Windows is under development.</p></div><div class="actions"><a class="button primary" href="${base}download/">Download for Mac →</a><a class="button secondary" href="${base}docs/quickstart/">Open the quickstart</a></div><div class="banner-mark" aria-hidden="true">${mark}</div></div></section></main>
  <footer class="home-footer">
    <div class="content-width">
      <div class="footer-main" data-reveal="footer-links">
        <div class="footer-identity">${brand(base)}<p>Open-source AI workspace for macOS.</p><span class="footer-badge"><span class="status-dot" aria-hidden="true"></span> Local-first · MIT</span></div>
        ${groups.map(([label, links]) => `<nav aria-label="${label}"><h2>${label}</h2>${links.map(([text, url]) => `<a href="${at(url)}"><span>${text}</span></a>`).join("")}</nav>`).join("")}
      </div>
      <div class="footer-base"><span class="footer-os">${icon(Check, 14)} Built for macOS</span><a class="footer-top-link" href="#top">Back to top <span aria-hidden="true">↑</span></a></div>
    </div>
    ${footerPlayground()}
  </footer>`;
}
