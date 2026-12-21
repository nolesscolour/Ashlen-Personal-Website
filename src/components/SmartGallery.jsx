import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cropStyle } from "../lib/smartRows";
import { layoutGallery } from "../lib/featureLayout";

const GAP = 16;
const EDGE = 0.2; // share of the tile at each end where the pan is already at its limit
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Width of the element, kept up to date
export function useWidth(ref) {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1200 : Math.min(window.innerWidth, 1600) - 48));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

// A cropped tile slides to show the rest of the image as the cursor moves across it
function Tile({ it, tile, src, onOpen, label, extra, selected }) {
  const t = tile.thumb;
  const img = useRef(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);

  const pan = (e) => {
    if (e.pointerType !== "mouse" || !t.pans || reducedMotion() || !img.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    // the middle 60% of the tile covers the whole image, so the ends show before the cursor reaches the edge
    const reach = (v) => Math.min(1, Math.max(0, (v - EDGE) / (1 - 2 * EDGE)));
    const px = t.hiddenX > 0.01 ? reach((e.clientX - r.left) / r.width) : t.x;
    const py = t.hiddenY > 0.01 ? reach((e.clientY - r.top) / r.height) : t.y;
    img.current.style.objectPosition = `${px * 100}% ${py * 100}%`;
  };
  const reset = () => {
    if (!img.current) return;
    img.current.style.objectPosition = `${t.x * 100}% ${t.y * 100}%`;
  };

  return (
    <button
      type="button"
      className={`sg-tile${selected ? " selected" : ""}`}
      style={{ width: tile.width }}
      onClick={onOpen}
      onPointerMove={pan}
      onPointerLeave={reset}
      aria-label={label}
    >
      <span className={`sg-media${t.pans ? " pans" : ""}`} style={{ height: tile.height, background: it.bg || undefined }}>
        {src && !broken && it.type === "video" ? (
          <video
            src={src}
            poster={it.poster || undefined}
            muted
            loop
            playsInline
            autoPlay={!reducedMotion()}
            preload="metadata"
            style={{ objectFit: "cover" }}
            onError={() => setBroken(true)}
          />
        ) : src && !broken ? (
          <img ref={img} src={src} alt={it.caption || ""} loading="lazy" draggable={false} style={cropStyle(t)} onError={() => setBroken(true)} />
        ) : (
          <span className="sg-ph">{it.caption || "image"}</span>
        )}
        {t.pans ? (
          <span className="sg-more" aria-hidden="true">
            {t.hiddenX >= t.hiddenY ? "↔" : "↕"}
          </span>
        ) : null}
        {extra}
      </span>
      {it.caption ? <span className="cap">{it.caption}</span> : null}
    </button>
  );
}

// items: gallery items in your order (src, w, h, caption, thumb, pin)
// onOpen(index): open the full image; resolve(src): how to load a src (the CMS loads drafts through its API)
// extra(index, moved): optional overlay per tile (the CMS shows "moved" tags); selected: index to highlight
// layoutWidth: lay out as if this wide (the CMS previews the desktop layout scaled down)
export default function SmartGallery({ items, onOpen, resolve = (s) => s, extra, selected, labelFor, layoutWidth }) {
  const box = useRef(null);
  const measured = useWidth(box);
  const width = layoutWidth || measured;
  const { blocks, moved } = useMemo(() => layoutGallery(items, width, { gap: GAP }), [items, width]);
  const tile = (t) => {
    const it = items[t.index] || {};
    return (
      <Tile
        key={t.index}
        it={it}
        tile={t}
        src={it.src ? resolve(it.src) : ""}
        onOpen={() => onOpen?.(t.index)}
        label={labelFor ? labelFor(it, t.index) : `Open ${it.caption || `image ${t.index + 1}`}`}
        extra={extra ? extra(t.index, moved[t.index] || 0) : null}
        selected={selected === t.index}
      />
    );
  };
  return (
    <div className="sg" ref={box}>
      {blocks.map((b, n) =>
        b.type === "row" ? (
          <div className={`sg-row${b.row.last ? " last" : ""}`} key={n}>
            {b.row.tiles.map(tile)}
          </div>
        ) : b.type === "full" ? (
          <div className="sg-row sg-full" key={n}>
            {tile(b.tile)}
          </div>
        ) : (
          <div className={`sg-feature${b.side === "right" ? " right" : ""}`} key={n}>
            {tile(b.big)}
            <div className="sg-stack" style={{ width: b.colW }}>
              {b.rows.map((r, k) => (
                <div className="sg-srow" key={k}>
                  {r.map(tile)}
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}
