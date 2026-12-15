import { useState } from "react";
import { BLOCK_TYPES, locate, slugify } from "./model";
import { Area, Field } from "./fields";
import { MediaControls } from "./MediaField";

// Right panel. Nothing selected: page settings. A block selected: its settings and actions.
export default function Inspector({ project, block, ctx, pageIssues, blockIssues, onPage, onDeleteProject, toast }) {
  return (
    <aside className="cms-inspector" aria-label="Settings">
      {block ? (
        <BlockSettings key={block._k} b={block} project={project} ctx={ctx} issues={blockIssues} toast={toast} />
      ) : (
        <PageSettings project={project} onChange={onPage} onDelete={onDeleteProject} issues={pageIssues} toast={toast} />
      )}
    </aside>
  );
}

function Issues({ list }) {
  if (!list?.length) return null;
  return (
    <ul className="cms-ins-issues">
      {list.map((i, n) => (
        <li key={n} className={i.level}>{i.msg}</li>
      ))}
    </ul>
  );
}

function RailField({ value, from, onChange }) {
  return (
    <label className="cms-field">
      <span className="cms-field-label">Side rail anchor</span>
      <span className="cms-inline-row">
        <input className="cms-mono" value={value || ""} placeholder="empty = not in the rail" onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="cms-btn sm ghost" disabled={!from} onClick={() => onChange(slugify(from))}>
          From title
        </button>
      </span>
      <span className="cms-help">Adds this to the dotted rail on the left of the page, and to the URL as #anchor.</span>
    </label>
  );
}

function BlockSettings({ b, project, ctx, issues, toast }) {
  const set = (patch, kind = "type") => ctx.update(b._k, patch, kind);
  const loc = locate(project.body, b._k);
  const list = loc ? (loc.containerKey ? project.body.find((x) => x._k === loc.containerKey)?.blocks || [] : project.body) : [];
  const parent = loc?.containerKey ? project.body.find((x) => x._k === loc.containerKey) : null;
  const targets = [
    parent ? { key: "", label: "Out of this section" } : null,
    ...ctx.subcases.filter((s) => s._k !== loc?.containerKey).map((s) => ({ key: s._k, label: `Into “${s.title || "Untitled section"}”` })),
  ].filter(Boolean);

  return (
    <div className="cms-ins">
      <div className="cms-ins-head">
        <div>
          <div className="cms-ins-type">{BLOCK_TYPES[b.type]?.label || b.type}</div>
          <div className="cms-help">
            {parent ? `Inside “${parent.title || "Untitled section"}” · ` : ""}
            {loc ? `${loc.index + 1} of ${list.length}` : ""}
          </div>
        </div>
        <button type="button" className="cms-icon" title="Deselect (Esc)" aria-label="Deselect" onClick={() => ctx.select(null)}>✕</button>
      </div>

      <div className="cms-ins-actions">
        <button type="button" className="cms-btn sm ghost" disabled={!loc || loc.index === 0} onClick={() => ctx.shift(b._k, -1)}>↑ Up</button>
        <button type="button" className="cms-btn sm ghost" disabled={!loc || loc.index === list.length - 1} onClick={() => ctx.shift(b._k, 1)}>↓ Down</button>
        <button type="button" className="cms-btn sm ghost" onClick={() => ctx.duplicate(b._k)}>Duplicate</button>
        <button type="button" className="cms-btn sm ghost danger-text" onClick={() => ctx.remove(b._k)}>Delete</button>
      </div>
      {b.type !== "subcase" && targets.length ? (
        <select className="cms-select sm full" value="none" onChange={(e) => e.target.value !== "none" && ctx.moveTo(b._k, e.target.value || null)} aria-label="Move into or out of a section">
          <option value="none">Move into a section…</option>
          {targets.map((t) => (
            <option key={t.key || "top"} value={t.key}>{t.label}</option>
          ))}
        </select>
      ) : null}

      <Issues list={issues} />

      {b.type === "text" ? (
        <>
          <Field label="Eyebrow" help='Small mono label above the heading, like "TL;DR" or "01"' value={b.label} onChange={(v) => set({ label: v })} />
          <RailField value={b.id} from={b.heading || b.label} onChange={(v) => set({ id: v })} />
          <p className="cms-help">Type the heading and body straight on the page. Formatting buttons are in the top bar.</p>
        </>
      ) : null}

      {b.type === "image" ? (
        <>
          <MediaControls value={b} toast={toast} onChange={(p, kind) => set(p, kind)} />
          <Area label="Caption" value={b.caption} onChange={(v) => set({ caption: v })} placeholder="Optional" />
        </>
      ) : null}

      {b.type === "pair" ? (
        <>
          <MediaControls label="Left image" value={b.left} toast={toast} onChange={(p, kind) => set({ left: { ...b.left, ...p } }, kind)} />
          <MediaControls label="Right image" value={b.right} toast={toast} onChange={(p, kind) => set({ right: { ...b.right, ...p } }, kind)} />
          <p className="cms-help">Side by side on desktop, stacked on phones.</p>
        </>
      ) : null}

      {b.type === "subcase" ? (
        <>
          <RailField value={b.id} from={b.title} onChange={(v) => set({ id: v })} />
          <Area label="Meta line" help="Role and team line under the subtitle" value={b.meta} onChange={(v) => set({ meta: v })} />
          <p className="cms-help">{(b.blocks || []).length} blocks inside. Use “Move into a section…” on any block to bring it in.</p>
        </>
      ) : null}
    </div>
  );
}

function PageSettings({ project: p, onChange, onDelete, issues, toast }) {
  const [confirm, setConfirm] = useState(false);
  const cover = (Array.isArray(p.images) && p.images[0]) || { src: "", alt: "" };
  const setCover = (patch, kind) => {
    const next = { ...cover, ...patch };
    const rest = (Array.isArray(p.images) ? p.images : []).slice(1);
    onChange({ images: next.src || next.alt ? [next, ...rest] : rest }, kind);
  };
  return (
    <div className="cms-ins">
      <div className="cms-ins-head">
        <div>
          <div className="cms-ins-type">Page settings</div>
          <div className="cms-help">Click a block on the page to edit it.</div>
        </div>
      </div>
      <Issues list={issues} />

      <div className="cms-ins-k">Home and Work tiles</div>
      <Area label="Tile summary" value={p.summary} onChange={(v) => onChange({ summary: v })} />
      <div className="cms-pair2">
        <Field label="Pill" value={p.type} placeholder="Product Design" onChange={(v) => onChange({ type: v })} />
        <Field label="Year" value={p.year} onChange={(v) => onChange({ year: v })} />
      </div>
      <Field label="Short role" value={p.role} onChange={(v) => onChange({ role: v })} />
      <MediaControls label="Cover image" value={cover} toast={toast} onChange={setCover} />

      <div className="cms-ins-k">Address</div>
      <Field
        mono
        label="Slug"
        help={`Lives at /work/${p.slug}. Changing it changes the link.`}
        value={p.slug}
        onChange={(v) => onChange({ slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
      />

      <div className="cms-danger">
        {confirm ? (
          <>
            <span>Delete “{p.title}”? Undo works until you publish.</span>
            <div className="cms-row">
              <button type="button" className="cms-btn sm danger" onClick={onDelete}>Delete project</button>
              <button type="button" className="cms-btn sm ghost" onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          </>
        ) : (
          <button type="button" className="cms-btn sm ghost danger-text" onClick={() => setConfirm(true)}>Delete this project…</button>
        )}
      </div>
    </div>
  );
}
