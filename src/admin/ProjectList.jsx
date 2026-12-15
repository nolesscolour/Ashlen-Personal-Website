import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GALLERY_COLLS } from "./model";

// Left column, grouped the way the site is: Work, Gallery, About.
export default function Sidebar({ projects, view, onView, onReorder, onAdd, issueCount, counts, dirtyNames, onSignOut }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const isOn = (v) => view.kind === v.kind && (v.kind !== "gallery" || view.coll === v.coll) && (v.kind !== "project" || view.key === v.key);

  return (
    <nav className="cms-projects" aria-label="Site content">
      <div className="cms-group">
        <div className="cms-col-k">
          Work <span className="cms-col-sub">/work</span>
          {dirtyNames.has("projects") ? <span className="cms-unsaved-dot" title="Unsaved changes" /> : null}
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && onReorder(active.id, over.id)}>
          <SortableContext items={projects.map((p) => p._k)} strategy={verticalListSortingStrategy}>
            {projects.map((p, i) => (
              <Row
                key={p._k}
                p={p}
                active={isOn({ kind: "project", key: p._k })}
                onSelect={() => onView({ kind: "project", key: p._k })}
                divider={i === 3 && projects.length > 4}
                issues={issueCount(p._k)}
              />
            ))}
          </SortableContext>
        </DndContext>
        <button type="button" className="cms-side-add" onClick={onAdd}>+ New project</button>
      </div>

      <div className="cms-group">
        <div className="cms-col-k">
          Gallery <span className="cms-col-sub">/gallery</span>
          {dirtyNames.has("gallery") || dirtyNames.has("experiments") ? <span className="cms-unsaved-dot" title="Unsaved changes" /> : null}
        </div>
        {["designs", "experiments", "photos"].map((c) => (
          <NavItem key={c} on={isOn({ kind: "gallery", coll: c })} onClick={() => onView({ kind: "gallery", coll: c })} label={GALLERY_COLLS[c].label} count={counts[c]} />
        ))}
        <div className="cms-col-k cms-col-k2">Home</div>
        <NavItem on={isOn({ kind: "gallery", coll: "craft" })} onClick={() => onView({ kind: "gallery", coll: "craft" })} label="Craft strip" count={counts.craft} />
      </div>

      <div className="cms-group">
        <div className="cms-col-k">
          About <span className="cms-col-sub">/about</span>
          {dirtyNames.has("about") ? <span className="cms-unsaved-dot" title="Unsaved changes" /> : null}
        </div>
        <NavItem on={isOn({ kind: "about" })} onClick={() => onView({ kind: "about" })} label="Bio and experience" count={counts.about} />
      </div>

      {onSignOut ? (
        <button type="button" className="cms-side-add cms-signout" onClick={onSignOut}>
          Sign out
        </button>
      ) : null}
    </nav>
  );
}

function NavItem({ on, onClick, label, count }) {
  return (
    <button type="button" className={`cms-nav${on ? " active" : ""}`} onClick={onClick} aria-current={on ? "page" : undefined}>
      <span>{label}</span>
      {count != null ? <span className="cms-nav-count">{count}</span> : null}
    </button>
  );
}

function Row({ p, active, onSelect, divider, issues }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: p._k });
  return (
    <>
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
      </div>
      {divider ? <div className="cms-proj-divider">Home shows the 4 above</div> : null}
    </>
  );
}
