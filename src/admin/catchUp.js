// Brings a draft up to date with what was published since it started, without losing your changes.
// For each content file, and inside a file for each top-level part (Gallery: designs, photos, craft, bg):
//   you didn't change it            -> take the newer version
//   only you changed it             -> keep yours
//   both changed it the same way    -> fine
//   both changed it differently     -> a clash: you choose (keep mine / use the newer one)
import { loadContent } from "./api";

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
// key order doesn't count as a change
const stable = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));

// list items are matched by these (gallery images and the Home strip by src, case studies by slug)
const idOf = (x) => (isObj(x) ? (typeof x.slug === "string" && x.slug) || (typeof x.src === "string" && x.src) || null : null);
const ids = (list) => {
  let empty = 0;
  const out = list.map((x) => idOf(x) ?? (isObj(x) && !x.src ? `#empty${empty++}` : null));
  return out.includes(null) || new Set(out).size !== out.length ? null : out;
};

// three-way merge of one value. Returns { mine, theirs, clashes }: mine/theirs differ only where they clash.
function merge3(base, mine, theirs, path, depth = 0) {
  const b = stable(base);
  const m = stable(mine);
  const t = stable(theirs);
  if (m === t || m === b) return { mine: theirs, theirs, clashes: [] };
  if (t === b) return { mine, theirs: mine, clashes: [] };
  if (depth < 4 && isObj(mine) && isObj(theirs)) {
    const out = { mine: {}, theirs: {}, clashes: [] };
    const keys = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])];
    for (const k of keys) {
      const r = merge3(isObj(base) ? base[k] : undefined, mine[k], theirs[k], `${path}.${k}`, depth + 1);
      if (r.mine !== undefined) out.mine[k] = r.mine;
      if (r.theirs !== undefined) out.theirs[k] = r.theirs;
      out.clashes.push(...r.clashes);
    }
    return out;
  }
  if (depth < 4 && Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs)) {
    const r = mergeList(base, mine, theirs, path, depth);
    if (r) return r;
  }
  return { mine, theirs, clashes: [path] };
}

// lists of things with an id: merge item by item, keep additions from both sides, follow whoever reordered
function mergeList(base, mine, theirs, path, depth) {
  const [B, M, T] = [ids(base), ids(mine), ids(theirs)];
  if (!B || !M || !T) return null;
  const at = (list, I) => Object.fromEntries(I.map((id, i) => [id, list[i]]));
  const [bm, mm, tm] = [at(base, B), at(mine, M), at(theirs, T)];
  const clashes = [];
  const keepM = {};
  const keepT = {};
  const all = [...new Set([...T, ...M, ...B])];
  for (const id of all) {
    const inB = id in bm;
    const inM = id in mm;
    const inT = id in tm;
    if (inM && inT) {
      const r = merge3(bm[id], mm[id], tm[id], path, depth + 1);
      keepM[id] = r.mine;
      keepT[id] = r.theirs;
      clashes.push(...r.clashes);
    } else if (inB) {
      // removed on one side: fine unless the other side changed it
      const other = inM ? mm[id] : inT ? tm[id] : undefined;
      if (other !== undefined && stable(other) !== stable(bm[id])) {
        clashes.push(path);
        if (inM) keepM[id] = mm[id];
        if (inT) keepT[id] = tm[id];
      }
    } else if (inM) {
      keepM[id] = keepT[id] = mm[id]; // added by you
    } else {
      keepM[id] = keepT[id] = tm[id]; // added since
    }
  }
  // order: whoever reordered the shared items wins; both reordering differently is a clash
  const shared = B.filter((id) => id in mm && id in tm);
  const seq = (I) => stable(I.filter((id) => shared.includes(id)));
  const mineMoved = seq(M) !== seq(B);
  const theirsMoved = seq(T) !== seq(B);
  const orderClash = mineMoved && theirsMoved && seq(M) !== seq(T);
  if (orderClash) clashes.push(path);
  const lead = mineMoved ? M : T;
  const other = mineMoved ? T : M;
  const order = [...lead];
  other.forEach((id, i) => {
    if (order.includes(id)) return;
    const prev = other.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, id); // new items go after the item they followed
  });
  const build = (keep, ord) => ord.filter((id) => id in keep).map((id) => keep[id]);
  // on an order clash, "keep mine" keeps your order and "use the newer one" keeps theirs (new items still go in)
  const withNew = (I) => I.concat(order.filter((id) => !I.includes(id)));
  return {
    mine: build(keepM, orderClash ? withNew(M) : order),
    theirs: build(keepT, orderClash ? withNew(T) : order),
    clashes: [...new Set(clashes)],
  };
}

// mine: the draft's content (no CMS keys); fromSha: the dev commit the draft started from
// Returns { head, fresh, mine, theirs, clashes }. With no clashes, mine and theirs are the same merged content.
export async function catchUp(mine, fromSha) {
  const [{ content: fresh, baseSha: head }, base] = await Promise.all([
    loadContent(),
    loadContent(fromSha).then((r) => r.content).catch(() => null), // an old commit that can't be read: everything you changed counts as a clash
  ]);
  const out = { head, fresh, mine: {}, theirs: {}, clashes: [] };
  for (const n of Object.keys(fresh)) {
    const r = merge3(base ? base[n] : undefined, mine[n] === undefined ? fresh[n] : mine[n], fresh[n], n);
    out.mine[n] = r.mine;
    out.theirs[n] = r.theirs;
    out.clashes.push(...r.clashes);
  }
  return out;
}

// "gallery.craft" -> "the Home strip"
const NAMES = {
  projects: "the case studies",
  "gallery.designs": "Gallery Design",
  "gallery.photos": "Gallery Photo",
  "gallery.craft": "the Home strip",
  "gallery.bg": "the gallery backgrounds",
  gallery: "the Gallery",
  experiments: "AI Experiments",
  about: "About",
  "site.type": "Typography",
  site: "the site settings",
};
export const clashName = (path) => NAMES[path.split(".").slice(0, 2).join(".")] || NAMES[path.split(".")[0]] || path;
export const clashList = (paths) => {
  const names = [...new Set(paths.map(clashName))];
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
};
