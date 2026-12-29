import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cropStyle, layoutRows } from "../lib/smartRows";
import { srcSet } from "../lib/tiles";

const GAP = 16;
const EDGE = 0.2; // share of the tile at each end where the pan is already at its limit
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Width of the element, kept up to date
function useWidth(ref) {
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
function Tile({ it, tile, src, resolve, onOpen, label, extra, selected }) {
  const t = tile.thumb;
  const img = useRef(null);
  const [broken, setBroken] = useState(false);
  // skeleton until the image arrives; an image already in the browser's cache shows straight away
  const [loadedSrc, setLoadedSrc] = useState(null);
  const loading = !!src && !broken && it.type !== "video" && loadedSrc !== src;
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth) setLoadedSrc(src);
  }, [src]);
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
      data-sound="none"
      style={{ width: tile.width }}
      onClick={onOpen}
      onPointerMove={pan}
      onPointerLeave={reset}
      aria-label={label}
    >
      <span className={`sg-media${t.pans ? " pans" : ""}${loading ? " skel" : ""}`} style={{ height: tile.height, background: it.bg || undefined }}>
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
          <img ref={img} src={src} srcSet={srcSet(it, resolve)} sizes={`${Math.ceil(Math.max(tile.width, tile.height * (it.w / it.h || 1)))}px`} alt={it.caption || ""} loading="lazy" draggable={false} style={cropStyle(t)} onLoad={() => setLoadedSrc(src)} onError={() => setBroken(true)} />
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
export default function SmartGallery({ items, onOpen, resolve = (s) => s, extra, selected, labelFor }) {
  const box = useRef(null);
  const width = useWidth(box);
  const { rows, moved } = useMemo(() => layoutRows(items, width, { gap: GAP }), [items, width]);
  return (
    <div className="sg" ref={box}>
      {rows.map((row, r) => (
        <div className={`sg-row${row.last ? " last" : ""}`} key={r}>
          {row.tiles.map((tile) => {
            const it = items[tile.index] || {};
            return (
              <Tile
                key={tile.index}
                it={it}
                tile={tile}
                src={it.src ? resolve(it.src) : ""}
                resolve={resolve}
                onOpen={() => onOpen?.(tile.index)}
                label={labelFor ? labelFor(it, tile.index) : `Open ${it.caption || `image ${tile.index + 1}`}`}
                extra={extra ? extra(tile.index, moved[tile.index] || 0) : null}
                selected={selected === tile.index}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
