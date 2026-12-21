import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HOSTED, STAGING_URL, compareLive, getPending, gitStatus, goLive, loadContent, logout, publish, publishHosted, saveContent, session, setPending } from "./api";
import {
  newKey,
  CONTENT_NAMES,
  GALLERY_COLLS,
  convertLegacy,
  describeChanges,
  duplicateBlock,
  insertBlock,
  isBlockBody,
  keyAll,
  lintOthers,
  lintProject,
  listDuplicate,
  listRemove,
  listReorder,
  listShift,
  listUpdate,
  locate,
  makeBlock,
  makeExperience,
  makeExperiment,
  makeGalleryItem,
  moveTo,
  newProject,
  removeBlock,
  reorder,
  shift,
  stripKeys,
  summarize,
  updateBlock,
} from "./model";
import { BlockList, PageHead } from "./Canvas";
import { AboutEditor, CraftEditor, ExperimentsEditor, GalleryEditor } from "./Collections";
import Inspector from "./Inspector";
import Sidebar from "./ProjectList";
import { PreviewPane } from "./Preview";
import { TypeCanvas } from "./TypeEditor";
import { applyType } from "../lib/typography";
import { normSrc } from "../data/gallery";
import { MediaProvider } from "./MediaField";
import { ThumbHost } from "./ThumbDialog";
import { UploadHost } from "./UploadFlow";
import { catchUp, clashList } from "./catchUp";

const HISTORY = 80;
const COALESCE_MS = 1200; // a burst of typing is one undo step
const isPhone = () => window.matchMedia("(max-width: 760px)").matches;

// remembered between visits (per browser)
const pref = (k, d) => {
  try {
    const v = localStorage.getItem(`cms.${k}`);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
};
const setPref = (k, v) => {
  try {
    localStorage.setItem(`cms.${k}`, JSON.stringify(v));
  } catch {}
};

// ?v=project:<slug> | gallery:<coll> | about | type
const viewToParam = (v, projects) =>
  v.kind === "project" ? `project:${projects.find((p) => p._k === v.key)?.slug || ""}` : v.kind === "gallery" ? `gallery:${v.coll}` : v.kind === "type" ? "type" : "about";
const paramToView = (param, projects) => {
  const [kind, rest] = String(param || "").split(":");
  if (kind === "gallery" && GALLERY_COLLS[rest]) return { kind, coll: rest };
  if (kind === "about" || kind === "type") return { kind };
  const p = projects.find((x) => x.slug === rest) || projects[0];
  return p ? { kind: "project", key: p._k } : { kind: "about" };
};

const LIST_DIR = { designs: "gallery/designs", photos: "gallery/photos", craft: "gallery/craft", experiments: "gallery/experiments" };

export default function Admin() {
  const [doc, setDoc] = useState(null);
  const [typeRole, setTypeRole] = useState("title"); // Site → Typography: the kind of text being styled
  const [typeCounts, setTypeCounts] = useState({});
  const [typeMetrics, setTypeMetrics] = useState({});
  const [typeDevice, setTypeDevice] = useState("desktop");
  const [saved, setSaved] = useState({});
  const [view, setViewState] = useState({ kind: "project", key: null });
  const [sel, setSel] = useState(null); // selected block or item _k
  const [status, setStatus] = useState({ state: "loading" });
  const [toasts, setToasts] = useState([]);
  const [panel, setPanel] = useState(null); // "issues" | "publish" | "preview" | "golive"
  const [git, setGit] = useState(null);
  const [insOpen, setInsOpenState] = useState(() => (isPhone() ? false : pref("ins", true)));
  const [navOpen, setNavOpen] = useState(false);
  const [mode, setModeState] = useState(() => pref("mode", "page")); // "page" | "outline"
  const [headFolded, setHeadFoldedState] = useState(() => pref("head", false));
  const [folded, setFolded] = useState(() => new Set());
  const [authed, setAuthed] = useState(HOSTED ? null : true); // hosted: null while checking
  const [baseSha, setBaseSha] = useState(null); // hosted: the dev commit the content was loaded from
  const [draftAt, setDraftAt] = useState(null);
  const hist = useRef({ past: [], future: [], lastKind: null, lastAt: 0 });
  const [, bump] = useState(0);

  const setInsOpen = (v) => {
    setInsOpenState(v);
    if (!isPhone()) setPref("ins", v);
  };
  const setMode = (v) => {
    setModeState(v);
    setPref("mode", v);
  };
  const setHeadFolded = (v) => {
    setHeadFoldedState(v);
    setPref("head", v);
  };

  // action: true for an Undo button, or { label, run }
  const toast = useCallback((msg, level = "info", action) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, level, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), level === "error" ? 8000 : action && action !== true ? 12000 : 4500);
  }, []);

  const refreshGit = useCallback(() => (HOSTED ? Promise.resolve() : gitStatus().then(setGit).catch(() => setGit(null))), []);

  // ---------- load ----------
  const load = useCallback(
    async (param, { ignoreDraft = false } = {}) => {
      let { content: data, baseSha: sha } = await loadContent();
      let start = data;
      let caughtUp = null;
      // online: pick up the draft this browser kept, if any
      const draft = HOSTED && !ignoreDraft ? readDraft() : null;
      if (draft?.content) {
        start = draft.content;
        setPending(draft.pending || {});
        setDraftAt(draft.savedAt || null);
        // the draft started from an older version: bring in what was published since, keep your changes
        if (draft.baseSha && sha && draft.baseSha !== sha) {
          try {
            const c = await catchUp(draft.content, draft.baseSha);
            data = c.fresh;
            start = c.mine;
            // with a clash, publish still checks against the draft's version, and asks which to keep
            sha = c.clashes.length ? draft.baseSha : c.head;
            caughtUp = c;
          } catch {
            sha = draft.baseSha; // couldn't check: publish keeps guarding against overwriting newer changes
          }
        }
      } else {
        setPending({});
        setDraftAt(null);
      }
      const s = {};
      for (const n of CONTENT_NAMES) s[n] = JSON.stringify(data[n]);
      setSaved(s);
      setBaseSha(sha);
      const keyed = keyAll(start);
      setDoc(keyed);
      setViewState(paramToView(param, keyed.projects));
      setSel(null);
      hist.current = { past: [], future: [], lastKind: null, lastAt: 0 };
      setStatus({ state: "saved" });
      refreshGit();
      if (caughtUp?.clashes.length)
        toast(`${clashList(caughtUp.clashes)} also changed since your draft started. Publish will ask which version to keep.`, "info");
      else if (caughtUp) toast("Brought your draft up to date with what was published since. Your changes are kept.", "info");
      else if (draft?.content)
        toast(`Picked up your unpublished draft${draft.savedAt ? ` from ${new Date(draft.savedAt).toLocaleString()}` : ""}`, "info", {
          label: "Discard it",
          run: () => {
            clearDraft();
            load(param, { ignoreDraft: true });
          },
        });
    },
    [refreshGit, toast]
  );

  const start = useCallback(() => {
    const q = new URLSearchParams(window.location.search);
    return load(q.get("v") || (q.get("p") ? `project:${q.get("p")}` : "")).catch((e) => {
      if (e.status === 401) setAuthed(false);
      else setStatus({ state: "error", msg: e.message });
    });
  }, [load]);

  // the typography you're editing applies across the CMS straight away
  useEffect(() => {
    if (doc) applyType(doc.site?.type);
  }, [doc?.site]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!HOSTED) {
      start();
      return;
    }
    session()
      .then(() => {
        setAuthed(true);
        start();
      })
      .catch(() => setAuthed(false));
  }, [start]);

  const dirtyNames = useMemo(
    () => new Set(doc ? CONTENT_NAMES.filter((n) => JSON.stringify(stripKeys(doc[n])) !== saved[n]) : []),
    [doc, saved]
  );
  const dirty = dirtyNames.size > 0;

  // which items in the side panel have unpublished edits: "project:<key>", "order", "designs", "photos",
  // "craft", "experiments", "about"
  const changed = useMemo(() => {
    const out = new Set();
    if (!doc) return out;
    const was = {};
    for (const n of dirtyNames) {
      try {
        was[n] = JSON.parse(saved[n] || "null");
      } catch {
        was[n] = null;
      }
    }
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (was.projects !== undefined) {
      const before = Array.isArray(was.projects) ? was.projects : [];
      for (const p of doc.projects || []) {
        const old = before.find((x) => x.slug === p.slug);
        if (!old || !same(stripKeys(p), old)) out.add(`project:${p._k}`);
      }
      const now = (doc.projects || []).map((p) => p.slug).filter((sl) => before.some((x) => x.slug === sl));
      const then = before.map((p) => p.slug).filter((sl) => now.includes(sl));
      if (now.join() !== then.join() || before.length > (doc.projects || []).length) out.add("order");
    }
    if (was.gallery !== undefined)
      for (const c of ["designs", "photos", "craft"])
        if (!same(stripKeys(doc.gallery?.[c]), was.gallery?.[c]) || !same(doc.gallery?.bg?.[c], was.gallery?.bg?.[c])) out.add(c);
    if (was.experiments !== undefined) out.add("experiments");
    if (was.about !== undefined) out.add("about");
    if (was.site !== undefined) out.add("site");
    return out;
  }, [doc, saved, dirtyNames]);

  // ---------- change + history (outside React state so StrictMode can't double-record) ----------
  const live = useRef(null);
  live.current = doc;
  const apply = (next) => {
    live.current = next;
    setDoc(next);
    bump((n) => n + 1);
  };
  const commit = useCallback((updater, kind = "op") => {
    const cur = live.current;
    const next = typeof updater === "function" ? updater(cur) : updater;
    if (next === cur) return;
    const h = hist.current;
    const now = Date.now();
    if (!(kind === "type" && h.lastKind === "type" && now - h.lastAt < COALESCE_MS)) {
      h.past.push(cur);
      if (h.past.length > HISTORY) h.past.shift();
    }
    h.future = [];
    h.lastKind = kind;
    h.lastAt = now;
    apply(next);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = useCallback(() => {
    const h = hist.current;
    if (!h.past.length) return;
    h.future.push(live.current);
    h.lastKind = null;
    apply(h.past.pop());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const redo = useCallback(() => {
    const h = hist.current;
    if (!h.future.length) return;
    h.past.push(live.current);
    h.lastKind = null;
    apply(h.future.pop());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- save ----------
  const save = useCallback(async () => {
    const cur = live.current;
    if (!cur) return false;
    if (HOSTED) {
      // online, Save keeps a draft in this browser; Publish is what writes to GitHub
      const at = Date.now();
      writeDraft({ content: stripKeys(cur), pending: getPending(), baseSha, savedAt: at });
      setDraftAt(at);
      return true;
    }
    const names = CONTENT_NAMES.filter((n) => JSON.stringify(stripKeys(cur[n])) !== saved[n]);
    if (!names.length) return true;
    setStatus({ state: "saving" });
    try {
      const next = { ...saved };
      for (const n of names) {
        const data = stripKeys(cur[n]);
        await saveContent(n, data);
        next[n] = JSON.stringify(data);
      }
      setSaved(next);
      setStatus({ state: "saved" });
      refreshGit();
      return true;
    } catch (e) {
      setStatus({ state: "error", msg: e.message });
      toast(e.message, "error");
      return false;
    }
  }, [saved, toast, refreshGit, baseSha]);

  // online: keep the draft saved as you go
  useEffect(() => {
    if (!HOSTED || !doc) return;
    if (!dirty) {
      clearDraft();
      setDraftAt(null);
      return;
    }
    const t = setTimeout(() => save(), 800);
    return () => clearTimeout(t);
  }, [doc, dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  // pick up edits made outside the CMS (for example by Claude) when you come back to the tab
  useEffect(() => {
    const onFocus = async () => {
      refreshGit();
      if (HOSTED || dirty || !doc) return;
      try {
        const data = await loadContent();
        if (CONTENT_NAMES.some((n) => JSON.stringify(data[n]) !== saved[n])) {
          await load(viewToParam(view, doc.projects));
          toast("Reloaded: content changed on disk");
        }
      } catch {}
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [dirty, doc, saved, view, load, toast, refreshGit]);

  useEffect(() => {
    const warn = (e) => {
      if (!dirty || HOSTED) return; // online the draft is already kept
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------- views ----------
  const setView = useCallback((v) => {
    setViewState(v);
    setSel(null);
    setNavOpen(false);
    document.querySelector(".cms-canvas")?.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (!doc) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("p");
    url.searchParams.set("v", viewToParam(view, doc.projects));
    window.history.replaceState(null, "", url);
  }, [view, doc?.projects]); // eslint-disable-line react-hooks/exhaustive-deps

  const projects = doc?.projects || [];
  const project = view.kind === "project" ? projects.find((p) => p._k === view.key) || null : null;
  const idx = project ? projects.indexOf(project) : -1;
  const block = project && sel && isBlockBody(project.body) ? locate(project.body, sel)?.block || null : null;

  const setProject = useCallback(
    (fn, kind) => commit((d) => ({ ...d, projects: d.projects.map((p) => (p._k === view.key ? fn(p) : p)) }), kind),
    [commit, view.key]
  );
  const setBody = useCallback((fn, kind) => setProject((p) => ({ ...p, body: fn(p.body) }), kind), [setProject]);

  // the list behind a Gallery, Experiments or About view
  const getList = useCallback(
    (d) =>
      view.kind === "gallery" ? (view.coll === "experiments" ? d.experiments : d.gallery[view.coll]) : view.kind === "about" ? d.about.experience : [],
    [view]
  );
  const putList = useCallback(
    (d, list) =>
      view.kind === "gallery"
        ? view.coll === "experiments"
          ? { ...d, experiments: list }
          : { ...d, gallery: { ...d.gallery, [view.coll]: list } }
        : view.kind === "about"
        ? { ...d, about: { ...d.about, experience: list } }
        : d,
    [view]
  );
  const setList = useCallback((fn, kind) => commit((d) => putList(d, fn(getList(d))), kind), [commit, getList, putList]);
  const items = doc ? getList(doc) || [] : [];
  const item = sel ? items.find((x) => x._k === sel) || null : null;

  // ---------- issues ----------
  const allIssues = useMemo(() => {
    if (!doc) return [];
    const proj = doc.projects.flatMap((p) => lintProject(p, doc.projects).map((i) => ({ ...i, view: { kind: "project", key: p._k } })));
    return [...proj, ...lintOthers(doc)];
  }, [doc]);
  const sameView = (a, b) => a.kind === b.kind && a.key === b.key && a.coll === b.coll;
  const viewIssues = useMemo(() => allIssues.filter((i) => sameView(i.view, view)), [allIssues, view]);
  const issuesByKey = useMemo(() => {
    const m = new Map();
    for (const i of viewIssues) if (i.key) m.set(i.key, (m.get(i.key) || []).concat(i));
    return m;
  }, [viewIssues]);
  const errorCount = useCallback(
    (pk) => allIssues.filter((i) => i.view.kind === "project" && i.view.key === pk && i.level === "error").length,
    [allIssues]
  );

  // on phones the settings panel is a bottom sheet: it opens with a selection and closes without one
  const select = useCallback((k) => {
    setSel(k);
    if (isPhone()) setInsOpenState(!!k);
  }, []);
  const reveal = useCallback(
    (key) => {
      select(key);
      setTimeout(() => document.querySelector(`.cms-canvas [data-key="${key}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
    },
    [select]
  );

  const subcases = useMemo(
    () => (project && isBlockBody(project.body) ? project.body.filter((b) => b?.type === "subcase").map((b) => ({ _k: b._k, title: b.title })) : []),
    [project]
  );

  // block context for case studies
  const ctx = useMemo(
    () => ({
      selectedKey: sel,
      issuesByKey,
      subcases,
      toast,
      outline: mode === "outline",
      collapsed: folded,
      setActiveEditor: () => {},
      select,
      toggleCollapse: (k) =>
        setFolded((s) => {
          const n = new Set(s);
          n.has(k) ? n.delete(k) : n.add(k);
          return n;
        }),
      openInPage: (k) => {
        setMode("page");
        setFolded((s) => {
          const n = new Set(s);
          n.delete(k);
          const loc = project && locate(project.body, k);
          if (loc?.containerKey) n.delete(loc.containerKey);
          return n;
        });
        reveal(k);
      },
      update: (key, patch, kind = "type") => setBody((body) => updateBlock(body, key, patch), kind),
      remove: (key) => {
        const name = project ? summarize(locate(project.body, key)?.block) : "";
        setBody((body) => removeBlock(body, key));
        setSel(null);
        toast(`Deleted “${name.slice(0, 40)}”`, "info", true);
      },
      shift: (key, d) => setBody((body) => shift(body, key, d)),
      moveTo: (key, target) => {
        setBody((body) => moveTo(body, key, target));
        if (target) setFolded((s) => {
          const n = new Set(s);
          n.delete(target);
          return n;
        });
        reveal(key);
      },
      duplicate: (key) => setBody((body) => duplicateBlock(body, key)),
      reorder: (containerKey, from, to) => setBody((body) => reorder(body, containerKey, from, to)),
      insert: (containerKey, index, type) => {
        const b = makeBlock(type);
        setBody((body) => insertBlock(body, containerKey, index, b));
        if (containerKey) setFolded((s) => {
          const n = new Set(s);
          n.delete(containerKey);
          return n;
        });
        reveal(b._k);
      },
    }),
    [sel, issuesByKey, subcases, toast, mode, folded, select, setBody, project, reveal] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // list context for Gallery, Experiments, About
  const lctx = useMemo(
    () => ({
      selectedKey: sel,
      toast,
      setActiveEditor: () => {},
      select,
      update: (k, patch, kind = "type") =>
        commit((d) => {
          const list = getList(d);
          const before = list.find((x) => x._k === k)?.src;
          const next = putList(d, listUpdate(list, k, patch));
          // a replaced Gallery image stays on Home
          if (patch.src && before && patch.src !== before && view.kind === "gallery" && view.coll !== "craft")
            return { ...next, gallery: { ...next.gallery, craft: next.gallery.craft.map((c) => (normSrc(c.src) === normSrc(before) ? { ...c, src: patch.src } : c)) } };
          return next;
        }, kind),
      reorder: (from, to) => setList((l) => listReorder(l, from, to)),
      shift: (k, d) => setList((l) => listShift(l, k, d)),
      duplicate: (k) => setList((l) => listDuplicate(l, k)),
      remove: (k) => {
        commit((d) => {
          const gone = getList(d).find((x) => x._k === k)?.src;
          const next = putList(d, listRemove(getList(d), k));
          // a deleted Gallery image leaves Home too
          if (gone && view.kind === "gallery" && view.coll !== "craft")
            return { ...next, gallery: { ...next.gallery, craft: next.gallery.craft.filter((c) => normSrc(c.src) !== normSrc(gone)) } };
          return next;
        });
        setSel(null);
        toast("Deleted", "info", true);
      },
      append: (patches) => {
        const make = view.kind === "about" ? makeExperience : view.coll === "experiments" ? makeExperiment : makeGalleryItem;
        const made = patches.map((p) => ({ ...make(), ...p }));
        setList((l) => [...l, ...made], "op");
        if (made.length) reveal(made[made.length - 1]._k);
      },
    }),
    [sel, toast, select, setList, view, reveal, commit, getList, putList]
  );

  // "Show on Home" on a Design or Photo image
  const setHome = useCallback(
    (src, on) =>
      commit((d) => {
        const craft = d.gallery.craft || [];
        const has = craft.some((c) => normSrc(c.src) === normSrc(src));
        if (on === has) return d;
        return { ...d, gallery: { ...d.gallery, craft: on ? [...craft, { _k: newKey(), src }] : craft.filter((c) => normSrc(c.src) !== normSrc(src)) } };
      }, "op"),
    [commit]
  );

  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const lctxRef = useRef(lctx);
  lctxRef.current = lctx;

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
      const k = e.key.toLowerCase();
      if (mod && k === "s") {
        e.preventDefault();
        save();
        return;
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        setInsOpen(!insOpen);
        return;
      }
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else if (navOpen) setNavOpen(false);
        else if (typing) e.target.blur();
        else select(null);
        return;
      }
      if (typing) return;
      if (mod && k === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        redo();
      } else if ((e.key === "Backspace" || e.key === "Delete") && sel && !panel) {
        e.preventDefault();
        (view.kind === "project" ? ctxRef.current : lctxRef.current).remove(sel);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, undo, redo, panel, navOpen, sel, view.kind, insOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- render ----------
  if (HOSTED && authed === false)
    return (
      <Login
        onDone={() => {
          setAuthed(true);
          start();
        }}
      />
    );
  if (HOSTED && authed === null) return <div className="cms-boot">Checking sign-in…</div>;
  if (status.state === "loading" && !doc) return <div className="cms-boot">Loading content…</div>;
  if (!doc) return <div className="cms-boot error">Couldn't load content: {status.msg}</div>;

  const h = hist.current;
  const errors = allIssues.filter((i) => i.level === "error");
  const warns = allIssues.filter((i) => i.level === "warn");
  const pending = HOSTED ? 0 : git ? git.content.length + (git.unpushed || 0) : 0;
  const usedPending = () => {
    const all = JSON.stringify(stripKeys(doc));
    return Object.entries(getPending())
      .filter(([path]) => all.includes(`"${path.slice("public".length)}"`))
      .map(([path, v]) => ({ path, sha: v.sha }));
  };
  const hostedGit = HOSTED
    ? {
        branch: "dev",
        publishBranch: "dev",
        content: [...dirtyNames],
        images: usedPending().length,
        other: [],
        unpushed: 0,
        titles: describeChanges(Object.fromEntries(CONTENT_NAMES.map((n) => [n, JSON.parse(saved[n] || "null")])), stripKeys(doc)),
      }
    : null;
  const viewTitle =
    view.kind === "project" ? project?.title || "Untitled" : view.kind === "gallery" ? `Gallery · ${GALLERY_COLLS[view.coll].label}` : view.kind === "type" ? "Site · Typography" : "About";
  const sitePath = view.kind === "type" ? "/" : view.kind === "project" ? `/work/${project?.slug}` : view.kind === "gallery" ? (view.coll === "craft" ? "/" : `/gallery#${view.coll === "designs" ? "design" : view.coll === "photos" ? "photo" : "experiments"}`) : "/about";
  const dir = view.kind === "project" ? (project ? `work/${project.slug}` : "") : view.kind === "gallery" ? LIST_DIR[view.coll] : "about";
  const counts = {
    designs: doc.gallery.designs.length,
    photos: doc.gallery.photos.length,
    craft: doc.gallery.craft.length,
    experiments: doc.experiments.length,
    about: doc.about.experience.length,
  };

  return (
    <div className={`cms${insOpen ? " ins-on" : " ins-off"}${navOpen ? " nav-on" : ""}`}>
      <header className="cms-top">
        <div className="cms-brand">
          <button
            type="button"
            className="cms-icon cms-burger"
            aria-label="Show pages"
            aria-expanded={navOpen}
            onClick={() => {
              setNavOpen(!navOpen);
              if (isPhone()) select(null);
            }}
          >
            ☰
          </button>
          <strong>CMS</strong>
          <span className="cms-sep" />
          <span className="cms-top-title">{viewTitle}</span>
        </div>

        <div className="cms-top-mid">
          <button type="button" className="cms-icon" title="Undo (⌘Z)" aria-label="Undo" disabled={!h.past.length} onClick={undo}>↶</button>
          <button type="button" className="cms-icon" title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!h.future.length} onClick={redo}>↷</button>
          {view.kind === "project" && project && isBlockBody(project.body) ? (
            <div className="cms-seg cms-mode" role="group" aria-label="View">
              <button type="button" className={mode === "page" ? "on" : ""} aria-pressed={mode === "page"} onClick={() => setMode("page")} title="Edit on the page">
                Page
              </button>
              <button type="button" className={mode === "outline" ? "on" : ""} aria-pressed={mode === "outline"} onClick={() => setMode("outline")} title="One line per block, to skim and reorder">
                Outline
              </button>
            </div>
          ) : null}
        </div>

        <div className="cms-top-right">
          <button
            type="button"
            className={`cms-pill${errors.length ? " error" : warns.length ? " warn" : ""}`}
            onClick={() => setPanel(panel === "issues" ? null : "issues")}
            aria-expanded={panel === "issues"}
          >
            {errors.length ? `${errors.length} to fix` : warns.length ? `${warns.length} to check` : "No issues"}
          </button>
          {view.kind === "project" ? (
            <button type="button" className="cms-btn sm ghost cms-hide-sm" onClick={() => setPanel("preview")} title="Your unpublished draft, as it will look">Preview</button>
          ) : null}
          <a className="cms-btn sm ghost cms-hide-sm" href={`${STAGING_URL}${sitePath}`} target="_blank" rel="noreferrer" title="This page on staging: everything you've published, before Go live">
            Staging ↗
          </a>
          <span className={`cms-status ${dirty ? "dirty" : status.state}`} role="status" title={HOSTED && dirty ? "Kept in this browser until you publish" : undefined}>
            {HOSTED
              ? dirty
                ? draftAt
                  ? "Draft saved"
                  : "Draft"
                : "Up to date"
              : status.state === "saving"
              ? "Saving…"
              : status.state === "error"
              ? "Save failed"
              : dirty
              ? "Unsaved"
              : "Saved"}
          </span>
          {dirty && !HOSTED ? (
            <button type="button" className="cms-btn sm ghost" onClick={save} title="Save to your folder (⌘S)">Save</button>
          ) : null}
          {dirty && HOSTED ? (
            <button
              type="button"
              className="cms-btn sm ghost cms-hide-sm"
              title="Throw away the draft and go back to what's on dev"
              onClick={() => {
                if (!window.confirm("Throw away your unpublished changes?")) return;
                clearDraft();
                load(viewToParam(view, doc.projects), { ignoreDraft: true });
              }}
            >
              Discard
            </button>
          ) : null}
          <button type="button" className="cms-btn sm ghost" onClick={() => setPanel("golive")} title="Copy what's on staging (dev) to the live site (main)">
            Go live
          </button>
          <button
            type="button"
            className="cms-btn sm primary"
            onClick={() => {
              refreshGit();
              setPanel("publish");
            }}
            title="Save, commit and push to dev"
          >
            Publish{pending || dirty ? <span className="cms-badge">{dirty ? "•" : pending}</span> : null}
          </button>
          <button
            type="button"
            className={`cms-icon cms-panel-btn${insOpen ? " on" : ""}`}
            title={insOpen ? "Hide settings panel (⌘\\)" : "Show settings panel (⌘\\)"}
            aria-label={insOpen ? "Hide settings panel" : "Show settings panel"}
            aria-pressed={insOpen}
            onClick={() => setInsOpen(!insOpen)}
          >
            ▥
          </button>
        </div>
      </header>

      {navOpen ? <div className="cms-nav-scrim" onClick={() => setNavOpen(false)} /> : null}
      <Sidebar
        projects={projects}
        view={view}
        onView={setView}
        counts={counts}
        changed={changed}
        onReorder={(from, to) => commit((d) => ({ ...d, projects: listReorder(d.projects, from, to) }))}
        onAdd={() => {
          const p = newProject(projects);
          commit((d) => ({ ...d, projects: [...d.projects, p] }));
          setView({ kind: "project", key: p._k });
        }}
        issueCount={errorCount}
        onSignOut={
          HOSTED
            ? async () => {
                await logout().catch(() => {});
                setAuthed(false);
              }
            : null
        }
      />

      <MediaProvider dir={dir}>
        <main
          className={`cms-canvas${mode === "outline" && view.kind === "project" ? " is-outline" : ""}${view.kind === "type" ? " is-type" : ""}`}
          onMouseDown={(e) => {
            if (e.target.closest(".cms-gutter, .cms-add, .cms-bulk, .cms-add-btn, .cms-fold, .cms-folded-note, .cms-slash, .cms-bubble")) return;
            const el = e.target.closest(".cms-blk, .cms-gtile, .cms-xtile, .cms-exp");
            select(el ? el.dataset.key : null);
          }}
        >
          {view.kind === "project" && project ? (
            <div className="cms-page">
              <PageHead
                project={project}
                selected={!sel}
                collapsed={headFolded || mode === "outline"}
                onToggle={() => (mode === "outline" ? setMode("page") : setHeadFolded(!headFolded))}
                onChange={(patch) => setProject((p) => ({ ...p, ...patch }), "type")}
              />
              {isBlockBody(project.body) ? (
                <div className="proj-body">
                  <BlockList blocks={project.body} ctx={ctx} />
                </div>
              ) : (
                <div className="cms-legacy">
                  <p className="cms-legacy-k">Old simple layout</p>
                  <p>
                    This page is still plain paragraphs plus a list of images, so it can't be edited block by block. Converting keeps every word and image and
                    switches it to the same wide case study layout as the Condé Nast page.
                  </p>
                  <button type="button" className="cms-btn primary" onClick={() => setProject((p) => convertLegacy(p))}>
                    Convert to blocks
                  </button>
                </div>
              )}
            </div>
          ) : view.kind === "gallery" && view.coll === "experiments" ? (
            <div className="cms-page wide">
              <ExperimentsEditor items={doc.experiments} ctx={lctx} />
            </div>
          ) : view.kind === "gallery" ? (
            <div className="cms-page wide">
              {view.coll === "craft" ? (
                <CraftEditor picks={doc.gallery.craft} gallery={doc.gallery} ctx={lctx} onToggle={setHome} />
              ) : (
              <GalleryEditor
                coll={view.coll}
                items={doc.gallery[view.coll]}
                ctx={lctx}
                collBg={doc.gallery?.bg?.[view.coll] || ""}
                onHome={(src) => (doc.gallery.craft || []).some((c) => normSrc(c.src) === normSrc(src))}
                setCollBg={(v) =>
                  commit((d) => {
                    const bg = { ...(d.gallery?.bg || {}) };
                    if (v) bg[view.coll] = v;
                    else delete bg[view.coll];
                    const gallery = { ...d.gallery, bg };
                    if (!Object.keys(bg).length) delete gallery.bg;
                    return { ...d, gallery };
                  }, "op")
                }
              />
              )}
            </div>
          ) : view.kind === "about" ? (
            <div className="cms-page">
              <AboutEditor about={doc.about} ctx={lctx} setAbout={(patch, kind = "type") => commit((d) => ({ ...d, about: { ...d.about, ...patch } }), kind)} />
            </div>
          ) : view.kind === "type" ? (
            <TypeCanvas
              site={doc.site}
              role={typeRole}
              onPick={(r) => {
                setTypeRole(r);
                setInsOpen(true);
              }}
              onCounts={(c, m) => {
                setTypeCounts(c || {});
                setTypeMetrics(m || {});
              }}
              projects={doc.projects}
              device={typeDevice}
              onDevice={setTypeDevice}
            />
          ) : (
            <div className="cms-empty">Pick something on the left.</div>
          )}
        </main>

        {insOpen ? (
          <Inspector
            view={view}
            project={project}
            block={block}
            item={item}
            items={items}
            ctx={ctx}
            lctx={lctx}
            galleryBg={doc?.gallery?.bg || {}}
            home={{ srcs: (doc?.gallery?.craft || []).map((c) => normSrc(c.src)), set: setHome }}
            type={{ site: doc?.site, onChange: (site) => commit((d) => ({ ...d, site }), "op"), role: typeRole, onRole: setTypeRole, counts: typeCounts, metrics: typeMetrics, device: typeDevice }}
            toast={toast}
            blockIssues={sel ? issuesByKey.get(sel) || [] : []}
            itemIssues={sel ? issuesByKey.get(sel) || [] : []}
            pageIssues={viewIssues.filter((i) => !i.key)}
            onHide={() => setInsOpen(false)}
            onPage={(patch, kind = "type") => setProject((p) => ({ ...p, ...patch }), kind)}
            onDeleteProject={() => {
              const next = projects[idx + 1] || projects[idx - 1];
              const title = project?.title;
              commit((d) => ({ ...d, projects: d.projects.filter((p) => p._k !== view.key) }));
              setView(next ? { kind: "project", key: next._k } : { kind: "about" });
              toast(`Deleted “${title}”`, "info", true);
            }}
          />
        ) : null}
      </MediaProvider>

      {panel === "issues" ? (
        <Popover onClose={() => setPanel(null)} className="cms-issues">
          <div className="cms-pop-k">Content checks</div>
          {allIssues.filter((i) => i.level !== "info").length ? (
            <ul>
              {allIssues
                .filter((i) => i.level !== "info")
                .map((i, n) => (
                  <li key={n} className={i.level}>
                    <button
                      type="button"
                      onClick={() => {
                        setPanel(null);
                        setView(i.view);
                        if (i.key) setTimeout(() => reveal(i.key), 30);
                      }}
                    >
                      <span className="cms-mono">
                        {i.view.kind === "project" ? projects.find((p) => p._k === i.view.key)?.slug : i.view.kind === "gallery" ? GALLERY_COLLS[i.view.coll].label : "about"}
                      </span>
                      {i.msg}
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="cms-help">No em dashes, missing alt text or clashing anchors.</p>
          )}
          {viewIssues
            .filter((i) => i.level === "info")
            .map((i, n) => (
              <p key={n} className="cms-help">{i.msg}</p>
            ))}
        </Popover>
      ) : null}

      {panel === "publish" ? (
        <PublishDialog
          stagingHref={`${STAGING_URL}${sitePath}`}
          git={HOSTED ? hostedGit : git}
          dirty={HOSTED ? false : dirty}
          errors={errors.length}
          onClose={() => setPanel(null)}
          onPublish={async (message) => {
            if (HOSTED) {
              const t = hostedGit.titles;
              const msg = message || `Content: ${t.slice(0, 3).join(", ") || "update"}${t.length > 3 ? ` +${t.length - 3} more` : ""}`;
              const blobs = usedPending();
              // send content that differs from `fresh` (what's on dev at `base`), then make it the new starting point
              const send = async (content, fresh, base, replace) => {
                const files = Object.fromEntries(CONTENT_NAMES.filter((n) => JSON.stringify(content[n]) !== JSON.stringify(fresh[n])).map((n) => [n, content[n]]));
                const r = await publishHosted({ files, blobs, message: msg, baseSha: base });
                if (r.ok) {
                  const s = {};
                  for (const n of CONTENT_NAMES) s[n] = JSON.stringify(content[n]);
                  setSaved(s);
                  if (!r.nothing) setBaseSha(r.baseSha);
                  else setBaseSha(base);
                  setPending({});
                  clearDraft();
                  setDraftAt(null);
                  if (replace) {
                    setSel(null);
                    setDoc(keyAll(content));
                  }
                }
                return r;
              };
              const fail = (e) => {
                if (e.status === 401) setAuthed(false);
                return { error: e.message };
              };
              const cur = stripKeys(live.current);
              try {
                return await send(cur, JSON.parse(`{${CONTENT_NAMES.map((n) => `"${n}":${saved[n] ?? "null"}`).join(",")}}`), baseSha, false);
              } catch (e) {
                if (!(e.status === 409 && /changed on GitHub/.test(e.message))) return fail(e);
              }
              // something was published since your draft started: bring it in and try again
              try {
                const c = await catchUp(cur, baseSha);
                if (!c.clashes.length) return await send(c.mine, c.fresh, c.head, true);
                const what = clashList(c.clashes);
                return {
                  error: `${what[0].toUpperCase()}${what.slice(1)} also changed since your draft started (maybe from another tab). Everything else is up to date. Which version of ${what} should go to staging?`,
                  choices: [
                    { label: "Keep mine", run: () => send(c.mine, c.fresh, c.head, true).catch(fail) },
                    { label: "Use the newer one", run: () => send(c.theirs, c.fresh, c.head, true).catch(fail) },
                  ],
                };
              } catch (e) {
                return fail(e);
              }
            }
            if (dirty && !(await save())) return { error: "Save failed, so nothing was published." };
            try {
              const r = await publish(message);
              await refreshGit();
              return r;
            } catch (e) {
              await refreshGit();
              return { error: e.message };
            }
          }}
        />
      ) : null}

      <ThumbHost />
      <UploadHost />
      {panel === "golive" ? <GoLiveDialog dirty={dirty} onClose={() => setPanel(null)} onSignedOut={() => setAuthed(false)} /> : null}

      {panel === "preview" && project ? (
        <div className="cms-modal" role="dialog" aria-label="Preview" onMouseDown={(e) => e.target === e.currentTarget && setPanel(null)}>
          <div className="cms-modal-box wide">
            <PreviewPane
              proj={project}
              prevP={idx > 0 ? projects[idx - 1] : null}
              nextP={idx > -1 && idx < projects.length - 1 ? projects[idx + 1] : null}
              focusKey={sel}
              focusTick={0}
              siteType={doc.site?.type}
              onClose={() => setPanel(null)}
            />
          </div>
        </div>
      ) : null}

      <div className="cms-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`cms-toast ${t.level}`}>
            <span>{t.msg}</span>
            {t.action ? (
              <button
                type="button"
                className="cms-btn sm ghost"
                onClick={() => {
                  t.action === true ? undo() : t.action.run();
                  setToasts((x) => x.filter((y) => y.id !== t.id));
                }}
              >
                {t.action === true ? "Undo" : t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Popover({ children, onClose, className = "" }) {
  return (
    <>
      <div className="cms-scrim" onMouseDown={onClose} />
      <div className={`cms-pop ${className}`}>{children}</div>
    </>
  );
}

function PublishDialog({ git, dirty, errors, onClose, onPublish, stagingHref }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const wrongBranch = git && git.branch !== git.publishBranch;
  const nothing = git && !dirty && !git.content.length && !git.unpushed;
  const suggested = git?.titles?.length
    ? `Content: ${git.titles.slice(0, 3).join(", ")}${git.titles.length > 3 ? ` +${git.titles.length - 3} more` : ""}`
    : "Content: update";

  return (
    <div className="cms-modal" role="dialog" aria-label="Publish" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="cms-modal-box">
        <div className="cms-modal-head">
          <h2>Publish to {git?.publishBranch || "dev"}</h2>
          <button type="button" className="cms-icon" aria-label="Close" disabled={busy} onClick={onClose}>✕</button>
        </div>

        {result?.ok ? (
          <div className="cms-pub-done">
            <p className="cms-pub-big">{result.nothing ? "Already up to date." : "Published."}</p>
            <p className="cms-help">
              {result.nothing
                ? "Nothing new to send. GitHub's dev already has everything."
                : `It's on staging${result.sha ? ` (${result.sha})` : ""}. Vercel needs a minute or two to rebuild it, so refresh if you don't see the change straight away. The live site changes only when you click Go live.`}
            </p>
            <div className="cms-modal-foot">
              {!result.nothing && stagingHref ? (
                <a className="cms-btn ghost" href={stagingHref} target="_blank" rel="noreferrer">Open on staging ↗</a>
              ) : null}
              <button type="button" className="cms-btn primary" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : !git ? (
          <p className="cms-help">Checking git…</p>
        ) : (
          <>
            {wrongBranch ? (
              <p className="cms-callout error">
                This folder is on the branch <b>{git.branch}</b>. Publish only sends to <b>{git.publishBranch}</b>, so switch branches first (in VS Code, click the
                branch name at the bottom left).
              </p>
            ) : null}

            <ul className="cms-pub-list">
              {dirty ? <li>Unsaved edits (saved first)</li> : null}
              {git.titles.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {git.images ? <li>{git.images} new or changed image{git.images > 1 ? "s" : ""}</li> : null}
              {git.unpushed ? <li>{git.unpushed} earlier commit{git.unpushed > 1 ? "s" : ""} not on GitHub yet</li> : null}
              {nothing ? <li className="muted">Nothing new since the last publish</li> : null}
            </ul>

            {errors ? (
              <p className="cms-callout warn">
                {errors} content rule break{errors > 1 ? "s" : ""} (see the issues button). You can still publish to dev.
              </p>
            ) : null}

            <label className="cms-field">
              <span className="cms-field-label">Note for this version (optional)</span>
              <input value={message} placeholder={suggested} onChange={(e) => setMessage(e.target.value)} />
            </label>

            <p className="cms-help">
              {HOSTED ? "Commits your changes and new images to dev on GitHub in one go. " : ""}
              Sends only the content files in <span className="cms-mono">src/content</span> and images under <span className="cms-mono">public/</span>.
              {git.other.length
                ? ` ${git.other.length} other changed file${git.other.length > 1 ? "s" : ""} in your folder stay${git.other.length > 1 ? "" : "s"} out.`
                : ""}
            </p>

            {result?.error ? <p className={`cms-callout ${result.choices ? "warn" : "error"}`}>{result.error}</p> : null}

            <div className="cms-modal-foot">
              <button type="button" className="cms-btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
              {result?.choices
                ? result.choices.map((c, i) => (
                    <button
                      key={c.label}
                      type="button"
                      className={`cms-btn ${i === 0 ? "primary" : ""}`}
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setResult(await c.run());
                        setBusy(false);
                      }}
                    >
                      {busy ? "Publishing…" : c.label}
                    </button>
                  ))
                : null}
              {result?.choices ? null : (
              <button
                type="button"
                className="cms-btn primary"
                disabled={busy || wrongBranch || nothing}
                onClick={async () => {
                  setBusy(true);
                  setResult(null);
                  setResult(await onPublish(message.trim()));
                  setBusy(false);
                }}
              >
                {busy ? "Publishing…" : "Publish to dev"}
              </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Go live: staging (dev) -> live (main) ----------
const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function GoLiveDialog({ dirty, onClose, onSignedOut }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [openFiles, setOpenFiles] = useState(false);
  const [picked, setPicked] = useState(new Set());

  useEffect(() => {
    compareLive()
      .then((d) => {
        setInfo(d);
        // everything ticked to start, except code that can't be copied safely
        setPicked(new Set((d.units || []).filter((u) => !(u.id === "code" && d.liveHasOwnCode && !d.codeRequired)).map((u) => u.id)));
      })
      .catch((e) => {
        if (e.status === 401) onSignedOut();
        setErr(e.message);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const units = info?.units || null; // online: pick items; local: all or nothing
  const locked = (u) => info?.codeRequired || (u.id === "code" && info?.liveHasOwnCode);
  const toggle = (id) =>
    setPicked((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const count = units ? (info.codeRequired ? units.length : picked.size) : info?.ahead || 0;
  const nothingLeft = info && (units ? !units.length : !info.ahead);
  const groups = units ? ["Work", "Gallery", "About", "Site", "Code"].map((g) => [g, units.filter((u) => u.group === g)]).filter(([, l]) => l.length) : [];

  return (
    <div className="cms-modal" role="dialog" aria-label="Go live" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="cms-modal-box">
        <div className="cms-modal-head">
          <h2>Go live</h2>
          <button type="button" className="cms-icon" aria-label="Close" disabled={busy} onClick={onClose}>✕</button>
        </div>

        {done ? (
          <div className="cms-pub-done">
            <p className="cms-pub-big">{done.nothing ? "Already live." : "Going live."}</p>
            <p className="cms-help">
              {done.nothing
                ? "The live site already has everything on staging."
                : `The live site is updating${done.count ? ` with ${done.count} item${done.count === 1 ? "" : "s"}` : ""} (${done.sha}). Vercel usually finishes in a minute or two; refresh the live page then.`}
            </p>
            <div className="cms-modal-foot">
              {done.liveUrl ? (
                <a className="cms-btn ghost" href={done.liveUrl} target="_blank" rel="noreferrer">Open live site ↗</a>
              ) : null}
              <button type="button" className="cms-btn primary" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : err && !info ? (
          <p className="cms-callout error">{err}</p>
        ) : !info ? (
          <p className="cms-help">Comparing staging with the live site…</p>
        ) : nothingLeft ? (
          <>
            <p className="cms-help">The live site already matches staging. Publish something first, check it on staging, then come back.</p>
            <div className="cms-modal-foot">
              <button type="button" className="cms-btn primary" onClick={onClose}>OK</button>
            </div>
          </>
        ) : (
          <>
            <p className="cms-help">
              Pick what to copy from staging to the live site. Anything you leave unticked stays on staging for later.{" "}
              {info.stagingUrl ? (
                <a className="cms-link" href={info.stagingUrl} target="_blank" rel="noreferrer">
                  Check staging ↗
                </a>
              ) : null}
            </p>

            {dirty ? (
              <p className="cms-callout warn">You have unpublished edits. They aren't on staging yet, so they can't go live. Publish first if you want them included.</p>
            ) : null}

            {units ? (
              <>
                {info.codeRequired ? (
                  <p className="cms-callout warn">This first time everything has to go together, because the live site doesn't have the CMS's content files yet.</p>
                ) : null}
                <div className="cms-pick">
                  {groups.map(([g, list]) => (
                    <div key={g} className="cms-pick-group">
                      <div className="cms-ins-k">{g}</div>
                      {list.map((u) => (
                        <label key={u.id} className={`cms-pick-row${locked(u) ? " locked" : ""}`}>
                          <input
                            type="checkbox"
                            checked={info.codeRequired ? true : picked.has(u.id)}
                            disabled={locked(u)}
                            onChange={() => toggle(u.id)}
                          />
                          <span className="cms-pick-label">{u.label}</span>
                          <span className={`cms-pick-status ${u.status}`}>{u.status}</span>
                          {u.images?.length ? <span className="cms-pick-meta">+{u.images.length} image{u.images.length === 1 ? "" : "s"}</span> : null}
                          {u.id === "code" ? (
                            <button
                              type="button"
                              className="cms-linkbtn cms-pick-meta"
                              onClick={(e) => {
                                e.preventDefault();
                                setOpenFiles((v) => !v);
                              }}
                            >
                              {u.files.length} files
                            </button>
                          ) : null}
                        </label>
                      ))}
                      {g === "Code" ? (
                        <p className="cms-help cms-pick-note">
                          {info.liveHasOwnCode && !info.codeRequired
                            ? "The live site has its own code changes, so code can't be copied over automatically. Content still can."
                            : "Changes how the site looks or works. It goes as one block."}
                        </p>
                      ) : null}
                      {g === "Code" && openFiles ? (
                        <ul className="cms-golive-files">
                          {list[0].files.map((f) => (
                            <li key={f.path} className="cms-mono">{f.status === "added" ? "+ " : f.status === "removed" ? "− " : "~ "}{f.path}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="cms-ins-k">
                  {info.ahead} update{info.ahead === 1 ? "" : "s"} not live yet
                </div>
                <ul className="cms-golive-list">
                  {info.commits.slice(0, 12).map((c) => (
                    <li key={c.sha}>
                      <span>{c.message}</span>
                      <span className="cms-mono">{ago(c.date)}</span>
                    </li>
                  ))}
                </ul>
                <p className="cms-help">From the local CMS everything goes together. Use the online CMS to pick items.</p>
              </>
            )}

            {err ? <p className="cms-callout error">{err}</p> : null}

            <div className="cms-modal-foot">
              <button type="button" className="cms-btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
              <button
                type="button"
                className="cms-btn primary"
                disabled={busy || !count}
                onClick={async () => {
                  setBusy(true);
                  setErr("");
                  try {
                    setDone(await goLive({ devSha: info.devSha, mainSha: info.mainSha, units: units ? [...picked] : undefined }));
                  } catch (e) {
                    if (e.status === 401) onSignedOut();
                    setErr(e.message);
                  }
                  setBusy(false);
                }}
              >
                {busy ? "Going live…" : `Go live with ${count} ${units ? "item" : "update"}${count === 1 ? "" : "s"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- online drafts, kept in this browser ----------
const DRAFT_KEY = "cms.draft.v1";
function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  } catch {
    return null;
  }
}
function writeDraft(d) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {}
}
function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {}
}

// ---------- sign-in (online only) ----------
function Login({ onDone }) {
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="cms-login">
      <form
        className="cms-login-box"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          try {
            const { login } = await import("./api");
            await login(p1, p2);
            onDone();
          } catch (x) {
            setErr(x.message || "Couldn't sign in");
            setBusy(false);
          }
        }}
      >
        <div className="cms-login-k">CMS</div>
        <h1>Sign in</h1>
        <p className="cms-help">Both passwords are needed.</p>
        <label className="cms-field">
          <span className="cms-field-label">First password</span>
          <input type="password" autoComplete="current-password" autoFocus value={p1} onChange={(e) => setP1(e.target.value)} />
        </label>
        <label className="cms-field">
          <span className="cms-field-label">Second password</span>
          <input type="password" autoComplete="off" value={p2} onChange={(e) => setP2(e.target.value)} />
        </label>
        {err ? <p className="cms-callout error">{err}</p> : null}
        <button type="submit" className="cms-btn primary" disabled={busy || !p1 || !p2}>
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
