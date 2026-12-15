import { useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { BLOCK_TYPES, slugify, summarize } from "./model";
import { Area, Field } from "./fields";
import RichText from "./RichText";
import MediaField from "./MediaField";

// A sortable list of blocks. Used for the page body and again inside each section (subcase).
export function BlockList({ blocks, containerKey = null, depth = 0, ctx }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const items = blocks.filter((b) => b && b._k);
  return (
    <div className={`cms-list depth-${depth}`}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id) ctx.reorder(containerKey, active.id, over.id);
        }}
      >
        <SortableContext items={items.map((b) => b._k)} strategy={verticalListSortingStrategy}>
          {items.map((b, i) => (
            <SortableCard key={b._k} block={b} index={i} count={items.length} containerKey={containerKey} depth={depth} ctx={ctx} />
          ))}
        </SortableContext>
      </DndContext>
      {!items.length ? <div className="cms-empty">{depth ? "This section is empty." : "No blocks yet."}</div> : null}
      <AddBar onAdd={(type) => ctx.insert(containerKey, items.length, type)} allowSection={depth === 0} />
    </div>
  );
}

function AddBar({ onAdd, allowSection, compact }) {
  return (
    <div className={`cms-addbar${compact ? " compact" : ""}`}>
      <span className="cms-addbar-k">Add</span>
      {Object.entries(BLOCK_TYPES)
        .filter(([t]) => allowSection || t !== "subcase")
        .map(([t, def]) => (
          <button key={t} type="button" className="cms-btn sm ghost" onClick={() => onAdd(t)}>
            + {def.label}
          </button>
        ))}
    </div>
  );
}

function SortableCard({ block, index, count, containerKey, depth, ctx }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: block._k,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };
  const open = ctx.expanded.has(block._k);
  const issues = ctx.issuesByKey.get(block._k) || [];
  const level = issues.some((i) => i.level === "error") ? "error" : issues.length ? "warn" : "";
  const [adding, setAdding] = useState(false);

  const targets = [
    containerKey ? { key: "", label: "Top level" } : null,
    ...ctx.subcases.filter((s) => s._k !== containerKey).map((s) => ({ key: s._k, label: `Into: ${s.title || "Untitled section"}` })),
  ].filter(Boolean);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`cms-card type-${block.type}${open ? " open" : ""}${isDragging ? " dragging" : ""}${ctx.focusKey === block._k ? " focused" : ""}`}
      data-key={block._k}
    >
      <div className="cms-card-head">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="cms-handle"
          aria-label={`Drag to reorder: ${summarize(block)}`}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </button>
        <button type="button" className="cms-card-title" onClick={() => ctx.toggle(block._k)} aria-expanded={open}>
          <span className="cms-chip">{BLOCK_TYPES[block.type]?.label || block.type}</span>
          {block.type === "text" && block.label ? <span className="cms-chip ghost">{block.label}</span> : null}
          {block.id ? <span className="cms-chip rail" title="In the side rail">#{block.id}</span> : null}
          <span className="cms-card-sum">{summarize(block)}</span>
          {level ? <span className={`cms-dot ${level}`} title={issues.map((i) => i.msg).join("\n")} /> : null}
          <span className="cms-chev" aria-hidden="true">{open ? "▾" : "▸"}</span>
        </button>
        <div className="cms-card-actions">
          <button type="button" className="cms-icon" title="Move up" disabled={index === 0} onClick={() => ctx.shift(block._k, -1)}>↑</button>
          <button type="button" className="cms-icon" title="Move down" disabled={index === count - 1} onClick={() => ctx.shift(block._k, 1)}>↓</button>
          {block.type !== "subcase" && targets.length ? (
            <select
              className="cms-select sm"
              value="none"
              title="Move into or out of a section"
              aria-label="Move into or out of a section"
              onChange={(e) => e.target.value !== "none" && ctx.moveTo(block._k, e.target.value || null)}
            >
              <option value="none">Move…</option>
              {targets.map((t) => (
                <option key={t.key || "top"} value={t.key}>{t.label}</option>
              ))}
            </select>
          ) : null}
          <button type="button" className="cms-icon" title="Add a block below" onClick={() => setAdding((v) => !v)}>+</button>
          <button type="button" className="cms-icon" title="Duplicate" onClick={() => ctx.duplicate(block._k)}>⧉</button>
          <button type="button" className="cms-icon danger" title="Delete (undo with ⌘Z)" onClick={() => ctx.remove(block._k)}>✕</button>
        </div>
      </div>

      {adding ? (
        <AddBar
          compact
          allowSection={depth === 0}
          onAdd={(type) => {
            setAdding(false);
            ctx.insert(containerKey, index + 1, type);
          }}
        />
      ) : null}

      {open ? (
        <div className="cms-card-body">
          {issues.length ? (
            <ul className="cms-card-issues">
              {issues.map((i, n) => (
                <li key={n} className={i.level}>{i.msg}</li>
              ))}
            </ul>
          ) : null}
          <BlockForm block={block} depth={depth} ctx={ctx} />
        </div>
      ) : null}
    </div>
  );
}

function BlockForm({ block: b, depth, ctx }) {
  const set = (patch, kind = "type") => ctx.update(b._k, patch, kind);

  if (b.type === "text") {
    return (
      <div className="cms-form">
        <div className="cms-grid">
          <Field label="Eyebrow" help='Small mono label above the heading, e.g. "TL;DR" or "01"' value={b.label} onChange={(v) => set({ label: v })} />
          <RailField value={b.id} heading={b.heading} onChange={(v) => set({ id: v })} />
        </div>
        <Field wide label={depth ? "Sub-heading" : "Heading"} value={b.heading} onChange={(v) => set({ heading: v })} />
        <div className="cms-field wide">
          <span className="cms-field-label">Body</span>
          <RichText value={b.html ?? (b.paras || []).map((p) => `<p>${p}</p>`).join("")} onChange={(html) => {
            const { paras, ...rest } = b;
            ctx.update(b._k, () => ({ ...rest, html }), "type");
          }} />
        </div>
      </div>
    );
  }

  if (b.type === "image") {
    return (
      <div className="cms-form">
        <MediaField value={b} toast={ctx.toast} onChange={(p) => set(p, p.src !== undefined ? "op" : "type")} />
        <Area label="Caption" value={b.caption} onChange={(v) => set({ caption: v })} placeholder="Optional" />
      </div>
    );
  }

  if (b.type === "pair") {
    return (
      <div className="cms-form cms-pair">
        <MediaField label="Left" value={b.left} toast={ctx.toast} onChange={(p) => set({ left: { ...b.left, ...p } }, p.src !== undefined ? "op" : "type")} />
        <MediaField label="Right" value={b.right} toast={ctx.toast} onChange={(p) => set({ right: { ...b.right, ...p } }, p.src !== undefined ? "op" : "type")} />
        <p className="cms-help wide">Side by side on desktop, stacked on phones.</p>
      </div>
    );
  }

  if (b.type === "subcase") {
    return (
      <div className="cms-form">
        <div className="cms-grid">
          <Field label="Title" value={b.title} onChange={(v) => set({ title: v })} />
          <RailField value={b.id} heading={b.title} onChange={(v) => set({ id: v })} />
        </div>
        <Field wide label="Subtitle" value={b.subtitle} onChange={(v) => set({ subtitle: v })} />
        <Area label="Meta line" help="Role and team line under the subtitle" value={b.meta} onChange={(v) => set({ meta: v })} />
        <div className="cms-sub">
          <div className="cms-sub-k">Blocks in this section</div>
          <BlockList blocks={b.blocks || []} containerKey={b._k} depth={depth + 1} ctx={ctx} />
        </div>
      </div>
    );
  }

  return <pre className="cms-mono">{JSON.stringify(b, null, 2)}</pre>;
}

function RailField({ value, heading, onChange }) {
  return (
    <label className="cms-field">
      <span className="cms-field-label">Side rail anchor</span>
      <span className="cms-inline">
        <input className="cms-mono" value={value || ""} placeholder="empty = not in rail" onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="cms-btn sm ghost" disabled={!heading} onClick={() => onChange(slugify(heading))} title="Make an anchor from the heading">
          From heading
        </button>
      </span>
    </label>
  );
}
