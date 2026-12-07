// Asks Ditto (on this Mac) for commands and runs them in your tabs. Ditto only
// sends commands you started in a chat; each new site needs your OK first.
import { readPage, clickRef, typeRef } from "./page.js";

const BRIDGE = "http://127.0.0.1:47613";
const ASK_TIMEOUT = 40_000;
let running = false;
let again = false;

const settings = () => chrome.storage.local.get({ token: "", sites: [], ask: true });

async function tabFor(args) {
  if (args && Number.isInteger(args.tab_id)) return chrome.tabs.get(args.tab_id);
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) throw new Error("There's no open tab.");
  return tab;
}

const siteOf = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname : null;
  } catch {
    return null;
  }
};

/** Waits for you to allow or deny Ditto on a site, in the extension's popup. */
async function approve(url) {
  const site = siteOf(url);
  if (!site) throw new Error("Ditto can only work on web pages (http or https).");
  const { sites, ask } = await settings();
  if (!ask || sites.includes(site)) return;
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ pending: { id, site } });
  await chrome.action.setBadgeText({ text: "?" });
  await chrome.action.setBadgeBackgroundColor({ color: "#d97757" });
  chrome.action.openPopup?.().catch(() => {});
  try {
    const answer = await new Promise((resolve) => {
      const timer = setTimeout(() => done("timeout"), ASK_TIMEOUT);
      function done(v) {
        clearTimeout(timer);
        chrome.storage.onChanged.removeListener(listen);
        resolve(v);
      }
      function listen(changes, area) {
        const a = area === "session" && changes.answer && changes.answer.newValue;
        if (a && a.id === id) done(a.allow ? "allow" : "deny");
      }
      chrome.storage.onChanged.addListener(listen);
    });
    if (answer === "timeout")
      throw new Error(`Nobody allowed Ditto on ${site}. Click the Ditto extension in Chrome to allow it.`);
    if (answer === "deny") throw new Error(`You didn't allow Ditto on ${site}.`);
  } finally {
    await chrome.storage.session.remove(["pending", "answer"]);
    await chrome.action.setBadgeText({ text: "" });
  }
}

async function inTab(tab, func, args = []) {
  await approve(tab.url);
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  const value = res && res.result;
  if (value && value.error) throw new Error(value.error);
  return value;
}

const settle = (tabId) =>
  new Promise((resolve) => {
    const timer = setTimeout(finish, 15_000);
    function finish() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(watch);
      resolve();
    }
    function watch(id, info) {
      if (id === tabId && info.status === "complete") finish();
    }
    chrome.tabs.onUpdated.addListener(watch);
  });

const describe = (t) => ({ tab_id: t.id, title: t.title, url: t.url, active: t.active });

const commands = {
  async tabs() {
    return (await chrome.tabs.query({})).map(describe);
  },
  async open({ url }) {
    await approve(url);
    const tab = await chrome.tabs.create({ url });
    await settle(tab.id);
    return describe(await chrome.tabs.get(tab.id));
  },
  async navigate(args) {
    const tab = await tabFor(args);
    await approve(args.url);
    await chrome.tabs.update(tab.id, { url: args.url });
    await settle(tab.id);
    return describe(await chrome.tabs.get(tab.id));
  },
  async read(args) {
    const page = await inTab(await tabFor(args), readPage);
    const list = page.elements
      .map((e) => `[${e.ref}] ${e.kind} "${e.label}"${e.href ? ` → ${e.href}` : ""}${e.value ? ` = "${e.value}"` : ""}`)
      .join("\n");
    return `# ${page.title}\n${page.url}\n\n${page.text}\n\n## What you can use\n${list || "(nothing)"}`;
  },
  async click(args) {
    return inTab(await tabFor(args), clickRef, [args.ref]);
  },
  async type(args) {
    return inTab(await tabFor(args), typeRef, [args.ref, String(args.text ?? ""), !!args.submit]);
  },
};

async function call(path, init = {}) {
  const { token } = await settings();
  if (!token) throw new Error("not paired");
  return fetch(BRIDGE + path, { ...init, headers: { "x-ditto-token": token, "content-type": "application/json" } });
}

/** Long-polls Ditto for commands while it's running and the extension is paired. */
async function loop() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  again = false;
  try {
    for (;;) {
      const r = await call("/ext/next");
      if (r.status === 401) {
        await chrome.storage.local.set({ status: "Wrong token. Copy it again from Ditto." });
        return;
      }
      await chrome.storage.local.set({ status: "connected", seen: Date.now() });
      if (r.status !== 200) continue;
      const job = await r.json();
      let answer;
      try {
        const run = commands[job.command];
        if (!run) throw new Error(`Unknown command ${job.command}.`);
        answer = { id: job.id, ok: true, value: await run(job.args || {}) };
      } catch (e) {
        answer = { id: job.id, ok: false, error: String(e.message || e) };
      }
      await call("/ext/result", { method: "POST", body: JSON.stringify(answer) });
    }
  } catch (e) {
    const status = String(e.message) === "not paired" ? "Not paired yet." : "Ditto isn't running.";
    await chrome.storage.local.set({ status });
  } finally {
    running = false;
    if (again) loop();
  }
}

chrome.alarms.create("poll", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(loop);
chrome.runtime.onStartup.addListener(loop);
chrome.runtime.onInstalled.addListener(loop);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.token) loop();
});
loop();
