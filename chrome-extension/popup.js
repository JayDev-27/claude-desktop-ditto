const $ = (id) => document.getElementById(id);

async function render() {
  const { token, status, seen, sites, ask } = await chrome.storage.local.get({
    token: "",
    status: "",
    seen: 0,
    sites: [],
    ask: true,
  });
  const live = status === "connected" && Date.now() - seen < 40_000;
  $("dot").classList.toggle("on", live);
  $("status").textContent = live
    ? "Connected to Ditto"
    : status && status !== "connected"
      ? status
      : token
        ? "Waiting for Ditto…"
        : "Not paired yet.";
  $("askToggle").checked = ask;
  $("sites-box").hidden = !sites.length;
  $("sites").replaceChildren(
    ...sites.map((site) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.textContent = "Remove";
      b.onclick = () => chrome.storage.local.set({ sites: sites.filter((s) => s !== site) }).then(render);
      li.append(site, b);
      return li;
    }),
  );
  const { pending } = await chrome.storage.session.get("pending");
  $("ask").hidden = !pending;
  if (pending) $("ask-site").textContent = pending.site;
}

async function answer(allow) {
  const { pending } = await chrome.storage.session.get("pending");
  if (!pending) return;
  if (allow) {
    const { sites } = await chrome.storage.local.get({ sites: [] });
    if (!sites.includes(pending.site)) await chrome.storage.local.set({ sites: [...sites, pending.site] });
  }
  await chrome.storage.session.set({ answer: { id: pending.id, allow } });
  render();
}

$("save").onclick = async () => {
  const token = $("token").value.trim();
  if (!token) return;
  await chrome.storage.local.set({ token, status: "" });
  $("token").value = "";
  setTimeout(render, 800);
};
$("askToggle").onchange = (e) => chrome.storage.local.set({ ask: e.target.checked });
$("allow").onclick = () => answer(true);
$("deny").onclick = () => answer(false);
chrome.storage.onChanged.addListener(render);
render();
