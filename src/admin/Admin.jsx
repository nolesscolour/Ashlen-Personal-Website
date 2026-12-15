import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gitStatus, loadProjects, publish, saveProjects } from "./api";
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
import { BlockList, PageHead } from "./Canvas";
import Inspector from "./Inspector";
import ProjectList from "./ProjectList";
import { PreviewPane } from "./Preview";
import { MediaProvider } from "./MediaField";
import { FormatBar } from "./RichText";

const HISTORY = 80;
const COALESCE_MS = 1200; // a burst of typing is one undo step

export default function Admin() {
  const [projects, setProjects] = useState(null);
  const [savedJSON, setSavedJSON] = useState("");
  const [selected, setSelected] = useState(null); // project _k
  const [blockKey, setBlockKey] = useState(null); // selected block _k, null = page
  const [activeEditor, setActiveEditor] = useState(null);
  const [status, setStatus] = useState({ state: "loading" });
  const [toasts, setToasts] = useState([]);
  const [panel, setPanel] = useState(null); // "issues" | "publish" | "preview"
  const [git, setGit] = useState(null);
  const hist = useRef({ past: [], future: [], lastKind: null, lastAt: 0 });
  const [, bump] = useState(0);

  const toast = useCallback((msg, level = "info", undo) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, level, undo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), level === "error" ? 8000 : 4500);
  }, []);

  const refreshGit = useCallback(() => gitStatus().then(setGit).catch(() => setGit(null)), []);

  // ---------- load ----------
  const load = useCallback(
    async (slug) => {
      const data = await loadProjects();
      const keyed = withKeys(data);
      setProjects(keyed);
      setSavedJSON(JSON.stringify(data));
      setSelected((keyed.find((p) => p.slug === slug) || keyed[0])?._k || null);
      setBlockKey(null);
      hist.current = { past: [], future: [], lastKind: null, lastAt: 0 };
      setStatus({ state: "saved" });
      refreshGit();
    },
    [refreshGit]
  );

  useEffect(() => {
    load(new URLSearchParams(window.location.search).get("p")).catch((e) => setStatus({ state: "error", msg: e.message }));
  }, [load]);

  const dirty = useMemo(() => !!projects && JSON.stringify(stripKeys(projects)) !== savedJSON, [projects, savedJSON]);

  // pick up edits made outside the CMS (for example by Claude) when you come back to the tab
  useEffect(() => {
    const onFocus = async () => {
      refreshGit();
      if (dirty || !projects) return;
      try {
        const data = await loadProjects();
        if (JSON.stringify(data) !== savedJSON) {
          await load(projects.find((p) => p._k === selected)?.slug);
          toast("Reloaded: projects.json changed on disk");
        }
      } catch {}
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [dirty, projects, savedJSON, selected, load, toast, refreshGit]);

  useEffect(() => {
    const warn = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ---------- change + history (kept outside React state so StrictMode can't double-record) ----------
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

  const project = projects?.find((p) => p._k === selected) || null;
  const idx = projects ? projects.findIndex((p) => p._k === selected) : -1;
  const block = project && blockKey && isBlockBody(project.body) ? locate(project.body, blockKey)?.block || null : null;

  const setProject = useCallback((fn, kind) => commit((list) => list.map((p) => (p._k === selected ? fn(p) : p)), kind), [commit, selected]);
  const setBody = useCallback((fn, kind) => setProject((p) => ({ ...p, body: fn(p.body) }), kind), [setProject]);

  // ---------- save ----------
  const save = useCallback(async () => {
    const cur = live.current;
    if (!cur) return false;
    setStatus({ state: "saving" });
    try {
      const data = stripKeys(cur);
      await saveProjects(data);
      setSavedJSON(JSON.stringify(data));
      setStatus({ state: "saved" });
      refreshGit();
      return true;
    } catch (e) {
      setStatus({ state: "error", msg: e.message });
      toast(e.message, "error");
      return false;
    }
  }, [toast, refreshGit]);

  // ---------- issues ----------
  const allIssues = useMemo(() => (projects ? projects.flatMap((p) => lintProject(p, projects)) : []), [projects]);
  const issues = useMemo(() => allIssues.filter((i) => i.project === selected), [allIssues, selected]);
  const issuesByKey = useMemo(() => {
    const m = new Map();
    for (const i of issues) if (i.key) m.set(i.key, (m.get(i.key) || []).concat(i));
    return m;
  }, [issues]);
  const errorCount = useCallback((pk) => allIssues.filter((i) => i.project === pk && i.level === "error").length, [allIssues]);

  const reveal = useCallback((key) => {
    setBlockKey(key);
    setTimeout(() => document.querySelector(`.cms-canvas [data-key="${key}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
  }, []);

  const subcases = useMemo(
    () => (project && isBlockBody(project.body) ? project.body.filter((b) => b?.type === "subcase").map((b) => ({ _k: b._k, title: b.title })) : []),
    [project]
  );

  const ctx = useMemo(
    () => ({
      selectedKey: blockKey,
      issuesByKey,
      subcases,
      toast,
      setActiveEditor,
      select: (k) => setBlockKey(k),
      update: (key, patch, kind = "type") => setBody((body) => updateBlock(body, key, patch), kind),
      remove: (key) => {
        const name = project ? summarize(locate(project.body, key)?.block) : "";
        setBody((body) => removeBlock(body, key));
        setBlockKey(null);
        toast(`Deleted “${name.slice(0, 40)}”`, "info", true);
      },
      shift: (key, d) => setBody((body) => shift(body, key, d)),
      moveTo: (key, target) => {
        setBody((body) => moveTo(body, key, target));
        reveal(key);
      },
      duplicate: (key) => setBody((body) => duplicateBlock(body, key)),
      reorder: (containerKey, from, to) => setBody((body) => reorder(body, containerKey, from, to)),
      insert: (containerKey, index, type) => {
        const b = makeBlock(type);
        setBody((body) => insertBlock(body, containerKey, index, b));
        reveal(b._k);
      },
    }),
    [blockKey, issuesByKey, subcases, toast, setBody, project, reveal]
  );
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const typing = e.target.closest?.("input, textarea, select, [contenteditable='true']");
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
        return;
      }
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else if (typing) e.target.blur();
        else setBlockKey(null);
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.key === "Backspace" || e.key === "Delete") && blockKey && !panel) {
        e.preventDefault();
        ctxRef.current.remove(blockKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, undo, redo, panel, blockKey]);

  // keep ?p=slug in the address bar so a reload lands on the same project
  useEffect(() => {
    if (!project) return;
    const url = new URL(window.location.href);
    url.searchParams.set("p", project.slug);
    window.history.replaceState(null, "", url);
  }, [project?.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- render ----------
  if (status.state === "loading" && !projects) return <div className="cms-boot">Loading content…</div>;
  if (!projects) return <div className="cms-boot error">Couldn't load projects.json: {status.msg}</div>;

  const h = hist.current;
  const errors = allIssues.filter((i) => i.level === "error");
  const warns = allIssues.filter((i) => i.level === "warn");
  const pending = git ? git.content.length + (git.unpushed || 0) : 0;
  const blockIssues = blockKey ? issuesByKey.get(blockKey) || [] : [];
  const pageIssues = issues.filter((i) => !i.key);

  return (
    <div className="cms">
      <header className="cms-top">
        <div className="cms-brand">
          <strong>CMS</strong>
          <span className="cms-sep" />
          <span className="cms-top-title">{project?.title || "Untitled"}</span>
        </div>

        <div className="cms-top-mid">
          <button type="button" className="cms-icon" title="Undo (⌘Z)" aria-label="Undo" disabled={!h.past.length} onClick={undo}>↶</button>
          <button type="button" className="cms-icon" title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!h.future.length} onClick={redo}>↷</button>
          <span className="cms-tool-sep" />
          <FormatBar editor={activeEditor} />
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
          <button type="button" className="cms-btn sm ghost" onClick={() => setPanel("preview")}>Preview</button>
          <span className={`cms-status ${dirty ? "dirty" : status.state}`} role="status">
            {status.state === "saving" ? "Saving…" : status.state === "error" ? "Save failed" : dirty ? "Unsaved" : "Saved"}
          </span>
          {dirty ? (
            <button type="button" className="cms-btn sm ghost" onClick={save} title="Save to your folder (⌘S)">Save</button>
          ) : null}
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
        </div>
      </header>

      <ProjectList
        projects={projects}
        selected={selected}
        onSelect={(k) => {
          setSelected(k);
          setBlockKey(null);
          setActiveEditor(null);
          document.querySelector(".cms-canvas")?.scrollTo(0, 0);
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
          setBlockKey(null);
        }}
        issueCount={errorCount}
      />

      <main
        className="cms-canvas"
        onMouseDown={(e) => {
          if (e.target.closest(".cms-gutter, .cms-add")) return;
          const blk = e.target.closest(".cms-blk");
          setBlockKey(blk ? blk.dataset.key : null);
        }}
      >
        {project ? (
          <MediaProvider slug={project.slug}>
            <div className="cms-page">
              <PageHead project={project} selected={!blockKey} onChange={(patch) => setProject((p) => ({ ...p, ...patch }), "type")} />
              {isBlockBody(project.body) ? (
                <div className="proj-body">
                  <BlockList blocks={project.body} ctx={ctx} />
                </div>
              ) : (
                <div className="cms-legacy">
                  <p className="cms-legacy-k">Old simple layout</p>
                  <p>
                    This page is still plain paragraphs plus a list of images, so it can't be edited block by block. Converting keeps every
                    word and image and switches it to the same wide case study layout as the Condé Nast page.
                  </p>
                  <button type="button" className="cms-btn primary" onClick={() => setProject((p) => convertLegacy(p))}>
                    Convert to blocks
                  </button>
                </div>
              )}
            </div>
          </MediaProvider>
        ) : (
          <div className="cms-empty">No project selected.</div>
        )}
      </main>

      {project ? (
        <MediaProvider slug={project.slug}>
          <Inspector
            project={project}
            block={block}
            ctx={ctx}
            toast={toast}
            blockIssues={blockIssues}
            pageIssues={pageIssues}
            onPage={(patch, kind = "type") => setProject((p) => ({ ...p, ...patch }), kind)}
            onDeleteProject={() => {
              const next = projects[idx + 1] || projects[idx - 1];
              commit((list) => list.filter((p) => p._k !== selected));
              setSelected(next?._k || null);
              toast(`Deleted “${project.title}”`, "info", true);
            }}
          />
        </MediaProvider>
      ) : null}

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
                        setSelected(i.project);
                        setPanel(null);
                        if (i.key) setTimeout(() => reveal(i.key), 0);
                        else setBlockKey(null);
                      }}
                    >
                      <span className="cms-mono">{projects.find((p) => p._k === i.project)?.slug}</span>
                      {i.msg}
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="cms-help">No em dashes, missing alt text or clashing anchors.</p>
          )}
          {allIssues
            .filter((i) => i.level === "info" && i.project === selected)
            .map((i, n) => (
              <p key={n} className="cms-help">{i.msg}</p>
            ))}
        </Popover>
      ) : null}

      {panel === "publish" ? (
        <PublishDialog
          git={git}
          dirty={dirty}
          errors={errors.length}
          onClose={() => setPanel(null)}
          onPublish={async (message) => {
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

      {panel === "preview" && project ? (
        <div className="cms-modal" role="dialog" aria-label="Preview" onMouseDown={(e) => e.target === e.currentTarget && setPanel(null)}>
          <div className="cms-modal-box wide">
            <PreviewPane
              proj={project}
              prevP={idx > 0 ? projects[idx - 1] : null}
              nextP={idx > -1 && idx < projects.length - 1 ? projects[idx + 1] : null}
              focusKey={blockKey}
              focusTick={0}
              onClose={() => setPanel(null)}
            />
          </div>
        </div>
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

function Popover({ children, onClose, className = "" }) {
  return (
    <>
      <div className="cms-scrim" onMouseDown={onClose} />
      <div className={`cms-pop ${className}`}>{children}</div>
    </>
  );
}

function PublishDialog({ git, dirty, errors, onClose, onPublish }) {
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
                : `Pushed to GitHub's dev${result.sha ? ` (${result.sha})` : ""}. Vercel rebuilds the dev preview on its own, usually within a minute or two. The live site on main hasn't changed.`}
            </p>
            <div className="cms-modal-foot">
              <button type="button" className="cms-btn primary" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : !git ? (
          <p className="cms-help">Checking git…</p>
        ) : (
          <>
            {wrongBranch ? (
              <p className="cms-callout error">
                This folder is on the branch <b>{git.branch}</b>. Publish only sends to <b>{git.publishBranch}</b>, so switch branches first (in VS Code, click the branch name at the bottom left).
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
              Sends only <span className="cms-mono">projects.json</span> and images in <span className="cms-mono">public/work</span>.
              {git.other.length
                ? ` ${git.other.length} other changed file${git.other.length > 1 ? "s" : ""} in your folder stay${git.other.length > 1 ? "" : "s"} out.`
                : ""}
            </p>

            {result?.error ? <p className="cms-callout error">{result.error}</p> : null}

            <div className="cms-modal-foot">
              <button type="button" className="cms-btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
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
            </div>
          </>
        )}
      </div>
    </div>
  );
}
