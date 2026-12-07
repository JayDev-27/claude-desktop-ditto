// Functions injected into pages with chrome.scripting. Each must stand alone:
// Chrome serialises the function, so nothing outside it is available.

/** Title, URL, readable text, and the links, buttons and fields with refs. */
export function readPage() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const label = (el) =>
    (
      el.getAttribute("aria-label") ||
      (el.labels && el.labels[0] && el.labels[0].innerText) ||
      el.getAttribute("placeholder") ||
      el.getAttribute("title") ||
      el.getAttribute("alt") ||
      el.innerText ||
      el.value ||
      el.getAttribute("name") ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
  document.querySelectorAll("[data-ditto-ref]").forEach((el) => el.removeAttribute("data-ditto-ref"));
  const selector =
    'a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [contenteditable=""], [contenteditable=true]';
  const elements = [];
  let ref = 0;
  for (const el of document.querySelectorAll(selector)) {
    if (!visible(el) || el.disabled) continue;
    ref++;
    el.setAttribute("data-ditto-ref", String(ref));
    const tag = el.tagName.toLowerCase();
    const item = {
      ref,
      kind: el.getAttribute("role") || (tag === "input" ? el.type || "text" : tag),
      label: label(el),
    };
    if (tag === "a") item.href = el.href;
    if (tag === "input" || tag === "textarea") item.value = (el.value || "").slice(0, 120);
    elements.push(item);
    if (ref >= 400) break;
  }
  return {
    title: document.title,
    url: location.href,
    text: (document.body ? document.body.innerText : "").slice(0, 60000),
    elements,
  };
}

/** Clicks the element with this ref. */
export function clickRef(ref) {
  const el = document.querySelector(`[data-ditto-ref="${ref}"]`);
  if (!el) return { error: "That element is gone. Read the page again for fresh refs." };
  el.scrollIntoView({ block: "center" });
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"])
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  el.click();
  return { clicked: (el.innerText || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 80) };
}

/** Types into the field with this ref, so frameworks see the change; submit presses Enter. */
export function typeRef(ref, text, submit) {
  const el = document.querySelector(`[data-ditto-ref="${ref}"]`);
  if (!el) return { error: "That field is gone. Read the page again for fresh refs." };
  el.scrollIntoView({ block: "center" });
  el.focus();
  if (el.isContentEditable) {
    document.execCommand("selectAll", false);
    document.execCommand("insertText", false, text);
  } else {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value");
    if (setter && setter.set) setter.set.call(el, text);
    else el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (submit) {
    const opts = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    const go = el.dispatchEvent(new KeyboardEvent("keydown", opts));
    el.dispatchEvent(new KeyboardEvent("keypress", opts));
    el.dispatchEvent(new KeyboardEvent("keyup", opts));
    if (go && el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
  }
  return { typed: text.length, submitted: !!submit };
}
