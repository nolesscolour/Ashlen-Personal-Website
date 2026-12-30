// Pure data helpers for the CMS. No React in here.
// Every block gets a temporary `_k` key while editing so it can be dragged and tracked.
// Keys are stripped before saving, so projects.json never sees them.

let counter = 0;
export const newKey = () => `k${Date.now().toString(36)}${(counter++).toString(36)}`;

export const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
export const isBlockBody = (body) => Array.isArray(body) && body.some(isObj);

const keyBlock = (b) => {
  if (!isObj(b)) return b;
  const out = { ...b, _k: newKey() };
  if (b.type === "subcase") out.blocks = (Array.isArray(b.blocks) ? b.blocks : []).map(keyBlock);
  return out;
};

export const withKeys = (projects) =>
  (Array.isArray(projects) ? projects : []).map((p) => ({
    ...p,
    _k: newKey(),
    body: isBlockBody(p.body) ? p.body.map(keyBlock) : Array.isArray(p.body) ? p.body : [],
  }));

export const stripKeys = (v) => {
  if (Array.isArray(v)) return v.map(stripKeys);
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, val] of Object.entries(v)) if (k !== "_k") out[k] = stripKeys(val);
  return out;
};

export const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// ---------- block factories ----------

export const BLOCK_TYPES = {
  text: { label: "Text", make: () => ({ type: "text", id: "", label: "", heading: "", html: "" }) },
  image: { label: "Image", make: () => ({ type: "image", src: "", alt: "", caption: "" }) },
  pair: {
    label: "Image pair",
    make: () => ({ type: "pair", left: { src: "", alt: "" }, right: { src: "", alt: "" } }),
  },
  subcase: {
    label: "Section",
    make: () => ({ type: "subcase", id: "", title: "New section", subtitle: "", meta: "", blocks: [] }),
  },
};

export const makeBlock = (type) => keyBlock(BLOCK_TYPES[type].make());

export const newProject = (existing) => {
  const slugs = new Set(existing.map((p) => p.slug));
  let slug = "new-project";
  for (let n = 2; slugs.has(slug); n++) slug = `new-project-${n}`;
  return {
    _k: newKey(),
    slug,
    title: "New project",
    type: "",
    year: "",
    role: "",
    summary: "",
    subtitle: "",
    meta: { role: "", timeline: "", year: "", team: "" },
    images: [],
    body: [makeBlock("text")],
  };
};

// ---------- tree operations (body is the top-level block array) ----------
// A "container" is either null (top level) or the _k of a subcase.

export const containerOf = (body, containerKey) => {
  if (!containerKey) return body;
  const sc = body.find((b) => isObj(b) && b._k === containerKey);
  return sc ? sc.blocks || [] : [];
};

const setContainer = (body, containerKey, list) =>
  !containerKey ? list : body.map((b) => (isObj(b) && b._k === containerKey ? { ...b, blocks: list } : b));

export const locate = (body, key) => {
  const i = body.findIndex((b) => isObj(b) && b._k === key);
  if (i > -1) return { containerKey: null, index: i, block: body[i] };
  for (const b of body) {
    if (isObj(b) && b.type === "subcase") {
      const j = (b.blocks || []).findIndex((x) => isObj(x) && x._k === key);
      if (j > -1) return { containerKey: b._k, index: j, block: b.blocks[j] };
    }
  }
  return null;
};

export const updateBlock = (body, key, patch) => {
  const loc = locate(body, key);
  if (!loc) return body;
  const list = [...containerOf(body, loc.containerKey)];
  const cur = list[loc.index];
  list[loc.index] = typeof patch === "function" ? patch(cur) : { ...cur, ...patch };
  return setContainer(body, loc.containerKey, list);
};

export const removeBlock = (body, key) => {
  const loc = locate(body, key);
  if (!loc) return body;
  const list = containerOf(body, loc.containerKey).filter((_, i) => i !== loc.index);
  return setContainer(body, loc.containerKey, list);
};

export const insertBlock = (body, containerKey, index, block) => {
  const list = [...containerOf(body, containerKey)];
  const at = index == null || index > list.length ? list.length : Math.max(0, index);
  list.splice(at, 0, block);
  return setContainer(body, containerKey, list);
};

export const reorder = (body, containerKey, fromKey, toKey) => {
  const list = [...containerOf(body, containerKey)];
  const from = list.findIndex((b) => b._k === fromKey);
  const to = list.findIndex((b) => b._k === toKey);
  if (from < 0 || to < 0) return body;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return setContainer(body, containerKey, list);
};

export const shift = (body, key, delta) => {
  const loc = locate(body, key);
  if (!loc) return body;
  const list = [...containerOf(body, loc.containerKey)];
  const to = loc.index + delta;
  if (to < 0 || to >= list.length) return body;
  [list[loc.index], list[to]] = [list[to], list[loc.index]];
  return setContainer(body, loc.containerKey, list);
};

// Move a block into a subcase (append) or out to the top level (placed right after its old subcase).
export const moveTo = (body, key, targetKey) => {
  const loc = locate(body, key);
  if (!loc || loc.block.type === "subcase") return body;
  if ((loc.containerKey || null) === (targetKey || null)) return body;
  const without = removeBlock(body, key);
  if (!targetKey) {
    const after = without.findIndex((b) => isObj(b) && b._k === loc.containerKey);
    return insertBlock(without, null, after + 1, loc.block);
  }
  return insertBlock(without, targetKey, null, loc.block);
};

const cloneWithNewKeys = (b) => keyBlock(stripKeys(b));

export const duplicateBlock = (body, key) => {
  const loc = locate(body, key);
  if (!loc) return body;
  const copy = cloneWithNewKeys(loc.block);
  if (copy.id) copy.id = `${copy.id}-copy`;
  return insertBlock(body, loc.containerKey, loc.index + 1, copy);
};

// Old projects keep plain paragraphs in `body` and pictures in `images`.
// This turns them into blocks, in the same order the old layout showed them.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const convertLegacy = (p) => {
  const paras = (Array.isArray(p.body) ? p.body : []).filter((x) => typeof x === "string");
  const imgs = Array.isArray(p.images) ? p.images : [];
  const img = (im) => ({ type: "image", src: im?.src || "", alt: im?.alt || "", caption: "" });
  const body = [
    img(imgs[0] || { alt: "lead image" }),
    { type: "text", id: "", label: "", heading: "", html: paras.map((t) => `<p>${esc(t)}</p>`).join("") },
    ...imgs.slice(1).map(img),
  ].map(keyBlock);
  return { ...p, body };
};

// ---------- short labels for collapsed cards ----------

const plain = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export const summarize = (b) => {
  if (!isObj(b)) return "";
  if (b.type === "text") return b.heading || b.label || plain(b.html).slice(0, 90) || "Empty text";
  if (b.type === "image") return b.caption || b.alt || (b.src ? b.src.split("/").pop() : "Empty image");
  if (b.type === "pair") return [b.left?.alt, b.right?.alt].filter(Boolean).join("  |  ") || "Image pair";
  if (b.type === "subcase") return b.title || "Untitled section";
  return b.type;
};

// ---------- content checks (Ashlen's rules) ----------
// error: breaks a hard rule. warn: should fix. info: reminder.

const EM = "—";
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const walkStrings = (v, fn, path = "") => {
  if (typeof v === "string") return fn(v, path);
  if (Array.isArray(v)) return v.forEach((x, i) => walkStrings(x, fn, `${path}[${i}]`));
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (k !== "_k" && k !== "body" && k !== "blocks") walkStrings(x, fn, path ? `${path}.${k}` : k);
};

export const lintProject = (p, all = []) => {
  const out = [];
  const add = (level, msg, key = null) => out.push({ level, msg, key, project: p._k });

  walkStrings(p, (s, path) => s.includes(EM) && add("error", `Em dash in page details (${path})`));
  if (all.filter((x) => x.slug === p.slug).length > 1) add("error", `Slug "${p.slug}" is used twice`);
  if (!ID_RE.test(p.slug || "")) add("error", "Slug must be lowercase letters, numbers and hyphens");

  if (!isBlockBody(p.body)) {
    add("info", "Old simple layout. Convert to blocks to edit it here.");
    return out;
  }

  const ids = new Map();
  let empty = 0;
  const checkImg = (im, key, where) => {
    if (!im?.src) empty++;
    else if (!im.alt || !im.alt.trim()) add("warn", `Missing alt text (${where})`, key);
  };
  const visit = (b) => {
    if (!isObj(b)) return;
    const name = summarize(b).slice(0, 40);
    walkStrings(b, (s) => s.includes(EM) && add("error", `Em dash in "${name}"`, b._k));
    if (b.id) {
      if (!ID_RE.test(b.id)) add("warn", `Side rail anchor "${b.id}" should be lowercase-with-hyphens`, b._k);
      ids.set(b.id, (ids.get(b.id) || []).concat(b._k));
    }
    if (b.type === "image") checkImg(b, b._k, "image");
    if (b.type === "pair") {
      checkImg(b.left, b._k, "pair, left");
      checkImg(b.right, b._k, "pair, right");
    }
    if (b.type === "subcase") {
      if (!b.title?.trim()) add("warn", "Section has no title", b._k);
      (b.blocks || []).forEach(visit);
    }
  };
  p.body.forEach(visit);
  for (const [id, keys] of ids) if (keys.length > 1) add("error", `Anchor "${id}" is used ${keys.length} times`, keys[1]);
  if (empty) add("info", `${empty} image slot${empty > 1 ? "s" : ""} still empty`);
  return out;
};

// ================= Gallery, AI Experiments, About =================

const keyItem = (x) => (isObj(x) ? { ...x, _k: newKey() } : x);
const keyList = (v) => (Array.isArray(v) ? v.map(keyItem) : []);

// everything the CMS edits, with temporary keys for dragging
export const keyAll = (c) => ({
  projects: withKeys(c?.projects),
  gallery: {
    ...(c?.gallery || {}),
    designs: keyList(c?.gallery?.designs),
    photos: keyList(c?.gallery?.photos),
    craft: keyList(c?.gallery?.craft),
  },
  experiments: keyList(c?.experiments),
  about: { ...(c?.about || {}), experience: keyList(c?.about?.experience) },
  site: c?.site && typeof c.site === "object" ? c.site : { type: {} },
});

export const CONTENT_NAMES = ["projects", "gallery", "experiments", "about", "site"];

export const GALLERY_COLLS = {
  designs: { label: "Design", dir: "gallery/designs", hint: "Gallery page, Design tab" },
  experiments: { label: "AI Experiments", hint: "Gallery page, AI Experiments tab" },
  photos: { label: "Photo", dir: "gallery/photos", hint: "Gallery page, Photo tab" },
  craft: { label: "Craft strip", dir: "gallery/craft", hint: "The Craft strip on Home, picked from Design and Photo" },
};

export const makeGalleryItem = (patch = {}) => keyItem({ src: "", w: 1200, h: 900, caption: "", ...patch });
export const makeExperiment = () => keyItem({ title: "New experiment", desc: "", liveUrl: "", thumb: "", tags: [] });
export const makeExperience = () =>
  keyItem({ company: "Company", type: "", start: "", end: "Present", photo: "", detail: [] });

// flat list helpers (by _k)
export const listReorder = (list, from, to) => {
  const a = list.findIndex((x) => x._k === from);
  const b = list.findIndex((x) => x._k === to);
  if (a < 0 || b < 0) return list;
  const next = [...list];
  const [it] = next.splice(a, 1);
  next.splice(b, 0, it);
  return next;
};
export const listShift = (list, key, d) => {
  const i = list.findIndex((x) => x._k === key);
  const j = i + d;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};
export const listUpdate = (list, key, patch) =>
  list.map((x) => (x._k === key ? (typeof patch === "function" ? patch(x) : { ...x, ...patch }) : x));
export const listRemove = (list, key) => list.filter((x) => x._k !== key);
export const listDuplicate = (list, key) => {
  const i = list.findIndex((x) => x._k === key);
  if (i < 0) return list;
  const next = [...list];
  next.splice(i + 1, 0, keyItem(stripKeys(list[i])));
  return next;
};

// About intro: stored as a list of paragraph strings (inline html), edited as one rich text body
export const parasToHTML = (paras) => (Array.isArray(paras) ? paras : []).map((p) => `<p>${p}</p>`).join("");
export const htmlToParas = (html) => {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  return [...doc.body.firstChild.children].map((el) => el.innerHTML.trim()).filter(Boolean);
};

// em dashes anywhere, experiments that won't link yet
const emIn = (v) => {
  let hit = false;
  walkStrings(v, (s) => {
    if (s.includes(EM)) hit = true;
  });
  return hit;
};
export const lintOthers = (doc) => {
  const out = [];
  for (const [coll, def] of Object.entries(GALLERY_COLLS)) {
    if (coll === "experiments") continue;
    for (const it of doc.gallery?.[coll] || []) {
      if (emIn(it)) out.push({ level: "error", msg: `Em dash in ${def.label} caption`, key: it._k, view: { kind: "gallery", coll } });
      if (it.src && it.w > 0 && it.h > 0 && Math.min(it.w, it.h) < 800)
        out.push({ level: "warn", msg: `“${it.caption || it.src.split("/").pop()}” is ${it.w}×${it.h}px, under the 800px minimum, so it will look soft`, key: it._k, view: { kind: "gallery", coll } });
    }
  }
  for (const x of doc.experiments || []) {
    if (emIn(x)) out.push({ level: "error", msg: `Em dash in “${x.title}”`, key: x._k, view: { kind: "gallery", coll: "experiments" } });
    if (x.liveUrl && x.liveUrl !== "#" && !/^https?:\/\//.test(x.liveUrl))
      out.push({ level: "warn", msg: `“${x.title}” link isn't a full https:// address, so the tile won't open`, key: x._k, view: { kind: "gallery", coll: "experiments" } });
  }
  const a = doc.about || {};
  if (emIn({ intro: a.intro, introNote: a.introNote, aspirations: a.aspirations, email: a.email }))
    out.push({ level: "error", msg: "Em dash in the About text", key: null, view: { kind: "about" } });
  for (const e of a.experience || [])
    if (emIn(e)) out.push({ level: "error", msg: `Em dash in experience: ${e.company}`, key: e._k, view: { kind: "about" } });
  return out;
};

// Plain-words list of what changed between two content snapshots (for the Publish dialog and commit message)
export const describeChanges = (before, after) => {
  const out = [];
  const b = before || {};
  const a = after || {};
  if (JSON.stringify(b.projects) !== JSON.stringify(a.projects)) {
    const old = new Map((b.projects || []).map((p) => [p.slug, JSON.stringify(p)]));
    const titles = (a.projects || []).filter((p) => old.get(p.slug) !== JSON.stringify(p)).map((p) => p.title);
    const removed = (b.projects || []).filter((p) => !(a.projects || []).some((x) => x.slug === p.slug)).map((p) => `removed ${p.title}`);
    out.push(...titles, ...removed);
    if (!titles.length && !removed.length) out.push("project order");
  }
  for (const [k, label] of [["designs", "Gallery: Design"], ["photos", "Gallery: Photo"], ["craft", "Home strip"]])
    if (JSON.stringify(b.gallery?.[k]) !== JSON.stringify(a.gallery?.[k]) || JSON.stringify(b.gallery?.bg?.[k]) !== JSON.stringify(a.gallery?.bg?.[k])) out.push(label);
  if (JSON.stringify(b.experiments) !== JSON.stringify(a.experiments)) out.push("AI Experiments");
  if (JSON.stringify(b.site) !== JSON.stringify(a.site)) out.push("Typography");
  if (JSON.stringify(b.about) !== JSON.stringify(a.about)) out.push("About page");
  return out;
};
