import { BG_PRESETS } from "../lib/smartRows";

// Background colour behind an image: None, White, Light grey, Black or any colour.
// value: "" means "use the collection's default" (only offered when inherit is given)
export default function BgPicker({ value = "", onChange, inherit, label = "Background" }) {
  const custom = value && value !== "none" && !BG_PRESETS.some((p) => p.value === value);
  const swatch = (v, title, style) => (
    <button
      key={v || "inherit"}
      type="button"
      role="radio"
      aria-checked={value === v}
      className={`cms-bg-sw${value === v ? " on" : ""}`}
      title={title}
      aria-label={title}
      style={style}
      onClick={() => onChange(v)}
    />
  );
  return (
    <div className="cms-bg">
      <div className="cms-ins-k">{label}</div>
      <div className="cms-bg-row" role="radiogroup" aria-label={label}>
        {inherit !== undefined ? (
          <button
            type="button"
            role="radio"
            aria-checked={!value}
            className={`cms-bg-inherit${!value ? " on" : ""}`}
            onClick={() => onChange("")}
            title="Use the collection's default"
          >
            Default
          </button>
        ) : null}
        {BG_PRESETS.map((p) => swatch(p.value, p.label, p.value === "none" ? undefined : { background: p.value }))}
        <label className={`cms-bg-sw cms-bg-custom${custom ? " on" : ""}`} title="Any colour" style={custom ? { background: value } : undefined}>
          <input type="color" value={custom ? value : "#d9d4c7"} onChange={(e) => onChange(e.target.value)} aria-label="Pick any colour" />
          {custom ? null : <span aria-hidden="true">+</span>}
        </label>
      </div>
      <p className="cms-help">
        {!value && inherit !== undefined
          ? `Using the default: ${describe(inherit)}.`
          : `${describe(value)}. Shows through transparent parts, in the grid and the viewer.`}
      </p>
    </div>
  );
}

const describe = (v) => {
  if (!v) return "light grey";
  if (v === "none") return "No colour, the page shows through";
  const p = BG_PRESETS.find((x) => x.value === v);
  return p ? p.label : v;
};
