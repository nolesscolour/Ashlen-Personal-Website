import { useEffect, useState } from "react";
import { BLOCK_TYPES, GALLERY_COLLS, locate, slugify } from "./model";
import { measure, resolveSrc } from "./api";
import { askThumb, prepareUpload } from "./ThumbDialog";
import BgPicker from "./BgPicker";
import { TypeControls } from "./TypeEditor";
import { CHECK_W, SIZES, layoutGallery } from "../lib/featureLayout";

// true when this image's size can't be honoured where it sits (checked at desktop width, like the site)
const sizeMiss = (items, it) => {
  const shown = items.filter((x) => x.src);
  const i = shown.indexOf(it);
  return i >= 0 && layoutGallery(shown, CHECK_W).unfit.includes(i);
};
import { SHAPES, thumbOf } from "../lib/smartRows";
import { Area, Field } from "./fields";
import { MediaControls } from "./MediaField";

// Right panel. Shows settings for whatever is selected, or for the page when nothing is.
export default function Inspector({ view, project, block, item, items, ctx, lctx, pageIssues, blockIssues, itemIssues, onPage, onDeleteProject, toast, onHide, galleryBg = {}, type, home }) {
  let body = null;
  if (view.kind === "project" && project)
    body = block ? (
      <BlockSettings key={block._k} b={block} project={project} ctx={ctx} issues={blockIssues} toast={toast} />
    ) : (
      <PageSettings project={project} onChange={onPage} onDelete={onDeleteProject} issues={pageIssues} toast={toast} />
    );
  else if (view.kind === "gallery" && view.coll === "experiments")
    body = item ? <ExperimentSettings key={item._k} x={item} items={items} lctx={lctx} issues={itemIssues} toast={toast} /> : <CollInfo coll="experiments" count={items.length} />;
  else if (view.kind === "gallery")
    body = item ? <GalleryItemSettings key={item._k} it={item} items={items} lctx={lctx} issues={itemIssues} toast={toast} smart={view.coll !== "craft"} collBg={galleryBg[view.coll] || ""} home={view.coll !== "craft" ? home : null} /> : <CollInfo coll={view.coll} count={items.length} />;
  else if (view.kind === "type" && type) body = <TypeControls {...type} />;
  else if (view.kind === "about")
    body = item ? <ExperienceSettings key={item._k} e={item} items={items} lctx={lctx} issues={itemIssues} toast={toast} /> : <AboutInfo />;

  return (
    <aside className="cms-inspector" aria-label="Settings">
      {body}
    </aside>
  );
}

// ---------- shared bits for list items (gallery images, experiments, roles) ----------
function ItemHead({ title, sub, onClose }) {
  return (
    <div className="cms-ins-head">
      <div>
        <div className="cms-ins-type">{title}</div>
        {sub ? <div className="cms-help">{sub}</div> : null}
      </div>
      <button type="button" className="cms-icon" title="Deselect (Esc)" aria-label="Deselect" onClick={onClose}>✕</button>
    </div>
  );
}

function ItemActions({ k, items, lctx, prevLabel = "↑ Up", nextLabel = "↓ Down" }) {
  const i = items.findIndex((x) => x._k === k);
  return (
    <div className="cms-ins-actions">
      <button type="button" className="cms-btn sm ghost" disabled={i <= 0} onClick={() => lctx.shift(k, -1)}>{prevLabel}</button>
      <button type="button" className="cms-btn sm ghost" disabled={i < 0 || i >= items.length - 1} onClick={() => lctx.shift(k, 1)}>{nextLabel}</button>
      <button type="button" className="cms-btn sm ghost" onClick={() => lctx.duplicate(k)}>Duplicate</button>
      <button type="button" className="cms-btn sm ghost danger-text" onClick={() => lctx.remove(k)}>Delete</button>
    </div>
  );
}

function CollInfo({ coll, count }) {
  const def = GALLERY_COLLS[coll];
  return (
    <div className="cms-ins">
      <div className="cms-ins-head">
        <div>
          <div className="cms-ins-type">{def.label}</div>
          <div className="cms-help">{def.hint}</div>
        </div>
      </div>
      {coll === "craft" ? (
        <p className="cms-help">
          {count} on Home. Drag to reorder, ✕ takes one off. To add more, use “Add from the Gallery”, or tick “Show on Home” on any Design or Photo image.
        </p>
      ) : (
      <p className="cms-help">
        {count} item{count === 1 ? "" : "s"}. Click one to edit it, drag the handle in its corner to reorder
        {coll === "experiments" ? "." : ", or drop several files at once on the box under the grid."}
      </p>
      )}
      {coll !== "experiments" && coll !== "craft" ? (
        <p className="cms-help">Width and height fill in from the image when you upload, so the page can save space for it before it loads.</p>
      ) : null}
    </div>
  );
}

function AboutInfo() {
  return (
    <div className="cms-ins">
      <div className="cms-ins-head">
        <div>
          <div className="cms-ins-type">About page</div>
          <div className="cms-help">Click a role to edit its dates, photo and points.</div>
        </div>
      </div>
      <p className="cms-help">The intro supports bold, italic and links from the top bar. Each paragraph you type is a paragraph on the page.</p>
    </div>
  );
}

function GalleryItemSettings({ it, items, lctx, issues, toast, smart, collBg, home }) {
  const set = (patch, kind = "type") => lctx.update(it._k, patch, kind);
  const i = items.findIndex((x) => x._k === it._k);
  return (
    <div className="cms-ins">
      <ItemHead title="Image" sub={`${i + 1} of ${items.length}`} onClose={() => lctx.select(null)} />
      <ItemActions k={it._k} items={items} lctx={lctx} prevLabel="← Earlier" nextLabel="Later →" />
      <Issues list={issues} />
      <MediaControls
        noAlt
        value={{ src: it.src }}
        toast={toast}
        prepare={smart ? (file, note) => prepareUpload(file, { items, index: i, note, collBg }) : undefined}
        onChange={async (p, kind) => {
          set(p, kind);
          if (p.src && !p.w) {
            const size = await measure(p.src);
            if (size) set({ w: size[0], h: size[1] }, "op");
          }
        }}
      />
      {smart ? (
        <div className="cms-thumb-ins">
          <div className="cms-ins-k">Thumbnail</div>
          <div className="cms-row">
            <span className="cms-mono">
              {thumbOf(it).shape} · {thumbOf(it).standard ? "whole" : "cropped, pans on hover"}
            </span>
            {it.src && !thumbOf(it).standard ? (
              <button
                type="button"
                className="cms-btn sm"
                onClick={async () => {
                  const r = await askThumb({ src: resolveSrc(it.src), w: it.w, h: it.h, initial: it.thumb, items, index: i, name: it.src.split("/").pop(), collBg, bg: it.bg });
                  if (r) set({ thumb: r.thumb }, "op");
                }}
              >
                Choose what shows
              </button>
            ) : null}
          </div>
          {home && it.src ? (
            <label className="cms-check">
              <input type="checkbox" checked={home.srcs.includes(it.src.startsWith("/") ? it.src : `/${it.src}`)} onChange={(e) => home.set(it.src, e.target.checked)} />
              <span>Show on Home, in the Craft strip</span>
            </label>
          ) : null}
          <div className="cms-size">
            <div className="cms-ins-k">Size on the page</div>
            <div className="cms-seg cms-size-seg" role="radiogroup" aria-label="Size on the page">
              {SIZES.map((z) => (
                <button
                  key={z.value || "auto"}
                  type="button"
                  role="radio"
                  title={z.hint}
                  aria-checked={(it.size || "") === z.value}
                  className={(it.size || "") === z.value ? "on" : ""}
                  onClick={() => set({ size: z.value || undefined, side: z.value && z.value !== "full" ? it.side : undefined }, "op")}
                >
                  {z.label}
                </button>
              ))}
            </div>
            {it.size && it.size !== "full" ? (
              <div className="cms-seg cms-size-seg" role="radiogroup" aria-label="Side">
                <button type="button" role="radio" aria-checked={it.side !== "right"} className={it.side !== "right" ? "on" : ""} onClick={() => set({ side: undefined }, "op")}>
                  Left
                </button>
                <button type="button" role="radio" aria-checked={it.side === "right"} className={it.side === "right" ? "on" : ""} onClick={() => set({ side: "right" }, "op")}>
                  Right
                </button>
              </div>
            ) : null}
            <p className="cms-help">{SIZES.find((z) => z.value === (it.size || ""))?.hint}</p>
            {it.size && it.size !== "full" && sizeMiss(items, it) ? (
              <p className="cms-help cms-size-miss">
                Doesn't fit here, so it shows {it.size === "s" || it.size === "m" ? "as Auto" : "full width"}. Try another size or move it.
              </p>
            ) : null}
          </div>
          <BgPicker value={it.bg || ""} inherit={collBg} onChange={(v) => set({ bg: v || undefined }, "op")} />
          <label className="cms-check">
            <input type="checkbox" checked={i === 0 || !!it.pin} disabled={i === 0} onChange={(e) => set({ pin: e.target.checked || undefined }, "op")} />
            <span>Keep in place{i === 0 ? " (the first image always stays first)" : ""}</span>
          </label>
          <p className="cms-help">Standard shapes ({SHAPES.join(", ")}) sit whole. Anything else is cropped to the nearest one and slides on hover. Unpinned images can move up to 3 places later so rows fit.</p>
        </div>
      ) : null}
      <Area label="Caption" help="Shown under the image and used as its alt text" value={it.caption} onChange={(v) => set({ caption: v })} />
      <div className="cms-pair2">
        <Field label="Width" value={String(it.w ?? "")} onChange={(v) => set({ w: Number(v.replace(/\D/g, "")) || 0 })} />
        <Field label="Height" value={String(it.h ?? "")} onChange={(v) => set({ h: Number(v.replace(/\D/g, "")) || 0 })} />
      </div>
      {it.src ? (
        <button
          type="button"
          className="cms-btn sm ghost"
          onClick={async () => {
            const size = await measure(it.src);
            if (size) set({ w: size[0], h: size[1] }, "op");
          }}
        >
          Match the image's real size
        </button>
      ) : (
        <p className="cms-help">Empty slots keep this shape as a grey placeholder.</p>
      )}
    </div>
  );
}

function TagsField({ value, onChange }) {
  const [raw, setRaw] = useState((value || []).join(", "));
  useEffect(() => {
    const parsed = raw.split(",").map((t) => t.trim()).filter(Boolean);
    if (JSON.stringify(parsed) !== JSON.stringify(value || [])) setRaw((value || []).join(", "));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Field
      label="Tags"
      help="Separate with commas"
      value={raw}
      onChange={(v) => {
        setRaw(v);
        onChange(v.split(",").map((t) => t.trim()).filter(Boolean));
      }}
    />
  );
}

function ExperimentSettings({ x, items, lctx, issues, toast }) {
  const set = (patch, kind = "type") => lctx.update(x._k, patch, kind);
  const i = items.findIndex((y) => y._k === x._k);
  const live = /^https?:\/\//.test(x.liveUrl || "");
  return (
    <div className="cms-ins">
      <ItemHead title="Experiment" sub={`${i + 1} of ${items.length}`} onClose={() => lctx.select(null)} />
      <ItemActions k={x._k} items={items} lctx={lctx} prevLabel="← Earlier" nextLabel="Later →" />
      <Issues list={issues} />
      <Field label="Title" value={x.title} onChange={(v) => set({ title: v })} />
      <Field
        mono
        label="Live link"
        help={live ? "The tile opens this in a new tab." : "Paste the full address starting with https:// to make the tile clickable."}
        value={x.liveUrl === "#" ? "" : x.liveUrl}
        placeholder="https://…"
        onChange={(v) => set({ liveUrl: v.trim() || "#" })}
      />
      <TagsField value={x.tags} onChange={(tags) => set({ tags })} />
      <MediaControls label="Thumbnail" noAlt value={{ src: x.thumb }} toast={toast} onChange={(p, kind) => set(p.src !== undefined ? { thumb: p.src } : {}, kind)} />
    </div>
  );
}

function ExperienceSettings({ e, items, lctx, issues, toast }) {
  const set = (patch, kind = "type") => lctx.update(e._k, patch, kind);
  const i = items.findIndex((y) => y._k === e._k);
  return (
    <div className="cms-ins">
      <ItemHead title={e.company || "Role"} sub={`${i + 1} of ${items.length} · first one opens by default`} onClose={() => lctx.select(null)} />
      <ItemActions k={e._k} items={items} lctx={lctx} />
      <Issues list={issues} />
      <Field label="Company" value={e.company} onChange={(v) => set({ company: v })} />
      <Field label="Type" help="e.g. Founder, Publishing, Agency" value={e.type} onChange={(v) => set({ type: v })} />
      <div className="cms-pair2">
        <Field label="Start" value={e.start} placeholder="Jan 2024" onChange={(v) => set({ start: v })} />
        <Field label="End" value={e.end} placeholder="Present" onChange={(v) => set({ end: v })} />
      </div>
      <Area label="Points" help="One line per point" value={(e.detail || []).join("\n")} onChange={(v) => set({ detail: v.split("\n") })} />
      <MediaControls label="Logo or photo" noAlt value={{ src: e.photo }} toast={toast} onChange={(p, kind) => set(p.src !== undefined ? { photo: p.src } : {}, kind)} />
    </div>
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
          <p className="cms-help">Type the heading and body straight on the page. Select text to format it, or type / in the body to add a block below.</p>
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
