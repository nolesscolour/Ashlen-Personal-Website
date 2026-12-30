import { useMemo, useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Lightbox from "../components/Lightbox";
import SmartGallery from "../components/SmartGallery";
import { designs, photos, galleryBg } from "../data/gallery";
import { bgOf } from "../lib/smartRows";
import SkelImg from "../components/SkelImg";
import useStuck from "../lib/useStuck";
import { experiments } from "../data/experiments";

const isLive = (url) => typeof url === "string" && /^https?:\/\//.test(url);

// every experiment shows; tiles only become links once liveUrl is a real https:// address
const shownExperiments = experiments;

const TABS = [
  { id: "design", label: "Design" },
  { id: "experiments", label: "AI Experiments" },
  { id: "photo", label: "Photo" },
];

export default function Gallery() {
  const [barRef, barStuck] = useStuck();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const fromHash = (hash || "").replace("#", "");
  const tab = TABS.some((t) => t.id === fromHash) ? fromHash : "design";
  // empty slots (no file yet) live only in the CMS; the site shows real images
  const coll = tab === "photo" ? "photos" : "designs";
  const items = useMemo(
    () => (tab === "photo" ? photos : designs).filter((it) => it && it.src).map((it) => ({ ...it, bg: bgOf(it, galleryBg[coll]) })),
    [tab, coll]
  );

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
      <div className="wrap wide wrap-frame">
        <header className="head">
          <div>
            <div className="name">Gallery</div>
            <div className="role">Design, experiments and photography</div>
          </div>
        </header>
      </div>

      <div ref={barRef} className="stuck-marker" aria-hidden="true" />
      <div className={`gal-tabbar${barStuck ? " is-stuck" : ""}`}>
        <div className="gal-tabbar-inner">
          <div className="tabs" data-sound="tab">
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
          <div className="xp-list">
            {shownExperiments.map((x, i) => {
              const live = isLive(x.liveUrl);
              const inner = (
                <>
                  <div className="xp-media">
                    {x.thumb ? (
                      <SkelImg src={x.thumb} alt={x.title} className="xp-img" loading="lazy" />
                    ) : (
                      <div className="xp-img work-ph">{x.title}</div>
                    )}
                  </div>
                  <div className="xp-info">
                    <span className="xp-num">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="xp-ttl">{x.title}</h3>
                    {x.desc && <p className="xp-desc">{x.desc}</p>}
                    <div className="xp-foot">
                      {(x.tags || []).length > 0 && (
                        <div className="work-pills">
                          {x.tags.map((t, j) => (
                            <span className="pill" key={j}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      {live && <span className="xp-open">Open live ↗</span>}
                    </div>
                  </div>
                </>
              );
              return live ? (
                <a
                  className="xp-card"
                  href={x.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  key={`${x.title}-${i}`}
                >
                  {inner}
                </a>
              ) : (
                <div className="xp-card" key={`${x.title}-${i}`}>
                  {inner}
                </div>
              );
            })}
          </div>
        ) : (
          <SmartGallery
            items={items}
            onOpen={setLb}
            labelFor={(it, i) => `Open ${it.caption || `${tab} image ${i + 1}`}`}
          />
        )}
      </div>

      {tab !== "experiments" && (
        <Lightbox items={items} index={lb} onClose={close} onPrev={prev} onNext={next} />
      )}
    </>
  );
}