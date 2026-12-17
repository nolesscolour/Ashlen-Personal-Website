// Turns PNG and JPG into WebP in the browser before upload. Free: no server, no library.
import { fmtBytes } from "./api";

export const MAX_LONG = 2400; // px on the long edge when "resize" is on
const MIN_SHORT = 800; // never shrink the short edge below this (the upload minimum)
export const DEFAULT_QUALITY = 85;
export const ONLINE_MAX = 4 * 1024 * 1024;

export const kindOf = (file) => {
  const t = (file.type || "").toLowerCase();
  const n = (file.name || "").toLowerCase();
  if (t === "image/webp" || n.endsWith(".webp")) return "WebP";
  if (t === "image/png" || n.endsWith(".png")) return "PNG";
  if (t === "image/jpeg" || /\.jpe?g$/.test(n)) return "JPG";
  return null;
};

// Decoded image, kept open while the upload window adjusts quality. Call close() when done.
export async function decodeFile(file) {
  const kind = kindOf(file);
  if (!kind) throw new Error(`${file.name}: only PNG, JPG and WebP images can be uploaded`);
  let img;
  if (typeof createImageBitmap === "function") {
    try {
      img = await createImageBitmap(file); // respects photo orientation
    } catch {
      img = null;
    }
  }
  if (!img) {
    img = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => {
        URL.revokeObjectURL(url);
        resolve(el);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`${file.name} couldn't be read as an image`));
      };
      el.src = url;
    });
  }
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  return { img, w, h, kind, close: () => img.close?.() };
}

export const targetSize = (w, h, resize) => {
  const scale = resize ? Math.min(1, Math.max(MAX_LONG / Math.max(w, h), MIN_SHORT / Math.min(w, h))) : 1;
  return { cw: Math.round(w * scale), ch: Math.round(h * scale), scale };
};

// { blob, cw, ch, ok } where ok is false if this browser can't make WebP (Safari returns PNG instead)
export async function encodeWebp(dec, { quality = DEFAULT_QUALITY, resize = true } = {}) {
  const { cw, ch } = targetSize(dec.w, dec.h, resize);
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(dec.img, 0, 0, cw, ch);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality / 100));
  return { blob, cw, ch, ok: !!blob && blob.type === "image/webp" };
}

export const webpName = (name) => name.replace(/\.[^.]+$/, "") + ".webp";

export const convertNote = (kind, before, after, w, h, cw, ch) =>
  `Converted ${kind} ${fmtBytes(before)} → WebP ${fmtBytes(after)}${cw !== w || ch !== h ? `, resized from ${w}×${h} to ${cw}×${ch}` : ""}`;

// Without the window: used for "the same settings for the rest". Returns { file, note }.
export async function toWebp(file, { quality = DEFAULT_QUALITY, resize = true } = {}) {
  const dec = await decodeFile(file);
  try {
    const { blob, cw, ch, ok } = await encodeWebp(dec, { quality, resize });
    if (!ok) {
      if (dec.kind === "JPG") throw new Error(`This browser can't convert ${file.name} to WebP. Use Chrome or Brave, or export it as WebP.`);
      return { file, note: "This browser can't convert to WebP, so the original was kept." };
    }
    const out = new File([blob], webpName(file.name), { type: "image/webp", lastModified: Date.now() });
    return { file: out, note: convertNote(dec.kind, file.size, out.size, dec.w, dec.h, cw, ch) };
  } finally {
    dec.close();
  }
}
