// Tile-size copies of a gallery image, made when it's uploaded: item.tiles = { "800": "/gallery/x/name-800.webp", "1200": ... }.
// Tiles and the Home strip load the smallest copy that's still sharp; the lightbox opens the original.
export const TILE_WIDTHS = [800, 1200, 1600];

// the srcset for an item, or undefined when it has no copies (or they belong to an image it no longer uses)
export function srcSet(it, resolve = (s) => s) {
  const t = it?.tiles;
  if (!t || typeof t !== "object" || !it.src || !(it.w > 0)) return undefined;
  const base = it.src.replace(/\.[^./]+$/, "");
  const parts = Object.entries(t)
    .filter(([w, s]) => typeof s === "string" && s === `${base}-${w}.webp` && Number(w) < it.w)
    .sort((a, b) => a[0] - b[0])
    .map(([w, s]) => `${resolve(s)} ${w}w`);
  if (!parts.length) return undefined;
  parts.push(`${resolve(it.src)} ${it.w}w`);
  return parts.join(", ");
}
