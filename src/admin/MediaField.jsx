import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ACCEPT, HOSTED, fmtBytes, listMedia, resolveSrc, uploadFile, weight } from "./api";
import { askConvert, showProgress } from "./UploadFlow";
import { makeTiles } from "./tiles";
export { ACCEPT };

// Files already uploaded for the current project, shared by every image slot.
const MediaCtx = createContext({ files: [], refresh: () => Promise.resolve(), dir: "" });

// dir: folder under public/ that uploads go to, e.g. "work/<slug>" or "gallery/photos"
export function MediaProvider({ dir, children }) {
  const [files, setFiles] = useState([]);
  const refresh = useCallback(() => {
    if (!dir) return Promise.resolve();
    return listMedia(dir).then(setFiles).catch(() => setFiles([]));
  }, [dir]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return <MediaCtx.Provider value={{ files, refresh, dir }}>{children}</MediaCtx.Provider>;
}

export const useMedia = () => useContext(MediaCtx);

// Upload one file into public/<dir>/ and hand back its src.
// prepare(file), if given, runs first (the gallery's thumbnail window): null cancels, anything else is passed on to onDone.
export function useUploader(onDone, toast, prepare) {
  const { dir, refresh } = useMedia();
  const [busy, setBusy] = useState(false);
  const upload = async (picked) => {
    if (!picked) return;
    // 1. quality: original vs WebP (cancel = nothing uploaded)
    const conv = await askConvert(picked);
    if (!conv) return;
    const { file, note } = conv;
    // 2. the gallery's thumbnail window
    let extra;
    if (prepare) {
      extra = await prepare(file, note);
      if (!extra) return;
      if (extra.error) return toast?.(extra.error, "error");
    }
    // 3. upload, with progress
    setBusy(true);
    const prog = showProgress(file.name);
    try {
      const res = await uploadFile(dir, file, prog.set);
      // gallery images: tile-size copies, and always replace any the old image had
      if (prepare && extra) extra = { ...extra, tiles: await makeTiles(dir, file, res.src) };
      await refresh();
      prog.done();
      onDone(res.src, extra);
      if (note && !prepare) toast?.(note);
      if (res.name !== file.name) toast?.(`Saved as ${res.name}`);
    } catch (e) {
      prog.fail(e.message);
    } finally {
      setBusy(false);
    }
  };
  return { upload, busy };
}

// Size on disk for a src, from the uploads list or a HEAD request.
export function useFileInfo(src) {
  const { files } = useMedia();
  const [remote, setRemote] = useState(null);
  const known = files.find((f) => f.src === src);
  useEffect(() => {
    setRemote(null);
    if (!src || known || HOSTED) return; // online, sizes come from the uploads list
    let live = true;
    fetch(src, { method: "HEAD" })
      .then((r) => {
        const n = Number(r.headers.get("content-length"));
        if (live && r.ok && n) setRemote(n);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [src, known]);
  return { bytes: known ? known.bytes : remote, name: src ? src.split("/").pop() : "" };
}

// ---------- on the canvas: the image itself, drop to upload ----------
export function MediaSlot({ value, onSrc, selected, toast, placeholder, ratio, imgClass = "proj-img", phClass = "proj-ph", compact, prepare, imgStyle }) {
  const src = value?.src || "";
  const [over, setOver] = useState(false);
  const [missing, setMissing] = useState(false);
  const input = useRef(null);
  const { upload, busy } = useUploader(onSrc, toast, prepare);
  const { bytes } = useFileInfo(src);

  useEffect(() => setMissing(false), [src]);

  return (
    <div
      className={`cms-slot${over ? " over" : ""}${src ? " has" : ""}`}
      onDragOver={(e) => {
        if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
    >
      {src && !missing ? (
        <img src={resolveSrc(src)} alt={value?.alt || ""} className={imgClass} style={imgStyle} onError={() => setMissing(true)} />
      ) : (
        <div className={phClass} style={ratio ? { aspectRatio: ratio } : undefined}>
          {busy ? "Uploading…" : missing ? `File not found: ${src}` : value?.alt || placeholder || "image"}
        </div>
      )}
      {selected || busy || over ? (
        <div className="cms-slot-bar">
          {src && bytes ? <span className={`cms-weight ${weight(bytes)}`}>{fmtBytes(bytes)}</span> : null}
          <button type="button" className="cms-btn sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : src ? "Replace" : compact ? "Upload" : "Upload image"}
          </button>
        </div>
      ) : null}
      {over ? <div className="cms-slot-drop">Drop to upload</div> : null}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ---------- in the inspector: file facts, pick existing, remove, alt ----------
export function MediaControls({ label, value, onChange, toast, noAlt, prepare }) {
  const { files } = useMedia();
  const src = value?.src || "";
  const alt = value?.alt || "";
  const input = useRef(null);
  const { upload, busy } = useUploader((s, extra) => onChange({ src: s, ...(extra || {}) }, "op"), toast, prepare);
  const { bytes, name } = useFileInfo(src);
  const [dims, setDims] = useState(null);

  useEffect(() => {
    setDims(null);
    if (!src) return;
    const img = new Image();
    img.onload = () => setDims([img.naturalWidth, img.naturalHeight]);
    img.src = resolveSrc(src);
  }, [src]);

  return (
    <div className="cms-mctl">
      {label ? <div className="cms-ins-k">{label}</div> : null}
      {src ? (
        <div className="cms-file">
          <span className="cms-file-name" title={src}>{name}</span>
          <span className="cms-file-meta">
            {dims ? `${dims[0]}×${dims[1]}` : ""}
            {bytes ? <span className={`cms-weight ${weight(bytes)}`}>{fmtBytes(bytes)}</span> : null}
          </span>
        </div>
      ) : (
        <p className="cms-help">Empty slot. Drop a file on the image in the page, or upload here.</p>
      )}
      <div className="cms-row">
        <button type="button" className="cms-btn sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : src ? "Replace" : "Upload"}
        </button>
        {src ? (
          <button type="button" className="cms-btn sm ghost" onClick={() => onChange({ src: "" }, "op")}>Remove</button>
        ) : null}
        <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {files.length ? (
        <select className="cms-select sm full" value="" onChange={(e) => e.target.value && onChange({ src: e.target.value }, "op")} aria-label="Use an uploaded file">
          <option value="">Use an uploaded file…</option>
          {files.map((f) => (
            <option key={f.src} value={f.src}>{f.name} ({fmtBytes(f.bytes)}){f.pending ? " · not published yet" : ""}</option>
          ))}
        </select>
      ) : null}
      {noAlt ? null : (
        <label className="cms-field">
          <span className="cms-field-label">
            Alt text {src && !alt.trim() ? <em className="cms-need">needed</em> : null}
          </span>
          <textarea rows={3} value={alt} onChange={(e) => onChange({ alt: e.target.value })} placeholder="What does the image show?" />
        </label>
      )}
    </div>
  );
}
