// Talks to the dev-only file API in cms/vite-plugin-cms.js

const json = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
};

// { projects, gallery, experiments, about }
export const loadContent = () => fetch("/__cms/content", { cache: "no-store" }).then(json);

export const saveContent = (name, data) =>
  fetch(`/__cms/content/${name}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }).then(json);

// dir is a folder under public/, e.g. "work/conde-nast-block-system" or "gallery/photos"
export const listMedia = (dir) => fetch(`/__cms/media?dir=${encodeURIComponent(dir)}`, { cache: "no-store" }).then(json);

export const ALLOWED_EXT = [".png", ".webp"];
export const ACCEPT = ".png,.webp,image/png,image/webp";

export const uploadFile = (dir, file) => {
  const ext = (file.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return Promise.reject(new Error("Only PNG and WebP files are supported"));
  return fetch(`/__cms/upload?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    body: file,
  }).then(json);
};

export const fmtBytes = (n) =>
  n == null ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;

// amber over 500 KB, red over 1 MB
export const weight = (n) => (n == null ? "" : n > 1048576 ? "heavy" : n > 512000 ? "warm" : "ok");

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
    img.src = src;
  });
