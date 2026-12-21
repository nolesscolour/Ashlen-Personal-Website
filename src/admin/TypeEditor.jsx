import { useEffect, useRef, useState } from "react";
import { FONTS, RANGES, ROLES, recommended, resolveType, typeWarnings } from "../lib/typography";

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

export function TypeCanvas({ site, role, onPick, onCounts, projects = [] }) {
  const frame = useRef(null);
  const ready = useRef(false);
  const [page, setPage] = useState("case");
  const [slug, setSlug] = useState(projects[0]?.slug || "");
  const [device, setDevice] = useState("desktop");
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
        <div className="cms-seg cms-type-device" role="tablist" aria-label="Screen">
          {["desktop", "phone"].map((d) => (
            <button key={d} type="button" role="tab" aria-selected={device === d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>
              {d === "desktop" ? "Desktop" : "Phone"}
            </button>
          ))}
        </div>
        <span className="cms-help cms-type-hint">Click any text to style it. Shows the published pages with your typography.</span>
      </div>
      <div className={`cms-type-stage ${device}`}>
        <iframe ref={frame} key={src} src={src} title="Your site, for styling text" className="cms-type-frame" />
      </div>
    </div>
  );
}

export function TypeControls({ site, onChange, role, onRole, counts = {} }) {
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
          <Slider label="Size" min={RANGES.k.min} max={RANGES.k.max} step={RANGES.k.step} value={s.k} shown={(v) => `${Math.round(v * 100)}%`} fallback={1} onChange={(v) => set(r.id, { k: v })} />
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
