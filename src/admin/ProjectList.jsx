import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GALLERY_COLLS } from "./model";

const FEATURED = 4; // Home shows the first 4 projects

// Left column, in the same order as the site's menu: Home, Work, Gallery, About.
// changed: Set of items with unpublished edits ("project:<key>", "order", "designs", "photos", "craft", "experiments", "about")
export default function Sidebar({ projects, view, onView, onReorder, onAdd, issueCount, counts, changed = new Set(), onSignOut }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const isOn = (v) => view.kind === v.kind && (v.kind !== "gallery" || view.coll === v.coll) && (v.kind !== "project" || view.key === v.key);
  const [folded, setFolded] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("cms.navFolded") || "{}");
    } catch {
      return {};
    }
  });
  const fold = (id) =>
    setFolded((f) => {
      const n = { ...f, [id]: !f[id] };
      try {
        localStorage.setItem("cms.navFolded", JSON.stringify(n));
      } catch {
        /* private mode */
      }
      return n;
    });
  // the section holding what you're editing stays open
  const holds = {
    home: view.kind === "gallery" && view.coll === "craft",
    work: view.kind === "project",
    gallery: view.kind === "gallery" && view.coll !== "craft",
    about: view.kind === "about",
  };
  const nav = (coll, label) => (
    <NavItem
      on={isOn({ kind: "gallery", coll })}
      onClick={() => onView({ kind: "gallery", coll })}
      label={label}
      count={counts[coll]}
      changed={changed.has(coll)}
    />
  );

  return (
    <nav className="cms-projects" aria-label="Site content">
      <Section open={!folded.home || holds.home} onFold={() => fold("home")} label="Home">
        <p className="cms-side-note">
          <span aria-hidden="true">★</span> Featured work is the first {FEATURED} projects in Work
        </p>
        {nav("craft", "Craft strip")}
      </Section>

      <Section open={!folded.work || holds.work} onFold={() => fold("work")} label="Work" count={projects.length} dot={changed.has("order") ? "Project order changed, not published yet" : null}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && onReorder(active.id, over.id)}>
          <SortableContext items={projects.map((p) => p._k)} strategy={verticalListSortingStrategy}>
            {projects.map((p, i) => (
              <Row
                key={p._k}
                p={p}
                featured={i < FEATURED}
                active={isOn({ kind: "project", key: p._k })}
                onSelect={() => onView({ kind: "project", key: p._k })}
                issues={issueCount(p._k)}
                changed={changed.has(`project:${p._k}`)}
              />
            ))}
          </SortableContext>
        </DndContext>
        <button type="button" className="cms-side-add" onClick={onAdd}>
          + New project
        </button>
      </Section>

      <Section open={!folded.gallery || holds.gallery} onFold={() => fold("gallery")} label="Gallery">
        {nav("designs", GALLERY_COLLS.designs.label)}
        {nav("experiments", GALLERY_COLLS.experiments.label)}
        {nav("photos", GALLERY_COLLS.photos.label)}
      </Section>

      <Section open={!folded.about || holds.about} onFold={() => fold("about")} label="About">
        <NavItem on={isOn({ kind: "about" })} onClick={() => onView({ kind: "about" })} label="Bio and experience" changed={changed.has("about")} />
      </Section>

      <Section open={!folded.site || view.kind === "type"} onFold={() => fold("site")} label="Site">
        <NavItem on={view.kind === "type"} onClick={() => onView({ kind: "type" })} label="Typography" changed={changed.has("site")} />
      </Section>

      {onSignOut ? (
        <button type="button" className="cms-side-add cms-signout" onClick={onSignOut}>
          Sign out
        </button>
      ) : null}
    </nav>
  );
}

// a foldable group; defined out here so its contents (and drag and drop) don't remount on every edit
function Section({ open, onFold, label, count, dot, children }) {
  return (
    <section className="cms-group">
      <button type="button" className="cms-col-k cms-sec" aria-expanded={open} onClick={onFold}>
        <span className={`cms-sec-chev${open ? " open" : ""}`} aria-hidden="true">›</span>
        <span>{label}</span>
        {dot ? <span className="cms-unsaved-dot" title={dot} /> : null}
        {count != null ? <span className="cms-nav-count">{count}</span> : null}
      </button>
      {open ? <div className="cms-sec-body">{children}</div> : null}
    </section>
  );
}

const Changed = () => <span className="cms-unsaved-dot" title="Edited, not published yet" aria-label="Edited, not published yet" />;

function NavItem({ on, onClick, label, count, changed }) {
  return (
    <button type="button" className={`cms-nav${on ? " active" : ""}`} onClick={onClick} aria-current={on ? "page" : undefined}>
      <span className="cms-nav-label">{label}</span>
      {changed ? <Changed /> : null}
      <span className="cms-nav-count">{count ?? ""}</span>
    </button>
  );
}

function Row({ p, active, onSelect, issues, featured, changed }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: p._k });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`cms-proj${active ? " active" : ""}${isDragging ? " dragging" : ""}`}
    >
      <button type="button" ref={setActivatorNodeRef} className="cms-handle" aria-label={`Drag to reorder ${p.title}`} {...attributes} {...listeners}>
        ⋮⋮
      </button>
      <button type="button" className="cms-proj-main" onClick={onSelect} aria-current={active ? "page" : undefined}>
        <span className="cms-proj-title">{p.title || "Untitled"}</span>
      </button>
      {issues ? <span className="cms-dot error" title={`${issues} rule break${issues > 1 ? "s" : ""}`} /> : null}
      {changed ? <Changed /> : null}
      <span className={`cms-star${featured ? " on" : ""}`} title={featured ? "Featured on Home" : undefined} aria-label={featured ? "Featured on Home" : undefined}>
        {featured ? "★" : ""}
      </span>
    </div>
  );
}
