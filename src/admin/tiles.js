// Makes the tile-size copies of a gallery image when it's uploaded (see src/lib/tiles.js).
// Copies are WebP, named after the uploaded file: name-800.webp, name-1200.webp. GIFs are left alone (they'd lose their animation).
import { uploadFile } from "./api";
import { TILE_WIDTHS } from "../lib/tiles";

const QUALITY = 0.8;

// file: what was uploaded; src: where it was saved (it may have been renamed). Returns { "800": src, ... } or undefined.
export async function makeTiles(dir, file, src) {
  if (!/\.(webp|png)$/i.test(src) || /gif/i.test(file.type)) return undefined;
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return undefined; // the original is still fine; tiles just load it
  }
  const base = src.split("/").pop().replace(/\.[^.]+$/, "");
  const out = {};
  for (const W of TILE_WIDTHS) {
    if (bmp.width <= W * 1.15) continue; // the original is already about this size
    const H = Math.round((bmp.height * W) / bmp.width);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, W, H);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", QUALITY));
    if (!blob || blob.type !== "image/webp") break; // this browser can't make WebP: skip the copies
    try {
      const r = await uploadFile(dir, new File([blob], `${base}-${W}.webp`, { type: "image/webp" }));
      // only keep it if it was saved under the expected name (the site checks the name matches the image)
      if (r.src.endsWith(`/${base}-${W}.webp`)) out[W] = r.src;
    } catch {
      /* a missing copy only means that size loads the original */
    }
  }
  bmp.close?.();
  return Object.keys(out).length ? out : undefined;
}
