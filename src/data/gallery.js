// Content lives in src/content/gallery.json. Edit it in the CMS.
// designs and photos feed the Gallery tabs. craft is the strip on Home: it lists images picked from
// Design and Photo ("Show on Home" in the CMS) by their src, so caption, size and background come from the Gallery.
// w and h are the image's real pixel size so the layout reserves space before it loads.
import data from "../content/gallery.json";
import { bgOf } from "../lib/smartRows";

const list = (v) => (Array.isArray(v) ? v : []);
export const designs = list(data?.designs);
export const photos = list(data?.photos);
// background colour behind images, per collection (see bgOf in src/lib/smartRows.js)
export const galleryBg = data?.bg && typeof data.bg === "object" ? data.bg : {};

export const normSrc = (s) => (s ? (s.startsWith("/") ? s : `/${s}`) : "");
const bySrc = new Map();
for (const coll of ["designs", "photos"]) for (const it of list(data?.[coll])) if (it?.src) bySrc.set(normSrc(it.src), { ...it, coll });
// picks whose image has left the Gallery are skipped
export const craft = list(data?.craft)
  .map((c) => bySrc.get(normSrc(c?.src)))
  .filter(Boolean)
  .map((it) => ({ ...it, bg: bgOf(it, galleryBg[it.coll]) }));
