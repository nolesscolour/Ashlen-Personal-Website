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
  { id: "title", primary: ".proj-title", label: "Case study title", where: "The big title at the top of a case study", built: "dm-sans", sample: "Condé Nast Editorial System", cls: "proj-title", heading: true },
  { id: "h2", primary: ".proj-h2", label: "Section heading", where: "Section headings inside case studies", built: "dm-sans", sample: "How the editors actually worked", cls: "proj-h2", heading: true },
  { id: "h3", primary: ".proj-h3", label: "Sub heading", where: "Smaller headings and section subtitles", built: "dm-sans", sample: "One edit flow for every role", cls: "proj-h3", heading: true },
  { id: "names", primary: ".head .name", label: "Page names and labels", where: "“Gallery”, “Work”, “About”, section labels, company names", built: "dm-sans", sample: "Gallery", cls: "type-sample-names", heading: true },
  { id: "cards", primary: ".work-ttl", label: "Card titles", where: "Project titles on Home and Work", built: "dm-sans", sample: "One&Only Cape Town", cls: "work-ttl", heading: true },
  { id: "intro", primary: ".proj-lede", label: "Intro text", where: "Home bio, case study intros, the contact line", built: "dm-sans", sample: "I design and build digital products, taming enterprise tools and the interfaces people use.", cls: "proj-lede" },
  { id: "body", primary: ".proj-p", label: "Body", where: "Paragraphs and lists", built: "dm-sans", sample: "Editors were switching between four tools to publish one story. We mapped every step, cut the ones nobody needed, and rebuilt the rest as blocks they could move around.", cls: "proj-p" },
  { id: "ui", primary: ".dnav-links", label: "Menu and buttons", where: "Navigation, buttons, form labels", built: "dm-mono", sample: "Work   Gallery   About   Résumé ↗", cls: "type-sample-ui" },
  { id: "meta", primary: ".proj-eyebrow", label: "Small labels", where: "Dates, eyebrows, captions, tags", built: "dm-mono", sample: "2023 · Product design · Condé Nast", cls: "proj-eyebrow" },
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

// screen sizes to view and measure at
export const DEVICES = [
  { id: "desktop", label: "Desktop", w: 1440 },
  { id: "laptop", label: "Laptop", w: 1280 },
  { id: "tablet", label: "Tablet", w: 820 },
  { id: "phone", label: "Phone", w: 390 },
];

// ---------- the site's own size for a kind of text, in px, at a screen width ----------
// Read from the stylesheet (rules like font-size: calc(clamp(40px, 6vw, 72px) * var(--t-title-k, 1))),
// including @media versions, so the CMS can show and set sizes in pixels.
function evalLength(expr, W) {
  let i = 0;
  const src = expr.replace(/\s+/g, " ").trim();
  const ws = () => {
    while (src[i] === " ") i++;
  };
  const num = () => {
    ws();
    const m = /^-?\d*\.?\d+(px|vw|rem|em)?/.exec(src.slice(i));
    if (!m) throw new Error("bad length");
    i += m[0].length;
    const v = parseFloat(m[0]);
    const u = m[1] || "";
    return u === "vw" ? (v * W) / 100 : u === "rem" || u === "em" ? v * 16 : v;
  };
  const fn = (name) => {
    ws();
    if (src.slice(i, i + name.length + 1) !== `${name}(`) return null;
    i += name.length + 1;
    const args = [];
    for (;;) {
      args.push(sum());
      ws();
      if (src[i] === ",") i++;
      else if (src[i] === ")") {
        i++;
        break;
      } else throw new Error("bad args");
    }
    return args;
  };
  const atom = () => {
    ws();
    let a;
    if ((a = fn("clamp"))) return Math.min(a[2], Math.max(a[0], a[1]));
    if ((a = fn("min"))) return Math.min(...a);
    if ((a = fn("max"))) return Math.max(...a);
    if ((a = fn("calc"))) return a[0];
    if (src[i] === "(") {
      i++;
      const v = sum();
      ws();
      i++;
      return v;
    }
    return num();
  };
  const product = () => {
    let v = atom();
    for (;;) {
      ws();
      if (src[i] === "*") (i++, (v *= atom()));
      else if (src[i] === "/") (i++, (v /= atom()));
      else return v;
    }
  };
  const sum = () => {
    let v = product();
    for (;;) {
      ws();
      if (src[i] === "+" && src[i + 1] === " ") (i++, (v += product()));
      else if (src[i] === "-" && src[i + 1] === " ") (i++, (v -= product()));
      else return v;
    }
  };
  return sum();
}

const mediaFits = (cond, W) =>
  !cond ||
  cond.split(/\band\b/).every((part) => {
    const mx = /max-width:\s*(\d+)px/.exec(part);
    const mn = /min-width:\s*(\d+)px/.exec(part);
    if (mx) return W <= +mx[1];
    if (mn) return W >= +mn[1];
    return true; // hover, pointer, motion: don't affect size
  });

// { desktop: 72, laptop: 72, tablet: 49, phone: 40 } for the role's main text before its size setting, or null
export function baseSizes(role, doc = typeof document !== "undefined" ? document : null) {
  const r = ROLES.find((x) => x.id === role);
  if (!r || !doc) return null;
  const decls = []; // [{ expr, media }] in stylesheet order
  const walk = (rules, media) => {
    for (const rule of rules) {
      if (rule.cssRules && rule.conditionText !== undefined) walk(rule.cssRules, [media, rule.conditionText].filter(Boolean).join(" and "));
      if (!rule.selectorText || !rule.style) continue;
      if (!rule.selectorText.split(",").some((x) => x.trim() === r.primary)) continue;
      const fs = rule.style.getPropertyValue("font-size");
      if (!fs) continue;
      const expr = fs.replace(new RegExp(`\\s*\\*\\s*var\\(--t-${role}-k[^)]*\\)`), "");
      decls.push({ expr, media });
    }
  };
  for (const sheet of doc.styleSheets) {
    try {
      walk(sheet.cssRules, "");
    } catch {
      /* not readable */
    }
  }
  if (!decls.length) return null;
  const out = {};
  for (const d of DEVICES) {
    let px = null;
    for (const x of decls) {
      if (!mediaFits(x.media, d.w)) continue;
      try {
        px = evalLength(x.expr, d.w);
      } catch {
        /* skip */
      }
    }
    out[d.id] = px;
  }
  return Object.values(out).some((v) => v == null) ? null : out;
}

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
