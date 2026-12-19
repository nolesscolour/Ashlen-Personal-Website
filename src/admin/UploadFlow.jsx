import { useEffect, useRef, useState } from "react";
import { fmtBytes } from "./api";
import { DEFAULT_QUALITY, ONLINE_MAX, convertNote, decodeFile, drawTo, encodeWebp, kindOf, targetSize, webpName } from "./convert";

const HEAVY = 1.5 * 1024 * 1024;

// Every upload goes through here:
//   askConvert(file)  -> the Quality window: original vs WebP side by side, quality slider, sizes.
//                        Resolves { file, note, rest? } or null when cancelled (nothing is uploaded).
//   showProgress(name) -> the Uploading window with a progress bar. Returns { set(fraction), done(), fail(msg) }.

let openConvert = null;
let setProgressState = null;

export const askConvert = (file, opts = {}) =>
  new Promise((resolve) => {
    if (!openConvert) return resolve({ file, note: null });
    openConvert({ file, ...opts, resolve });
  });

export function showProgress(name) {
  const set = (v) => setProgressState?.(v);
  set({ name, value: 0, error: null });
  return {
    set: (value) => set({ name, value, error: null }),
    done: () => set(null),
    fail: (error) => set({ name, value: 0, error }),
  };
}

// ---------- the Quality window ----------
function ConvertDialog({ req, onDone }) {
  const { file, remaining = 0, step } = req;
  const [dec, setDec] = useState(null);
  const [err, setErr] = useState("");
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [resize, setResize] = useState(true);
  const [out, setOut] = useState(null); // { blob, url, cw, ch, ok }
  const [busy, setBusy] = useState(true);
  const [split, setSplit] = useState(0.5);
  const [actual, setActual] = useState(false);
  const [rot, setRot] = useState(0); // degrees clockwise, baked into the uploaded file
  const [origView, setOrigView] = useState(null); // the original, turned the same way, for comparing
  const gif = kindOf(file) === "GIF";
  const origUrl = useRef(null);
  const stage = useRef(null);
  const dragging = useRef(false);

  // read the file once
  useEffect(() => {
    let live = true;
    origUrl.current = URL.createObjectURL(file);
    decodeFile(file)
      .then((d) => (live ? setDec(d) : d.close()))
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
      URL.revokeObjectURL(origUrl.current);
    };
  }, [file]);
  useEffect(() => () => dec?.close(), [dec]);

  // re-encode when quality or resize changes (short pause so the slider stays smooth)
  useEffect(() => {
    if (!dec) return;
    if (gif) return setBusy(false);
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      const r = await encodeWebp(dec, { quality, resize, rotate: rot });
      if (!live) return;
      setOut((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { ...r, url: r.blob ? URL.createObjectURL(r.blob) : null };
      });
      setBusy(false);
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [dec, quality, resize, rot, gif]);

  // when turned, compare against the original turned the same way (lossless PNG at the same size)
  useEffect(() => {
    if (!dec || gif || !rot) return setOrigView(null);
    let live = true;
    drawTo(dec, { resize, rotate: rot }).toBlob((b) => {
      if (!live || !b) return;
      setOrigView((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(b);
      });
    }, "image/png");
    return () => {
      live = false;
    };
  }, [dec, rot, resize, gif]);
  useEffect(() => () => out?.url && URL.revokeObjectURL(out.url), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e) => e.key === "Escape" && onDone(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onDone]);

  const moveSplit = (e) => {
    const el = stage.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const content = el.scrollWidth;
    setSplit(Math.min(1, Math.max(0, (el.scrollLeft + e.clientX - r.left) / content)));
  };

  const canResize = dec && targetSize(dec.w, dec.h, true).scale < 1;
  const tooBig = out?.blob && out.blob.size > ONLINE_MAX;
  const origOk = dec && dec.kind !== "JPG" && file.size <= ONLINE_MAX && rot === 0;
  const saved = out?.blob ? Math.round((1 - out.blob.size / file.size) * 100) : 0;
  const size = out ? { w: out.cw, h: out.ch } : dec ? { w: dec.w, h: dec.h } : null;
  const shownRatio = size ? `${size.w} / ${size.h}` : "1";

  const finish = (rest) => {
    const f = new File([out.blob], webpName(file.name), { type: "image/webp", lastModified: Date.now() });
    onDone({ file: f, note: convertNote(dec.kind, file.size, f.size, dec.w, dec.h, out.cw, out.ch, rot), rest: rest ? { quality, resize } : null });
  };
  const turn = (d) => setRot((r) => (r + d + 360) % 360);

  if (gif) {
    const block = file.size > ONLINE_MAX;
    return (
      <div className="cms-modal" role="dialog" aria-label="Upload a GIF" onMouseDown={(e) => e.target === e.currentTarget && onDone(null)}>
        <div className="cms-modal-box cms-conv-box">
          <div className="cms-modal-head">
            <h2>
              Upload <span className="cms-steps">GIF</span>
            </h2>
            <button type="button" className="cms-icon" aria-label="Close" onClick={() => onDone(null)}>✕</button>
          </div>
          <p className="cms-help">
            <span className="cms-mono">{file.name}</span> GIFs upload exactly as they are. Converting one here would keep only the first frame and lose the animation.
          </p>
          <div className="cms-conv-stage gif">
            <img src={origUrl.current} alt="" draggable={false} />
          </div>
          <div className="cms-conv-sizes">
            <span>
              GIF <b>{fmtBytes(file.size)}</b>
              {dec ? ` · ${dec.w}×${dec.h}` : ""}
            </span>
          </div>
          {block ? (
            <p className="cms-callout error">Over the 4 MB upload limit. Export it smaller or shorter.</p>
          ) : file.size > HEAVY ? (
            <p className="cms-callout warn">Heavy for a GIF. Visitors download all of it, so under 1.5 MB loads noticeably faster.</p>
          ) : null}
          <div className="cms-modal-foot">
            <button type="button" className="cms-btn ghost" onClick={() => onDone(null)}>Cancel, don't upload</button>
            <button type="button" className="cms-btn primary" disabled={block} onClick={() => onDone({ file, note: "GIF uploaded as it is, so the animation stays", rest: null })}>
              Upload GIF
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cms-modal" role="dialog" aria-label="Upload: quality" onMouseDown={(e) => e.target === e.currentTarget && onDone(null)}>
      <div className="cms-modal-box cms-conv-box">
        <div className="cms-modal-head">
          <h2>
            Upload <span className="cms-steps">{step || "Quality"}</span>
          </h2>
          <button type="button" className="cms-icon" aria-label="Close" onClick={() => onDone(null)}>✕</button>
        </div>
        <p className="cms-help">
          <span className="cms-mono">{file.name}</span> Drag across the image to compare the original (left) with the WebP (right). Switch to 100% to check fine detail.
        </p>

        {err ? (
          <p className="cms-callout error">{err}</p>
        ) : (
          <>
            <div className="cms-conv-wrap">
            <div
              ref={stage}
              className={`cms-conv-stage${actual ? " actual" : ""}`}
              onPointerDown={(e) => {
                dragging.current = true;
                moveSplit(e);
              }}
              onPointerMove={(e) => dragging.current && moveSplit(e)}
              onPointerUp={() => (dragging.current = false)}
              onPointerLeave={() => (dragging.current = false)}
            >
              {dec && size ? (
                <div className="cms-conv-content" style={actual ? { width: size.w, height: size.h } : { aspectRatio: shownRatio }}>
                  {rot && !origView ? null : <img src={rot ? origView : origUrl.current} alt="Original" draggable={false} />}
                  {out?.url ? <img src={out.url} alt="WebP" draggable={false} style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }} /> : null}
                  <span className="cms-conv-line" style={{ left: `${split * 100}%` }} />
                </div>
              ) : (
                <p className="cms-help">Reading the image…</p>
              )}
            </div>
            <span className="cms-conv-tag left">Original</span>
            <span className="cms-conv-tag right">WebP {quality}%</span>
            </div>

            <div className="cms-conv-controls">
              <label className="cms-conv-q">
                <span>Quality</span>
                <input type="range" min="50" max="100" step="1" value={quality} onChange={(e) => setQuality(+e.target.value)} />
                <span className="cms-mono">{quality}%</span>
              </label>
              <div className="cms-row">
                <div className="cms-rotate" role="group" aria-label="Turn the image">
                  <button type="button" className="cms-btn sm" onClick={() => turn(-90)} title="Turn left 90°">↺</button>
                  <button type="button" className="cms-btn sm" onClick={() => turn(90)} title="Turn right 90°">↻</button>
                  <span className="cms-mono">{rot ? `${rot}°` : "Upright"}</span>
                </div>
                <label className="cms-check">
                  <input type="checkbox" checked={resize} disabled={!canResize} onChange={(e) => setResize(e.target.checked)} />
                  <span>Resize to 2400px on the long edge{canResize ? "" : " (already smaller)"}</span>
                </label>
                <label className="cms-check">
                  <input type="checkbox" checked={actual} onChange={(e) => setActual(e.target.checked)} />
                  <span>View at 100%</span>
                </label>
              </div>
              {dec ? (
                <div className="cms-conv-sizes">
                  <span>
                    Original {dec.kind} <b>{fmtBytes(file.size)}</b> · {dec.w}×{dec.h}
                  </span>
                  <span aria-hidden="true">→</span>
                  <span>
                    WebP <b>{busy || !out?.blob ? "converting…" : fmtBytes(out.blob.size)}</b>
                    {out ? ` · ${out.cw}×${out.ch}` : ""}
                    {!busy && out?.blob ? <em className={saved > 0 ? "cms-ok" : ""}> {saved > 0 ? `${saved}% smaller` : `${-saved}% bigger`}</em> : null}
                  </span>
                </div>
              ) : null}
              {out && !out.ok ? <p className="cms-callout warn">This browser can't make WebP files. Use Chrome or Brave, or upload the original{dec?.kind === "JPG" ? " as PNG or WebP" : ""}.</p> : null}
              {tooBig ? <p className="cms-callout error">Over the 4 MB upload limit. Lower the quality or keep resizing on.</p> : null}
            </div>
          </>
        )}

        <div className="cms-modal-foot">
          <button type="button" className="cms-btn ghost" onClick={() => onDone(null)}>Cancel, don't upload</button>
          {origOk ? (
            <button type="button" className="cms-btn ghost" onClick={() => onDone({ file, note: null, rest: null })}>
              Use the original
            </button>
          ) : null}
          {remaining > 0 ? (
            <button type="button" className="cms-btn ghost" disabled={busy || !out?.ok || tooBig} onClick={() => finish(true)}>
              Same for the other {remaining}
            </button>
          ) : null}
          <button type="button" className="cms-btn primary" disabled={busy || !out?.ok || tooBig} onClick={() => finish(false)}>
            {busy ? "Converting…" : "Use WebP"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- the Uploading window ----------
function ProgressDialog({ p, onClose }) {
  return (
    <div className="cms-modal" role="dialog" aria-label="Uploading">
      <div className="cms-modal-box cms-prog-box">
        <h2>{p.error ? "Upload failed" : "Uploading"}</h2>
        <p className="cms-help cms-mono">{p.name}</p>
        {p.error ? (
          <>
            <p className="cms-callout error">{p.error}</p>
            <div className="cms-modal-foot">
              <button type="button" className="cms-btn primary" onClick={onClose}>OK</button>
            </div>
          </>
        ) : (
          <>
            <div className="cms-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.value * 100)}>
              <span style={{ width: `${Math.max(3, p.value * 100)}%` }} />
            </div>
            <p className="cms-help">{p.value >= 1 ? "Saving…" : `${Math.round(p.value * 100)}%`}</p>
          </>
        )}
      </div>
    </div>
  );
}

// Mount once in the CMS
export function UploadHost() {
  const [req, setReq] = useState(null);
  const [prog, setProg] = useState(null);
  useEffect(() => {
    openConvert = setReq;
    setProgressState = setProg;
    return () => {
      openConvert = null;
      setProgressState = null;
    };
  }, []);
  return (
    <>
      {req ? (
        <ConvertDialog
          key={req.file.name + req.file.size + req.file.lastModified}
          req={req}
          onDone={(v) => {
            setReq(null);
            req.resolve(v);
          }}
        />
      ) : null}
      {prog ? <ProgressDialog p={prog} onClose={() => setProg(null)} /> : null}
    </>
  );
}
