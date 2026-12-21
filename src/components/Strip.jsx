// Horizontal peek strip. Clicking a tile calls onOpen(index) if provided.
export default function Strip({ items, onOpen }) {
  return (
    <div className="strip">
      {items.map((it, i) => (
        <button
          type="button"
          className="tile"
          key={i}
          style={it.bg ? { background: it.bg } : undefined}
          onClick={() => onOpen && onOpen(i)}
          aria-label={`Open ${it.caption || `image ${i + 1}`}`}
        >
          {it.src ? (
            <img src={it.src} alt={it.caption || ""} loading="lazy" />
          ) : (
            <span className="ph">{it.caption || `UI ${i + 1}`}</span>
          )}
        </button>
      ))}
    </div>
  );
}
