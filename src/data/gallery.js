// Content lives in src/content/gallery.json. Edit it in the CMS (npm run cms).
// designs and photos feed the Gallery tabs; craft is the strip on Home.
// w and h are the image's real pixel size so the layout reserves space before it loads.
import data from "../content/gallery.json";

const list = (v) => (Array.isArray(v) ? v : []);
export const designs = list(data?.designs);
export const photos = list(data?.photos);
export const craft = list(data?.craft);
// background colour behind images, per collection (see bgOf in src/lib/smartRows.js)
export const galleryBg = data?.bg && typeof data.bg === "object" ? data.bg : {};
