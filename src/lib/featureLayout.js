// Gallery layout with per-image sizes, built on smart rows (src/lib/smartRows.js).
//
// item.size, in T-shirt sizes: undefined (Auto, normal rows) | "s" (about a quarter of the width) | "m" (a third)
// | "l" (half) | "xl" (two-thirds) | "full" (XXL: its own row). item.side: "right" puts it on the right; default left.
//
// A Large or Extra large image sits on one side; the images after it stack in small rows on the other side,
// stretched to that side's width, and the big image's width is fine-tuned so both sides end level.
// Nothing beside a big image gets narrower than MIN_SIDE px: if it would, the big image gives up width,
// and if that still can't work it becomes full width on its own row. On phones every big size is full width.

import { layoutRows, thumbOf } from "./smartRows.js";

export const SIZES = [
  { value: "", label: "Auto", hint: "Sits in the normal rows" },
  { value: "s", label: "S", hint: "About a quarter wide" },
  { value: "m", label: "M", hint: "About a third wide" },
  { value: "l", label: "L", hint: "About half wide" },
  { value: "xl", label: "XL", hint: "About two-thirds wide" },
  { value: "full", label: "XXL", hint: "Full width, own row" },
];
export const sizeLabel = (v) => SIZES.find((z) => z.value === (v || ""))?.label || "Auto";
const SHARE = { s: 0.25, m: 0.33, l: 0.5, xl: 0.66 };
const SMALL = new Set(["s", "m"]); // if these can't sit level with their neighbours they go back into the normal rows
export const CHECK_W = 1312; // the gallery's width on a 1440px screen: the CMS checks sizes and moves at this width
export const MIN_SIDE = 250; // px: the narrowest any image beside a big one may get
const PHONE = 600; // below this width, big sizes become full width
const FULL_MAX_H = 900; // a full-width image is never taller than this; it centres instead
const STACK_MAX = 8; // images that can stack beside a big one
const STACK_ROW_MAX = 3; // per stacked row (4 when the stacked side is wide)
// each size keeps its width (within 6%); the two sides end level by trimming the big image's height a little
// (its shape may change by up to 25%; the trimmed part shows on hover, like other cropped tiles)
const WIDTH_DRIFT = 0.06;
const CROP_MAX = 1.25;

const isBig = (it) => it && (SHARE[it.size] != null || it.size === "full");

// All ways to split k images into rows of 1..STACK_ROW_MAX, in order
function* splits(k, max = STACK_ROW_MAX) {
  if (k === 0) return yield [];
  for (let n = 1; n <= Math.min(max, k); n++) for (const rest of splits(k - n, max)) yield [n, ...rest];
}

// Try to build big image + stack. Returns { bigW, bigH, colW, rows: [[{index, width, height}]], used } or null.
// the big image's crop for a box of the given shape, keeping its chosen focus point
const cropTo = (t, ratio) => {
  const hiddenX = t.imgRatio > ratio ? 1 - ratio / t.imgRatio : 0;
  const hiddenY = t.imgRatio > ratio ? 0 : 1 - t.imgRatio / ratio;
  return { ...t, ratio, hiddenX, hiddenY, pans: hiddenX > 0.01 || hiddenY > 0.01 };
};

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
  const rowMax = width - gap - target > 760 ? 4 : STACK_ROW_MAX;
  for (let k = 1; k <= cand.length; k++) {
    const take = cand.slice(0, k);
    for (const parts of splits(k, rowMax)) {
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
      // widths to try: the chosen one, a little either side, and the one where nothing needs trimming
      const exact = (A * (width - gap) + B) / (1 / tb.ratio + A);
      const tries = [-1, -0.5, 0, 0.5, 1].map((d) => target * (1 + d * WIDTH_DRIFT));
      if (Math.abs(exact - target) / target <= WIDTH_DRIFT) tries.push(exact);
      for (const bigW of tries) {
        const colW = width - gap - bigW;
        if (bigW < MIN_SIDE || colW < MIN_SIDE) continue;
        const bigH = A * colW + B; // the big image's height that ends level with the stack
        if (!(bigH > 0)) continue;
        const crop = bigW / bigH / tb.ratio;
        if (crop > CROP_MAX || crop < 1 / CROP_MAX) continue;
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
        // prefer the chosen width and the image's own shape, then steadier rows
        const hs = laid.map((r) => r[0].height);
        const spread = (Math.max(...hs) - Math.min(...hs)) / Math.max(...hs);
        const drift = Math.abs(bigW - target) / target;
        const cost = drift * 3 + Math.abs(Math.log(crop)) * 2 + spread * 0.5 + (rows.length > 3 ? 0.2 : 0);
        if (!best || cost < best.cost) {
          const thumb = Math.abs(crop - 1) < 0.005 ? tb : cropTo(tb, bigW / bigH);
          best = { cost, bigW, bigH, colW, rows: laid, used: k, thumb };
        }
      }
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
  const unfit = []; // sized images that couldn't take their size here
  if (!list.length || !(width > 0)) return { blocks, moved, unfit };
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
    if (!isBig(it) || (phone && SMALL.has(it.size))) {
      run.push(i);
      continue;
    }
    if (phone || it.size === "full") {
      flush(false);
      blocks.push(fullBlock(list, i, width));
      continue;
    }
    const f = feature(list, i, width, gap, capH);
    if (!f) {
      unfit.push(i);
      // nothing fits beside it without going under the minimum: S and M go back into the rows, bigger ones get a row
      if (SMALL.has(it.size)) run.push(i);
      else {
        flush(false);
        blocks.push(fullBlock(list, i, width));
      }
      continue;
    }
    flush(false);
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
  return { blocks, moved, unfit };
}
