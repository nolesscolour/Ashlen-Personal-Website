// Site typography, set from the CMS (Site → Typography) and stored in src/content/site.json as { type: { <role>: {...} } }.
//
// Every kind of text on the site is a role. A role's settings: font, size (k: multiplier on the site's own sizes),
// weight, line height and letter spacing. A setting left empty (null) keeps the site's original value for it.
// The settings become CSS variables (--t-<role>-font, -k, -w, -lh, -ls) that src/styles/global.css reads.
// Only fonts that some role uses are ever downloaded by visitors.

export const FONTS = {
  baskervville: { label: "Baskervville", kind: "serif", stack: '"Baskervville", "Baskervville Fallback", Georgia, serif', w: [400, 700], xh: 0.436 },
  "libre-baskerville": { label: "Libre Baskerville", kind: "serif", stack: '"Libre Baskerville", Georgia, serif', w: [400, 700], xh: 0.53 },
  "dm-sans": { label: "DM Sans", kind: "sans", stack: '"DM Sans", system-ui, sans-serif', w: [100, 1000], xh: 0.504 },
  "instrument-sans": { label: "Instrument Sans", kind: "sans", stack: '"Instrument Sans", system-ui, sans-serif', w: [400, 700], xh: 0.51 },
  inter: { label: "Inter", kind: "sans", stack: '"Inter", system-ui, sans-serif', w: [100, 900], xh: 0.546 },
  "dm-mono": { label: "DM Mono", kind: "mono", stack: '"DM Mono", ui-monospace, monospace', w: [400, 400], xh: 0.496 },
};

// role -> label, where it shows, the font the site was built with, and sample text for the CMS
export const ROLES = [
  { id: "title", label: "Case study title", where: "The big title at the top of a case study", built: "dm-sans", sample: "Condé Nast Editorial System", cls: "proj-title", heading: true },
  { id: "h2", label: "Section heading", where: "Section headings inside case studies", built: "dm-sans", sample: "How the editors actually worked", cls: "proj-h2", heading: true },
  { id: "h3", label: "Sub heading", where: "Smaller headings and section subtitles", built: "dm-sans", sample: "One edit flow for every role", cls: "proj-h3", heading: true },
  { id: "names", label: "Page names and labels", where: "“Gallery”, “Work”, “About”, section labels, company names", built: "dm-sans", sample: "Gallery", cls: "type-sample-names", heading: true },
  { id: "cards", label: "Card titles", where: "Project titles on Home and Work", built: "dm-sans", sample: "One&Only Cape Town", cls: "work-ttl", heading: true },
  { id: "intro", label: "Intro text", where: "Home bio, case study intros, the contact line", built: "dm-sans", sample: "I design and build digital products, taming enterprise tools and the interfaces people use.", cls: "proj-lede" },
  { id: "body", label: "Body", where: "Paragraphs and lists", built: "dm-sans", sample: "Editors were switching between four tools to publish one story. We mapped every step, cut the ones nobody needed, and rebuilt the rest as blocks they could move around.", cls: "proj-p" },
  { id: "ui", label: "Menu and buttons", where: "Navigation, buttons, form labels", built: "dm-mono", sample: "Work   Gallery   About   Résumé ↗", cls: "type-sample-ui" },
  { id: "meta", label: "Small labels", where: "Dates, eyebrows, captions, tags", built: "dm-mono", sample: "2023 · Product design · Condé Nast", cls: "proj-eyebrow" },
];

// Settings that suit a font in a role. null = the site's original value.
export function recommended(role, fontId) {
  const r = ROLES.find((x) => x.id === role);
  const f = FONTS[fontId];
  if (!r || !f) return { font: fontId, k: null, w: null, lh: null, ls: null };
  if (fontId === r.built) return { font: fontId, k: null, w: null, lh: null, ls: null };
  // match the look of the original size: fonts with a smaller x-height get a little bigger
  const k = Math.round(Math.sqrt(FONTS[r.built].xh / f.xh) * 100) / 100;
  if (f.kind === "serif") {
    const big = role === "title" || role === "h2" || role === "cards" || role === "intro" || role === "body";
    return {
      font: fontId,
      k,
      w: big ? 400 : 500,
      lh: { title: 1.1, h2: 1.18, h3: 1.3, names: 1.3, cards: 1.25, intro: 1.45, body: 1.6 }[role] ?? null,
      ls: 0,
    };
  }
  if (f.kind === "mono") return { font: fontId, k: 0.95, w: null, lh: null, ls: 0 };
  return { font: fontId, k, w: null, lh: null, ls: null };
}

// What ships when the CMS hasn't saved anything: Baskervville headings, DM Sans text and menus, DM Mono small labels
export const DEFAULT_TYPE = {
  title: recommended("title", "baskervville"),
  h2: recommended("h2", "baskervville"),
  h3: recommended("h3", "baskervville"),
  names: recommended("names", "baskervville"),
  cards: recommended("cards", "baskervville"),
  intro: recommended("intro", "dm-sans"),
  body: recommended("body", "dm-sans"),
  ui: recommended("ui", "dm-sans"),
  meta: recommended("meta", "dm-mono"),
};

export const RANGES = {
  k: { min: 0.8, max: 1.3, step: 0.01 },
  lh: { min: 0.9, max: 2, step: 0.01 },
  ls: { min: -0.05, max: 0.15, step: 0.005 },
};

// saved settings (possibly partial) -> full settings for every role
export function resolveType(saved) {
  const out = {};
  for (const r of ROLES) {
    const s = saved && typeof saved === "object" ? saved[r.id] : null;
    out[r.id] = s && FONTS[s.font] ? { ...recommended(r.id, s.font), ...s } : DEFAULT_TYPE[r.id];
  }
  return out;
}

// full settings -> CSS variables
export function typeVars(type) {
  const vars = {};
  for (const r of ROLES) {
    const s = type[r.id];
    if (!s) continue;
    const f = FONTS[s.font];
    vars[`--t-${r.id}-font`] = f ? f.stack : null;
    vars[`--t-${r.id}-k`] = s.k != null ? String(s.k) : null;
    vars[`--t-${r.id}-w`] = s.w != null && f && f.w[0] !== f.w[1] ? String(Math.min(f.w[1], Math.max(f.w[0], s.w))) : null;
    vars[`--t-${r.id}-lh`] = s.lh != null ? String(s.lh) : null;
    vars[`--t-${r.id}-ls`] = s.ls != null ? `${s.ls}em` : null;
  }
  return vars;
}

// put them on the page (the site at start-up, the CMS live while you edit)
export function applyType(saved, el = typeof document !== "undefined" ? document.documentElement : null) {
  if (!el) return;
  const vars = typeVars(resolveType(saved));
  for (const [k, v] of Object.entries(vars)) {
    if (v == null) el.style.removeProperty(k);
    else el.style.setProperty(k, v);
  }
}

// Things that will look wrong, for the CMS to flag
export function typeWarnings(type) {
  const out = [];
  for (const r of ROLES) {
    const s = type[r.id];
    const f = FONTS[s?.font];
    if (!f) continue;
    if (f.kind === "serif" && (r.id === "ui" || r.id === "meta")) out.push({ role: r.id, msg: "Serif at this small size gets hard to read, especially on Windows." });
    if (r.id === "body" && s.k != null && s.k < 0.9) out.push({ role: r.id, msg: "Body text this small is tiring to read. Keep it at 90% or more." });
    if (r.id === "body" && s.lh != null && s.lh < 1.4) out.push({ role: r.id, msg: "Tight line height makes paragraphs hard to follow. 1.5 or more reads best." });
    if (r.heading && s.lh != null && s.lh < 1) out.push({ role: r.id, msg: "Lines this tight can make two-line headings touch." });
    if (s.ls != null && s.ls < -0.03) out.push({ role: r.id, msg: "Letters this tight start to collide." });
  }
  return out;
}
