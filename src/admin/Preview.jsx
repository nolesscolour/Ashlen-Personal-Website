import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { ProjectView } from "../pages/Project";
import { HOSTED, resolveSrc } from "./api";
import { applyType } from "../lib/typography";

// online, new images live on dev or are still pending, so point the preview at the API copies
const withResolvedSrc = (v) =>
  !HOSTED ? v : Array.isArray(v) ? v.map(withResolvedSrc) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "src" && typeof x === "string" ? resolveSrc(x) : withResolvedSrc(x)])) : v;

// Runs inside the preview iframe at /admin/preview.
// Renders the draft with the site's own case study component and CSS, so what you see is what ships.
export function PreviewPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    document.documentElement.classList.add("cms-preview");
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || !e.data) return;
      if (e.data.type === "cms:draft") {
        applyType(e.data.siteType); // the typography you're editing, not the published one
        setData(e.data);
      }
      if (e.data.type === "cms:focus") {
        const el = document.querySelector(`[data-cms="${CSS.escape(e.data.key)}"]`);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.remove("cms-flash");
        void el.offsetWidth;
        el.classList.add("cms-flash");
      }
    };
    window.addEventListener("message", onMsg);
    window.parent?.postMessage({ type: "cms:ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  if (!data) return <div className="cms-preview-wait">Waiting for the editor…</div>;
  return (
    <MemoryRouter>
      <ProjectView proj={data.proj} prevP={data.prevP} nextP={data.nextP} />
    </MemoryRouter>
  );
}

// Editor side: the scaled iframe plus desktop / phone toggle.
const WIDTHS = { desktop: 1440, phone: 390 };

export function PreviewPane({ proj, prevP, nextP, focusKey, focusTick, onClose, siteType }) {
  const frame = useRef(null);
  const box = useRef(null);
  const [ready, setReady] = useState(0); // counts iframe (re)loads so a reloaded preview gets the draft again
  const [device, setDevice] = useState("desktop");
  const [size, setSize] = useState({ w: 600, h: 800 });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onMsg = (e) => e.origin === window.location.origin && e.data?.type === "cms:ready" && setReady((n) => n + 1);
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // send the draft on every change, batched to one per frame
  useEffect(() => {
    if (!ready || !proj) return;
    const id = requestAnimationFrame(() =>
      frame.current?.contentWindow?.postMessage(
        { type: "cms:draft", siteType, proj: withResolvedSrc(proj), prevP: prevP && { slug: prevP.slug, title: prevP.title }, nextP: nextP && { slug: nextP.slug, title: nextP.title } },
        window.location.origin
      )
    );
    return () => cancelAnimationFrame(id);
  }, [ready, proj, prevP, nextP, siteType]);

  useEffect(() => {
    if (ready && focusKey) frame.current?.contentWindow?.postMessage({ type: "cms:focus", key: focusKey }, window.location.origin);
  }, [ready, focusKey, focusTick]);

  const w = WIDTHS[device];
  const scale = Math.min(1, size.w / w);

  return (
    <section className="cms-preview-pane" aria-label="Preview">
      <div className="cms-preview-bar">
        <div className="cms-col-k">Preview</div>
        <div className="cms-seg" role="group" aria-label="Preview width">
          {Object.keys(WIDTHS).map((d) => (
            <button key={d} type="button" className={device === d ? "on" : ""} aria-pressed={device === d} onClick={() => setDevice(d)}>
              {d === "desktop" ? "Desktop" : "Phone"}
            </button>
          ))}
        </div>
        {proj ? (
          <a className="cms-link" href={`/work/${proj.slug}`} target="_blank" rel="noreferrer" title={HOSTED ? "Opens the live site" : "Opens the saved version"}>
            {HOSTED ? "Open live page ↗" : "Open saved page ↗"}
          </a>
        ) : null}
        {onClose ? (
          <button type="button" className="cms-icon" aria-label="Close preview" onClick={onClose}>✕</button>
        ) : null}
      </div>
      <div className="cms-preview-box" ref={box}>
        <iframe
          ref={frame}
          title="Case study preview"
          src="/admin/preview"
          style={{
            width: w,
            height: size.h / scale,
            transform: `scale(${scale})`,
            left: Math.max(0, (size.w - w * scale) / 2),
          }}
        />
      </div>
    </section>
  );
}
