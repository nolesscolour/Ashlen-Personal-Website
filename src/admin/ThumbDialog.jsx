import { useEffect, useMemo, useRef, useState } from "react";
import { RULES, SHAPES, bgOf, checkImage, cropStyle, layoutRows, nearestShape, standardShape, thumbOf } from "../lib/smartRows";
import BgPicker from "./BgPicker";
import { resolveSrc } from "./api";

// The "Set thumbnail" window. It opens before an image is uploaded (Cancel means nothing is uploaded),
// and again from an image's settings. askThumb(opts) returns a promise:
//   { w, h, thumb } when added, null when cancelled, { rest: true, ... } for "add the rest as they are".

let open = null;
export const askThumb = (opts) =>
  new Promise((resolve) => {
    if (!open) return resolve(null);
    open({ ...opts, resolve });
  });

// Does the image have see-through parts? (checked on a small copy)
const seeThrough = (img) => {
  try {
    const k = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  } catch {
    /* unreadable: assume solid */
  }
  return false;
};

// Reads a picked file's size without uploading it
const readLocal = (file) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ url, w: img.naturalWidth, h: img.naturalHeight, alpha: seeThrough(img) });
    img.onerror = () => resolve({ url, w: 0, h: 0 });
    img.src = url;
  });

// For an upload: show the window, return { w, h, thumb } or null. items/index say where it will sit.
export async function prepareUpload(file, { items = [], index = items.length, remaining = 0, note = null, collBg = "" } = {}) {
  const { url, w, h, alpha } = await readLocal(file);
  try {
    if (!w || !h) return { error: `${file.name} couldn't be read as an image` };
    return await askThumb({ src: url, local: true, w, h, bytes: file.size, name: file.name, items, index, remaining, note, alpha, collBg });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const PREVIEW_W = 1280; // lay rows out as on a desktop screen, then shrink to fit the window
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function RowPreview({ items, index, me }) {
  // as on the site: empty slots aren't shown
  const { list, at } = useMemo(() => {
    const l = items.slice();
    if (index >= l.length) l.push(me);
    else l[index] = me;
    const real = l.filter((x) => x === me || x.src);
    return { list: real, at: real.indexOf(me) };
  }, [items, index, me]);
  const { rows, moved } = useMemo(() => layoutRows(list, PREVIEW_W), [list]);
  const row = rows.find((r) => r.tiles.some((t) => t.index === at));
  if (!row) return null;
  const k = 1 / PREVIEW_W; // widths as a share of the row
  return (
    <div className="cms-thumb-row">
      <div className="cms-thumb-row-inner" style={{ aspectRatio: `${PREVIEW_W} / ${row.height}` }}>
        {row.tiles.map((t) => {
          const it = list[t.index];
          const mine = t.index === at;
          const src = mine ? me.src : it.src ? resolveSrc(it.src) : "";
          return (
            <span key={t.index} className={`cms-thumb-row-tile${mine ? " mine" : ""}`} style={{ width: `${t.width * k * 100}%`, background: mine ? me.bg : undefined }}>
              {src ? <img src={src} alt="" style={cropStyle(t.thumb)} /> : <span className="cms-thumb-row-ph" />}
            </span>
          );
        })}
      </div>
      <p className="cms-help">
        How the row looks on a desktop screen.{moved[at] > 0 ? ` To fit better it moves ${moved[at]} place${moved[at] === 1 ? "" : "s"} later.` : ""}
      </p>
    </div>
  );
}

function Dialog({ req, onDone }) {
  const { src, w, h, bytes, name, local, items = [], index = 0, remaining = 0, note, alpha, collBg = "" } = req;
  const [bg, setBg] = useState(req.bg || "");
  const shownBg = bgOf({ bg }, collBg);
  const start = req.initial || {};
  const [shape, setShape] = useState(SHAPES.includes(start.shape) ? start.shape : nearestShape(w, h));
  const [x, setX] = useState(typeof start.x === "number" ? start.x : 0.5);
  const [y, setY] = useState(typeof start.y === "number" ? start.y : 0.5);
  const drag = useRef(null);
  const box = useRef(null);

  const std = standardShape(w, h);
  // standard images sit whole, so there is nothing to choose
  const thumb = std ? { shape: std } : { shape, x: +x.toFixed(3), y: +y.toFixed(3) };
  const t = thumbOf({ src, w, h, thumb });
  const checks = checkImage(w, h, local ? bytes || 0 : 0).filter((c) => local || !/MB/.test(c.msg));
  const blocked = local && checks.some((c) => c.level === "block");
  const me = useMemo(() => ({ src, w, h, thumb, caption: "", bg: shownBg }), [src, w, h, shape, x, y, shownBg]); // eslint-disable-line react-hooks/exhaustive-deps
  const nat = nearestShape(w, h);

  // box size: fit the shape inside 420 x 380
  const r = t.ratio;
  const bw = Math.round(Math.min(420, 380 * r));

  const onDown = (e) => {
    drag.current = { px: e.clientX, py: e.clientY, x, y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || !box.current) return;
    const b = box.current.getBoundingClientRect();
    // how far the image overflows the box, in px, along each side
    const overX = (b.width / (1 - t.hiddenX)) - b.width;
    const overY = (b.height / (1 - t.hiddenY)) - b.height;
    if (overX > 1) setX(clamp01(d.x - (e.clientX - d.px) / overX));
    if (overY > 1) setY(clamp01(d.y - (e.clientY - d.py) / overY));
  };
  const onUp = () => (drag.current = null);

  useEffect(() => {
    const key = (e) => e.key === "Escape" && onDone(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onDone]);

  return (
    <div className="cms-modal" role="dialog" aria-label="Set thumbnail" onMouseDown={(e) => e.target === e.currentTarget && onDone(null)}>
      <div className="cms-modal-box cms-thumb-box">
        <div className="cms-modal-head">
          <h2>{local ? "Set thumbnail" : "Thumbnail"}</h2>
          <button type="button" className="cms-icon" aria-label="Close" onClick={() => onDone(null)}>✕</button>
        </div>
        <p className="cms-help">
          {name ? <span className="cms-mono">{name}</span> : null} {w}×{h}px.{" "}
          {std
            ? `A standard ${std} image, so it sits whole in the grid. Nothing to crop.`
            : "Not a standard shape, so the grid shows part of it and hovering slides through the rest. Pick a shape and drag to choose what shows first."}{" "}
          Clicking it on the site always opens the full image.
        </p>

        <div className="cms-thumb-main">
          <div className="cms-thumb-left">
            {std ? null : (
            <div className="cms-thumb-shapes" role="radiogroup" aria-label="Thumbnail shape">
              {SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={shape === s}
                  className={`cms-chip${shape === s ? " on" : ""}`}
                  onClick={() => {
                    setShape(s);
                    setX(0.5);
                    setY(0.5);
                  }}
                >
                  {s}
                  {s === nat ? <span className="cms-chip-note"> nearest</span> : null}
                </button>
              ))}
            </div>
            )}
            <div
              ref={box}
              className={`cms-thumb-crop${t.hiddenX > 0.005 || t.hiddenY > 0.005 ? " movable" : ""}`}
              style={{ width: bw, aspectRatio: `${r}`, background: shownBg }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <img src={src} alt="" draggable={false} style={cropStyle(t)} />
            </div>
          </div>

          <div className="cms-thumb-right">
            {note ? <p className="cms-help cms-ok">{note}</p> : null}
            <div className="cms-ins-k">In the gallery</div>
            <RowPreview items={items} index={index} me={me} />
            {alpha || req.bg ? (
              <>
                {alpha ? <p className="cms-help">This image has see-through parts. Pick what shows behind them.</p> : null}
                <BgPicker value={bg} inherit={collBg} onChange={setBg} />
              </>
            ) : null}
            {checks.length ? (
              <ul className="cms-thumb-checks">
                {checks.map((c, i) => (
                  <li key={i} className={c.level}>{c.msg}</li>
                ))}
              </ul>
            ) : local ? (
              <p className="cms-help cms-ok">Size and weight look good.</p>
            ) : null}
            <p className="cms-help">{RULES.guide}</p>
          </div>
        </div>

        <div className="cms-modal-foot">
          <button type="button" className="cms-btn ghost" onClick={() => onDone(null)}>
            {local ? "Cancel, don't upload" : "Cancel"}
          </button>
          {remaining > 0 ? (
            <button type="button" className="cms-btn ghost" disabled={blocked} onClick={() => onDone({ w, h, thumb, rest: true, ...(bg ? { bg } : {}) })}>
              Add this and the other {remaining} as they are
            </button>
          ) : null}
          <button type="button" className="cms-btn primary" disabled={blocked} onClick={() => onDone({ w, h, thumb, ...(bg ? { bg } : {}) })}>
            {local ? "Add" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Mount once in the CMS
export function ThumbHost() {
  const [req, setReq] = useState(null);
  useEffect(() => {
    open = setReq;
    return () => {
      open = null;
    };
  }, []);
  if (!req) return null;
  return (
    <Dialog
      key={req.src}
      req={req}
      onDone={(v) => {
        setReq(null);
        req.resolve(v);
      }}
    />
  );
}
