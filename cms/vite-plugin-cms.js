// Dev-only file API for the CMS at /admin.
// Runs inside `npm run dev` on your machine. It never ships to Vercel: `apply: "serve"`.
//
//   GET  /__cms/projects               -> src/content/projects.json
//   PUT  /__cms/projects               <- full projects array, validated, written atomically
//   GET  /__cms/media?slug=x           -> files in public/work/x/
//   POST /__cms/upload?slug=x&name=y   <- raw PNG or WebP bytes, saved to public/work/x/y

import fs from "node:fs";
import path from "node:path";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_UPLOAD = 25 * 1024 * 1024; // 25 MB
const ALLOWED = {
  ".png": (b) => b.length > 8 && b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG",
  ".webp": (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

const send = (res, status, data) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
};

const readBody = (req, limit) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error(`File is over ${Math.round(limit / 1048576)} MB`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

// lowercase, hyphens, no spaces: "Toc Autofill FINAL.webp" -> "toc-autofill-final.webp"
export const cleanName = (raw) => {
  const ext = path.extname(String(raw || "")).toLowerCase();
  const base = path
    .basename(String(raw || ""), path.extname(String(raw || "")))
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return { base: base || "image", ext };
};

export const validateProjects = (list) => {
  if (!Array.isArray(list)) return "Expected an array of projects";
  const seen = new Set();
  for (const [i, p] of list.entries()) {
    if (!p || typeof p !== "object") return `Project ${i + 1} is not an object`;
    if (typeof p.slug !== "string" || !SLUG_RE.test(p.slug))
      return `Project ${i + 1} has an invalid slug "${p.slug}". Use lowercase letters, numbers and hyphens.`;
    if (seen.has(p.slug)) return `Two projects share the slug "${p.slug}"`;
    seen.add(p.slug);
    if (typeof p.title !== "string" || !p.title.trim()) return `Project "${p.slug}" needs a title`;
    if (!Array.isArray(p.body)) return `Project "${p.slug}" has no body array`;
  }
  return null;
};

export default function cmsPlugin() {
  let root = process.cwd();
  return {
    name: "ashlen-cms",
    apply: "serve",
    configResolved(cfg) {
      root = cfg.root;
    },
    configureServer(server) {
      const dataFile = path.join(root, "src/content/projects.json");
      const workDir = path.join(root, "public/work");

      server.middlewares.use("/__cms", async (req, res) => {
        try {
          const url = new URL(req.url, "http://localhost");
          const route = url.pathname;

          if (route === "/projects" && req.method === "GET") {
            return send(res, 200, JSON.parse(fs.readFileSync(dataFile, "utf8")));
          }

          if (route === "/projects" && req.method === "PUT") {
            const raw = await readBody(req, 5 * 1024 * 1024);
            let list;
            try {
              list = JSON.parse(raw.toString("utf8"));
            } catch {
              return send(res, 400, { error: "Body is not valid JSON" });
            }
            const err = validateProjects(list);
            if (err) return send(res, 400, { error: err });
            const tmp = `${dataFile}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(list, null, 2) + "\n");
            fs.renameSync(tmp, dataFile);
            return send(res, 200, { ok: true, savedAt: new Date().toISOString() });
          }

          if (route === "/media" && req.method === "GET") {
            const slug = url.searchParams.get("slug") || "";
            if (!SLUG_RE.test(slug)) return send(res, 400, { error: "Invalid slug" });
            const dir = path.join(workDir, slug);
            if (!fs.existsSync(dir)) return send(res, 200, []);
            const files = fs
              .readdirSync(dir)
              .filter((f) => ALLOWED[path.extname(f).toLowerCase()])
              .map((f) => {
                const st = fs.statSync(path.join(dir, f));
                return { name: f, src: `/work/${slug}/${f}`, bytes: st.size, mtime: st.mtimeMs };
              })
              .sort((a, b) => b.mtime - a.mtime);
            return send(res, 200, files);
          }

          if (route === "/upload" && req.method === "POST") {
            const slug = url.searchParams.get("slug") || "";
            if (!SLUG_RE.test(slug)) return send(res, 400, { error: "Invalid slug" });
            const { base, ext } = cleanName(url.searchParams.get("name"));
            if (!ALLOWED[ext]) return send(res, 415, { error: "Only PNG and WebP files are supported" });
            const buf = await readBody(req, MAX_UPLOAD);
            if (!ALLOWED[ext](buf))
              return send(res, 415, { error: `This file isn't a real ${ext.slice(1).toUpperCase()} (renamed file?)` });
            const dir = path.join(workDir, slug);
            fs.mkdirSync(dir, { recursive: true });
            // never overwrite: toc.webp, toc-2.webp, toc-3.webp ...
            let name = `${base}${ext}`;
            for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}-${n}${ext}`;
            fs.writeFileSync(path.join(dir, name), buf);
            return send(res, 200, { name, src: `/work/${slug}/${name}`, bytes: buf.length });
          }

          return send(res, 404, { error: "Unknown CMS route" });
        } catch (e) {
          return send(res, e.status || 500, { error: e.message || "Server error" });
        }
      });
    },
  };
}
