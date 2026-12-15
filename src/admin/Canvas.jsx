import { useLayoutEffect, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { BLOCK_TYPES } from "./model";
import RichText from "./RichText";
import { MediaSlot } from "./MediaField";

// The page you type on. Uses the site's own case study classes (proj-*) so it reads like the live page.

// A text field that looks like whatever class it's given (a heading, a caption…) and grows with its content.
export function InlineText({ value, onChange, className = "", placeholder, label }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`cms-inline ${className}`}
      value={value ?? ""}
      placeholder={placeholder}
      aria-label={label || placeholder}
      spellCheck
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
    />
  );
}

// ---------- page head: title, lede, meta row ----------
export function PageHead({ project: p, onChange, selected }) {
  const meta = p.meta || {};
  const setMeta = (patch) => onChange({ meta: { ...meta, ...patch } });
  const show = (v) => selected || (v && String(v).trim());
  return (
    <header className="proj-head cms-head" data-key="__page">
      <InlineText className="proj-title" value={p.title} placeholder="Project title" onChange={(v) => onChange({ title: v })} />
      {show(p.subtitle) ? (
        <InlineText className="proj-lede" value={p.subtitle} placeholder="Subtitle: one line under the title" onChange={(v) => onChange({ subtitle: v })} />
      ) : null}
      <div className="proj-meta">
        <div className="proj-meta-cols">
          {[
            ["role", "Role"],
            ["timeline", "Timeline"],
            ["year", "Year"],
          ].map(([k, l]) => (
            <div key={k} className="cms-meta-cell">
              <div className="proj-meta-k">{l}</div>
              <InlineText value={meta[k]} placeholder="Add" label={l} onChange={(v) => setMeta({ [k]: v })} />
            </div>
          ))}
        </div>
        <div>
          <div className="proj-meta-k">Team</div>
          <InlineText value={meta.team} placeholder="Who you worked with" label="Team" onChange={(v) => setMeta({ team: v })} />
        </div>
      </div>
    </header>
  );
}

// ---------- block list (page body, and again inside each section) ----------
export function BlockList({ blocks, containerKey = null, depth = 0, ctx }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const items = blocks.filter((b) => b && b._k);
  return (
    <div className={`cms-blocks depth-${depth}`}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => ctx.select(active.id)}
        onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(containerKey, active.id, over.id)}
      >
        <SortableContext items={items.map((b) => b._k)} strategy={verticalListSortingStrategy}>
          {items.map((b, i) => (
            <Block key={b._k} b={b} index={i} containerKey={containerKey} depth={depth} ctx={ctx} />
          ))}
        </SortableContext>
      </DndContext>
      <AddMenu
        className="cms-add-end"
        allowSection={depth === 0}
        label={depth ? "Add to this section" : "Add block"}
        onAdd={(t) => ctx.insert(containerKey, items.length, t)}
      />
    </div>
  );
}

function AddMenu({ onAdd, allowSection, label, className = "", autoOpen = false, onClose }) {
  const [open, setOpen] = useState(autoOpen);
  if (!open)
    return (
      <div className={`cms-add ${className}`}>
        <button type="button" className="cms-add-btn" onClick={() => setOpen(true)}>
          <span aria-hidden="true">+</span> {label}
        </button>
      </div>
    );
  return (
    <div className={`cms-add open ${className}`}>
      {Object.entries(BLOCK_TYPES)
        .filter(([t]) => allowSection || t !== "subcase")
        .map(([t, def]) => (
          <button
            key={t}
            type="button"
            className="cms-btn sm ghost"
            onClick={() => {
              setOpen(false);
              onClose?.();
              onAdd(t);
            }}
          >
            {def.label}
          </button>
        ))}
      <button
        type="button"
        className="cms-icon"
        aria-label="Cancel"
        onClick={() => {
          setOpen(false);
          onClose?.();
        }}
      >
        ✕
      </button>
    </div>
  );
}

function Block({ b, index, containerKey, depth, ctx }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: b._k });
  const [adding, setAdding] = useState(false);
  const selected = ctx.selectedKey === b._k;
  const issues = ctx.issuesByKey.get(b._k) || [];
  const level = issues.some((i) => i.level === "error") ? "error" : issues.length ? "warn" : "";
  const set = (patch, kind = "type") => ctx.update(b._k, patch, kind);
  const show = (v) => selected || (v && String(v).trim());

  let body = null;
  if (b.type === "text") {
    body = (
      <section className="proj-text">
        {show(b.label) ? <InlineText className="proj-eyebrow" value={b.label} placeholder="Eyebrow (optional)" onChange={(v) => set({ label: v })} /> : null}
        {show(b.heading) ? (
          <InlineText className={depth ? "proj-h3" : "proj-h2"} value={b.heading} placeholder={depth ? "Sub-heading (optional)" : "Heading (optional)"} onChange={(v) => set({ heading: v })} />
        ) : null}
        <RichText
          value={b.html ?? (b.paras || []).map((p) => `<p>${p}</p>`).join("")}
          onFocusEditor={ctx.setActiveEditor}
          onChange={(html) =>
            ctx.update(
              b._k,
              (cur) => {
                const { paras, ...rest } = cur;
                return { ...rest, html };
              },
              "type"
            )
          }
        />
      </section>
    );
  } else if (b.type === "image") {
    body = (
      <figure className="proj-figure">
        <MediaSlot value={b} selected={selected} toast={ctx.toast} onSrc={(src) => set({ src }, "op")} />
        {show(b.caption) ? <InlineText className="proj-caption" value={b.caption} placeholder="Caption (optional)" onChange={(v) => set({ caption: v })} /> : null}
      </figure>
    );
  } else if (b.type === "pair") {
    body = (
      <div className="proj-pair">
        <MediaSlot value={b.left} selected={selected} toast={ctx.toast} placeholder="Left image" onSrc={(src) => set({ left: { ...b.left, src } }, "op")} />
        <MediaSlot value={b.right} selected={selected} toast={ctx.toast} placeholder="Right image" onSrc={(src) => set({ right: { ...b.right, src } }, "op")} />
      </div>
    );
  } else if (b.type === "subcase") {
    body = (
      <section className="proj-subcase">
        <InlineText className="proj-h2" value={b.title} placeholder="Section title" onChange={(v) => set({ title: v })} />
        {show(b.subtitle) ? <InlineText className="proj-subtitle" value={b.subtitle} placeholder="Subtitle (optional)" onChange={(v) => set({ subtitle: v })} /> : null}
        {show(b.meta) ? <InlineText className="proj-submeta" value={b.meta} placeholder="Role and team line (optional)" onChange={(v) => set({ meta: v })} /> : null}
        <div className="cms-children">
          <BlockList blocks={b.blocks || []} containerKey={b._k} depth={depth + 1} ctx={ctx} />
        </div>
      </section>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`cms-blk type-${b.type}${selected ? " selected" : ""}${isDragging ? " dragging" : ""}${level ? ` has-${level}` : ""}`}
      data-key={b._k}
    >
      <div className="cms-gutter">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="cms-handle"
          title="Drag to move. Click to select."
          aria-label={`Move ${BLOCK_TYPES[b.type]?.label || "block"} ${index + 1}`}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </button>
        <button type="button" className="cms-gutter-add" title="Add a block below" aria-label="Add a block below" onClick={() => setAdding((v) => !v)}>
          +
        </button>
      </div>
      {selected ? <span className="cms-blk-tag">{BLOCK_TYPES[b.type]?.label}{b.id ? ` · #${b.id}` : ""}</span> : null}
      {level ? <span className={`cms-blk-flag ${level}`} title={issues.map((i) => i.msg).join("\n")}>{issues.length}</span> : null}
      {body}
      {adding ? (
        <AddMenu
          autoOpen
          className="cms-add-inline"
          allowSection={depth === 0}
          onClose={() => setAdding(false)}
          onAdd={(t) => ctx.insert(containerKey, index + 1, t)}
        />
      ) : null}
    </div>
  );
}
