import { useState } from "react";
import { Area, Field } from "./fields";
import MediaField from "./MediaField";

// Page-level fields: title, tiles, the ROLE / TIMELINE / YEAR / TEAM row, cover image.
export default function PageDetails({ project: p, onChange, onDelete, toast, open, setOpen, issues }) {
  const [confirmDel, setConfirmDel] = useState(false);
  const meta = p.meta || {};
  const setMeta = (patch) => onChange({ meta: { ...meta, ...patch } });
  const cover = (Array.isArray(p.images) && p.images[0]) || { src: "", alt: "" };
  const setCover = (patch) => {
    const next = { ...cover, ...patch };
    const rest = (Array.isArray(p.images) ? p.images : []).slice(1);
    onChange({ images: next.src || next.alt ? [next, ...rest] : rest }, patch.src !== undefined ? "op" : "type");
  };

  return (
    <section className={`cms-card page${open ? " open" : ""}`}>
      <div className="cms-card-head">
        <button type="button" className="cms-card-title" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="cms-chip dark">Page</span>
          <span className="cms-card-sum">Title, tiles, meta row, cover</span>
          {issues.length ? <span className="cms-dot error" title={issues.map((i) => i.msg).join("\n")} /> : null}
          <span className="cms-chev" aria-hidden="true">{open ? "▾" : "▸"}</span>
        </button>
      </div>
      {open ? (
        <div className="cms-card-body">
          <div className="cms-form">
            <Field wide label="Title" value={p.title} onChange={(v) => onChange({ title: v })} />
            <Area label="Subtitle" help="Line under the page title" value={p.subtitle} onChange={(v) => onChange({ subtitle: v })} />
            <Area label="Tile summary" help="Shown on the Home and Work tiles" value={p.summary} onChange={(v) => onChange({ summary: v })} />
            <div className="cms-grid three">
              <Field label="Tile pill" help="e.g. Product Design" value={p.type} onChange={(v) => onChange({ type: v })} />
              <Field label="Tile year" value={p.year} onChange={(v) => onChange({ year: v })} />
              <Field label="Short role" value={p.role} onChange={(v) => onChange({ role: v })} />
            </div>

            <div className="cms-sub-k">Meta row on the page</div>
            <div className="cms-grid three">
              <Field label="Role" value={meta.role} onChange={(v) => setMeta({ role: v })} />
              <Field label="Timeline" help="En dash for ranges: Oct 2023 – Jun 2024" value={meta.timeline} onChange={(v) => setMeta({ timeline: v })} />
              <Field label="Year" value={meta.year} onChange={(v) => setMeta({ year: v })} />
            </div>
            <Area label="Team" value={meta.team} onChange={(v) => setMeta({ team: v })} />

            <MediaField label="Cover (Home and Work tiles)" value={cover} onChange={setCover} toast={toast} />

            <div className="cms-sub-k">URL</div>
            <Field
              wide
              mono
              label="Slug"
              help={`Page lives at /work/${p.slug}. Changing it changes the link, and new uploads go to public/work/<new slug>/.`}
              value={p.slug}
              onChange={(v) => onChange({ slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
            />

            <div className="cms-danger">
              {confirmDel ? (
                <>
                  <span>Delete “{p.title}”? You can still undo before saving.</span>
                  <button type="button" className="cms-btn sm danger" onClick={onDelete}>Delete project</button>
                  <button type="button" className="cms-btn sm ghost" onClick={() => setConfirmDel(false)}>Cancel</button>
                </>
              ) : (
                <button type="button" className="cms-btn sm ghost danger-text" onClick={() => setConfirmDel(true)}>Delete this project…</button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
