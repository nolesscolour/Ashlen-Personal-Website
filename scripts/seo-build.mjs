// Runs after `vite build`. Writes one HTML file per page with that page's title,
// description, canonical link, preview image and structured data, so crawlers and
// link previews (LinkedIn, WhatsApp, Slack, X) see the right tags without running JS.
// Also writes sitemap.xml and robots.txt. Vercel serves these files before its
// catch-all rewrite, and the app takes over in the browser as usual.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pageMeta, sitemapPaths, SITE_URL, SITE_NAME } from "../src/seo.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const projects = read("src/content/projects.json");
const about = read("src/content/about.json");
const data = { projects: Array.isArray(projects) ? projects : [], about };

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const template = readFileSync(join(dist, "index.html"), "utf8");

// strip the tags this script owns from the template, then add a fresh set
const OWNED = [
  /<title>[\s\S]*?<\/title>\s*/,
  /<meta name="description"[^>]*>\s*/g,
  /<meta name="robots"[^>]*>\s*/g,
  /<link rel="canonical"[^>]*>\s*/g,
  /<meta property="og:[^"]+"[^>]*>\s*/g,
  /<meta name="twitter:[^"]+"[^>]*>\s*/g,
  /<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g,
];
let bare = template;
for (const re of OWNED) bare = bare.replace(re, "");

function headFor(m) {
  const url = m.path ? SITE_URL + (m.path === "/" ? "/" : m.path) : null;
  const img = SITE_URL + m.image;
  const tags = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    m.noindex ? `<meta name="robots" content="noindex, follow" />` : "",
    url ? `<link rel="canonical" href="${esc(url)}" />` : "",
    `<meta property="og:type" content="${esc(m.type)}" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    url ? `<meta property="og:url" content="${esc(url)}" />` : "",
    `<meta property="og:image" content="${esc(img)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(m.imageAlt)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${esc(img)}" />`,
    ...(m.jsonld || []).map(
      (j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`
    ),
  ].filter(Boolean);
  return tags.map((t) => "    " + t).join("\n") + "\n";
}

function write(path, m) {
  const html = bare.replace(/(<meta name="viewport"[^>]*>\s*)/, `$1${headFor(m)}    `);
  const file = path === "/" ? join(dist, "index.html") : join(dist, path.slice(1), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return file;
}

// every page: the sitemap ones, plus unfinished case studies (marked noindex)
const pages = new Set(sitemapPaths(data));
for (const p of data.projects) pages.add(`/work/${p.slug}`);
let n = 0;
for (const path of pages) {
  write(path, pageMeta(path, data));
  n++;
}
// the catch-all page for unknown addresses
writeFileSync(join(dist, "404.html"), bare.replace(/(<meta name="viewport"[^>]*>\s*)/, `$1${headFor(pageMeta("/__404", data))}    `));

// preview images fall back to the home one if a page's own image is missing
for (const path of pages) {
  const m = pageMeta(path, data);
  if (!existsSync(join(dist, m.image))) {
    const file = path === "/" ? join(dist, "index.html") : join(dist, path.slice(1), "index.html");
    writeFileSync(file, readFileSync(file, "utf8").split(SITE_URL + m.image).join(SITE_URL + "/og/home.png"));
  }
}

const today = new Date().toISOString().slice(0, 10);
const urls = sitemapPaths(data)
  .map((p) => `  <url><loc>${SITE_URL}${p === "/" ? "/" : p}</loc><lastmod>${today}</lastmod></url>`)
  .join("\n");
writeFileSync(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
);
writeFileSync(
  join(dist, "robots.txt"),
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);
console.log(`seo: ${n} pages, sitemap with ${sitemapPaths(data).length} urls, robots.txt`);
