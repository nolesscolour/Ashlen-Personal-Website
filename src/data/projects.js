// Content lives in src/content/projects.json.
// Edit it through the CMS: run `npm run dev` and open http://localhost:5173/admin
// Order matters: Home shows the first 4, Work shows all of them in this order.
import data from "../content/projects.json";

export const projects = Array.isArray(data) ? data : [];

export const projectBySlug = (slug) => projects.find((p) => p.slug === slug);
