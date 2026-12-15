// Ditto's product pages: one data object per page, rendered by build.mjs.
// Images in site/art were generated with Codex; videos in site/video with Gemini.

const e = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Product menu in the header, in order. */
export const productNav = [
  ["product", "Overview", "Everything Ditto does, in one tour"],
  ["code", "Code & harnesses", "Five coding agents, one workspace"],
  ["duet", "Ditto Duet", "A companion with channels, tasks and calls"],
  ["artifacts", "Artifacts", "Documents, apps and diagrams beside the chat"],
  ["plugins", "Plugins & skills", "Connectors, skills, plugins and slash commands"],
];
export const topNav = [
  ["pricing", "Pricing"],
  ["download", "Download"],
  ["privacy", "Privacy"],
  ["community", "Community"],
];

/** Request sizes measured on December 6 (see docs/coverage.md). */
const harnessBytes = [
  ["Ditto Code", 10.9, "ditto"],
  ["DeepSeek Harness", 26.8],
  ["OpenCode", 42.7],
  ["Claude Code", 51.0],
  ["Codex", 226.0],
];

export const pages = [
  {
    slug: "product",
    title: "Ditto — Product overview",
    description: "Chat, code and hand off work on your Mac with the models you choose.",
    kicker: "PRODUCT OVERVIEW",
    headline: ["One workspace.", "Every model you use."],
    lede: "Ditto puts Chat, Code and Ditto Duet in one native app. Bring a local model, a hosted provider, or the coding agent you already trust.",
    art: "product-hero",
    video: "product-hero",
    alt: "A voxel cat sits beside a glowing laptop showing a chat and code",
    stats: [
      ["5", "coding harnesses"],
      ["2", "modes: Chat and Code"],
      ["0", "accounts required to start"],
      ["100%", "open source, MIT"],
    ],
    story: {
      kicker: "HOW IT FLOWS",
      title: "From a question to a shipped change.",
      steps: [
        ["Ask in Chat", "Pick a style, turn on Extended thinking or Web search, attach files or a screenshot, and get an answer you can retry on another model."],
        ["Open a project in Code", "Choose a folder and a harness. Ditto streams each step, asks before risky actions, and ends with a recap whose buttons answer the agent."],
        ["Hand off in Ditto Duet", "Give your companion a task or a check-in. It works on it and asks for your OK before acting for you."],
        ["Keep what matters", "Artifacts, branches of a conversation and every version of a reply stay on your Mac."],
      ],
    },
    features: [
      ["artifacts-hero", "Artifacts beside the chat", "Documents, diagrams and small apps open in a side panel you can copy, download or keep refining.", "artifacts"],
      ["code-hero", "Five coding agents", "OpenCode, Claude Code, Codex, DeepSeek Harness and Ditto Code all run inside the same workspace.", "code"],
      ["plugins-hero", "Plugins, skills and connectors", "Add MCP servers, Claude Code skills and plugins, and call them with slash commands.", "plugins"],
    ],
    cards: {
      kicker: "THE DETAILS",
      title: "Built like a desktop app, not a web page.",
      items: [
        ["⌥Space Quick entry", "Ask from any app. Enter starts a new chat in Ditto."],
        ["⌘F Find", "Search the open conversation with highlighted matches."],
        ["Reply versions", "Retry or edit and flip between versions with ‹ 2 / 2 ›."],
        ["Message queue", "Keep typing while a turn runs; messages go out in order."],
        ["Right-click sessions", "Pin, rename, fork, open in a window or delete."],
        ["Zoom", "⌘= / ⌘- scale the whole interface, saved per Mac."],
        ["Conversation outline", "Ticks at the right edge; hover to read, click to jump."],
        ["Read aloud", "Hear any reply in a natural voice from your Mac."],
        ["Remote Control", "Follow and steer sessions from your phone over Wi-Fi."],
      ],
    },
  },
  {
    slug: "code",
    title: "Ditto — Code & harnesses",
    description: "Run OpenCode, Claude Code, Codex, DeepSeek Harness or Ditto Code in one workspace.",
    kicker: "CODE & HARNESSES",
    headline: ["Five agents.", "One place to ship."],
    lede: "Pick the coding harness for the job. Ditto gives each one the same terminal, diff view, permission cards and session history.",
    art: "code-hero",
    alt: "Five voxel cats at five workstations, coding side by side",
    harnesses: [
      ["OpenCode", "Default", "OpenCode with its free models. No account needed."],
      ["Claude Code", "", "Your skills, plugins, hooks, slash commands and MCP servers."],
      ["Codex", "", "OpenAI's Codex App Server with your ChatGPT login."],
      ["DeepSeek Harness", "New", "DeepSeek AI's plugin-based agent, over the Agent Client Protocol, on your selected provider."],
      ["Ditto Code", "New", "Ditto's own agent on Pi: permission cards, read-only plan mode and trimmed tool output."],
    ],
    bars: {
      kicker: "MEASURED, NOT CLAIMED",
      title: "Ditto Code sends the smallest requests.",
      note: "Bytes in the largest single request for the same task (read a file and repeat it), through Ditto's gateway on December 6. Roughly four bytes make a token.",
      rows: harnessBytes,
    },
    story: {
      kicker: "DITTO CODE",
      title: "The best parts of every harness, on a tiny core.",
      steps: [
        ["Pi at the core", "A minimal, fast agent loop with seven tools: read, bash, edit, write, grep, find and ls."],
        ["Claude Code's permission modes", "Manual, Accept edits, Plan and Auto. Each risky step becomes an approval card in Ditto."],
        ["Codex-style plan mode", "Plan declares only read tools, so the agent can explore but cannot change a thing."],
        ["Built to save tokens", "Long tool output is cut to its head and tail, replies stay terse and the conversation compacts itself."],
      ],
    },
    cards: {
      kicker: "IN EVERY SESSION",
      title: "Tools that come with the workspace.",
      items: [
        ["Terminal", "A real shell beside the chat, toggled with Ctrl+`."],
        ["Diff comments", "Comment on any line, then send the review to the chat."],
        ["Worktrees", "Start a session on a fresh git worktree."],
        ["Browser panel", "Preview your app while the agent works."],
        ["Effort", "Low to max reasoning for harnesses that support it."],
        ["Sessions", "Resume, fork or open any session in its own window."],
        ["Restore code", "Put the files back the way they were before any message."],
        ["Recaps that ask", "Each turn ends with a recap and buttons for your decision."],
        ["Cloud sessions", "Run the agent on your SSH server or a GitHub Codespace."],
      ],
    },
  },
  {
    slug: "duet",
    title: "Ditto — Ditto Duet",
    description: "A companion with its own channels, tasks, check-ins and calls.",
    kicker: "DITTO DUET",
    headline: ["A companion that", "keeps up with you."],
    lede: "Ditto Duet gives you a companion with its own channels. Talk things through, hand off tasks, schedule check-ins and make documents together, with the model and voice you choose.",
    art: "cowork-hero",
    alt: "A voxel cat sorts flying documents into tidy stacks",
    features: [
      ["cowork-hero", "Hand off a task", "Add tasks, mark what matters and ask for a few suggestions for the week. Anything your companion does for you waits for your OK."],
      ["artifacts-hero", "Make things together", "Start a document, slide deck, spreadsheet, web page or diagram from a short brief."],
      ["plugins-hero", "Plugins and connectors", "Connect apps from the Plugins sheet and disconnect them from Connected. Each connector call shows the exact request before it runs."],
    ],
    cards: {
      kicker: "IN EVERY CHANNEL",
      title: "Small things that add up.",
      items: [
        ["Check-ins", "Schedule a check-in, or pause them until you write again."],
        ["Calls", "Call your companion, with captions, mute and a switch to typing."],
        ["Your model", "Pick the model for messages, calls and check-ins."],
        ["Pixel pets", "Choose a built-in pet or import your own sprite sheet."],
      ],
    },
  },
  {
    slug: "artifacts",
    title: "Ditto — Artifacts",
    description: "Documents, diagrams and small apps open beside the conversation.",
    kicker: "ARTIFACTS",
    headline: ["Make things,", "not just answers."],
    lede: "When a reply is a document, a diagram or a small app, Ditto opens it in a panel beside the chat. Keep refining it, then copy or download it.",
    art: "artifacts-hero",
    alt: "Translucent cards with a document, chart and web page rise from a laptop",
    story: {
      kicker: "HOW ARTIFACTS WORK",
      title: "One conversation, a growing piece of work.",
      steps: [
        ["Ask for something you can keep", "A project brief, a flowchart, a landing page, a table."],
        ["See it render", "Markdown, HTML and diagrams render in the side panel as they stream."],
        ["Refine it", "Ask for changes; each version stays in the conversation."],
        ["Take it with you", "Copy, download, or find it later in the Artifacts library."],
      ],
    },
    cards: {
      kicker: "STARTERS",
      title: "Templates that set the shape.",
      items: [
        ["Project brief", "Goals, scope and next steps."],
        ["Flowchart", "A Mermaid diagram of any process."],
        ["Web page", "A single-file HTML prototype."],
        ["Comparison", "A table that weighs the options."],
      ],
    },
  },
  {
    slug: "plugins",
    title: "Ditto — Plugins & skills",
    description: "Connect MCP servers, skills and plugins and call them with slash commands.",
    kicker: "PLUGINS & SKILLS",
    headline: ["Plug in", "what you already use."],
    lede: "Ditto reads your Claude Code skills, plugins and MCP servers, and adds its own connectors. Call any of them with a slash command.",
    art: "plugins-hero",
    alt: "A voxel cat plugs a cable into a glowing modular wall",
    features: [
      ["plugins-hero", "MCP connectors", "Browse about 40 remote connectors such as Linear and Notion, or add your own MCP server. Their tools show up in every harness that supports them."],
      ["code-hero", "Skills", "Reusable instructions the model loads when a task needs them, from your Claude Code setup or your own folder."],
      ["community-hero", "Plugins", "Bundles of commands, skills and hooks. Browse, enable or import one from a folder."],
    ],
    cards: {
      kicker: "SLASH COMMANDS",
      title: "Type / to reach everything.",
      items: [
        ["/btw", "Ask a side question without changing the session."],
        ["/compact", "Summarize the conversation to save context."],
        ["/review", "Review the current diff."],
        ["/init", "Write project instructions for the agent."],
      ],
    },
  },
  {
    slug: "pricing",
    title: "Ditto — Pricing",
    description: "Ditto is free and open source. You pay only the providers you choose.",
    kicker: "PRICING",
    headline: ["Free.", "Open source. For good."],
    lede: "Ditto costs nothing. Use free models, run local models on your Mac, or bring a provider key and pay that provider directly.",
    art: "pricing-hero",
    alt: "A voxel cat opens a gift box full of glowing tools",
    plans: [
      ["Free models", "$0", ["OpenCode's free models", "OpenRouter free tier", "No account in Ditto"]],
      ["Local models", "$0", ["Ollama or LM Studio", "Runs fully on your Mac", "Works offline"]],
      ["Your provider", "Provider rates", ["OpenRouter, OpenAI-compatible and more", "Keys stay on your Mac", "Pay the provider directly"]],
    ],
    cards: {
      kicker: "QUESTIONS",
      title: "What people ask.",
      items: [
        ["Is there a paid plan?", "No. Ditto is MIT licensed."],
        ["Do I need Claude or ChatGPT?", "No. They are optional harness logins."],
        ["Who sees my key?", "Only your Mac and the provider you chose."],
        ["Can my team use it?", "Yes. Build it and share it freely."],
      ],
    },
  },
  {
    slug: "download",
    title: "Ditto — Download for macOS",
    description: "Download Ditto 0.1.0 for Apple silicon Macs, or build it from source.",
    kicker: "DOWNLOAD · VERSION 0.1.0",
    headline: ["Ditto for", "your Mac."],
    lede: "The latest packaged release is Ditto 0.1.0 for Apple silicon. Build from source to try Companion and Explore.",
    art: "download-hero",
    alt: "A glowing app icon floats above a laptop",
    primary: ["Download Ditto 0.1.0", "https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg"],
    release: {
      version: "0.1.0",
      file: "Ditto_0.1.0_aarch64.dmg",
      size: "77 MiB",
      url: "https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg",
      notes: "https://github.com/JayDev-27/claude-desktop-ditto/releases/tag/v0.1.0",
      date: "December 9, 2026",
    },
    steps: [
      ["Get the code", "git clone https://github.com/JayDev-27/claude-desktop-ditto.git"],
      ["Install dependencies", "cd claude-desktop-ditto && npm ci"],
      ["Build the app", "npm run bundle"],
      ["Open it", "open src-tauri/target/release/bundle/macos/Ditto.app"],
    ],
    cards: {
      kicker: "REQUIREMENTS",
      title: "What you need.",
      items: [
        ["macOS", "Apple silicon (M1 or later) for the download. On an Intel Mac, build from source."],
        ["A model", "Free, local or your own provider."],
        ["Agents (optional)", "Install OpenCode, Claude Code, Codex, DeepSeek Harness or Ditto Code from Settings → Code."],
        ["To build", "Node.js 22.12 or newer and stable Rust."],
      ],
    },
  },
  {
    slug: "privacy",
    title: "Ditto — Privacy",
    description: "Your conversations, keys and feedback stay on your Mac.",
    kicker: "PRIVACY",
    headline: ["Local first.", "Yours by default."],
    lede: "Ditto has no server of its own. Conversations live on your Mac, and requests go straight from your Mac to the provider you picked.",
    art: "privacy-hero",
    alt: "A voxel cat guards a locked wooden chest",
    cards: {
      kicker: "WHAT STAYS ON YOUR MAC",
      title: "Nothing to sign up for.",
      items: [
        ["Conversations", "Saved in Ditto's support folder on this Mac."],
        ["Provider keys", "A private file only your user account can read."],
        ["Feedback", "Thumbs and notes stay with the conversation. Nothing is sent."],
        ["Per-session gateway", "Each harness talks to a local gateway with a one-time token."],
        ["Incognito chats", "Not saved when you close them."],
        ["Open source", "Every line is on GitHub to read."],
        ["Remote Control", "Your phone pairs over local Wi-Fi with a code. No relay server."],
        ["Cloud sessions", "Run only on the SSH server or Codespace you add, with your own keys."],
      ],
    },
  },
  {
    slug: "community",
    title: "Ditto — Community",
    description: "Build Ditto with us on GitHub.",
    kicker: "COMMUNITY",
    headline: ["Made in the open.", "Shaped by its users."],
    lede: "Ditto is an MIT-licensed project on GitHub. Report a bug, suggest a feature, or send a pull request.",
    art: "community-hero",
    alt: "Voxel cats around a table with laptops, sharing ideas",
    cards: {
      kicker: "GET INVOLVED",
      title: "Ways to help.",
      items: [
        ["Star the repo", "It helps others find Ditto."],
        ["Open an issue", "Bugs, ideas and questions."],
        ["Send a pull request", "Read the coverage doc first."],
        ["Share a plugin", "Skills and connectors others can use."],
      ],
    },
  },
];

const words = (line) =>
  e(line)
    .split(" ")
    .map((w, i) => `<span class="w"><span style="--i:${i}">${w}</span></span>`)
    .join(" ");

/** The header shared by the landing page and every product page. */
export function siteHeader(base, brand, repo, repoApi, current = "", stars) {
  const snapshot = /^\d+$/.test(stars ?? "") && Number.isSafeInteger(Number(stars)) ? ` data-stars-snapshot="${stars}"` : "";
  const navLink = (slug, label) => `<a href="${base}${slug}/"${current === slug ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<div class="scroll-progress" data-progress aria-hidden="true"></div>
<header class="site-header"><div class="header-inner">${brand(base)}
<nav aria-label="Main navigation" class="main-nav">
<div class="nav-drop"><button type="button" aria-expanded="false" aria-controls="product-menu" data-drop>Product <span aria-hidden="true">▾</span></button>
<div class="drop-panel" id="product-menu" hidden>${productNav.map(([slug, name, help]) => navLink(slug, `<strong>${e(name)}</strong><small>${e(help)}</small>`)).join("")}
<div class="drop-mobile-links">${topNav.map(([slug, name]) => navLink(slug, `<strong>${e(name)}</strong>`)).join("")}</div></div></div>
${topNav.map(([slug, name]) => navLink(slug, e(name))).join("")}<a class="docs-nav-link" href="${base}docs/" target="_self"${current === "docs" ? ' aria-current="location"' : ""}>Docs</a></nav>
<div class="header-actions"><a class="github-link" href="${repo}" data-repo-api="${repoApi}"${snapshot} aria-label="Ditto on GitHub"><img src="${base}media/github-mark.png" alt="" width="18" height="18"><span data-repo-stars aria-hidden="true"></span></a><a class="button primary small" href="${base}download/">Download →</a></div></div></header>`;
}

/** One product page's main content. */
export function pageBody(p, base) {
  const img = (name, alt, cls = "") =>
    `<img class="${cls}" src="${base}art/${name}.webp" alt="${e(alt)}" width="1600" height="900" loading="lazy" decoding="async">`;
  const out = [];
  out.push(`<section class="page-hero" data-page-hero>
<div class="content-width page-hero-copy"><span class="eyebrow" data-rise><span class="status-dot"></span> ${e(p.kicker)}</span>
<h1 class="split">${p.headline.map((l, i) => `<span class="line${i ? " em" : ""}">${words(l)}</span>`).join("")}</h1>
<p data-rise>${e(p.lede)}</p>
<div class="actions" data-rise>${p.primary ? `<a class="button primary" href="${p.primary[1]}">${e(p.primary[0])} <span aria-hidden="true">↓</span></a>` : `<a class="button primary" href="${base}download/">Get Ditto for Mac →</a>`}<a class="button secondary" href="${base}docs/" target="_self">Read the docs <span aria-hidden="true">→</span></a></div></div>
<figure class="page-hero-art" data-tilt>${p.video ? `<video class="hero-video" data-autoplay muted loop playsinline preload="none" poster="${base}video/${p.video}.webp" aria-label="${e(p.alt)}"><source src="${base}video/${p.video}.mp4" type="video/mp4"></video>` : img(p.art, p.alt, "hero-img")}<div class="art-glow" aria-hidden="true"></div></figure>
</section>`);
  if (p.stats)
    out.push(`<section class="content-width stat-row" data-reveal>${p.stats.map(([n, l]) => `<div class="stat"><strong data-count="${e(n)}">${e(n)}</strong><span>${e(l)}</span></div>`).join("")}</section>`);
  if (p.harnesses)
    out.push(`<section class="content-width harness-list"><div class="section-heading" data-reveal><div><div class="kicker">THE FIVE</div><h2>Choose in Settings → Code.</h2></div><p>OpenCode is the default. Switch any time; each session remembers its harness.</p></div>
<ol>${p.harnesses.map(([n, tag, d], i) => `<li data-reveal style="--d:${i}"><span class="num">${String(i + 1).padStart(2, "0")}</span><div><h3>${e(n)}${tag ? ` <em>${e(tag)}</em>` : ""}</h3><p>${e(d)}</p></div></li>`).join("")}</ol></section>`);
  if (p.bars) {
    const max = Math.max(...p.bars.rows.map((r) => r[1]));
    out.push(`<section class="content-width bars" data-bars><div class="section-heading" data-reveal><div><div class="kicker">${e(p.bars.kicker)}</div><h2>${e(p.bars.title)}</h2></div><p>${e(p.bars.note)}</p></div>
<div class="bar-rows">${p.bars.rows.map(([n, kb, hl]) => `<div class="bar${hl ? " hl" : ""}"><span class="bar-name">${e(n)}</span><span class="bar-track"><span class="bar-fill" style="--w:${((kb / max) * 100).toFixed(1)}%"></span></span><span class="bar-val">${kb.toFixed(1)} KB</span></div>`).join("")}</div></section>`);
  }
  if (p.story)
    out.push(`<section class="content-width story" data-story><div class="story-copy"><div class="kicker" data-reveal>${e(p.story.kicker)}</div><h2 data-reveal>${e(p.story.title)}</h2>
${p.story.steps.map(([t, d], i) => `<article class="story-step" data-step="${i}"><span class="num">${String(i + 1).padStart(2, "0")}</span><h3>${e(t)}</h3><p>${e(d)}</p></article>`).join("")}</div>
<div class="story-visual" aria-hidden="true"><div class="story-sticky">${img(p.art, "", "story-img")}<div class="story-dots">${p.story.steps.map((_, i) => `<i data-dot="${i}"></i>`).join("")}</div><div class="story-caption" data-story-caption>${e(p.story.steps[0][0])}</div></div></div></section>`);
  if (p.features)
    out.push(`<section class="content-width feature-rows">${p.features.map(([art, t, d, link], i) => `<article class="feature-row${i % 2 ? " flip" : ""}" data-reveal><figure class="feature-art${art === p.art ? " same-as-hero" : ""}" data-parallax>${img(art, t)}</figure><div class="feature-copy"><span class="num">${String(i + 1).padStart(2, "0")}</span><h2>${e(t)}</h2><p>${e(d)}</p>${link ? `<a class="text-link" href="${base}${link}/">Explore ${e(t.toLowerCase())} →</a>` : ""}</div></article>`).join("")}</section>`);
  if (p.plans)
    out.push(`<section class="content-width plans">${p.plans.map(([n, price, items], i) => `<article class="plan${i === 0 ? " hl" : ""}" data-reveal style="--d:${i}"><h3>${e(n)}</h3><strong class="price">${e(price)}</strong><ul>${items.map((x) => `<li>${e(x)}</li>`).join("")}</ul></article>`).join("")}</section>`);
  if (p.release) {
    const r = p.release;
    out.push(`<section class="content-width release-card" data-reveal><div class="release-meta"><span class="kicker">LATEST RELEASE</span><h2>Ditto ${e(r.version)}</h2><p>${e(r.date)} · Apple silicon · ${e(r.size)}</p></div><div class="release-actions"><a class="button primary" href="${r.url}">Download .dmg <span aria-hidden="true">↓</span></a><a class="button secondary" href="${r.notes}">Release notes <span aria-hidden="true">↗</span></a></div><p class="release-note"><strong>First open:</strong> this build isn’t signed or notarized yet, so macOS warns you. Right-click Ditto in Applications, choose <b>Open</b>, then confirm. If macOS says the app is damaged, run <code>xattr -dr com.apple.quarantine /Applications/Ditto.app</code> once.</p></section>`);
  }
  if (p.steps)
    out.push(`<section class="content-width install-steps"><div class="section-heading" data-reveal><div><div class="kicker">${p.release ? "FROM SOURCE" : "FOUR STEPS"}</div><h2>${p.release ? "Or build it yourself." : "Build it in minutes."}</h2></div><p>Commands copy with one click.</p></div><ol>${p.steps.map(([t, cmd], i) => `<li data-reveal style="--d:${i}"><span class="num">${i + 1}</span><div><h3>${e(t)}</h3><div class="cmd"><code>${e(cmd)}</code><button type="button" data-copy="${e(cmd)}" aria-label="Copy command: ${e(t)}">Copy</button></div></div></li>`).join("")}</ol></section>`);
  if (p.cards)
    out.push(`<section class="content-width card-grid"><div class="section-heading" data-reveal><div><div class="kicker">${e(p.cards.kicker)}</div><h2>${e(p.cards.title)}</h2></div></div><div class="cards">${p.cards.items.map(([t, d], i) => `<article class="card" data-reveal data-glow style="--d:${i % 3}"><h3>${e(t)}</h3><p>${e(d)}</p></article>`).join("")}</div></section>`);
  const others = productNav.filter(([s]) => s !== p.slug).slice(0, 4);
  out.push(`<section class="content-width more-pages" data-reveal><div class="kicker">KEEP EXPLORING</div><div class="more-grid">${others.map(([s, n, h]) => `<a href="${base}${s}/" data-glow><strong>${e(n)}</strong><small>${e(h)}</small><span aria-hidden="true">→</span></a>`).join("")}</div></section>`);
  return out.join("\n");
}
