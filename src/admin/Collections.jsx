import { useMemo, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ACCEPT, measure, resolveSrc, uploadFile } from "./api";
import { GALLERY_COLLS, htmlToParas, parasToHTML } from "./model";
import { MediaSlot, useMedia } from "./MediaField";
import { InlineText } from "./Canvas";
import RichText from "./RichText";
import SmartGallery, { useWidth } from "../components/SmartGallery";
import { bgOf, checkImage, cropStyle, nearestShape, thumbOf } from "../lib/smartRows";
import BgPicker from "./BgPicker";
import { CHECK_W, layoutGallery } from "../lib/featureLayout";
import { prepareUpload } from "./ThumbDialog";
import { toWebp } from "./convert";
import { askConvert, showProgress } from "./UploadFlow";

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
// withThumbs: each file goes through the thumbnail window first (gallery); items = the list it joins
function BulkAdd({ onAdd, toast, label = "Drop images here to add them (PNG and JPG are saved as WebP, GIFs stay GIFs)", withThumbs, items = [], collBg }) {
  const { dir, refresh } = useMedia();
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState(null);
  const input = useRef(null);

  const quickCheck = (file) =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ w: img.naturalWidth, h: img.naturalHeight });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });

  const run = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    const added = [];
    let asIs = false;
    let same = null; // "same for the others": quality settings from the first window
    for (const [i, picked] of list.entries()) {
      let f;
      let note;
      setProgress(`Preparing ${i + 1} of ${list.length}…`);
      if (same) {
        try {
          ({ file: f, note } = await toWebp(picked, same));
        } catch (e) {
          toast?.(e.message, "error");
          continue;
        }
      } else {
        const conv = await askConvert(picked, { remaining: list.length - i - 1 });
        if (!conv) continue; // cancelled: this file isn't uploaded
        ({ file: f, note } = conv);
        if (conv.rest) same = conv.rest;
      }
      let extra = null;
      if (withThumbs) {
        if (!asIs) {
          setProgress(`Setting thumbnail ${i + 1} of ${list.length}…`);
          extra = await prepareUpload(f, { items: [...items, ...added], index: items.length + added.length, remaining: list.length - i - 1, note, collBg });
          if (!extra) continue; // cancelled: this file isn't uploaded
          if (extra.error) {
            toast?.(extra.error, "error");
            continue;
          }
          if (extra.rest) asIs = true;
        } else {
          const size = await quickCheck(f);
          const block = size ? checkImage(size.w, size.h, f.size).find((c) => c.level === "block") : { msg: "couldn't be read" };
          if (block) {
            toast?.(`${f.name} skipped: ${block.msg}`, "error");
            continue;
          }
          extra = { w: size.w, h: size.h, thumb: { shape: nearestShape(size.w, size.h), x: 0.5, y: 0.5 } };
        }
      }
      setProgress(`Uploading ${i + 1} of ${list.length}…`);
      const prog = showProgress(list.length > 1 ? `${f.name} (${i + 1} of ${list.length})` : f.name);
      try {
        const res = await uploadFile(dir, f, prog.set);
        prog.done();
        if (extra) added.push({ src: res.src, w: extra.w, h: extra.h, thumb: extra.thumb, ...(extra.bg ? { bg: extra.bg } : {}) });
        else {
          const size = await measure(res.src);
          added.push({ src: res.src, w: size?.[0] || 1200, h: size?.[1] || 900 });
        }
      } catch (e) {
        prog.fail(`${f.name}: ${e.message}`);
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
// Design and Photo use smart rows: "As on site" shows exactly what the site shows, "Your order" is for dragging.
export function GalleryEditor({ coll, items, ctx, collBg = "", setCollBg, onHome }) {
  const def = GALLERY_COLLS[coll];
  const sensors = useListSensors();
  const smart = coll !== "craft";
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem("cms.galleryMode") || "site";
    } catch {
      return "site";
    }
  });
  const pick = (m) => {
    setMode(m);
    try {
      localStorage.setItem("cms.galleryMode", m);
    } catch {
      /* private mode */
    }
  };
  // the preview is laid out at the site's desktop width and scaled to fit, so sizes look as they will on the site
  const galBox = useRef(null);
  const galW = useWidth(galBox);
  const galZoom = Math.min(1, (galW || CHECK_W) / CHECK_W);
  // the site only shows slots that have a file
  const shown = useMemo(() => items.filter((x) => x.src), [items]);
  const shownBg = useMemo(() => shown.map((it) => ({ ...it, bg: bgOf(it, collBg) })), [shown, collBg]);
  const { moved, unfit } = useMemo(() => {
    if (!smart) return { moved: {}, unfit: new Set() };
    const res = layoutGallery(shown, CHECK_W);
    const out = {};
    for (const [i, by] of Object.entries(res.moved)) out[items.indexOf(shown[i])] = by;
    return { moved: out, unfit: new Set(res.unfit.map((i) => items.indexOf(shown[i]))) };
  }, [items, shown, smart]);
  const sizeName = { s: "S", m: "M", l: "L", xl: "XL", full: "XXL" };
  const tag = (i, by = moved[i] || 0) =>
    sizeName[items[i]?.size] ? (
      <span className={`cms-gtag size${unfit.has(i) ? " nofit" : ""}`} title={unfit.has(i) ? "Doesn't fit at this size here" : undefined}>
        {sizeName[items[i].size]}
        {unfit.has(i) ? " · doesn't fit" : ""}
      </span>
    ) : items[i]?.src && onHome?.(items[i].src) ? (
      <span className="cms-gtag pin">On Home</span>
    ) : items[i]?.pin && i > 0 ? (
      <span className="cms-gtag pin">Pinned</span>
    ) : by > 0 ? (
      <span className="cms-gtag" title="Moved so its row fits better (on a desktop screen)">moved {by} later</span>
    ) : null;
  const prepareAt = (i) => (file, note) => prepareUpload(file, { items, index: i, note, collBg });
  const sel = items.findIndex((x) => x._k === ctx.selectedKey);

  return (
    <div className="cms-coll">
      <header className="cms-coll-head">
        <h1>{def.label}</h1>
        <p className="cms-help">
          {def.hint} · {items.length} image{items.length === 1 ? "" : "s"} · {smart && mode === "site" ? "click an image to edit it" : "drag to reorder"} · the caption doubles as alt text
        </p>
        {smart ? (
          <div className="cms-gal-bg">
            <BgPicker label="Default background" value={collBg || "#f1f1f1"} onChange={(v) => setCollBg?.(v === "#f1f1f1" ? "" : v)} />
          </div>
        ) : null}
        {smart ? (
          <div className="cms-seg cms-gal-mode" role="tablist" aria-label="Gallery view">
            <button type="button" role="tab" aria-selected={mode === "site"} className={mode === "site" ? "on" : ""} onClick={() => pick("site")}>As on site</button>
            <button type="button" role="tab" aria-selected={mode === "order"} className={mode === "order" ? "on" : ""} onClick={() => pick("order")}>Your order</button>
          </div>
        ) : null}
      </header>

      {smart && mode === "site" ? (
        <div className="cms-gal-site" ref={galBox}>
          <div className="cms-gal-scale" style={{ width: CHECK_W, zoom: galZoom, "--z": galZoom }}>
          <SmartGallery
            layoutWidth={CHECK_W}
            items={shownBg}
            resolve={resolveSrc}
            selected={shown.findIndex((x) => x._k === ctx.selectedKey)}
            onOpen={(i) => ctx.select(shown[i]._k)}
            labelFor={(it, i) => `Edit ${it.caption || `image ${i + 1}`}`}
            extra={(i, by) => tag(items.indexOf(shown[i]), by)}
          />
          </div>
          {items.length > shown.length ? (
            <p className="cms-help">
              {items.length - shown.length} empty slot{items.length - shown.length === 1 ? " is" : "s are"} hidden on the site. Switch to Your order to fill or delete {items.length - shown.length === 1 ? "it" : "them"}.
            </p>
          ) : null}
          <p className="cms-help">Desktop width. On phones rows hold fewer images, with the same rules. Images may move up to 3 places later so rows fit; the first image and pinned ones never move.</p>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => ctx.select(active.id)} onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(active.id, over.id)}>
          <SortableContext items={items.map((x) => x._k)} strategy={rectSortingStrategy}>
            <div className="cms-gal-grid">
              {items.map((it, i) => {
                const t = smart ? thumbOf(it) : null;
                return (
                  <Sortable key={it._k} id={it._k} className="cms-gtile" selected={ctx.selectedKey === it._k}>
                    <div className={smart ? "cms-gcrop" : undefined} style={smart ? { aspectRatio: `${t.ratio}`, background: bgOf(it, collBg) } : undefined}>
                      <MediaSlot
                        compact
                        value={{ src: it.src, alt: it.caption }}
                        selected={ctx.selectedKey === it._k}
                        toast={ctx.toast}
                        placeholder={it.caption || `${def.label} ${i + 1}`}
                        ratio={smart ? undefined : `${it.w || 4} / ${it.h || 3}`}
                        imgClass="cms-gimg"
                        phClass="cms-gph"
                        imgStyle={smart ? cropStyle(t) : undefined}
                        prepare={smart ? prepareAt(i) : undefined}
                        onSrc={async (src, extra) => {
                          if (extra) return ctx.update(it._k, { src, w: extra.w, h: extra.h, thumb: extra.thumb, ...(extra.bg ? { bg: extra.bg } : {}) }, "op");
                          ctx.update(it._k, { src }, "op");
                          const size = await measure(src);
                          if (size) ctx.update(it._k, { w: size[0], h: size[1] }, "op");
                        }}
                      />
                      {smart ? tag(i, moved[i] || 0) : null}
                    </div>
                    <InlineText className="cms-gcap" value={it.caption} placeholder="Caption (optional)" onChange={(v) => ctx.update(it._k, { caption: v })} />
                  </Sortable>
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}
      <BulkAdd toast={ctx.toast} withThumbs={smart} items={items} collBg={collBg} onAdd={(list) => ctx.append(list)} />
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

// ---------- Home craft strip: picked from Design and Photo ----------
// Each pick is { src } pointing at a Gallery image, so the caption and image live in one place.
const norm = (s) => (s ? (s.startsWith("/") ? s : `/${s}`) : "");

export function CraftEditor({ picks, gallery, ctx, onToggle }) {
  const sensors = useListSensors();
  const [picking, setPicking] = useState(false);
  const pool = [
    ...(gallery.designs || []).filter((x) => x.src).map((x) => ({ ...x, coll: "Design" })),
    ...(gallery.photos || []).filter((x) => x.src).map((x) => ({ ...x, coll: "Photo" })),
  ];
  const find = (src) => pool.find((x) => norm(x.src) === norm(src));
  const picked = new Set(picks.map((p) => norm(p.src)));

  return (
    <div className="cms-coll">
      <header className="cms-coll-head">
        <h1>Craft strip</h1>
        <p className="cms-help">
          The strip on Home. It shows Gallery images you've marked “Show on Home”, in this order. Drag to reorder. Captions and images come from Design and Photo, so edit them there.
        </p>
      </header>

      {picks.length ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && ctx.reorder(active.id, over.id)}>
          <SortableContext items={picks.map((x) => x._k)} strategy={rectSortingStrategy}>
            <div className="cms-craft-grid">
              {picks.map((p) => {
                const g = find(p.src);
                return (
                  <Sortable key={p._k} id={p._k} className="cms-gtile cms-craft-tile" selected={false}>
                    <div className="cms-craft-img">
                      {g ? <img src={resolveSrc(g.src)} alt="" draggable={false} /> : <span className="cms-help">No longer in the Gallery</span>}
                    </div>
                    <div className="cms-craft-meta">
                      <span className="cms-craft-cap">{g ? g.caption || "No caption" : "Missing image"}</span>
                      {g ? <span className="cms-craft-from">{g.coll}</span> : null}
                      <button type="button" className="cms-icon" aria-label="Take off Home" title="Take off Home" onClick={() => ctx.remove(p._k)}>
                        ✕
                      </button>
                    </div>
                  </Sortable>
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="cms-callout">Nothing picked yet, so Home hides the strip. Add images from the Gallery below.</p>
      )}

      <button type="button" className="cms-add-btn" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
        <span aria-hidden="true">{picking ? "−" : "+"}</span> {picking ? "Done adding" : "Add from the Gallery"}
      </button>

      {picking ? (
        <div className="cms-craft-pool">
          {["Design", "Photo"].map((c) => {
            const list = pool.filter((x) => x.coll === c);
            return list.length ? (
              <div key={c}>
                <div className="cms-ins-k">{c}</div>
                <div className="cms-craft-pick">
                  {list.map((x) => {
                    const on = picked.has(norm(x.src));
                    return (
                      <button key={x._k} type="button" className={`cms-craft-opt${on ? " on" : ""}`} aria-pressed={on} onClick={() => onToggle(x.src, !on)} title={x.caption || ""}>
                        <img src={resolveSrc(x.src)} alt="" loading="lazy" />
                        <span className="cms-craft-check" aria-hidden="true">{on ? "✓" : "+"}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null;
          })}
        </div>
      ) : null}
    </div>
  );
}
