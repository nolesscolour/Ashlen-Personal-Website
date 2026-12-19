// Smart rows: the gallery layout shared by the site and the CMS.
//
// Standard shapes (the usual social and screen sizes) sit whole in the grid, never cropped.
// Anything else is cropped to the nearest standard shape, and hovering slides through the rest. Rows always fill the full width; each image keeps
// its thumbnail shape, so a wide image gets a wide slot and a tall one a narrow slot at the same row height.
// If an image would make its row look bad, it may be moved a few places later (never earlier), and leftovers
// end up at the end. The first image and anything pinned never move.

export const SHAPES = ["9:16", "2:3", "3:4", "4:5", "1:1", "5:4", "4:3", "3:2", "16:9"];
const TOLERANCE = 0.02; // within 2% of a standard shape counts as that shape
export const MAX_DEFER = 3; // places an image may move later
const MAX_EARLIER = 2; // places an image may slide earlier when others are pushed past it
const PAN_MIN = 0.01; // any real crop pans on hover

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export const shapeRatio = (s) => {
  const [a, b] = String(s || "").split(":").map(Number);
  return a > 0 && b > 0 ? a / b : null;
};

export const nearestShape = (w, h) => {
  const r = w > 0 && h > 0 ? w / h : 1;
  let best = SHAPES[0];
  for (const s of SHAPES) if (Math.abs(Math.log(r / shapeRatio(s))) < Math.abs(Math.log(r / shapeRatio(best)))) best = s;
  return best;
};

// The standard shape an image already is, or null
export function standardShape(w, h) {
  const r = w > 0 && h > 0 ? w / h : 0;
  return SHAPES.find((sh) => Math.abs(r / shapeRatio(sh) - 1) <= TOLERANCE) || null;
}

// What a tile shows: its shape, where the crop sits (x, y from 0 to 1, as CSS object-position) and how much is hidden.
// Standard images show whole at their own ratio. Others use thumb.shape (a standard shape, default the nearest)
// and thumb.x / thumb.y for which part shows.
export function thumbOf(it = {}) {
  const imgRatio = it.w > 0 && it.h > 0 ? it.w / it.h : 1;
  const std = standardShape(it.w, it.h);
  if (std || !it.src) {
    return { shape: std || nearestShape(it.w, it.h), standard: !!std, ratio: std ? imgRatio : shapeRatio(nearestShape(it.w, it.h)), imgRatio, x: 0.5, y: 0.5, hiddenX: 0, hiddenY: 0, pans: false };
  }
  const t = it.thumb || {};
  const shape = SHAPES.includes(t.shape) ? t.shape : nearestShape(it.w, it.h);
  const ratio = shapeRatio(shape);
  const hiddenX = imgRatio > ratio ? 1 - ratio / imgRatio : 0;
  const hiddenY = imgRatio > ratio ? 0 : 1 - imgRatio / ratio;
  return {
    shape,
    standard: false,
    ratio,
    imgRatio,
    x: clamp(num(t.x, 0.5), 0, 1),
    y: clamp(num(t.y, 0.5), 0, 1),
    hiddenX,
    hiddenY,
    pans: hiddenX > PAN_MIN || hiddenY > PAN_MIN,
  };
}

// CSS for the <img> inside a tile: cover the shape, sit where the crop says (no zoom, ever)
export const cropStyle = (t) => ({
  objectFit: "cover",
  objectPosition: `${t.x * 100}% ${t.y * 100}%`,
});

// Target row height and row size for a container width
export const rowSettings = (width) =>
  width < 600
    ? { target: clamp(width / 1.9, 140, 320), maxPerRow: 3 }
    : { target: clamp(width / 3.3, 200, 460), maxPerRow: 5 };

// Best way to split a fixed order into rows. Returns { cost, breaks }.
function partition(ratios, width, gap, target, maxPerRow, lastFree = true) {
  const n = ratios.length;
  const best = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    let sum = 0;
    for (let i = j - 1; i >= 0 && j - i <= maxPerRow; i--) {
      sum += ratios[i];
      const count = j - i;
      const h = (width - gap * (count - 1)) / sum;
      let cost;
      // the final row isn't stretched when nothing follows it, or when stretching would make it much too tall
      if (j === n && h > target && (lastFree || h > target * 1.25)) {
        // last row: never stretched; a slightly emptier row costs a little
        cost = 0.15 * (1 - (sum * target + gap * (count - 1)) / width);
      } else {
        const d = (h - target) / target;
        cost = d * d * (d > 0 ? 1 : 1.6); // squashed rows look worse than tall ones
      }
      if (best[i] + cost < best[j]) {
        best[j] = best[i] + cost;
        from[j] = i;
      }
    }
  }
  const breaks = [];
  for (let j = n; j > 0; j = from[j]) breaks.unshift([from[j], j]);
  return { cost: best[n], breaks };
}

// items: gallery items in your order. Returns rows of { height, last, tiles: [{ index, width, height, thumb }] }
// plus moved: { [index]: places moved later (+) or earlier (-) }
// lastFree: the final row keeps normal size instead of stretching (off when more content follows it)
export function layoutRows(items, width, { gap = 16, lastFree = true } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length || !(width > 0)) return { rows: [], moved: {}, order: [] };
  const { target, maxPerRow } = rowSettings(width);
  const thumbs = list.map(thumbOf);
  const fixed = list.map((it, i) => i === 0 || !!it?.pin);

  let order = list.map((_, i) => i);
  const cost = (o) => partition(o.map((i) => thumbs[i].ratio), width, gap, target, maxPerRow, lastFree).cost;
  let current = cost(order);

  // move single images later while it clearly helps
  for (let pass = 0; pass < 40; pass++) {
    let bestGain = 0;
    let bestOrder = null;
    for (let p = 1; p < order.length; p++) {
      if (fixed[order[p]]) continue;
      for (let q = p + 1; q <= Math.min(order.length - 1, p + MAX_DEFER); q++) {
        // can't push past something that must stay put
        if (order.slice(p + 1, q + 1).some((i) => fixed[i])) break;
        const next = order.slice();
        const [moving] = next.splice(p, 1);
        next.splice(q, 0, moving);
        const ok = next.every((i, pos) => pos - i <= MAX_DEFER && i - pos <= MAX_EARLIER);
        if (!ok) continue;
        const c = cost(next);
        const gain = current - c;
        if (gain > bestGain && gain > current * 0.05 + 0.01) {
          bestGain = gain;
          bestOrder = next;
        }
      }
    }
    if (!bestOrder) break;
    order = bestOrder;
    current -= bestGain;
  }

  const { breaks } = partition(order.map((i) => thumbs[i].ratio), width, gap, target, maxPerRow, lastFree);
  const rows = breaks.map(([a, b], r) => {
    const idx = order.slice(a, b);
    const sum = idx.reduce((s, i) => s + thumbs[i].ratio, 0);
    const last = r === breaks.length - 1;
    let height = (width - gap * (idx.length - 1)) / sum;
    const free = last && height > target && (lastFree || height > target * 1.25);
    if (free) height = target;
    return {
      height,
      last: free,
      tiles: idx.map((i) => ({ index: i, width: thumbs[i].ratio * height, height, thumb: thumbs[i] })),
    };
  });
  const moved = {};
  order.forEach((i, pos) => {
    if (pos !== i) moved[i] = pos - i;
  });
  return { rows, moved, order };
}

// ---------- upload rules ----------
export const RULES = {
  minShort: 800, // px, blocked below
  goodLong: 1600, // px, warned below
  maxBytes: 4 * 1024 * 1024, // blocked above
  goodBytes: 1.5 * 1024 * 1024, // warned above
  guide: "Best: 2400px on the long edge, WebP, under 1 MB",
};

// [{ level: "block" | "warn", msg }]
export function checkImage(w, h, bytes) {
  const out = [];
  const short = Math.min(w, h);
  const long = Math.max(w, h);
  if (short < RULES.minShort) out.push({ level: "block", msg: `${w}×${h}px is too small. The short edge needs at least ${RULES.minShort}px.` });
  else if (long < RULES.goodLong) out.push({ level: "warn", msg: `${w}×${h}px may look soft on sharp screens. Aim for ${RULES.goodLong}px or more on the long edge.` });
  if (bytes > RULES.maxBytes) out.push({ level: "block", msg: `${(bytes / 1048576).toFixed(1)} MB is over the 4 MB limit.` });
  else if (bytes > RULES.goodBytes) out.push({ level: "warn", msg: `${(bytes / 1048576).toFixed(1)} MB is heavy. Under 1.5 MB loads faster.` });
  return out;
}

// ---------- video rules (uploads are switched off until VIDEO_UPLOADS is turned on in src/admin/api.js) ----------
export const VIDEO = {
  shapes: SHAPES, // a video must already be a standard shape; videos are never cropped
  maxLong: 1920, // 1080p
  maxBytes: 4 * 1024 * 1024,
};

// the allowed shape a video already is (within 2%), or null
export const videoShape = (w, h) => standardShape(w, h);

// [{ level: "block", msg }] for an MP4 that breaks the rules
export function checkVideo(w, h, bytes) {
  const out = [];
  if (!videoShape(w, h)) {
    const near = VIDEO.shapes.reduce((a, s) => (Math.abs(Math.log(w / h / shapeRatio(s))) < Math.abs(Math.log(w / h / shapeRatio(a))) ? s : a));
    out.push({ level: "block", msg: `${w}×${h} isn't one of ${VIDEO.shapes.join(", ")}. Closest is ${near}; export it at exactly that shape.` });
  }
  if (Math.max(w, h) > VIDEO.maxLong) out.push({ level: "block", msg: `${w}×${h} is over 1080p. Export at 1920px or less on the long edge.` });
  if (bytes > VIDEO.maxBytes) out.push({ level: "block", msg: `${(bytes / 1048576).toFixed(1)} MB is over the 4 MB limit for video.` });
  return out;
}

// ---------- background behind an image (shows through transparent parts) ----------
// Each collection has a default (gallery.bg.<coll>), each image can override it (item.bg).
// "none" means no colour: the page shows through.
export const BG_DEFAULT = "#f1f1f1";
export const BG_PRESETS = [
  { value: "none", label: "None" },
  { value: "#ffffff", label: "White" },
  { value: "#f1f1f1", label: "Light grey" },
  { value: "#111111", label: "Black" },
];
export const bgOf = (it, collDefault) => {
  const v = (it && it.bg) || collDefault || BG_DEFAULT;
  return v === "none" ? "transparent" : v;
};
