// Gallery layout with per-image sizes, built on smart rows (src/lib/smartRows.js).
//
// item.size: undefined (Auto, normal rows) | "l" (about half the width) | "xl" (about two-thirds) | "full" (own row)
// item.side: "right" puts a big image on the right; default left.
//
// A Large or Extra large image sits on one side; the images after it stack in small rows on the other side,
// stretched to that side's width, and the big image's width is fine-tuned so both sides end level.
// Nothing beside a big image gets narrower than MIN_SIDE px: if it would, the big image gives up width,
// and if that still can't work it becomes full width on its own row. On phones every big size is full width.

import { layoutRows, thumbOf } from "./smartRows.js";

export const SIZES = [
  { value: "", label: "Auto" },
  { value: "l", label: "Large" },
  { value: "xl", label: "Extra large" },
  { value: "full", label: "Full width" },
];
const SHARE = { l: 0.5, xl: 0.66 };
export const MIN_SIDE = 250; // px: the narrowest any image beside a big one may get
const PHONE = 600; // below this width, big sizes become full width
const FULL_MAX_H = 900; // a full-width image is never taller than this; it centres instead
const STACK_MAX = 8; // images that can stack beside a big one
const STACK_ROW_MAX = 3; // per stacked row
const DRIFT = 0.18; // how far the big image may move from its chosen width to end level (18%)

const isBig = (it) => it && (it.size === "l" || it.size === "xl" || it.size === "full");

// All ways to split k images into rows of 1..STACK_ROW_MAX, in order
function* splits(k) {
  if (k === 0) return yield [];
  for (let n = 1; n <= Math.min(STACK_ROW_MAX, k); n++) for (const rest of splits(k - n)) yield [n, ...rest];
}

// Try to build big image + stack. Returns { bigW, bigH, colW, rows: [[{index, width, height}]], used } or null.
function feature(items, at, width, gap, capH) {
  const big = items[at];
  const tb = thumbOf(big);
  const share = SHARE[big.size];
  const target = share * (width - gap);
  const capBig = big.caption ? capH : 0;

  // the images that may stack: the ones after it, up to the next big one
  const cand = [];
  for (let i = at + 1; i < items.length && cand.length < STACK_MAX; i++) {
    if (isBig(items[i])) break;
    cand.push({ index: i, r: thumbOf(items[i]).ratio, cap: items[i].caption ? capH : 0 });
  }

  let best = null;
  for (let k = 1; k <= cand.length; k++) {
    const take = cand.slice(0, k);
    for (const parts of splits(k)) {
      // stack height = A * colW + B (rows are justified to the column width)
      let A = 0;
      let B = 0;
      let p = 0;
      const rows = parts.map((n) => {
        const row = take.slice(p, p + n);
        p += n;
        const sum = row.reduce((s, x) => s + x.r, 0);
        A += 1 / sum;
        B += -(gap * (n - 1)) / sum + Math.max(...row.map((x) => x.cap));
        return { row, sum, n };
      });
      B += gap * (rows.length - 1) - capBig;
      // big height (+ its caption) must equal stack height: bigW / r = A * (width - gap - bigW) + B
      const bigW = (A * (width - gap) + B) / (1 / tb.ratio + A);
      const colW = width - gap - bigW;
      if (!(bigW > 0) || colW < MIN_SIDE) continue;
      const drift = Math.abs(bigW - target) / target;
      if (drift > DRIFT) continue;
      // every stacked image at least MIN_SIDE wide
      let ok = true;
      const laid = rows.map(({ row, sum, n }) => {
        const h = (colW - gap * (n - 1)) / sum;
        return row.map((x) => {
          if (x.r * h < MIN_SIDE - 0.5) ok = false;
          return { index: x.index, width: x.r * h, height: h, thumb: thumbOf(items[x.index]) };
        });
      });
      if (!ok) continue;
      // prefer staying close to the chosen width, then fewer, steadier rows
      const hs = laid.map((r) => r[0].height);
      const spread = (Math.max(...hs) - Math.min(...hs)) / Math.max(...hs);
      const cost = drift * 3 + spread * 0.5 + (rows.length > 3 ? 0.2 : 0);
      if (!best || cost < best.cost) best = { cost, bigW, bigH: bigW / tb.ratio, colW, rows: laid, used: k, thumb: tb };
    }
  }
  return best;
}

const fullBlock = (items, i, width) => {
  const t = thumbOf(items[i]);
  const w = Math.min(width, FULL_MAX_H * t.ratio);
  return { type: "full", tile: { index: i, width: w, height: w / t.ratio, thumb: t } };
};

// Returns { blocks, moved }. Blocks are:
//   { type: "row", row }                         a normal smart row (same shape as layoutRows rows)
//   { type: "full", tile }                        one image on its own row
//   { type: "feature", side, big, colW, rows }    big image + stacked rows beside it
export function layoutGallery(items, width, { gap = 16, capH = 24 } = {}) {
  const list = Array.isArray(items) ? items : [];
  const blocks = [];
  const moved = {};
  if (!list.length || !(width > 0)) return { blocks, moved };
  const phone = width < PHONE;

  // normal images between big ones are laid out with the usual smart rows (and their move-later rule)
  let run = [];
  const flush = (atEnd) => {
    if (!run.length) return;
    const sub = run.map((i) => list[i]);
    const { rows, moved: m } = layoutRows(sub, width, { gap, lastFree: atEnd });
    for (const row of rows) blocks.push({ type: "row", row: { ...row, tiles: row.tiles.map((t) => ({ ...t, index: run[t.index] })) } });
    for (const [k, by] of Object.entries(m)) moved[run[k]] = by;
    run = [];
  };

  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!isBig(it)) {
      run.push(i);
      continue;
    }
    flush(false);
    if (phone || it.size === "full") {
      blocks.push(fullBlock(list, i, width));
      continue;
    }
    const f = feature(list, i, width, gap, capH);
    if (!f) {
      blocks.push(fullBlock(list, i, width)); // nothing fits beside it without going under the minimum
      continue;
    }
    blocks.push({
      type: "feature",
      side: it.side === "right" ? "right" : "left",
      big: { index: i, width: f.bigW, height: f.bigH, thumb: f.thumb },
      colW: f.colW,
      rows: f.rows,
    });
    i += f.used;
  }
  flush(true);
  return { blocks, moved };
}
