// Dev-only file API for the CMS at /admin.
// Runs inside `npm run dev` on your machine. It never ships to Vercel: `apply: "serve"`.
//
//   GET  /__cms/content                -> { projects, gallery, experiments, about } from src/content/*.json
//   PUT  /__cms/content/<name>         <- one of those, validated, written atomically
//   GET  /__cms/media?dir=d            -> image files in public/<d>/
//   POST /__cms/upload?dir=d&name=y    <- raw PNG, WebP or GIF bytes, saved to public/<d>/y
//   GET  /__cms/git                    -> branch, what content changed, whether dev is behind GitHub
//   POST /__cms/publish                <- commits ONLY src/content + images, pushes to origin dev
//   GET  /__cms/compare                -> what GitHub's dev has that GitHub's main doesn't
//   POST /__cms/golive {devSha}        <- pushes that dev commit to main (fast-forward only)
//
// Allowed image folders: public/work/<slug>, public/gallery/{designs,photos,craft,experiments}, public/about

import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const PUBLISH_BRANCH = "dev";
const LIVE_BRANCH = "main";
const STAGING_URL = "https://ashlen-personal-website-git-dev-nolesscolours-projects.vercel.app";
const LIVE_URL = "https://ashlendesign.vercel.app";
const isContentPath = (f) => /^src\/content\//.test(f) || /^public\/(work|gallery|about)\//.test(f);
const FILES = {
  projects: "src/content/projects.json",
  gallery: "src/content/gallery.json",
  experiments: "src/content/experiments.json",
  site: "src/content/site.json",
  about: "src/content/about.json",
};
const CONTENT_PATHS = ["src/content", "public/work", "public/gallery", "public/about"];
const DIR_RE = /^(work\/[a-z0-9]+(?:-[a-z0-9]+)*|gallery\/(?:designs|photos|craft|experiments)|about)$/;
const NAMES = { gallery: { designs: "Gallery: Design", photos: "Gallery: Photo", craft: "Home strip" } };

// git without a shell; never waits for a password prompt
const git = (cwd, args, timeout = 60000) =>
  new Promise((resolve) => {
    execFile(
      "git",
      args,
      { cwd, timeout, maxBuffer: 10 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (err, stdout, stderr) => resolve({ ok: !err, code: err?.code, out: String(stdout).replace(/\s+$/, ""), err: String(stderr).trim() })
    );
  });

// What changed since the last commit, in plain words. Used for the commit message and the Publish dialog.
const readJSON = (txt, fallback) => {
  try {
    return JSON.parse(txt);
  } catch {
    return fallback;
  }
};
const changedTitles = async (root) => {
  const out = [];
  for (const [name, rel] of Object.entries(FILES)) {
    const head = await git(root, ["show", `HEAD:${rel}`]);
    const before = head.ok ? readJSON(head.out, null) : null;
    let now = null;
    try {
      now = readJSON(fs.readFileSync(path.join(root, rel), "utf8"), null);
    } catch {}
    if (JSON.stringify(before) === JSON.stringify(now)) continue;
    if (name === "projects") {
      const b = Array.isArray(before) ? before : [];
      const n = Array.isArray(now) ? now : [];
      const old = new Map(b.map((p) => [p.slug, JSON.stringify(p)]));
      const titles = n.filter((p) => old.get(p.slug) !== JSON.stringify(p)).map((p) => p.title);
      const removed = b.filter((p) => !n.some((x) => x.slug === p.slug)).map((p) => `removed ${p.title}`);
      out.push(...titles, ...removed);
      if (!titles.length && !removed.length) out.push("project order");
    } else if (name === "gallery") {
      for (const k of Object.keys(NAMES.gallery))
        if (JSON.stringify(before?.[k]) !== JSON.stringify(now?.[k]) || JSON.stringify(before?.bg?.[k]) !== JSON.stringify(now?.bg?.[k]))
          out.push(NAMES.gallery[k]);
    } else if (name === "experiments") out.push("AI Experiments");
    else if (name === "about") out.push("About page");
    else if (name === "site") out.push("Typography");
  }
  return out;
};

const gitStatus = async (root) => {
  const branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).out;
  const st = await git(root, ["status", "--porcelain", "--untracked-files=all"]);
  const lines = st.out ? st.out.split("\n") : [];
  const isContent = (l) => CONTENT_PATHS.some((p) => l.slice(3).replace(/^"|"$/g, "").startsWith(p));
  const content = lines.filter(isContent).map((l) => l.slice(3));
  const other = lines.filter((l) => !isContent(l)).map((l) => l.slice(3));
  const ahead = await git(root, ["rev-list", "--count", `origin/${PUBLISH_BRANCH}..HEAD`]);
  const images = content.filter((f) => f.startsWith("public/")).length;
  return {
    branch,
    publishBranch: PUBLISH_BRANCH,
    content,
    images,
    other,
    unpushed: ahead.ok ? Number(ahead.out) || 0 : null,
    titles: content.length ? await changedTitles(root) : [],
  };
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_UPLOAD = 25 * 1024 * 1024; // 25 MB
const ALLOWED = {
  ".png": (b) => b.length > 8 && b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG",
  ".webp": (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  ".gif": (b) => b.length > 6 && /^GIF8[79]a$/.test(b.toString("ascii", 0, 6)),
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
    .replace(/[\u0300-\u036f]/g, "")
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

const isArr = Array.isArray;
const validate = {
  projects: validateProjects,
  gallery: (g) =>
    !g || typeof g !== "object" || isArr(g)
      ? "Expected an object"
      : ["designs", "photos", "craft"].some((k) => !isArr(g[k]))
      ? "gallery needs designs, photos and craft lists"
      : null,
  experiments: (x) => (!isArr(x) ? "Expected a list" : x.some((e) => !e || typeof e.title !== "string") ? "Every experiment needs a title" : null),
  about: (a) => (!a || typeof a !== "object" || isArr(a) ? "Expected an object" : !isArr(a.experience) ? "about needs an experience list" : null),
  site: (x) => (!x || typeof x !== "object" || isArr(x) ? "Expected an object" : x.type != null && (typeof x.type !== "object" || isArr(x.type)) ? "type should be an object" : null),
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

      server.middlewares.use("/__cms", async (req, res) => {
        try {
          const url = new URL(req.url, "http://localhost");
          const route = url.pathname;

          if (route === "/content" && req.method === "GET") {
            const all = {};
            for (const [name, rel] of Object.entries(FILES)) all[name] = JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
            return send(res, 200, all);
          }

          const putMatch = route.match(/^\/content\/([a-z]+)$/);
          if (putMatch && req.method === "PUT") {
            const name = putMatch[1];
            if (!FILES[name]) return send(res, 404, { error: `Unknown content "${name}"` });
            const raw = await readBody(req, 5 * 1024 * 1024);
            let data;
            try {
              data = JSON.parse(raw.toString("utf8"));
            } catch {
              return send(res, 400, { error: "Body is not valid JSON" });
            }
            const err = validate[name](data);
            if (err) return send(res, 400, { error: err });
            const file = path.join(root, FILES[name]);
            const tmp = `${file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
            fs.renameSync(tmp, file);
            return send(res, 200, { ok: true, savedAt: new Date().toISOString() });
          }

          // where an image goes: ?dir=gallery/photos, or the older ?slug=x meaning work/x
          const dirOf = () => {
            const d = url.searchParams.get("dir") || (url.searchParams.get("slug") ? `work/${url.searchParams.get("slug")}` : "");
            return DIR_RE.test(d) ? d : null;
          };

          if (route === "/media" && req.method === "GET") {
            const d = dirOf();
            if (!d) return send(res, 400, { error: "Invalid folder" });
            const dir = path.join(root, "public", d);
            if (!fs.existsSync(dir)) return send(res, 200, []);
            const files = fs
              .readdirSync(dir)
              .filter((f) => ALLOWED[path.extname(f).toLowerCase()])
              .map((f) => {
                const st = fs.statSync(path.join(dir, f));
                return { name: f, src: `/${d}/${f}`, bytes: st.size, mtime: st.mtimeMs };
              })
              .sort((a, b) => b.mtime - a.mtime);
            return send(res, 200, files);
          }

          if (route === "/upload" && req.method === "POST") {
            const d = dirOf();
            if (!d) return send(res, 400, { error: "Invalid folder" });
            const { base, ext } = cleanName(url.searchParams.get("name"));
            if (!ALLOWED[ext]) return send(res, 415, { error: "Only PNG, WebP and GIF files are supported" });
            const buf = await readBody(req, MAX_UPLOAD);
            if (!ALLOWED[ext](buf))
              return send(res, 415, { error: `This file isn't a real ${ext.slice(1).toUpperCase()} (renamed file?)` });
            const dir = path.join(root, "public", d);
            fs.mkdirSync(dir, { recursive: true });
            // never overwrite: toc.webp, toc-2.webp, toc-3.webp ...
            let name = `${base}${ext}`;
            for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}-${n}${ext}`;
            fs.writeFileSync(path.join(dir, name), buf);
            return send(res, 200, { name, src: `/${d}/${name}`, bytes: buf.length });
          }

          if (route === "/git" && req.method === "GET") {
            return send(res, 200, await gitStatus(root));
          }

          if (route === "/publish" && req.method === "POST") {
            const body = await readBody(req, 64 * 1024);
            let message = "";
            try {
              message = String(JSON.parse(body.toString("utf8") || "{}").message || "").trim().slice(0, 200);
            } catch {}
            const st = await gitStatus(root);
            if (st.branch !== PUBLISH_BRANCH)
              return send(res, 409, {
                error: `Publish sends to ${PUBLISH_BRANCH}, but this folder is on "${st.branch}". Switch to ${PUBLISH_BRANCH} first.`,
              });

            // is GitHub's dev ahead of us? then stop rather than guess at a merge
            const fetched = await git(root, ["fetch", "origin", PUBLISH_BRANCH]);
            if (!fetched.ok)
              return send(res, 502, { error: `Couldn't reach GitHub: ${fetched.err.split("\n").pop() || "fetch failed"}` });
            const behind = await git(root, ["rev-list", "--count", `HEAD..origin/${PUBLISH_BRANCH}`]);
            if (Number(behind.out) > 0)
              return send(res, 409, {
                error: `GitHub's ${PUBLISH_BRANCH} has ${behind.out} change${behind.out === "1" ? "" : "s"} you don't have yet. In VS Code click Sync (or run git pull), then Publish again.`,
              });

            let committed = false;
            if (st.content.length) {
              const paths = CONTENT_PATHS.filter((p) => fs.existsSync(path.join(root, p)));
              const add = await git(root, ["add", "--", ...paths]);
              if (!add.ok) return send(res, 500, { error: `git add failed: ${add.err}` });
              const msg = message || `Content: ${st.titles.slice(0, 3).join(", ") || "update"}${st.titles.length > 3 ? ` +${st.titles.length - 3} more` : ""}`;
              // commit only the content paths, even if other files are staged
              const commit = await git(root, ["commit", "-m", msg, "--only", "--", ...paths]);
              if (!commit.ok && !/nothing to commit/i.test(commit.out + commit.err))
                return send(res, 500, { error: `git commit failed: ${commit.err || commit.out}` });
              committed = commit.ok;
            }

            const ahead = await git(root, ["rev-list", "--count", `origin/${PUBLISH_BRANCH}..HEAD`]);
            if (!committed && Number(ahead.out) === 0) return send(res, 200, { ok: true, nothing: true });

            const push = await git(root, ["push", "origin", `HEAD:${PUBLISH_BRANCH}`], 120000);
            if (!push.ok)
              return send(res, 502, {
                error: /could not read|authentication|terminal prompts disabled/i.test(push.err)
                  ? "GitHub asked for a sign-in. Push once from VS Code so your Mac remembers it, then Publish again."
                  : `Push failed: ${push.err.split("\n").filter(Boolean).pop() || "unknown error"}`,
                committed,
              });
            const sha = (await git(root, ["rev-parse", "--short", "HEAD"])).out;
            return send(res, 200, { ok: true, committed, pushed: Number(ahead.out), sha });
          }

          if (route === "/compare" && req.method === "GET") {
            const f = await git(root, ["fetch", "origin", PUBLISH_BRANCH, LIVE_BRANCH]);
            if (!f.ok) return send(res, 502, { error: `Couldn't reach GitHub: ${f.err.split("\n").pop() || "fetch failed"}` });
            const range = `origin/${LIVE_BRANCH}..origin/${PUBLISH_BRANCH}`;
            const log = await git(root, ["log", "--format=%h%x09%aI%x09%s", range]);
            const behind = await git(root, ["rev-list", "--count", `origin/${PUBLISH_BRANCH}..origin/${LIVE_BRANCH}`]);
            const names = await git(root, ["diff", "--name-status", `origin/${LIVE_BRANCH}...origin/${PUBLISH_BRANCH}`]);
            const devSha = (await git(root, ["rev-parse", `origin/${PUBLISH_BRANCH}`])).out;
            const commits = log.out
              ? log.out.split("\n").map((l) => {
                  const [sha, date, ...msg] = l.split("\t");
                  return { sha, date, message: msg.join("\t") };
                })
              : [];
            const files = names.out
              ? names.out.split("\n").map((l) => {
                  const [st, ...rest] = l.split("\t");
                  const p = rest[rest.length - 1];
                  return { path: p, status: st.startsWith("A") ? "added" : st.startsWith("D") ? "removed" : "modified", content: isContentPath(p) };
                })
              : [];
            return send(res, 200, {
              ahead: commits.length,
              behind: Number(behind.out) || 0,
              devSha,
              commits,
              files,
              stagingUrl: STAGING_URL,
              liveUrl: LIVE_URL,
              live: LIVE_BRANCH,
              staging: PUBLISH_BRANCH,
            });
          }

          if (route === "/golive" && req.method === "POST") {
            const body = await readBody(req, 64 * 1024);
            let devSha = "";
            try {
              devSha = String(JSON.parse(body.toString("utf8") || "{}").devSha || "");
            } catch {}
            if (!/^[0-9a-f]{40}$/.test(devSha)) return send(res, 400, { error: "Missing staging version" });
            const f = await git(root, ["fetch", "origin", PUBLISH_BRANCH, LIVE_BRANCH]);
            if (!f.ok) return send(res, 502, { error: "Couldn't reach GitHub" });
            const now = (await git(root, ["rev-parse", `origin/${PUBLISH_BRANCH}`])).out;
            if (now !== devSha) return send(res, 409, { error: "Staging changed while you were looking. Close this and open Go live again." });
            const behind = await git(root, ["rev-list", "--count", `origin/${PUBLISH_BRANCH}..origin/${LIVE_BRANCH}`]);
            if (Number(behind.out) > 0)
              return send(res, 409, { error: `${LIVE_BRANCH} has changes that staging doesn't. Use Go live from the online CMS, or merge by hand.` });
            const push = await git(root, ["push", "origin", `${devSha}:refs/heads/${LIVE_BRANCH}`], 120000);
            if (!push.ok)
              return send(res, 502, {
                error: /could not read|authentication|terminal prompts disabled/i.test(push.err)
                  ? "GitHub asked for a sign-in. Push once from VS Code so your Mac remembers it, then try again."
                  : `Go live failed: ${push.err.split("\n").filter(Boolean).pop() || "unknown error"}`,
              });
            return send(res, 200, { ok: true, liveUrl: LIVE_URL, sha: devSha.slice(0, 7) });
          }

          return send(res, 404, { error: "Unknown CMS route" });
        } catch (e) {
          return send(res, e.status || 500, { error: e.message || "Server error" });
        }
      });
    },
  };
}
