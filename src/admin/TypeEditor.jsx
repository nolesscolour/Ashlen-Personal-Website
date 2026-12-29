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
      if (e.data.type === "cms:type-page") onCounts?.(e.data.counts, e.data.metrics);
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

const WEIGHT_NAMES = { 100: "Thin", 200: "Extra light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black", 1000: "Extra black" };

// The right-hand panel: pick a text style, then its font, weight, size, line height and letter spacing.
// Numbers are the real values measured on the page you're viewing.
export function TypeControls({ site, onChange, role, onRole, counts = {}, metrics = {}, device = "desktop" }) {
  const saved = (site && site.type) || {};
  const type = resolveType(saved);
  const warnings = typeWarnings(type);
  const set = (id, patch) => onChange({ ...site, type: { ...saved, [id]: { ...type[id], ...patch } } });
  const r = ROLES.find((x) => x.id === role) || ROLES[0];
  const s = type[r.id];
  const f = FONTS[s.font];
  const m = metrics[r.id] || {};
  const base = baseSizes(r.id);
  const b = base ? base[device] || base.desktop : null;
  const mult = s.k ?? 1;
  const sizePx = m.size ?? (b ? b * mult : null);
  const toK = (px) => Math.min(RANGES.k.max, Math.max(RANGES.k.min, Math.round((px / b) * 1000) / 1000));
  const weights = [];
  // variable fonts also get the in-between weights (250, 350…), which very light type needs
  const stepW = f.w[1] - f.w[0] > 300 ? 50 : 100;
  for (let w = Math.ceil(f.w[0] / stepW) * stepW; w <= f.w[1]; w += stepW) weights.push(w);
  const curW = s.w ?? m.weight ?? 400;
  const lh = s.lh ?? m.lh;
  const ls = s.ls ?? m.ls ?? 0;
  const warn = warnings.filter((w) => w.role === r.id);
  const here = DEVICES.find((d) => d.id === device);

  return (
    <div className="tp">
      <div className="tp-sec">
        <select className="tp-style" value={r.id} onChange={(e) => onRole(e.target.value)} aria-label="Text style">
          {ROLES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
              {counts[x.id] ? ` · ${counts[x.id]} on this page` : ""}
            </option>
          ))}
        </select>
        <p className="tp-note">{r.where}. Or click text on the page.</p>
      </div>

      <div className="tp-sec">
        <div className="tp-k">Font</div>
        <select className="tp-input" value={s.font} onChange={(e) => set(r.id, recommended(r.id, e.target.value))} aria-label="Font">
          {Object.entries(FONTS).map(([id, x]) => (
            <option key={id} value={id}>
              {x.label}
            </option>
          ))}
        </select>
        <div className="tp-row">
          <label className="tp-num">
            <span className="tp-num-k">Weight</span>
            <select
              className="tp-input"
              value={weights.includes(Math.round(curW / 100) * 100) ? Math.round(curW / 100) * 100 : curW}
              disabled={weights.length < 2}
              onChange={(e) => set(r.id, { w: +e.target.value })}
              aria-label="Weight"
            >
              {(weights.length ? weights : [curW]).map((w) => (
                <option key={w} value={w}>
                  {WEIGHT_NAMES[w] || `${WEIGHT_NAMES[w - 50]}+ (${w})`}
                </option>
              ))}
            </select>
          </label>
          <Num label="Size" unit="px" value={sizePx} step={1} digits={0} disabled={!b} onChange={(px) => set(r.id, { k: toK(px) })} />
        </div>
        <div className="tp-row">
          <Num label="Line height" unit="%" value={lh != null ? lh * 100 : null} step={5} digits={0} onChange={(v) => set(r.id, { lh: Math.round(v) / 100 })} />
          <Num label="Letter spacing" unit="%" value={ls * 100} step={0.5} digits={1} onChange={(v) => set(r.id, { ls: Math.round(v * 10) / 1000 })} />
        </div>
        {base ? (
          <p className="tp-note">
            Size on {here?.label.toLowerCase()}. Other screens follow:{" "}
            {DEVICES.filter((d) => d.id !== device)
              .map((d) => `${d.label.toLowerCase()} ${Math.round(base[d.id] * mult)}`)
              .join(", ")}
            .
          </p>
        ) : null}
        {warn.map((w, i) => (
          <p key={i} className="tp-warn">
            {w.msg}
          </p>
        ))}
      </div>

      <div className="tp-sec tp-links">
        <span>Reset to</span>
        <button type="button" onClick={() => set(r.id, recommended(r.id, s.font))}>
          recommended
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => set(r.id, { font: r.built, k: null, w: null, lh: null, ls: null })}>
          original
        </button>
      </div>

      <div className="tp-foot">
        <button type="button" onClick={() => onChange({ ...site, type: {} })}>
          Reset all text styles
        </button>
      </div>
    </div>
  );
}

// A labelled number box. Typing applies on Enter or when you leave the box; arrow keys and the
// little steppers apply straight away.
function Num({ label, unit, value, step = 1, digits = 0, disabled, onChange }) {
  const shown = value == null || Number.isNaN(value) ? "" : String(Number(value.toFixed(digits)));
  const [draft, setDraft] = useState(null); // text while typing
  const stepping = useRef(false);
  const commit = (txt) => {
    setDraft(null);
    if (txt !== "" && txt != null && !Number.isNaN(+txt) && txt !== shown) onChange(+txt);
  };
  return (
    <label className={`tp-num${disabled ? " off" : ""}`}>
      <span className="tp-num-k">{label}</span>
      <span className="tp-num-box">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          value={draft ?? shown}
          disabled={disabled}
          onKeyDown={(e) => {
            stepping.current = e.key === "ArrowUp" || e.key === "ArrowDown";
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") (setDraft(null), e.currentTarget.blur());
          }}
          onMouseDown={() => (stepping.current = true)} /* the steppers */
          onChange={(e) => {
            if (stepping.current && e.nativeEvent.inputType === undefined) commit(e.target.value);
            else setDraft(e.target.value);
          }}
          onBlur={(e) => draft != null && commit(e.target.value)}
        />
        <span className="tp-unit">{unit}</span>
      </span>
    </label>
  );
}
