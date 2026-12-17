import { useEffect, useCallback, useRef } from "react";

// items: array of { src, caption }
// index: current index (number) or null when closed
// onClose, onPrev, onNext: handlers
export default function Lightbox({ items, index, onClose, onPrev, onNext }) {
  const open = index !== null && index !== undefined;
  const closeRef = useRef(null);
  const returnTo = useRef(null);

  // move focus into the viewer on open, give it back to the tile on close
  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement;
    if (closeRef.current) closeRef.current.focus();
    return () => {
      const el = returnTo.current;
      if (el && typeof el.focus === "function") el.focus();
    };
  }, [open]);

  const handleKey = useCallback(
    (e) => {
      if (!open) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onPrev();
      else if (e.key === "ArrowRight") onNext();
    },
    [open, onClose, onPrev, onNext]
  );

  useEffect(() => {
    if (!open) return;
    document.addEventListener("keydown", handleKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = prev;
    };
  }, [open, handleKey]);

  useEffect(() => {
    if (!open) return;
    [index - 1, index + 1].forEach((i) => {
      const it = items[(i + items.length) % items.length];
      if (it && it.src) {
        const img = new Image();
        img.src = it.src;
      }
    });
  }, [open, index, items]);

  const dragX = useRef(null);
  const THRESHOLD = 50;
  const scroller = useRef(null);
  const grab = useRef(null);

  const cur0 = open ? items[index] : null;
  const ratio = cur0 && cur0.w > 0 && cur0.h > 0 ? cur0.w / cur0.h : 1;
  // very wide or very tall images open at a readable size and scroll instead of shrinking to a sliver
  const pano = cur0?.type === "video" ? null : ratio > 3 ? "wide" : ratio < 1 / 3 ? "tall" : null;

  useEffect(() => {
    const el = scroller.current;
    if (el) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }, [index]);

  const startDrag = (x) => { if (!pano) dragX.current = x; };
  const endDrag = (x) => {
    if (dragX.current === null) return;
    const dx = x - dragX.current;
    dragX.current = null;
    if (dx <= -THRESHOLD) onNext();
    else if (dx >= THRESHOLD) onPrev();
  };

  if (!open) return null;
  const cur = items[index];
  if (!cur) return null;

  return (
    <div className="lb" onClick={onClose} role="dialog" aria-modal="true" aria-label="Image viewer">
      <button ref={closeRef} type="button" className="lb-close" onClick={onClose} aria-label="Close">
        ✕
      </button>

      <div
        className="lb-stage"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => startDrag(e.touches[0].clientX)}
        onTouchEnd={(e) => endDrag(e.changedTouches[0].clientX)}
        onMouseDown={(e) => startDrag(e.clientX)}
        onMouseUp={(e) => endDrag(e.clientX)}
        onMouseLeave={() => { dragX.current = null; }}
      >
        {cur.src && cur.type === "video" ? (
          <video className="lb-img" src={cur.src} poster={cur.poster || undefined} controls autoPlay muted loop playsInline />
        ) : cur.src && pano ? (
          <div
            ref={scroller}
            className={`lb-pano ${pano}`}
            onPointerDown={(e) => {
              if (e.pointerType !== "mouse") return;
              grab.current = { x: e.clientX, y: e.clientY, l: e.currentTarget.scrollLeft, t: e.currentTarget.scrollTop };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const g = grab.current;
              if (!g) return;
              e.currentTarget.scrollLeft = g.l - (e.clientX - g.x);
              e.currentTarget.scrollTop = g.t - (e.clientY - g.y);
            }}
            onPointerUp={() => { grab.current = null; }}
            onPointerCancel={() => { grab.current = null; }}
          >
            <img className="lb-img" src={cur.src} alt={cur.caption || ""} draggable={false} />
          </div>
        ) : cur.src ? (
          <img className="lb-img" src={cur.src} alt={cur.caption || ""} />
        ) : (
          <div className="lb-ph">{cur.caption || "image"}</div>
        )}
      </div>

      <div className="lb-bar" onClick={(e) => e.stopPropagation()}>
        <button
          className="lb-arrow"
          onClick={(e) => { e.stopPropagation(); onPrev(); }}
          aria-label="Previous"
        >‹</button>
        {cur.caption || pano ? (
          <span className="lb-bar-cap">
            {cur.caption}
            {pano ? <span className="lb-hint">{pano === "wide" ? " · drag ↔" : " · drag ↕"}</span> : null}
          </span>
        ) : null}
        <button
          className="lb-arrow"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          aria-label="Next"
        >›</button>
      </div>
    </div>
  );
}