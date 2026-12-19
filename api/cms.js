// Hosted CMS backend: a Vercel function at /api/cms?op=...
// The editor at /admin calls this. It reads and writes the repo on GitHub, on the dev branch only.
//
// Vercel environment variables (Settings > Environment Variables):
//   CMS_PASSWORD_1, CMS_PASSWORD_2   both are needed to sign in
//   CMS_SECRET                       any long random string; signs the sign-in cookie
//   GITHUB_TOKEN                     fine-grained token: this repo only, Contents read and write
//   GITHUB_REPO   (optional)         defaults to nolesscolour/Ashlen-Personal-Website
//   CMS_BRANCH    (optional)         defaults to dev
//
// ops:
//   GET  session                     200 if signed in
//   POST login {p1, p2}              sets the cookie
//   POST logout
//   GET  content                     { content: {projects, gallery, experiments, about}, baseSha }
//   GET  media&dir=gallery/photos    files already on dev in public/<dir>
//   POST upload&dir=..&name=..       raw PNG/WebP/GIF body; stored as a git blob, nothing committed yet
//   GET  blob&sha=..                 an uploaded-but-unpublished image, for previews
//   GET  file&path=public/..         an image as it is on dev (may not be live yet)
//   POST publish {files, blobs, message, baseSha}   one commit on dev
//   GET  compare                     what staging (dev) has that live (main) doesn't
//   POST golive {devSha}             moves main up to that dev commit (the live site rebuilds)

import crypto from "node:crypto";

const API = process.env.GITHUB_API || "https://api.github.com";
const REPO = process.env.GITHUB_REPO || "nolesscolour/Ashlen-Personal-Website";
const LIVE = process.env.CMS_LIVE_BRANCH || "main";
// A test branch (any branch other than dev and main) saves to itself, so trying things there never touches staging.
const REF = process.env.VERCEL_GIT_COMMIT_REF || "";
const TEST = !!REF && REF !== "dev" && REF !== LIVE;
const BRANCH = TEST ? REF : process.env.CMS_BRANCH || "dev";
const STAGING_URL = process.env.CMS_STAGING_URL || "https://ashlen-personal-website-git-dev-nolesscolours-projects.vercel.app";
const LIVE_URL = process.env.CMS_LIVE_URL || "https://ashlendesign.vercel.app";
// content the CMS manages; anything else in a diff is code or design
const isContentPath = (f) => /^src\/content\//.test(f) || /^public\/(work|gallery|about)\//.test(f);
const COOKIE = "cms_session";
const WEEK = 7 * 24 * 3600;

const FILES = {
  projects: "src/content/projects.json",
  gallery: "src/content/gallery.json",
  experiments: "src/content/experiments.json",
  site: "src/content/site.json",
  about: "src/content/about.json",
};
const DIR_RE = /^(work\/[a-z0-9]+(?:-[a-z0-9]+)*|gallery\/(?:designs|photos|craft|experiments)|about)$/;
const PATH_RE = /^public\/(work\/[a-z0-9]+(?:-[a-z0-9]+)*|gallery\/(?:designs|photos|craft|experiments)|about)\/[a-z0-9][a-z0-9-]*\.(png|webp|gif)$/;
const MAGIC = {
  png: (b) => b.length > 8 && b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG",
  webp: (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  gif: (b) => b.length > 6 && /^GIF8[79]a$/.test(b.toString("ascii", 0, 6)),
};
const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel caps a request at about 4.5 MB

// ---------- helpers ----------
const send = (res, status, data, headers = {}) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
};

const readRaw = (req, limit) =>
  new Promise((resolve, reject) => {
    if (Buffer.isBuffer(req.body)) return resolve(req.body);
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("File is over 4 MB. Export it as WebP, or upload it from the local CMS."), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

const readJSON = async (req) => {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const raw = await readRaw(req, 5 * 1024 * 1024);
  try {
    return JSON.parse(raw.toString("utf8") || "{}");
  } catch {
    return {};
  }
};

const sha256 = (s) => crypto.createHash("sha256").update(String(s ?? ""), "utf8").digest();
const same = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const sign = (payload) => crypto.createHmac("sha256", process.env.CMS_SECRET || "").update(payload).digest("base64url");

const makeToken = () => {
  const payload = b64url(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + WEEK, n: crypto.randomBytes(8).toString("hex") }));
  return `${payload}.${sign(payload)}`;
};
const validToken = (tok) => {
  if (!tok || !process.env.CMS_SECRET) return false;
  const [payload, sig] = String(tok).split(".");
  if (!payload || !sig) return false;
  const good = sign(payload);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Date.now() / 1000;
  } catch {
    return false;
  }
};
const cookieOf = (req) =>
  Object.fromEntries(
    String(req.headers.cookie || "")
      .split(";")
      .map((c) => c.trim().split("="))
      .filter((p) => p.length === 2)
  )[COOKIE];
const setCookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/api/cms; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// GitHub REST
const gh = async (path, init = {}) => {
  const r = await fetch(`${API}/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ashlen-cms",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw Object.assign(new Error(`GitHub ${r.status}: ${text.slice(0, 200)}`), { status: r.status === 404 ? 404 : 502, gh: r.status });
  }
  return r;
};
const ghJSON = async (path, init) => (await gh(path, init)).json();
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

const headSha = async () => (await ghJSON(`/git/ref/heads/${BRANCH}`)).object.sha;
const fileAt = async (path, ref) => {
  try {
    return await ghJSON(`/contents/${enc(path)}?ref=${ref}`);
  } catch (e) {
    if (e.gh === 404) return null;
    throw e;
  }
};
const textAt = async (path, ref) => {
  const f = await fileAt(path, ref);
  if (!f) return null;
  if (f.content) return Buffer.from(f.content, "base64").toString("utf8");
  return Buffer.from((await ghJSON(`/git/blobs/${f.sha}`)).content, "base64").toString("utf8"); // files over 1 MB
};

const cleanName = (raw) => {
  const m = String(raw || "").match(/\.([^.]+)$/);
  const ext = m ? m[1].toLowerCase() : "";
  const base = String(raw || "")
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return { base: base || "image", ext };
};

const validate = {
  projects: (v) => Array.isArray(v) && v.every((p) => p && typeof p.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) && typeof p.title === "string" && Array.isArray(p.body)) && new Set(v.map((p) => p.slug)).size === v.length,
  gallery: (g) => g && !Array.isArray(g) && ["designs", "photos", "craft"].every((k) => Array.isArray(g[k])),
  experiments: (x) => Array.isArray(x) && x.every((e) => e && typeof e.title === "string"),
  about: (a) => a && !Array.isArray(a) && Array.isArray(a.experience),
  site: (x) => x && typeof x === "object" && !Array.isArray(x) && (x.type == null || (typeof x.type === "object" && !Array.isArray(x.type))),
};

// Does live (main) have code changes of its own? Commits made by Go live only copy staging's code,
// so they don't count; anything else that touched code on main does.
const liveOwnsCode = (back) =>
  (back.commits || []).some((c) => !/^Go live:/.test(String(c.commit?.message || ""))) &&
  (back.files || []).some((f) => !isContentPath(f.filename));

// ---------- Go live planning: what differs between live (main) and staging (dev), item by item ----------
const refSha = async (branch) => (await ghJSON(`/git/ref/heads/${branch}`)).object.sha;
const treeMap = async (sha) => {
  const c = await ghJSON(`/git/commits/${sha}`);
  const t = await ghJSON(`/git/trees/${c.tree.sha}?recursive=1`);
  const m = {};
  for (const e of t.tree || []) if (e.type === "blob") m[e.path] = e.sha;
  return m;
};
const jsonAt = async (path, ref) => {
  const t = await textAt(path, ref);
  try {
    return t == null ? null : JSON.parse(t);
  } catch {
    return null;
  }
};
const sameJSON = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const IMG_RE = /\/(?:work|gallery|about)\/[a-z0-9/-]+\.(?:png|webp|gif)/g;
const imagesIn = (v, devTree, mainTree) =>
  [...new Set((JSON.stringify(v ?? "").match(IMG_RE) || []).map((src) => `public${src}`))].filter((p) => devTree[p] && devTree[p] !== mainTree[p]);

async function livePlan(mainSha, devSha) {
  const [mainTree, devTree] = await Promise.all([treeMap(mainSha), treeMap(devSha)]);
  const main = {};
  const dev = {};
  for (const [name, path] of Object.entries(FILES)) {
    [main[name], dev[name]] = await Promise.all([mainTree[path] ? jsonAt(path, mainSha) : null, devTree[path] ? jsonAt(path, devSha) : null]);
  }
  // the first time, live doesn't have the CMS's content files yet, so everything must go together
  const codeRequired = Object.values(FILES).some((p) => !mainTree[p] && devTree[p]);
  const units = [];
  const unit = (u) => units.push({ ...u, images: imagesIn(u.value, devTree, mainTree) });

  const mp = Array.isArray(main.projects) ? main.projects : [];
  const dp = Array.isArray(dev.projects) ? dev.projects : [];
  for (const p of dp) {
    const old = mp.find((x) => x.slug === p.slug);
    if (!sameJSON(old, p)) unit({ id: `project:${p.slug}`, file: "projects", label: p.title || p.slug, group: "Work", status: old ? "changed" : "new", value: p });
  }
  for (const p of mp) if (!dp.some((x) => x.slug === p.slug)) unit({ id: `project:${p.slug}`, file: "projects", label: p.title || p.slug, group: "Work", status: "removed", value: null });
  const common = (a, b) => a.map((p) => p.slug).filter((s) => b.some((x) => x.slug === s));
  if (common(mp, dp).join() !== common(dp, mp).join()) unit({ id: "order", file: "projects", label: "Project order", group: "Work", status: "changed", value: null });

  for (const [k, label] of [["designs", "Design"], ["photos", "Photo"], ["craft", "Home craft strip"]])
    if (!sameJSON(main.gallery?.[k], dev.gallery?.[k]) || !sameJSON(main.gallery?.bg?.[k], dev.gallery?.bg?.[k]))
      unit({ id: `gallery:${k}`, file: "gallery", label, group: "Gallery", status: "changed", value: dev.gallery?.[k] });
  if (!sameJSON(main.site, dev.site)) unit({ id: "site", file: "site", label: "Typography", group: "Site", status: "changed", value: dev.site });
  if (!sameJSON(main.experiments, dev.experiments)) unit({ id: "experiments", file: "experiments", label: "AI Experiments", group: "Gallery", status: "changed", value: dev.experiments });
  if (!sameJSON(main.about, dev.about)) unit({ id: "about", file: "about", label: "Bio and experience", group: "About", status: "changed", value: dev.about });

  const codeFiles = Object.keys({ ...mainTree, ...devTree })
    .filter((p) => !isContentPath(p) && mainTree[p] !== devTree[p] && devTree[p])
    .map((p) => ({ path: p, devSha: devTree[p], status: mainTree[p] ? "modified" : "added" }));
  const removed = Object.keys(mainTree).filter((p) => !isContentPath(p) && !devTree[p]);
  if (codeFiles.length || removed.length)
    units.push({ id: "code", file: null, label: "Site code and design", group: "Code", status: "changed", files: [...codeFiles.map((f) => ({ path: f.path, status: f.status })), ...removed.map((p) => ({ path: p, status: "removed" }))] });

  return { units: units.map(({ value, ...u }) => u), codeRequired, main, dev, mainTree, devTree, codeFiles: [...codeFiles, ...removed.map((p) => ({ path: p, devSha: null }))] };
}

// live's content file with only the picked items taken from staging
function applyUnits(name, liveVal, stagingVal, ids) {
  if (liveVal == null) return stagingVal;
  if (name === "projects") {
    let out = [...liveVal];
    for (const p of stagingVal || []) {
      if (!ids.has(`project:${p.slug}`)) continue;
      const i = out.findIndex((x) => x.slug === p.slug);
      if (i > -1) out[i] = p;
      else {
        // new project: put it after the one before it on staging
        const before = (stagingVal || [])[(stagingVal || []).indexOf(p) - 1];
        const j = before ? out.findIndex((x) => x.slug === before.slug) : -1;
        out.splice(j + 1, 0, p);
      }
    }
    out = out.filter((x) => !(ids.has(`project:${x.slug}`) && !(stagingVal || []).some((p) => p.slug === x.slug)));
    if (ids.has("order")) {
      const rank = new Map((stagingVal || []).map((p, i) => [p.slug, i]));
      out = [...out].sort((a, b) => (rank.get(a.slug) ?? 1e9) - (rank.get(b.slug) ?? 1e9));
    }
    return out;
  }
  if (name === "gallery") {
    const out = { ...liveVal };
    for (const k of ["designs", "photos", "craft"])
      if (ids.has(`gallery:${k}`)) {
        out[k] = stagingVal?.[k] || [];
        // the collection's background colour goes with it
        const bg = { ...(liveVal.bg || {}) };
        if (stagingVal?.bg?.[k]) bg[k] = stagingVal.bg[k];
        else delete bg[k];
        if (Object.keys(bg).length) out.bg = bg;
        else delete out.bg;
      }
    return out;
  }
  return stagingVal; // experiments, about, site: one item each
}

// ---------- handler ----------
export default async function handler(req, res) {
  const url = new URL(req.url, "http://x");
  const op = url.searchParams.get("op") || "";

  try {
    if (!process.env.CMS_PASSWORD_1 || !process.env.CMS_PASSWORD_2 || !process.env.CMS_SECRET || !process.env.GITHUB_TOKEN)
      return send(res, 503, { error: "The CMS isn't set up yet: add CMS_PASSWORD_1, CMS_PASSWORD_2, CMS_SECRET and GITHUB_TOKEN in Vercel, then redeploy." });

    // writes must come from our own page: SameSite cookie plus a header other sites can't send without a CORS preflight
    if (req.method !== "GET" && req.headers["x-cms"] !== "1") return send(res, 403, { error: "Bad request origin" });

    if (op === "login" && req.method === "POST") {
      const { p1, p2 } = await readJSON(req);
      const ok = same(p1, process.env.CMS_PASSWORD_1) & same(p2, process.env.CMS_PASSWORD_2); // both always checked
      if (!ok) {
        await new Promise((r) => setTimeout(r, 900)); // slows down guessing
        return send(res, 401, { error: "Those passwords don't match." });
      }
      return send(res, 200, { ok: true }, { "Set-Cookie": setCookie(makeToken(), WEEK) });
    }

    if (op === "logout") return send(res, 200, { ok: true }, { "Set-Cookie": setCookie("", 0) });

    if (!validToken(cookieOf(req))) return send(res, 401, { error: "Signed out" });

    if (op === "session") return send(res, 200, { ok: true, branch: BRANCH, repo: REPO });

    if (op === "content" && req.method === "GET") {
      const sha = await headSha();
      const content = {};
      for (const [name, path] of Object.entries(FILES)) {
        const txt = await textAt(path, sha);
        if (txt == null && name === "site") {
          content.site = { type: {} }; // added later than the rest: missing just means "use the defaults"
          continue;
        }
        if (txt == null) return send(res, 500, { error: `${path} isn't on ${BRANCH} yet. Publish the CMS update to ${BRANCH} first.` });
        content[name] = JSON.parse(txt);
      }
      return send(res, 200, { content, baseSha: sha, branch: BRANCH });
    }

    if (op === "media" && req.method === "GET") {
      const dir = url.searchParams.get("dir") || "";
      if (!DIR_RE.test(dir)) return send(res, 400, { error: "Invalid folder" });
      const list = await fileAt(`public/${dir}`, BRANCH);
      const files = (Array.isArray(list) ? list : [])
        .filter((f) => f.type === "file" && /\.(png|webp|gif)$/i.test(f.name))
        .map((f) => ({ name: f.name, src: `/${dir}/${f.name}`, bytes: f.size }));
      return send(res, 200, files);
    }

    if (op === "upload" && req.method === "POST") {
      const dir = url.searchParams.get("dir") || "";
      if (!DIR_RE.test(dir)) return send(res, 400, { error: "Invalid folder" });
      const { base, ext } = cleanName(url.searchParams.get("name"));
      if (!MAGIC[ext]) return send(res, 415, { error: "Only PNG, WebP and GIF files are supported" });
      const buf = await readRaw(req, MAX_UPLOAD);
      if (!MAGIC[ext](buf)) return send(res, 415, { error: `This file isn't a real ${ext.toUpperCase()} (renamed file?)` });
      // never overwrite: pick a free name against what's on dev and what this draft already uploaded
      const taken = new Set(String(url.searchParams.get("taken") || "").split(",").filter(Boolean));
      const list = await fileAt(`public/${dir}`, BRANCH);
      for (const f of Array.isArray(list) ? list : []) taken.add(f.name);
      let name = `${base}.${ext}`;
      for (let n = 2; taken.has(name); n++) name = `${base}-${n}.${ext}`;
      const blob = await ghJSON(`/git/blobs`, { method: "POST", body: JSON.stringify({ content: buf.toString("base64"), encoding: "base64" }) });
      return send(res, 200, { name, src: `/${dir}/${name}`, path: `public/${dir}/${name}`, sha: blob.sha, bytes: buf.length });
    }

    if ((op === "blob" || op === "file") && req.method === "GET") {
      let sha = url.searchParams.get("sha") || "";
      if (op === "file") {
        const path = url.searchParams.get("path") || "";
        if (!PATH_RE.test(path)) return send(res, 400, { error: "Invalid path" });
        const f = await fileAt(path, BRANCH);
        if (!f || Array.isArray(f)) return send(res, 404, { error: "Not found" });
        sha = f.sha;
      }
      if (!/^[0-9a-f]{40}$/.test(sha)) return send(res, 400, { error: "Invalid id" });
      const blob = await ghJSON(`/git/blobs/${sha}`);
      const buf = Buffer.from(blob.content, "base64");
      res.statusCode = 200;
      res.setHeader("Content-Type", MAGIC.png(buf) ? "image/png" : MAGIC.webp(buf) ? "image/webp" : MAGIC.gif(buf) ? "image/gif" : "application/octet-stream");
      res.setHeader("Cache-Control", "private, max-age=86400, immutable"); // a blob id never changes
      res.setHeader("Content-Length", buf.length);
      return res.end(buf);
    }

    if (op === "publish" && req.method === "POST") {
      const { files = {}, blobs = [], message = "", baseSha = "" } = await readJSON(req);
      const names = Object.keys(files).filter((n) => FILES[n]);
      for (const n of names) if (!validate[n](files[n])) return send(res, 400, { error: `${n} didn't pass the checks, so nothing was published.` });
      const images = (Array.isArray(blobs) ? blobs : []).filter((b) => b && PATH_RE.test(b.path) && /^[0-9a-f]{40}$/.test(b.sha));
      if (!names.length && !images.length) return send(res, 200, { ok: true, nothing: true });

      const head = await headSha();
      // if dev moved since you loaded, make sure nobody else changed the same content file meanwhile
      if (baseSha && baseSha !== head) {
        for (const n of names) {
          const [a, b] = await Promise.all([fileAt(FILES[n], baseSha), fileAt(FILES[n], head)]);
          if ((a && a.sha) !== (b && b.sha))
            return send(res, 409, {
              error: `${FILES[n]} changed on GitHub since you opened the CMS (maybe from the local CMS). Your draft is kept: reload to see the newer version, then redo the change.`,
            });
        }
      }

      const commit = await ghJSON(`/git/commits/${head}`);
      const tree = [
        ...names.map((n) => ({ path: FILES[n], mode: "100644", type: "blob", content: JSON.stringify(files[n], null, 2) + "\n" })),
        ...images.map((b) => ({ path: b.path, mode: "100644", type: "blob", sha: b.sha })),
      ];
      const newTree = await ghJSON(`/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: commit.tree.sha, tree }) });
      const what = String(message || "").trim().slice(0, 200) || `Content: ${names.join(", ") || "images"} (from the CMS)`;
      const newCommit = await ghJSON(`/git/commits`, { method: "POST", body: JSON.stringify({ message: what, tree: newTree.sha, parents: [head] }) });
      try {
        // not forced: fails if dev moved in the last second, rather than overwrite it
        await ghJSON(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: newCommit.sha, force: false }) });
      } catch (e) {
        if (e.gh === 422) return send(res, 409, { error: "Someone pushed to dev at the same moment. Publish again." });
        throw e;
      }
      return send(res, 200, { ok: true, sha: newCommit.sha.slice(0, 7), baseSha: newCommit.sha });
    }

    if ((op === "compare" || op === "golive") && TEST)
      return send(res, 403, { error: `Go live is switched off on the test link (${REF}). Nothing here can reach the live site.` });

    if (op === "compare" && req.method === "GET") {
      const [devSha, mainSha] = await Promise.all([headSha(), refSha(LIVE)]);
      const [cmp, back, plan] = await Promise.all([
        ghJSON(`/compare/${mainSha}...${devSha}`),
        ghJSON(`/compare/${devSha}...${mainSha}`),
        livePlan(mainSha, devSha),
      ]);
      return send(res, 200, {
        ahead: cmp.ahead_by,
        behind: cmp.behind_by,
        devSha,
        mainSha,
        commits: (cmp.commits || []).map((c) => ({ sha: c.sha.slice(0, 7), message: String(c.commit.message).split("\n")[0], date: c.commit.author?.date })).reverse(),
        units: plan.units,
        codeRequired: plan.codeRequired,
        liveHasOwnCode: liveOwnsCode(back),
        selectable: true,
        stagingUrl: STAGING_URL,
        liveUrl: LIVE_URL,
        live: LIVE,
        staging: BRANCH,
      });
    }

    if (op === "golive" && req.method === "POST") {
      const { devSha = "", mainSha = "", units: picked } = await readJSON(req);
      if (!/^[0-9a-f]{40}$/.test(devSha) || !/^[0-9a-f]{40}$/.test(mainSha)) return send(res, 400, { error: "Missing versions" });
      const [devNow, mainNow] = await Promise.all([headSha(), refSha(LIVE)]);
      if (devNow !== devSha || mainNow !== mainSha)
        return send(res, 409, { error: "Staging or the live site changed while you were looking. Close this and open Go live again." });
      const plan = await livePlan(mainSha, devSha);
      if (!plan.units.length) return send(res, 200, { ok: true, nothing: true });
      const ids = new Set(Array.isArray(picked) ? picked : plan.units.map((u) => u.id));
      if (plan.codeRequired) plan.units.forEach((u) => ids.add(u.id));
      const chosen = plan.units.filter((u) => ids.has(u.id));
      if (!chosen.length) return send(res, 400, { error: "Pick at least one thing to put live." });

      const everything = chosen.length === plan.units.length;
      const cmp = await ghJSON(`/compare/${mainSha}...${devSha}`);
      if (everything && cmp.behind_by === 0) {
        // all of staging, and live has nothing of its own: just move live forward
        try {
          await ghJSON(`/git/refs/heads/${LIVE}`, { method: "PATCH", body: JSON.stringify({ sha: devSha, force: false }) });
        } catch (e) {
          if (e.gh === 422) return send(res, 409, { error: `${LIVE} changed at the same moment. Open Go live again.` });
          throw e;
        }
        return send(res, 200, { ok: true, liveUrl: LIVE_URL, sha: devSha.slice(0, 7), count: chosen.length });
      }

      if (ids.has("code")) {
        const back = await ghJSON(`/compare/${devSha}...${mainSha}`);
        if (liveOwnsCode(back))
          return send(res, 409, { error: "The live site has code changes that staging doesn't, so code can't be copied over automatically. Untick “Site code and design”, or merge by hand." });
      }

      // build live's next version: live as it is, plus the picked items from staging
      const entries = [];
      if (ids.has("code")) {
        for (const f of plan.codeFiles) entries.push({ path: f.path, mode: "100644", type: "blob", sha: f.devSha });
      }
      for (const name of Object.keys(FILES)) {
        const mine = chosen.filter((u) => u.file === name);
        if (!mine.length) continue;
        const merged = applyUnits(name, plan.main[name], plan.dev[name], new Set(mine.map((u) => u.id)));
        entries.push({ path: FILES[name], mode: "100644", type: "blob", content: JSON.stringify(merged, null, 2) + "\n" });
      }
      const imgs = new Set(chosen.flatMap((u) => u.images || []));
      for (const p of imgs) if (plan.devTree[p]) entries.push({ path: p, mode: "100644", type: "blob", sha: plan.devTree[p] });

      const base = await ghJSON(`/git/commits/${mainSha}`);
      const tree = await ghJSON(`/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree: entries }) });
      const label = chosen.map((u) => u.label).slice(0, 4).join(", ") + (chosen.length > 4 ? ` +${chosen.length - 4} more` : "");
      const commit = await ghJSON(`/git/commits`, { method: "POST", body: JSON.stringify({ message: `Go live: ${label} (from the CMS)`, tree: tree.sha, parents: [mainSha] }) });
      try {
        await ghJSON(`/git/refs/heads/${LIVE}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
      } catch (e) {
        if (e.gh === 422) return send(res, 409, { error: `${LIVE} changed at the same moment. Open Go live again.` });
        throw e;
      }
      return send(res, 200, { ok: true, liveUrl: LIVE_URL, sha: commit.sha.slice(0, 7), count: chosen.length });
    }

    return send(res, 404, { error: "Unknown op" });
  } catch (e) {
    return send(res, e.status || 500, { error: e.message || "Server error" });
  }
}
