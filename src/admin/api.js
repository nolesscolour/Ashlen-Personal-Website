// Talks to the dev-only file API in cms/vite-plugin-cms.js

const json = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
};

export const loadProjects = () => fetch("/__cms/projects", { cache: "no-store" }).then(json);

export const saveProjects = (list) =>
  fetch("/__cms/projects", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(list),
  }).then(json);

export const listMedia = (slug) => fetch(`/__cms/media?slug=${encodeURIComponent(slug)}`, { cache: "no-store" }).then(json);

export const ALLOWED_EXT = [".png", ".webp"];
export const ACCEPT = ".png,.webp,image/png,image/webp";

export const uploadFile = (slug, file) => {
  const ext = (file.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return Promise.reject(new Error("Only PNG and WebP files are supported"));
  return fetch(`/__cms/upload?slug=${encodeURIComponent(slug)}&name=${encodeURIComponent(file.name)}`, {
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
