import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEVICES, FONTS, RANGES, ROLES, baseSizes, recommended, resolveType, typeWarnings } from "../lib/typography";

// Site → Typography, edited on the real pages.
// TypeCanvas: your site in a frame. Hover shows what kind of text something is; click picks it.
// TypeControls: the right-hand panel for the picked kind of text (font, size, weight, line height, letter spacing).

const PAGES = [
  { id: "home", label: "Home", path: () => "/" },
  { id: "case", label: "Case study", path: (slug) => `/work/${slug}` },
  { id: "work", label: "Work", path: () => "/work" },
  { id: "gallery", label: "Gallery", path: () => "/gallery" },
  { id: "about", label: "About", path: () => "/about" },
];

export function TypeCanvas({ site, role, onPick, onCounts, projects = [], device = "desktop", onDevice }) {
  const frame = useRef(null);
  const ready = useRef(false);
  const [page, setPage] = useState("case");
  const [slug, setSlug] = useState(projects[0]?.slug || "");
  const stage = useRef(null);
  const [room, setRoom] = useState({ w: 1000, h: 700 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth - 32, h: el.clientHeight - 32 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const dev = DEVICES.find((d) => d.id === device) || DEVICES[0];
  // the page renders at the real screen width, then shrinks to fit
  const scale = Math.min(1, room.w / dev.w);
  const def = PAGES.find((p) => p.id === page);
  const src = `${def.path(slug)}?cms-type=1`;

  const post = (msg) => frame.current?.contentWindow?.postMessage(msg, window.location.origin);

  // messages from the page
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || !e.data) return;
      if (e.data.type === "cms:type-ready") {
        ready.current = true;
        post({ type: "cms:type-settings", settings: site?.type || {} });
        if (role) post({ type: "cms:type-select", role });
      }
      if (e.data.type === "cms:type-pick") onPick(e.data.role);
      if (e.data.type === "cms:type-page") onCounts?.(e.data.counts);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  });

  // what you change shows on the page straight away
  useEffect(() => {
    if (ready.current) post({ type: "cms:type-settings", settings: site?.type || {} });
  }, [site]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready.current) post({ type: "cms:type-select", role, scroll: false });
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cms-type-canvas">
      <div className="cms-type-bar">
        <div className="cms-seg" role="tablist" aria-label="Page">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={page === p.id}
              className={page === p.id ? "on" : ""}
              onClick={() => {
                ready.current = false;
                setPage(p.id);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        {page === "case" && projects.length ? (
          <select className="cms-select" value={slug} aria-label="Which case study" onChange={(e) => ((ready.current = false), setSlug(e.target.value))}>
            {projects.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.title || p.slug}
              </option>
            ))}
          </select>
        ) : null}
        <div className="cms-seg cms-type-device" role="tablist" aria-label="Screen size">
          {DEVICES.map((d) => (
            <button key={d.id} type="button" role="tab" aria-selected={device === d.id} className={device === d.id ? "on" : ""} onClick={() => onDevice?.(d.id)} title={`${d.w}px wide`}>
              {d.label}
            </button>
          ))}
        </div>
        <span className="cms-help cms-type-hint">
          Click any text to style it. Showing the published pages with your typography, at {dev.w}px{scale < 1 ? `, shrunk to ${Math.round(scale * 100)}% to fit` : ""}.
        </span>
      </div>
      <div ref={stage} className="cms-type-stage">
        <div className="cms-type-fit" style={{ width: dev.w * scale, height: room.h }}>
          <iframe
            ref={frame}
            key={src}
            src={src}
            title="Your site, for styling text"
            className="cms-type-frame"
            style={{ width: dev.w, height: room.h / scale, transform: `scale(${scale})` }}
          />
        </div>
      </div>
    </div>
  );
}

export function TypeControls({ site, onChange, role, onRole, counts = {}, device = "desktop" }) {
  const saved = (site && site.type) || {};
  const type = resolveType(saved);
  const warnings = typeWarnings(type);
  const set = (id, patch) => onChange({ ...site, type: { ...saved, [id]: { ...type[id], ...patch } } });
  const r = ROLES.find((x) => x.id === role);
  const s = r ? type[r.id] : null;
  const f = s ? FONTS[s.font] : null;

  return (
    <div className="cms-type-ins">
      <div className="cms-ins-head">
        <div>
          <div className="cms-ins-type">Typography</div>
          <div className="cms-help">Click text on the page, or pick a style below.</div>
        </div>
      </div>

      <div className="cms-type-roles" role="listbox" aria-label="Kinds of text">
        {ROLES.map((x) => (
          <button key={x.id} type="button" role="option" aria-selected={role === x.id} className={`cms-type-role${role === x.id ? " on" : ""}`} onClick={() => onRole(x.id)}>
            <span className="cms-type-role-name">{x.label}</span>
            <span className="cms-type-role-font">{FONTS[type[x.id].font]?.label}</span>
            <span className="cms-nav-count" title="On this page">{counts[x.id] || ""}</span>
            {warnings.some((w) => w.role === x.id) ? <span className="cms-dot warn" title="Check this one" /> : null}
          </button>
        ))}
      </div>

      {r && s && f ? (
        <div className="cms-type-edit">
          <div className="cms-ins-k">{r.label}</div>
          <p className="cms-help">{r.where}</p>
          <label className="cms-type-field">
            <span>Font</span>
            <select className="cms-select" value={s.font} onChange={(e) => set(r.id, recommended(r.id, e.target.value))}>
              {Object.entries(FONTS).map(([id, x]) => (
                <option key={id} value={id}>
                  {x.label} ({x.kind})
                </option>
              ))}
            </select>
          </label>
          <SizeField role={r.id} k={s.k} device={device} onK={(k) => set(r.id, { k })} />
          {f.w[0] === f.w[1] ? (
            <div className="cms-type-field">
              <span>Weight</span>
              <span className="cms-help">{f.label} comes in one weight</span>
            </div>
          ) : (
            <Slider label="Weight" min={f.w[0]} max={f.w[1]} step={10} value={s.w} shown={(v) => String(v)} fallback={r.heading && f.kind !== "serif" ? 600 : 400} onChange={(v) => set(r.id, { w: v })} />
          )}
          <Slider label="Line height" min={RANGES.lh.min} max={RANGES.lh.max} step={RANGES.lh.step} value={s.lh} shown={(v) => v.toFixed(2)} fallback={1.4} onChange={(v) => set(r.id, { lh: v })} />
          <Slider label="Letter spacing" min={RANGES.ls.min} max={RANGES.ls.max} step={RANGES.ls.step} value={s.ls} shown={(v) => `${v.toFixed(3)}em`} fallback={0} onChange={(v) => set(r.id, { ls: v })} />

          {warnings
            .filter((w) => w.role === r.id)
            .map((w, i) => (
              <p key={i} className="cms-callout warn">
                {w.msg}
              </p>
            ))}

          <div className="cms-type-btns">
            <button type="button" className="cms-btn sm" onClick={() => set(r.id, recommended(r.id, s.font))}>
              Recommended for {f.label}
            </button>
            <button type="button" className="cms-btn sm ghost" onClick={() => set(r.id, { font: r.built, k: null, w: null, lh: null, ls: null })}>
              Original ({FONTS[r.built].label})
            </button>
          </div>
        </div>
      ) : (
        <p className="cms-help cms-type-empty">Nothing picked yet.</p>
      )}

      <div className="cms-type-reset">
        <button type="button" className="cms-btn sm ghost" onClick={() => onChange({ ...site, type: {} })}>
          Back to the defaults
        </button>
        <p className="cms-help">Baskervville headings, DM Sans text, DM Mono small labels.</p>
      </div>
    </div>
  );
}

// a slider that shows "original" while the setting is unset
function Slider({ label, min, max, step, value, fallback, shown, onChange }) {
  return (
    <label className="cms-type-field">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value ?? fallback} onChange={(e) => onChange(+e.target.value)} />
      <span className="cms-mono cms-type-val">{value == null ? "original" : shown(value)}</span>
    </label>
  );
}

// Size in pixels on the screen you're viewing. One setting scales every screen size together, so the line
// underneath shows what it becomes elsewhere. (Stored as a multiplier on the site's own responsive sizes.)
function SizeField({ role, k, device, onK }) {
  const base = baseSizes(role);
  const mult = k ?? 1;
  if (!base) {
    return (
      <Slider label="Size" min={RANGES.k.min} max={RANGES.k.max} step={RANGES.k.step} value={k} shown={(v) => `${Math.round(v * 100)}%`} fallback={1} onChange={onK} />
    );
  }
  const b = base[device] || base.desktop;
  const px = Math.round(b * mult * 10) / 10;
  const toK = (v) => Math.min(RANGES.k.max, Math.max(RANGES.k.min, Math.round((v / b) * 1000) / 1000));
  const min = Math.ceil(b * RANGES.k.min);
  const max = Math.floor(b * RANGES.k.max);
  const here = DEVICES.find((d) => d.id === device)?.label || "Desktop";
  return (
    <div className="cms-type-size">
      <label className="cms-type-field">
        <span>Size</span>
        <input type="range" min={min} max={max} step={1} value={Math.round(px)} onChange={(e) => onK(toK(+e.target.value))} />
        <span className="cms-type-px">
          <input
            type="number"
            min={min}
            max={max}
            step={0.5}
            value={px}
            aria-label={`Size in pixels on ${here}`}
            onChange={(e) => e.target.value !== "" && onK(toK(+e.target.value))}
          />
          px
        </span>
      </label>
      <p className="cms-help cms-type-sizes">
        {k == null ? "Original size. " : ""}
        {DEVICES.map((d) => (
          <span key={d.id} className={d.id === device ? "on" : ""}>
            {d.label} {Math.round(base[d.id] * mult)}
          </span>
        ))}
      </p>
    </div>
  );
}
