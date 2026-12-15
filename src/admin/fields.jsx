import { useLayoutEffect, useRef } from "react";

export function Field({ label, help, value, onChange, placeholder, mono, wide }) {
  return (
    <label className={`cms-field${wide ? " wide" : ""}`}>
      <span className="cms-field-label">{label}</span>
      <input
        className={mono ? "cms-mono" : undefined}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {help ? <span className="cms-help">{help}</span> : null}
    </label>
  );
}

// grows with its content
export function Area({ label, help, value, onChange, placeholder, wide = true }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <label className={`cms-field${wide ? " wide" : ""}`}>
      <span className="cms-field-label">{label}</span>
      <textarea ref={ref} rows={1} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {help ? <span className="cms-help">{help}</span> : null}
    </label>
  );
}
