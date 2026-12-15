import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadProjects, saveProjects } from "./api";
import {
  convertLegacy,
  duplicateBlock,
  insertBlock,
  isBlockBody,
  lintProject,
  locate,
  makeBlock,
  moveTo,
  newProject,
  removeBlock,
  reorder,
  shift,
  stripKeys,
  summarize,
  updateBlock,
  withKeys,
} from "./model";
import { BlockList } from "./Blocks";
import PageDetails from "./PageDetails";
import ProjectList from "./ProjectList";
import { PreviewPane } from "./Preview";
import { MediaProvider } from "./MediaField";

const HISTORY = 80;
const COALESCE_MS = 1200; // typing bursts count as one undo step

export default function Admin() {
  const [projects, setProjects] = useState(null);
  const [savedJSON, setSavedJSON] = useState("");
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());
  const [pageOpen, setPageOpen] = useState(false);
  const [focus, setFocus] = useState({ key: null, tick: 0 });
  const [status, setStatus] = useState({ state: "loading" });
  const [toasts, setToasts] = useState([]);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const hist = useRef({ past: [], future: [], lastKind: null, lastAt: 0 });
  const [, bump] = useState(0);

  const toast = useCallback((msg, level = "info", undo) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, level, undo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), level === "error" ? 7000 : 4500);
  }, []);

  // ---------- load ----------
  const load = useCallback(async (keepSelectionSlug) => {
    const data = await loadProjects();
    const keyed = withKeys(data);
    setProjects(keyed);
    setSavedJSON(JSON.stringify(data));
    const pick = keyed.find((p) => p.slug === keepSelectionSlug) || keyed[0];
    setSelected(pick?._k || null);
    hist.current = { past: [], future: [], lastKind: null, lastAt: 0 };
    setStatus({ state: "saved" });
  }, []);

  useEffect(() => {
    load(new URLSearchParams(window.location.search).get("p")).catch((e) => setStatus({ state: "error", msg: e.message }));
  }, [load]);

  const clean = useMemo(() => (projects ? stripKeys(projects) : null), [projects]);
  const dirty = !!projects && JSON.stringify(clean) !== savedJSON;

  // pick up edits made outside the CMS (for example by Claude) when you come back to the tab
  useEffect(() => {
    const onFocus = async () => {
      if (dirty || !projects) return;
      try {
        const data = await loadProjects();
        if (JSON.stringify(data) !== savedJSON) {
          const slug = projects.find((p) => p._k === selected)?.slug;
          await load(slug);
          toast("Reloaded: projects.json changed on disk");
        }
      } catch {}
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [dirty, projects, savedJSON, selected, load, toast]);

  useEffect(() => {
    const warn = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------- change + history ----------
  // kind "type": text edits, merged into one undo step while typing. kind "op": structural changes.
  // History lives outside React state so StrictMode's double-run can't record a step twice.
  const live = useRef(null);
  live.current = projects;
  const apply = (next) => {
    live.current = next;
    setProjects(next);
    bump((n) => n + 1);
  };

  const commit = useCallback((updater, kind = "op") => {
    const cur = live.current;
    const next = typeof updater === "function" ? updater(cur) : updater;
    if (next === cur) return;
    const h = hist.current;
    const now = Date.now();
    const merge = kind === "type" && h.lastKind === "type" && now - h.lastAt < COALESCE_MS;
    if (!merge) {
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

  const project = projects?.find((p) => p._k === selected) || null;
  const idx = projects ? projects.findIndex((p) => p._k === selected) : -1;

  const setProject = useCallback(
    (fn, kind) => commit((list) => list.map((p) => (p._k === selected ? fn(p) : p)), kind),
    [commit, selected]
  );
  const setBody = useCallback((fn, kind) => setProject((p) => ({ ...p, body: fn(p.body) }), kind), [setProject]);

  // ---------- save ----------
  const save = useCallback(async () => {
    if (!projects) return;
    setStatus({ state: "saving" });
    try {
      const data = stripKeys(projects);
      await saveProjects(data);
      setSavedJSON(JSON.stringify(data));
      setStatus({ state: "saved", at: new Date() });
    } catch (e) {
      setStatus({ state: "error", msg: e.message });
      toast(e.message, "error");
    }
  }, [projects, toast]);

  const revert = useCallback(async () => {
    const slug = project?.slug;
    await load(slug);
    toast("Reverted to the saved file");
  }, [load, project, toast]);

  // ⌘S saves anywhere. ⌘Z / ⇧⌘Z undo block changes when you're not typing in a field
  // (inside a field, the field's own undo runs).
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        save();
        return;
      }
      const t = e.target;
      const typing = t.closest?.("input, textarea, select, [contenteditable='true']");
      if (typing) return;
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, undo, redo]);

  // keep ?p=slug in the address bar so a reload lands on the same project
  useEffect(() => {
    if (!project) return;
    const url = new URL(window.location.href);
    url.searchParams.set("p", project.slug);
    window.history.replaceState(null, "", url);
  }, [project?.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- issues ----------
  const allIssues = useMemo(() => (projects ? projects.flatMap((p) => lintProject(p, projects)) : []), [projects]);
  const issues = useMemo(() => allIssues.filter((i) => i.project === selected), [allIssues, selected]);
  const issuesByKey = useMemo(() => {
    const m = new Map();
    for (const i of issues) if (i.key) m.set(i.key, (m.get(i.key) || []).concat(i));
    return m;
  }, [issues]);
  const errorCount = useCallback((pk) => allIssues.filter((i) => i.project === pk && i.level === "error").length, [allIssues]);

  // ---------- block context passed down the tree ----------
  const focusBlock = useCallback((key) => setFocus((f) => ({ key, tick: f.tick + 1 })), []);
  const reveal = useCallback(
    (key) => {
      if (!project) return;
      const loc = locate(project.body, key);
      setExpanded((s) => {
        const n = new Set(s);
        n.add(key);
        if (loc?.containerKey) n.add(loc.containerKey);
        return n;
      });
      focusBlock(key);
      requestAnimationFrame(() =>
        document.querySelector(`.cms-editor [data-key="${key}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })
      );
    },
    [project, focusBlock]
  );

  const subcases = useMemo(
    () => (project && isBlockBody(project.body) ? project.body.filter((b) => b?.type === "subcase").map((b) => ({ _k: b._k, title: b.title })) : []),
    [project]
  );

  const ctx = useMemo(
    () => ({
      expanded,
      focusKey: focus.key,
      issuesByKey,
      subcases,
      toast,
      toggle: (key) => {
        setExpanded((s) => {
          const n = new Set(s);
          n.has(key) ? n.delete(key) : n.add(key);
          return n;
        });
        focusBlock(key);
      },
      update: (key, patch, kind = "type") => setBody((body) => updateBlock(body, key, patch), kind),
      remove: (key) => {
        const name = project ? summarize(locate(project.body, key)?.block) : "";
        setBody((body) => removeBlock(body, key));
        toast(`Deleted “${name.slice(0, 40)}”`, "info", true);
      },
      shift: (key, d) => setBody((body) => shift(body, key, d)),
      moveTo: (key, target) => {
        setBody((body) => moveTo(body, key, target));
        if (target) setExpanded((s) => new Set(s).add(target));
        focusBlock(key);
      },
      duplicate: (key) => setBody((body) => duplicateBlock(body, key)),
      reorder: (containerKey, from, to) => setBody((body) => reorder(body, containerKey, from, to)),
      insert: (containerKey, index, type) => {
        const b = makeBlock(type);
        setBody((body) => insertBlock(body, containerKey, index, b));
        setExpanded((s) => new Set(s).add(b._k));
        requestAnimationFrame(() => reveal(b._k));
      },
    }),
    [expanded, focus.key, issuesByKey, subcases, toast, focusBlock, setBody, project, reveal]
  );

  // ---------- render ----------
  if (status.state === "loading" && !projects) return <div className="cms-boot">Loading content…</div>;
  if (!projects) return <div className="cms-boot error">Couldn't load projects.json: {status.msg}</div>;

  const h = hist.current;
  const errors = allIssues.filter((i) => i.level === "error");
  const warns = allIssues.filter((i) => i.level === "warn");

  return (
    <div className={`cms${showPreview ? "" : " no-preview"}`}>
      <header className="cms-top">
        <div className="cms-brand">
          <strong>CMS</strong>
          <span className="cms-mono">local · writes to src/content/projects.json</span>
        </div>
        <div className="cms-top-mid">
          <button type="button" className="cms-icon" title="Undo (⌘Z)" disabled={!h.past.length} onClick={undo}>↶</button>
          <button type="button" className="cms-icon" title="Redo (⇧⌘Z)" disabled={!h.future.length} onClick={redo}>↷</button>
          <button
            type="button"
            className={`cms-issues-btn${errors.length ? " error" : warns.length ? " warn" : ""}`}
            onClick={() => setIssuesOpen((v) => !v)}
            aria-expanded={issuesOpen}
          >
            {errors.length || warns.length
              ? `${errors.length ? `${errors.length} rule break${errors.length > 1 ? "s" : ""}` : ""}${errors.length && warns.length ? ", " : ""}${warns.length ? `${warns.length} warning${warns.length > 1 ? "s" : ""}` : ""}`
              : "No issues"}
          </button>
          <button type="button" className="cms-btn sm ghost" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? "Hide preview" : "Show preview"}
          </button>
        </div>
        <div className="cms-top-right">
          <span className={`cms-status ${dirty ? "dirty" : status.state}`} role="status">
            {status.state === "saving"
              ? "Saving…"
              : status.state === "error"
              ? "Save failed"
              : dirty
              ? "Unsaved changes"
              : "All changes saved"}
          </span>
          {dirty ? (
            <button type="button" className="cms-btn sm ghost" onClick={revert}>Revert</button>
          ) : null}
          <button type="button" className="cms-btn primary" disabled={!dirty || status.state === "saving"} onClick={save}>
            Save <span className="cms-kbd">⌘S</span>
          </button>
        </div>
      </header>

      {issuesOpen ? (
        <div className="cms-issues-panel">
          {allIssues.length ? (
            <ul>
              {allIssues.map((i, n) => {
                const proj = projects.find((p) => p._k === i.project);
                return (
                  <li key={n} className={i.level}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(i.project);
                        if (i.key) setTimeout(() => reveal(i.key), 0);
                        else setPageOpen(true);
                      }}
                    >
                      <span className="cms-mono">{proj?.slug}</span> {i.msg}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>Nothing to fix.</p>
          )}
        </div>
      ) : null}

      <ProjectList
        projects={projects}
        selected={selected}
        onSelect={(k) => {
          setSelected(k);
          setExpanded(new Set());
        }}
        onReorder={(from, to) =>
          commit((list) => {
            const a = list.findIndex((p) => p._k === from);
            const b = list.findIndex((p) => p._k === to);
            const next = [...list];
            const [it] = next.splice(a, 1);
            next.splice(b, 0, it);
            return next;
          })
        }
        onAdd={() => {
          const p = newProject(projects);
          commit((list) => [...list, p]);
          setSelected(p._k);
          setPageOpen(true);
        }}
        issueCount={errorCount}
      />

      <main className="cms-editor">
        {project ? (
          <MediaProvider slug={project.slug}>
            <div className="cms-editor-head">
              <h1>{project.title || "Untitled"}</h1>
              <div className="cms-row">
                <button type="button" className="cms-btn sm ghost" onClick={() => setExpanded(new Set())}>Collapse all</button>
                <button
                  type="button"
                  className="cms-btn sm ghost"
                  onClick={() => {
                    const all = new Set();
                    const walk = (bs) => bs.forEach((b) => b?._k && (all.add(b._k), b.blocks && walk(b.blocks)));
                    if (isBlockBody(project.body)) walk(project.body);
                    setExpanded(all);
                  }}
                >
                  Expand all
                </button>
              </div>
            </div>

            <PageDetails
              project={project}
              open={pageOpen}
              setOpen={setPageOpen}
              toast={toast}
              issues={issues.filter((i) => !i.key && i.level === "error")}
              onChange={(patch, kind = "type") => setProject((p) => ({ ...p, ...patch }), kind)}
              onDelete={() => {
                const next = projects[idx + 1] || projects[idx - 1];
                commit((list) => list.filter((p) => p._k !== selected));
                setSelected(next?._k || null);
                setPageOpen(false);
                toast(`Deleted “${project.title}”`, "info", true);
              }}
            />

            {isBlockBody(project.body) ? (
              <BlockList blocks={project.body} ctx={ctx} />
            ) : (
              <div className="cms-legacy">
                <p>
                  This project still uses the old simple layout: plain paragraphs plus an images list. Convert it to blocks to edit it here.
                  It will switch to the same wide case study layout as the Condé Nast page.
                </p>
                <button type="button" className="cms-btn primary" onClick={() => setProject((p) => convertLegacy(p))}>
                  Convert to blocks
                </button>
              </div>
            )}
          </MediaProvider>
        ) : (
          <div className="cms-empty">No project selected.</div>
        )}
      </main>

      {showPreview ? (
        <PreviewPane
          proj={project}
          prevP={idx > 0 ? projects[idx - 1] : null}
          nextP={idx > -1 && idx < projects.length - 1 ? projects[idx + 1] : null}
          focusKey={focus.key}
          focusTick={focus.tick}
        />
      ) : null}

      <div className="cms-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`cms-toast ${t.level}`}>
            <span>{t.msg}</span>
            {t.undo ? (
              <button
                type="button"
                className="cms-btn sm ghost"
                onClick={() => {
                  undo();
                  setToasts((x) => x.filter((y) => y.id !== t.id));
                }}
              >
                Undo
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
