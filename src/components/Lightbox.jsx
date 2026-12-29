import { useEffect, useCallback, useLayoutEffect, useRef, useState } from "react";
import { play } from "../lib/sound";

// items: array of { src, caption, w?, h?, type?, poster?, bg? }
// index: current index (number) or null when closed
// onClose, onPrev, onNext: handlers
//
// Images: Fit (how it opens) and 100% (real pixels), plus full screen.
// Zoomed in, drag (or scroll) to move around. Double-click switches Fit / 100% at the point you clicked.
// Keys: + and − zoom, 0 back to Fit, F full screen. Videos get full screen only.

const LEVELS = ["fit", 1];
const canFull = () => typeof document !== "undefined" && !!document.fullscreenEnabled;

export default function Lightbox({ items, index, onClose, onPrev, onNext }) {
  const open = index !== null && index !== undefined;
  const root = useRef(null);
  const closeRef = useRef(null);
  const returnTo = useRef(null);
  const stage = useRef(null);
  const imgRef = useRef(null);
  const videoRef = useRef(null);
  const anchor = useRef(null); // { fx, fy, sx, sy }: keep this point of the image under this point of the screen
  const pan = useRef(null);
  const [zoom, setZoom] = useState("fit");
  const [nat, setNat] = useState(null); // natural size of the current image
  const [box, setBox] = useState(null); // stage size
  const [full, setFull] = useState(false);

  const cur = open ? items[index] : null;
  const isVideo = cur?.type === "video";

  // back to Fit for each new image
  useEffect(() => {
    setZoom("fit");
    setNat(cur?.w > 0 && cur?.h > 0 ? { w: cur.w, h: cur.h } : null);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // move focus into the viewer on open, give it back to the tile on close
  // shutter on open, paper tap on close (only plays if the visitor turned sound on)
  useEffect(() => {
    if (!open) return;
    play("open");
    return () => play("close");
  }, [open]);

  // a tick for every image change while open: arrows, arrow keys and swipes alike
  const shownIdx = useRef(null);
  useEffect(() => {
    if (open && shownIdx.current !== null && shownIdx.current !== index) play("tab");
    shownIdx.current = open ? index : null;
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement;
    if (closeRef.current) closeRef.current.focus();
    return () => {
      const el = returnTo.current;
      if (el && typeof el.focus === "function") el.focus();
    };
  }, [open]);

  // stage size, for working out Fit
  useLayoutEffect(() => {
    const el = stage.current;
    if (!open || !el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  // full screen
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFull = useCallback(() => {
    if (!canFull()) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (isVideo && videoRef.current?.requestFullscreen) videoRef.current.requestFullscreen();
    // the whole page goes full screen (not just the viewer) so the site's own cursor, which lives outside it, still shows
    else document.documentElement.requestFullscreen?.();
  }, [isVideo]);
  const close = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    onClose();
  }, [onClose]);

  const fitScale = nat && box ? Math.min(1, box.w / nat.w, box.h / nat.h) : 1;
  const scale = zoom === "fit" ? fitScale : zoom;
  const zoomed = zoom !== "fit" && scale > fitScale + 0.001;

  // switch level; (sx, sy) is the screen point to zoom around (defaults to the middle)
  const setLevel = useCallback(
    (level, sx, sy) => {
      const img = imgRef.current;
      const st = stage.current;
      if (img && st && level !== "fit") {
        const r = img.getBoundingClientRect();
        const s = st.getBoundingClientRect();
        const px = sx ?? s.left + s.width / 2;
        const py = sy ?? s.top + s.height / 2;
        anchor.current = {
          fx: Math.min(1, Math.max(0, (px - r.left) / r.width)),
          fy: Math.min(1, Math.max(0, (py - r.top) / r.height)),
          sx: px - s.left,
          sy: py - s.top,
        };
      }
      setZoom(level);
    },
    []
  );
  const step = useCallback(
    (dir) => {
      const i = LEVELS.indexOf(zoom);
      const next = LEVELS[Math.min(LEVELS.length - 1, Math.max(0, i + dir))];
      setLevel(next);
    },
    [zoom, setLevel]
  );

  // after zooming, scroll so the anchored point stays put
  useLayoutEffect(() => {
    const a = anchor.current;
    const st = stage.current;
    const img = imgRef.current;
    if (!a || !st || !img || zoom === "fit") return;
    anchor.current = null;
    st.scrollLeft = img.offsetLeft + a.fx * img.offsetWidth - a.sx;
    st.scrollTop = img.offsetTop + a.fy * img.offsetHeight - a.sy;
  }, [zoom, scale]);

  const handleKey = useCallback(
    (e) => {
      if (!open) return;
      if (e.key === "Escape") {
        if (!document.fullscreenElement) close();
      } else if (e.key === "ArrowLeft" && !zoomed) onPrev();
      else if (e.key === "ArrowRight" && !zoomed) onNext();
      else if (!isVideo && (e.key === "+" || e.key === "=")) step(1);
      else if (!isVideo && (e.key === "-" || e.key === "_")) step(-1);
      else if (!isVideo && e.key === "0") setZoom("fit");
      else if (e.key === "f" || e.key === "F") toggleFull();
    },
    [open, close, onPrev, onNext, zoomed, isVideo, step, toggleFull]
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
      if (it && it.src && it.type !== "video") {
        const img = new Image();
        img.src = it.src;
      }
    });
  }, [open, index, items]);

  // swipe between images at Fit; drag to move around when zoomed
  const swipeX = useRef(null);
  const THRESHOLD = 50;
  const onDown = (e) => {
    if (zoomed) {
      pan.current = { x: e.clientX, y: e.clientY, l: stage.current.scrollLeft, t: stage.current.scrollTop, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else swipeX.current = e.clientX;
  };
  const onMove = (e) => {
    const p = pan.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) p.moved = true;
    stage.current.scrollLeft = p.l - dx;
    stage.current.scrollTop = p.t - dy;
  };
  const onUp = (e) => {
    if (pan.current) {
      pan.current = null;
      return;
    }
    if (swipeX.current === null) return;
    const dx = e.clientX - swipeX.current;
    swipeX.current = null;
    if (dx <= -THRESHOLD) onNext();
    else if (dx >= THRESHOLD) onPrev();
  };

  if (!open || !cur) return null;

  const imgStyle = {
    background: cur.bg || undefined,
    ...(zoom !== "fit" && nat ? { width: nat.w * scale, height: nat.h * scale, maxWidth: "none", maxHeight: "none" } : null),
  };
  const levelLabel = (l) => (l === "fit" ? "Fit" : `${l * 100}%`);

  return (
    <div ref={root} className={`lb${full ? " full" : ""}`} data-sound="none" onClick={close} role="dialog" aria-modal="true" aria-label="Image viewer">
      <div className="lb-tools" data-sound="button" onClick={(e) => e.stopPropagation()}>
        {!isVideo && cur.src && fitScale < 0.999 ? (
          <div className="lb-zoom" role="group" aria-label="Zoom">
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                className={zoom === l ? "on" : ""}
                aria-pressed={zoom === l}
                onClick={() => setLevel(l)}
              >
                {levelLabel(l)}
              </button>
            ))}
          </div>
        ) : null}
        {canFull() && cur.src ? (
          <button type="button" className="lb-full" onClick={toggleFull} aria-label={full ? "Exit full screen" : "View full screen"} title={full ? "Exit full screen (F)" : "Full screen (F)"}>
            {full ? "⤡" : "⤢"}
          </button>
        ) : null}
      </div>

      <button ref={closeRef} type="button" className="lb-close" onClick={close} aria-label="Close">
        ✕
      </button>

      <div
        ref={stage}
        className={`lb-stage${zoomed ? " zoomed" : ""}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          pan.current = null;
          swipeX.current = null;
        }}
      >
        {cur.src && isVideo ? (
          <video ref={videoRef} className="lb-img" src={cur.src} poster={cur.poster || undefined} controls autoPlay muted loop playsInline style={{ background: cur.bg || undefined }} />
        ) : cur.src ? (
          <div className="lb-canvas">
            <img
              ref={imgRef}
              className="lb-img"
              src={cur.src}
              alt={cur.caption || ""}
              draggable={false}
              style={imgStyle}
              onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onDoubleClick={(e) => setLevel(zoom === "fit" ? 1 : "fit", e.clientX, e.clientY)}
            />
          </div>
        ) : (
          <div className="lb-ph">{cur.caption || "image"}</div>
        )}
      </div>

      <div className="lb-bar" data-sound="none" onClick={(e) => e.stopPropagation()}>
        <button className="lb-arrow" onClick={(e) => { e.stopPropagation(); onPrev(); }} aria-label="Previous">‹</button>
        {cur.caption && <span className="lb-bar-cap">{cur.caption}</span>}
        <button className="lb-arrow" onClick={(e) => { e.stopPropagation(); onNext(); }} aria-label="Next">›</button>
      </div>
    </div>
  );
}
