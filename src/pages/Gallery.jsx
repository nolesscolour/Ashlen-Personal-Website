import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Lightbox from "../components/Lightbox";
import { designs, photos } from "../data/gallery";
import { experiments } from "../data/experiments";

const isLive = (url) => typeof url === "string" && /^https?:\/\//.test(url);

// every experiment shows; tiles only become links once liveUrl is a real https:// address
const shownExperiments = experiments;

// 3 columns on desktop, 2 under 900px, 1 under 560px (same breakpoints as before)
function useColumnCount() {
  const pick = () => (typeof window === "undefined" ? 3 : window.innerWidth <= 560 ? 1 : window.innerWidth <= 900 ? 2 : 3);
  const [n, setN] = useState(pick);
  useEffect(() => {
    const on = () => setN(pick());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return n;
}

// Reads left to right like the CMS: each image goes into whichever column is shortest so far.
function toColumns(items, n) {
  const cols = Array.from({ length: n }, () => []);
  const heights = new Array(n).fill(0);
  items.forEach((it, i) => {
    const ratio = it.w > 0 && it.h > 0 ? it.h / it.w : 1;
    const c = heights.indexOf(Math.min(...heights));
    cols[c].push(i);
    heights[c] += ratio + 0.1; // + caption and gap
  });
  return cols;
}

const TABS = [
  { id: "design", label: "Design" },
  { id: "experiments", label: "AI Experiments" },
  { id: "photo", label: "Photo" },
];

export default function Gallery() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const fromHash = (hash || "").replace("#", "");
  const tab = TABS.some((t) => t.id === fromHash) ? fromHash : "design";
  const items = tab === "photo" ? photos : designs;

  const colCount = useColumnCount();
  const [lb, setLb] = useState(null);
  const close = () => setLb(null);
  const prev = () => setLb((i) => (i - 1 + items.length) % items.length);
  const next = () => setLb((i) => (i + 1) % items.length);

  // a tab change from anywhere (click, pasted URL) closes the lightbox
  useEffect(() => {
    setLb(null);
  }, [tab]);

  const switchTab = (id) => {
    if (id === tab) return;
    navigate(`/gallery#${id}`, { replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <div className="wrap wide">
        <header className="head">
          <div>
            <div className="name">Gallery</div>
            <div className="role">Design, experiments and photography</div>
          </div>
        </header>
      </div>

      <div className="gal-tabbar">
        <div className="gal-tabbar-inner">
          <div className="tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? "on" : ""}
                aria-pressed={tab === t.id}
                onClick={() => switchTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="gal-grid">
        {tab === "experiments" ? (
          <div className="work-grid">
            {shownExperiments.map((x, i) => {
              const live = isLive(x.liveUrl);
              const inner = (
                <>
                  {x.thumb ? (
                    <img src={x.thumb} alt={x.title} className="work-cover" loading="lazy" />
                  ) : (
                    <div className="work-cover work-ph">{x.title}</div>
                  )}
                  <div className="work-info">
                    <div className="work-ttl">{x.title}</div>
                    <div className="work-pills">
                      {live && <span className="pill pill-live">Live ↗</span>}
                      {(x.tags || []).map((t, j) => (
                        <span className="pill" key={j}>
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              );
              return live ? (
                <a
                  className="work-tile"
                  href={x.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  key={`${x.title}-${i}`}
                >
                  {inner}
                </a>
              ) : (
                <div className="work-tile" key={`${x.title}-${i}`}>
                  {inner}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="masonry">
            {toColumns(items, colCount).map((col, c) => (
              <div className="mcol" key={c}>
                {col.map((i) => {
                  const it = items[i];
                  return (
                    <button
                      type="button"
                      className="mitem"
                      key={`${tab}-${i}`}
                      onClick={() => setLb(i)}
                      aria-label={`Open ${it.caption || `${tab} image ${i + 1}`}`}
                    >
                      {it.src ? (
                        <img src={it.src} alt={it.caption || ""} width={it.w} height={it.h} loading="lazy" />
                      ) : (
                        <span className="mph" style={{ aspectRatio: `${it.w || 1} / ${it.h || 1}` }}>
                          {it.caption || `${tab} ${i + 1}`}
                        </span>
                      )}
                      {it.caption && <span className="cap">{it.caption}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {tab !== "experiments" && (
        <Lightbox items={items} index={lb} onClose={close} onPrev={prev} onNext={next} />
      )}
    </>
  );
}