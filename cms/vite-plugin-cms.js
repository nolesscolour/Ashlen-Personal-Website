// Dev-only file API for the CMS at /admin.
// Runs inside `npm run dev` on your machine. It never ships to Vercel: `apply: "serve"`.
//
//   GET  /__cms/projects               -> src/content/projects.json
//   PUT  /__cms/projects               <- full projects array, validated, written atomically
//   GET  /__cms/media?slug=x           -> files in public/work/x/
//   POST /__cms/upload?slug=x&name=y   <- raw PNG or WebP bytes, saved to public/work/x/y
//   GET  /__cms/git                    -> branch, what content changed, whether dev is behind GitHub
//   POST /__cms/publish                <- commits ONLY projects.json + public/work, pushes to origin dev

import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const PUBLISH_BRANCH = "dev";
const CONTENT_PATHS = ["src/content/projects.json", "public/work"];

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

// Which case studies differ from the last commit, by title. Used for the commit message.
const changedTitles = async (root) => {
  const head = await git(root, ["show", "HEAD:src/content/projects.json"]);
  let before = [];
  try {
    before = JSON.parse(head.out || "[]");
  } catch {}
  let now = [];
  try {
    now = JSON.parse(fs.readFileSync(path.join(root, "src/content/projects.json"), "utf8"));
  } catch {}
  const old = new Map(before.map((p) => [p.slug, JSON.stringify(p)]));
  const titles = now.filter((p) => old.get(p.slug) !== JSON.stringify(p)).map((p) => p.title);
  const removed = before.filter((p) => !now.some((n) => n.slug === p.slug)).map((p) => `removed ${p.title}`);
  const reordered = !titles.length && !removed.length && before.map((p) => p.slug).join() !== now.map((p) => p.slug).join();
  return [...titles, ...removed, ...(reordered ? ["project order"] : [])];
};

const gitStatus = async (root) => {
  const branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).out;
  const st = await git(root, ["status", "--porcelain", "--untracked-files=all"]);
  const lines = st.out ? st.out.split("\n") : [];
  const isContent = (l) => CONTENT_PATHS.some((p) => l.slice(3).replace(/^"|"$/g, "").startsWith(p));
  const content = lines.filter(isContent).map((l) => l.slice(3));
  const other = lines.filter((l) => !isContent(l)).map((l) => l.slice(3));
  const ahead = await git(root, ["rev-list", "--count", `origin/${PUBLISH_BRANCH}..HEAD`]);
  const images = content.filter((f) => f.startsWith("public/work")).length;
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

          return send(res, 404, { error: "Unknown CMS route" });
        } catch (e) {
          return send(res, e.status || 500, { error: e.message || "Server error" });
        }
      });
    },
  };
}
