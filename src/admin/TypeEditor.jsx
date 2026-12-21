import { FONTS, RANGES, ROLES, recommended, resolveType, typeWarnings } from "../lib/typography";

// Site → Typography. One card per kind of text, each with its font, size, weight, line height and letter spacing.
// Changes show live across the CMS (the page around you uses the same styles), publish like any content,
// and go live with the "Typography" tick in Go live.
export default function TypeEditor({ site, onChange }) {
  const saved = (site && site.type) || {};
  const type = resolveType(saved);
  const warnings = typeWarnings(type);
  const set = (role, patch) => onChange({ ...site, type: { ...saved, [role]: { ...type[role], ...patch } } });
  const fonts = Object.entries(FONTS);

  return (
    <div className="cms-coll cms-type">
      <header className="cms-coll-head">
        <h1>Typography</h1>
        <p className="cms-help">
          Every kind of text on the site, with its font and spacing. Changes show straight away here and in the editor, and reach staging when you publish. Visitors only download the fonts that are in use.
        </p>
        <div className="cms-row cms-type-actions">
          <button type="button" className="cms-btn sm" onClick={() => onChange({ ...site, type: {} })}>
            Back to the defaults
          </button>
          <span className="cms-help">Baskervville headings, DM Sans text, DM Mono small labels.</span>
        </div>
      </header>

      {ROLES.map((r) => {
        const s = type[r.id];
        const f = FONTS[s.font];
        const orig = !saved[r.id];
        const wFixed = f.w[0] === f.w[1];
        const warn = warnings.filter((w) => w.role === r.id);
        const num = (key, value, fmt) => (
          <span className="cms-mono cms-type-val">{value == null ? "original" : fmt(value)}</span>
        );
        return (
          <section key={r.id} className="cms-type-card">
            <div className="cms-type-head">
              <div>
                <div className="cms-type-name">{r.label}</div>
                <div className="cms-help">{r.where}</div>
              </div>
              <select
                className="cms-select"
                value={s.font}
                aria-label={`${r.label} font`}
                onChange={(e) => set(r.id, recommended(r.id, e.target.value))}
              >
                {fonts.map(([id, x]) => (
                  <option key={id} value={id}>
                    {x.label} ({x.kind})
                  </option>
                ))}
              </select>
            </div>

            <div className="cms-type-sample">
              <div className={r.cls}>{r.sample}</div>
            </div>

            <div className="cms-type-controls">
              <label>
                <span>Size</span>
                <input type="range" min={RANGES.k.min} max={RANGES.k.max} step={RANGES.k.step} value={s.k ?? 1} onChange={(e) => set(r.id, { k: +e.target.value })} />
                {num("k", s.k, (v) => `${Math.round(v * 100)}%`)}
              </label>
              <label>
                <span>Weight</span>
                <input
                  type="range"
                  min={f.w[0]}
                  max={f.w[1]}
                  step={10}
                  disabled={wFixed}
                  value={s.w ?? (r.heading && f.kind !== "serif" ? 600 : 400)}
                  onChange={(e) => set(r.id, { w: +e.target.value })}
                />
                {wFixed ? <span className="cms-mono cms-type-val">one weight</span> : num("w", s.w, (v) => String(v))}
              </label>
              <label>
                <span>Line height</span>
                <input type="range" min={RANGES.lh.min} max={RANGES.lh.max} step={RANGES.lh.step} value={s.lh ?? 1.4} onChange={(e) => set(r.id, { lh: +e.target.value })} />
                {num("lh", s.lh, (v) => v.toFixed(2))}
              </label>
              <label>
                <span>Letter spacing</span>
                <input type="range" min={RANGES.ls.min} max={RANGES.ls.max} step={RANGES.ls.step} value={s.ls ?? 0} onChange={(e) => set(r.id, { ls: +e.target.value })} />
                {num("ls", s.ls, (v) => `${v.toFixed(3)}em`)}
              </label>
            </div>

            {warn.length ? (
              <ul className="cms-thumb-checks">
                {warn.map((w, i) => (
                  <li key={i} className="warn">{w.msg}</li>
                ))}
              </ul>
            ) : null}

            <div className="cms-row cms-type-foot">
              <button type="button" className="cms-btn sm ghost" onClick={() => set(r.id, recommended(r.id, s.font))}>
                Recommended for {f.label}
              </button>
              <button type="button" className="cms-btn sm ghost" onClick={() => set(r.id, { font: r.built, k: null, w: null, lh: null, ls: null })}>
                Original ({FONTS[r.built].label}, as first built)
              </button>
              {orig ? <span className="cms-help">Using the default</span> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
