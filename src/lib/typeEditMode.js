// Runs only when the site is shown inside the CMS's Typography view (an iframe with ?cms-type=1).
// Hovering text shows which kind of text it is; clicking picks it for the CMS to style. Links don't navigate.
// The CMS sends the typography you're editing, so the page shows it live.
import { ROLES, applyType } from "./typography";

const LABEL = Object.fromEntries(ROLES.map((r) => [r.id, r.label]));

// Which CSS rules belong to which kind of text: any rule using --t-<role>-… (see src/styles/global.css)
function roleSelectors() {
  const map = {};
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && !rule.selectorText) walk(rule.cssRules); // @media
      if (!rule.selectorText) continue;
      const m = rule.cssText.match(/--t-([a-z0-9]+)-/);
      if (!m || !LABEL[m[1]]) continue;
      for (const sel of rule.selectorText.split(",").map((s) => s.trim())) {
        if (sel === "body" || sel === "html" || sel.startsWith(".type-sample")) continue;
        (map[m[1]] ||= new Set()).add(sel);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules);
    } catch {
      /* another site's stylesheet */
    }
  }
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, [...v].join(",")]));
}

export function start() {
  const html = document.documentElement;
  html.classList.add("type-edit");
  const style = document.createElement("style");
  style.textContent = `
    html.type-edit, html.type-edit * { cursor: default !important; }
    html.type-edit .pixel-cursor { display: none !important; }
    .type-edit-box { position: fixed; z-index: 100000; pointer-events: none; outline: 2px solid #3b6cf6; outline-offset: 2px; border-radius: 2px; }
    .type-edit-tag { position: fixed; z-index: 100001; pointer-events: none; padding: 3px 7px; border-radius: 4px; background: #3b6cf6; color: #fff;
      font: 500 11px/1.3 system-ui, sans-serif; white-space: nowrap; }
    [data-type-sel] { outline: 1px dashed rgba(59, 108, 246, 0.7) !important; outline-offset: 2px; }
  `;
  document.head.appendChild(style);
  const box = Object.assign(document.createElement("div"), { className: "type-edit-box" });
  const tag = Object.assign(document.createElement("div"), { className: "type-edit-tag" });
  box.hidden = tag.hidden = true;
  document.body.append(box, tag);

  let sels = roleSelectors();
  let selected = null;
  const send = (msg) => window.parent.postMessage(msg, window.location.origin);

  // nearest element (from the target up) that is some kind of text
  const roleAt = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      for (const [role, sel] of Object.entries(sels)) {
        try {
          if (n.matches(sel)) return { role, el: n };
        } catch {
          /* odd selector */
        }
      }
    }
    return null;
  };
  const count = (role) => (sels[role] ? document.querySelectorAll(sels[role]).length : 0);

  const mark = () => {
    document.querySelectorAll("[data-type-sel]").forEach((n) => n.removeAttribute("data-type-sel"));
    if (selected && sels[selected]) document.querySelectorAll(sels[selected]).forEach((n) => n.setAttribute("data-type-sel", ""));
  };
  // what each kind of text actually measures right now (its main text, else the first one on the page)
  const PRIMARY = Object.fromEntries(ROLES.map((r) => [r.id, r.primary]));
  const metrics = () => {
    const out = {};
    for (const role of Object.keys(LABEL)) {
      const el = (PRIMARY[role] && document.querySelector(PRIMARY[role])) || (sels[role] && document.querySelector(sels[role]));
      if (!el) continue;
      const c = getComputedStyle(el);
      const size = parseFloat(c.fontSize);
      const lh = c.lineHeight === "normal" ? null : parseFloat(c.lineHeight) / size;
      const ls = c.letterSpacing === "normal" ? 0 : parseFloat(c.letterSpacing) / size;
      out[role] = { size, weight: +c.fontWeight, lh, ls };
    }
    return out;
  };
  const report = () =>
    send({ type: "cms:type-page", counts: Object.fromEntries(Object.keys(LABEL).map((r) => [r, count(r)])), metrics: metrics() });

  document.addEventListener(
    "mouseover",
    (e) => {
      const hit = roleAt(e.target);
      if (!hit) {
        box.hidden = tag.hidden = true;
        return;
      }
      const r = hit.el.getBoundingClientRect();
      Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      const n = count(hit.role);
      tag.textContent = `${LABEL[hit.role]}${n > 1 ? ` · ${n} on this page` : ""}`;
      Object.assign(tag.style, { left: `${Math.max(4, r.left)}px`, top: `${r.top > 28 ? r.top - 26 : r.bottom + 6}px` });
      box.hidden = tag.hidden = false;
    },
    true
  );
  document.addEventListener("mouseleave", () => (box.hidden = tag.hidden = true));
  window.addEventListener("scroll", () => (box.hidden = tag.hidden = true), true);

  // clicks pick text instead of following links or opening things
  const stop = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener(
    "click",
    (e) => {
      stop(e);
      const hit = roleAt(e.target);
      if (hit) {
        selected = hit.role;
        mark();
        send({ type: "cms:type-pick", role: hit.role });
      }
    },
    true
  );
  ["mousedown", "pointerdown", "submit", "dblclick"].forEach((t) => document.addEventListener(t, (e) => t !== "mousedown" && t !== "pointerdown" && stop(e), true));

  window.addEventListener("message", (e) => {
    if (e.origin !== window.location.origin || !e.data) return;
    if (e.data.type === "cms:type-settings") {
      box.hidden = tag.hidden = true; // text moves when sizes change; the hover box would point at the old spot
      applyType(e.data.settings);
      requestAnimationFrame(report);
    }
    if (e.data.type === "cms:type-select") {
      selected = e.data.role;
      mark();
      const first = sels[selected] && document.querySelector(sels[selected]);
      if (first && e.data.scroll) first.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });

  // pages render after this runs and change as they load: keep the counts current
  new MutationObserver(() => {
    clearTimeout(start.t);
    start.t = setTimeout(() => {
      sels = roleSelectors();
      mark();
      report();
    }, 150);
  }).observe(document.body, { childList: true, subtree: true });

  send({ type: "cms:type-ready" });
}
