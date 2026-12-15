import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// Left column. Order here is the order on Home (first 4) and Work (all).
export default function ProjectList({ projects, selected, onSelect, onReorder, onAdd, issueCount }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  return (
    <nav className="cms-projects" aria-label="Projects">
      <div className="cms-col-k">Projects</div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => over && active.id !== over.id && onReorder(active.id, over.id)}
      >
        <SortableContext items={projects.map((p) => p._k)} strategy={verticalListSortingStrategy}>
          {projects.map((p, i) => (
            <Row
              key={p._k}
              p={p}
              active={p._k === selected}
              onSelect={onSelect}
              divider={i === 3 && projects.length > 4}
              issues={issueCount(p._k)}
            />
          ))}
        </SortableContext>
      </DndContext>
      <button type="button" className="cms-btn sm ghost full" onClick={onAdd}>+ New project</button>
      <p className="cms-help">Drag to reorder. Home shows the first 4.</p>
    </nav>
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
        <button type="button" className="cms-proj-main" onClick={() => onSelect(p._k)} aria-current={active ? "page" : undefined}>
          <span className="cms-proj-title">{p.title || "Untitled"}</span>
          <span className="cms-proj-slug">/{p.slug}</span>
        </button>
        {issues ? <span className="cms-dot error" title={`${issues} rule break${issues > 1 ? "s" : ""}`} /> : null}
      </div>
      {divider ? <div className="cms-proj-divider">Home stops here</div> : null}
    </>
  );
}
