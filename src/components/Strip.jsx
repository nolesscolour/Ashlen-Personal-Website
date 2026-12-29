import { srcSet } from "../lib/tiles";

// strip tiles are clamp(280px, 40vw, 410px) tall and as wide as the image's shape
const stripSizes = (it) => {
  const r = it.w / it.h || 1;
  return `(max-width: 700px) ${Math.ceil(280 * r)}px, (max-width: 1025px) ${Math.ceil(40 * r)}vw, ${Math.ceil(410 * r)}px`;
};

// Horizontal peek strip. Clicking a tile calls onOpen(index) if provided.
export default function Strip({ items, onOpen }) {
  return (
    <div className="strip">
      {items.map((it, i) => (
        <button
          type="button"
          className="tile"
          data-sound="none"
          key={i}
          style={it.bg ? { background: it.bg } : undefined}
          onClick={() => onOpen && onOpen(i)}
          aria-label={`Open ${it.caption || `image ${i + 1}`}`}
        >
          {it.src ? (
            <img src={it.src} srcSet={srcSet(it)} sizes={stripSizes(it)} alt={it.caption || ""} loading="lazy" />
          ) : (
            <span className="ph">{it.caption || `UI ${i + 1}`}</span>
          )}
        </button>
      ))}
    </div>
  );
}
