import { useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ACCEPT, measure, resolveSrc, uploadFile } from "./api";
import { GALLERY_COLLS, htmlToParas, parasToHTML } from "./model";
import { MediaSlot, useMedia } from "./MediaField";
import { InlineText } from "./Canvas";
import RichText from "./RichText";

// Editors for the Gallery tabs, the Home strip, AI Experiments and the About page.
// ctx (from Admin): selectedKey, select, update(key, patch, kind), reorder(from, to), append(items), toast, setActiveEditor

const useListSensors = () =>
  useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

function Sortable({ id, className, children, selected }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      data-key={id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${className}${selected ? " selected" : ""}${isDragging ? " dragging" : ""}`}
    >
      <button type="button" ref={setActivatorNodeRef} className="cms-handle cms-tile-handle" title="Drag to reorder" aria-label="Drag to reorder" {...attributes} {...listeners}>
        ⋮⋮
      </button>
      {children}
    </div>
  );
}

// ---------- drop several images at once ----------
function BulkAdd({ onAdd, toast, label = "Drop PNG or WebP files here to add them" }) {
  const { dir, refresh } = useMedia();
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(null);
  const input = useRef(null);

  const run = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    const added = [];
    for (const [i, f] of list.entries()) {
      setProgress(`Uploading ${i + 1} of ${list.length}…`);
      try {
        const res = await uploadFile(dir, f);
        const size = await measure(res.src);
        added.push({ src: res.src, w: size?.[0] || 1200, h: size?.[1] || 900 });
      } catch (e) {
        toast?.(`${f.name}: ${e.message}`, "error");
      }
    }
    setProgress(null);
    await refresh();
    if (added.length) onAdd(added);
  };

  return (
    <div
      className={`cms-bulk${over ? " over" : ""}`}
      onDragOver={(e) => {
        if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        run(e.dataTransfer.files);
      }}
    >
      <span>{progress || label}</span>
      <button type="button" className="cms-btn sm ghost" disabled={!!progress} onClick={() => input.current?.click()}>
        Choose files
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          run(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ---------- Gallery: Design, Photo, Home strip ----------
export function GalleryEditor({ coll, items, ctx }) {
  const def = GALLERY_COLLS[coll];
  const sensors = useListSensors();
  return (
    <div className="cms-coll">
      <header className="cms-coll-head">
        <h1>{def.label}</h1>
        <p className="cms-help">
          {def.hint} · {items.length} image{items.length === 1 ? "" : "s"} · drag to reorder · the caption doubles as alt text
        </p>
      </header>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => ctx.select(active.id)} onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(active.id, over.id)}>
        <SortableContext items={items.map((x) => x._k)} strategy={rectSortingStrategy}>
          <div className="cms-gal-grid">
            {items.map((it, i) => (
              <Sortable key={it._k} id={it._k} className="cms-gtile" selected={ctx.selectedKey === it._k}>
                <MediaSlot
                  compact
                  value={{ src: it.src, alt: it.caption }}
                  selected={ctx.selectedKey === it._k}
                  toast={ctx.toast}
                  placeholder={it.caption || `${def.label} ${i + 1}`}
                  ratio={`${it.w || 4} / ${it.h || 3}`}
                  imgClass="cms-gimg"
                  phClass="cms-gph"
                  onSrc={async (src) => {
                    ctx.update(it._k, { src }, "op");
                    const size = await measure(src);
                    if (size) ctx.update(it._k, { w: size[0], h: size[1] }, "op");
                  }}
                />
                <InlineText className="cms-gcap" value={it.caption} placeholder="Caption (optional)" onChange={(v) => ctx.update(it._k, { caption: v })} />
              </Sortable>
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <BulkAdd toast={ctx.toast} onAdd={(list) => ctx.append(list)} />
      <button type="button" className="cms-add-btn" onClick={() => ctx.append([{}])}>
        <span aria-hidden="true">+</span> Add an empty slot
      </button>
    </div>
  );
}

// ---------- AI Experiments ----------
const isLive = (u) => typeof u === "string" && /^https?:\/\//.test(u);

export function ExperimentsEditor({ items, ctx }) {
  const sensors = useListSensors();
  return (
    <div className="cms-coll">
      <header className="cms-coll-head">
        <h1>AI Experiments</h1>
        <p className="cms-help">
          {GALLERY_COLLS.experiments.hint} · {items.length} tile{items.length === 1 ? "" : "s"} · a tile opens its link once the link starts with https://
        </p>
      </header>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => ctx.select(active.id)} onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(active.id, over.id)}>
        <SortableContext items={items.map((x) => x._k)} strategy={rectSortingStrategy}>
          <div className="cms-exp-grid">
            {items.map((x) => (
              <Sortable key={x._k} id={x._k} className="cms-xtile" selected={ctx.selectedKey === x._k}>
                <MediaSlot
                  compact
                  value={{ src: x.thumb, alt: x.title }}
                  selected={ctx.selectedKey === x._k}
                  toast={ctx.toast}
                  placeholder={x.title}
                  ratio="16 / 11"
                  imgClass="work-cover"
                  phClass="work-cover work-ph"
                  onSrc={(src) => ctx.update(x._k, { thumb: src }, "op")}
                />
                <div className="work-info">
                  <InlineText className="work-ttl cms-xttl" value={x.title} placeholder="Title" onChange={(v) => ctx.update(x._k, { title: v })} />
                  <div className="work-pills">
                    {isLive(x.liveUrl) ? <span className="pill pill-live">Live ↗</span> : <span className="pill cms-pill-off">Not linked</span>}
                    {(x.tags || []).map((t, j) => (
                      <span className="pill" key={j}>{t}</span>
                    ))}
                  </div>
                </div>
              </Sortable>
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <button type="button" className="cms-add-btn" onClick={() => ctx.append([{}])}>
        <span aria-hidden="true">+</span> Add an experiment
      </button>
    </div>
  );
}

// ---------- About ----------
function ExpRow({ e, ctx }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: e._k });
  const selected = ctx.selectedKey === e._k;
  const set = (patch) => ctx.update(e._k, patch);
  return (
    <div
      ref={setNodeRef}
      data-key={e._k}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`cms-exp${selected ? " selected" : ""}${isDragging ? " dragging" : ""}`}
    >
      <div className="cms-exp-head">
        <button type="button" ref={setActivatorNodeRef} className="cms-handle" title="Drag to reorder" aria-label={`Drag to reorder ${e.company}`} {...attributes} {...listeners}>
          ⋮⋮
        </button>
        <span className="exp-photo">{e.photo ? <img src={resolveSrc(e.photo)} alt="" /> : null}</span>
        <span className="cms-exp-id">
          <InlineText className="exp-co" value={e.company} placeholder="Company" onChange={(v) => set({ company: v })} />
          <InlineText className="exp-type" value={e.type} placeholder="What kind of place" onChange={(v) => set({ type: v })} />
        </span>
        <span className="cms-exp-dates exp-dates">
          <InlineText fit value={e.start} placeholder="Start" onChange={(v) => set({ start: v })} />
          <span aria-hidden="true">–</span>
          <InlineText fit value={e.end} placeholder="End" onChange={(v) => set({ end: v })} />
        </span>
      </div>
      {selected ? (
        <div className="cms-exp-detail">
          <InlineText
            multiline
            className="cms-exp-lines"
            value={(e.detail || []).join("\n")}
            placeholder="One line per point. Press Return for a new line."
            onChange={(v) => set({ detail: v.split("\n") })}
          />
        </div>
      ) : (e.detail || []).filter(Boolean).length ? (
        <div className="cms-exp-sum">{(e.detail || []).filter(Boolean).length} lines · click to edit</div>
      ) : null}
    </div>
  );
}

export function AboutEditor({ about, ctx, setAbout }) {
  const sensors = useListSensors();
  const items = about.experience || [];
  return (
    <div className="cms-about">
      <header className="cms-coll-head">
        <h1>About</h1>
        <p className="cms-help">Click any text to edit it. The heading and contact form stay as they are.</p>
      </header>

      <div className="cms-about-k">Intro</div>
      <section className="intro cms-intro">
        <RichText
          paragraphsOnly
          className="cms-intro-rich"
          value={parasToHTML(about.intro)}
          onFocusEditor={ctx.setActiveEditor}
          onChange={(html) => setAbout({ intro: htmlToParas(html) }, "type")}
        />
        <InlineText multiline className="cms-intro-note" value={about.introNote} placeholder="Grey note under the intro (optional)" onChange={(v) => setAbout({ introNote: v })} />
      </section>

      <div className="cms-about-k">Experience</div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => ctx.select(active.id)} onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(active.id, over.id)}>
        <SortableContext items={items.map((x) => x._k)} strategy={verticalListSortingStrategy}>
          <div className="cms-exp-list">
            {items.map((e) => (
              <ExpRow key={e._k} e={e} ctx={ctx} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <button type="button" className="cms-add-btn" onClick={() => ctx.append([{}])}>
        <span aria-hidden="true">+</span> Add a role
      </button>

      <div className="cms-about-k">Aspirations</div>
      <InlineText multiline className="cms-asp" value={about.aspirations} placeholder="Where you're heading" onChange={(v) => setAbout({ aspirations: v })} />

      <div className="cms-about-k">Contact email</div>
      <InlineText className="cms-email" value={about.email} placeholder="you@example.com" onChange={(v) => setAbout({ email: v })} />
    </div>
  );
}
