// The CMS runs in two places with the same editor:
//   local  (npm run dev / npm run cms): saves straight to files via cms/vite-plugin-cms.js, Publish pushes with your Mac's git
//   hosted (ashlendesign.vercel.app/admin): talks to api/cms.js, which reads and commits to GitHub's dev branch.
//     Save keeps a draft in this browser; uploads wait as "pending" until Publish puts everything in one commit.

export const HOSTED = !import.meta.env.DEV || import.meta.env.VITE_CMS_MODE === "hosted";

// staging = the dev branch's Vercel address; Publish lands there first
// on a test branch's link, "Staging" points at that test link instead
export const STAGING_URL =
  typeof window !== "undefined" && /-git-(?!dev-)[a-z0-9-]+-nolesscolours-projects\.vercel\.app$/.test(window.location.host)
    ? window.location.origin
    : "https://ashlen-personal-website-git-dev-nolesscolours-projects.vercel.app";

const json = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
};
const H = "/api/cms";
const post = (op, body, extra = "") =>
  fetch(`${H}?op=${op}${extra}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CMS": "1" },
    body: JSON.stringify(body || {}),
  }).then(json);
const get = (op, extra = "") => fetch(`${H}?op=${op}${extra}`, { cache: "no-store", credentials: "same-origin" }).then(json);

// ---------- sign-in (hosted only) ----------
export const session = () => (HOSTED ? get("session") : Promise.resolve({ ok: true }));
export const login = (p1, p2) => post("login", { p1, p2 });
export const logout = () => post("logout");

// ---------- images uploaded online but not published yet ----------
// path -> { sha, bytes, src }
let pending = {};
const listeners = new Set();
export const getPending = () => pending;
export const setPending = (next) => {
  pending = next || {};
  listeners.forEach((f) => f());
};
export const onPending = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

// What an <img> should load for a src like "/gallery/photos/x.webp".
// Online, a new image may only exist on dev (or not be committed yet), so it's fetched through the API.
export const resolveSrc = (src) => {
  if (!src || !HOSTED || !src.startsWith("/")) return src;
  const p = pending[`public${src}`];
  if (p) return `${H}?op=blob&sha=${p.sha}`;
  return /^\/(work|gallery|about)\//.test(src) ? `${H}?op=file&path=${encodeURIComponent(`public${src}`)}` : src;
};

// ---------- content ----------
// local: { projects, gallery, experiments, about }   hosted: same, plus baseSha (the dev commit it came from)
export const loadContent = async () => {
  if (!HOSTED) return { content: await fetch("/__cms/content", { cache: "no-store" }).then(json), baseSha: null };
  const r = await get("content");
  return { content: r.content, baseSha: r.baseSha };
};

export const saveContent = (name, data) =>
  fetch(`/__cms/content/${name}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }).then(json);

// dir is a folder under public/, e.g. "work/conde-nast-block-system" or "gallery/photos"
export const listMedia = async (dir) => {
  if (!HOSTED) return fetch(`/__cms/media?dir=${encodeURIComponent(dir)}`, { cache: "no-store" }).then(json);
  const onDev = await get("media", `&dir=${encodeURIComponent(dir)}`);
  const mine = Object.entries(pending)
    .filter(([p]) => p.startsWith(`public/${dir}/`))
    .map(([p, v]) => ({ name: p.split("/").pop(), src: p.slice("public".length), bytes: v.bytes, pending: true }));
  return [...mine, ...onDev.filter((f) => !mine.some((m) => m.src === f.src))];
};

// Video: rules live in src/lib/smartRows.js (VIDEO, checkVideo). Uploads stay off until this is true
// and the upload endpoints accept MP4.
export const VIDEO_UPLOADS = false;

export const ALLOWED_EXT = [".png", ".webp", ".gif"];
// what the file picker offers; PNG and JPG are turned into WebP before upload (src/admin/convert.js)
export const ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif";
const ONLINE_MAX = 4 * 1024 * 1024;

// POST a file with upload progress (fetch can't report it). onProgress gets 0..1.
const sendFile = (url, file, headers, onProgress) =>
  new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.withCredentials = true;
    for (const [k, v] of Object.entries(headers || {})) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      let data = {};
      try {
        data = JSON.parse(x.responseText || "{}");
      } catch {
        /* not JSON */
      }
      if (x.status >= 200 && x.status < 300) resolve(data);
      else reject(Object.assign(new Error(data.error || `Upload failed (${x.status})`), { status: x.status }));
    };
    x.onerror = () => reject(new Error("Upload failed: network error"));
    x.send(file);
  });

export const uploadFile = async (dir, file, onProgress) => {
  const ext = (file.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) throw new Error("Only PNG, WebP and GIF files can be stored. JPG is converted to WebP first.");
  if (!HOSTED)
    return sendFile(`/__cms/upload?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}`, file, {}, onProgress);
  if (file.size > ONLINE_MAX) throw new Error(`${file.name} is over 4 MB. Lower the quality or keep resizing on.`);
  const taken = Object.keys(pending)
    .filter((p) => p.startsWith(`public/${dir}/`))
    .map((p) => p.split("/").pop())
    .join(",");
  const r = await sendFile(
    `${H}?op=upload&dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}&taken=${encodeURIComponent(taken)}`,
    file,
    { "Content-Type": "application/octet-stream", "X-CMS": "1" },
    onProgress
  );
  setPending({ ...pending, [r.path]: { sha: r.sha, bytes: r.bytes } });
  return r;
};

// hosted publish: one commit on dev with the changed content files and the images they use
export const publishHosted = (body) => post("publish", body);

export const fmtBytes = (n) =>
  n == null ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;

// amber over 500 KB, red over 1 MB
export const weight = (n) => (n == null ? "" : n > 1048576 ? "heavy" : n > 512000 ? "warm" : "ok");

// local only: git status and publish run on your Mac
export const gitStatus = () => fetch("/__cms/git", { cache: "no-store" }).then(json);

export const publish = (message) =>
  fetch("/__cms/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  }).then(json);

// natural pixel size of an image, for gallery w / h
export const measure = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve(null);
    img.src = resolveSrc(src);
  });

// ---------- Go live: staging (dev) -> live site (main) ----------
export const compareLive = () =>
  HOSTED ? get("compare") : fetch("/__cms/compare", { cache: "no-store" }).then(json);
// body: { devSha, mainSha, units } (online can pick items; local sends everything)
export const goLive = (body) =>
  HOSTED
    ? post("golive", body)
    : fetch("/__cms/golive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(json);
