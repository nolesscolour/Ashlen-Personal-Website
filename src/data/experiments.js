// Content lives in src/content/experiments.json. Edit it in the CMS (npm run cms).
// A tile only becomes a link once liveUrl is a real https:// address.
import data from "../content/experiments.json";

export const experiments = Array.isArray(data) ? data : [];
