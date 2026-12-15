import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ACCEPT, fmtBytes, listMedia, uploadFile, weight } from "./api";

// Files already uploaded for the current project, shared by every image slot.
const MediaCtx = createContext({ files: [], refresh: () => {}, slug: "" });

export function MediaProvider({ slug, children }) {
  const [files, setFiles] = useState([]);
  const refresh = useCallback(() => {
    if (!slug) return Promise.resolve();
    return listMedia(slug).then(setFiles).catch(() => setFiles([]));
  }, [slug]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return <MediaCtx.Provider value={{ files, refresh, slug }}>{children}</MediaCtx.Provider>;
}

// One image slot: thumbnail, weight, upload / pick existing / remove, alt text.
export default function MediaField({ value, onChange, label = "Image", altHelp, toast }) {
  const { files, refresh, slug } = useContext(MediaCtx);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [dims, setDims] = useState(null);
  const [remoteBytes, setRemoteBytes] = useState(null);
  const input = useRef(null);
  const src = value?.src || "";
  const alt = value?.alt || "";

  const known = files.find((f) => f.src === src);
  const bytes = known ? known.bytes : remoteBytes;

  useEffect(() => {
    setDims(null);
    setRemoteBytes(null);
    if (!src || known) return;
    let live = true;
    fetch(src, { method: "HEAD" })
      .then((r) => {
        const n = Number(r.headers.get("content-length"));
        if (live && r.ok && n) setRemoteBytes(n);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [src, known]);

  const doUpload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await uploadFile(slug, file);
      await refresh();
      onChange({ src: res.src });
      if (res.name !== file.name) toast?.(`Saved as ${res.name}`);
    } catch (e) {
      toast?.(e.message, "error");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const w = weight(bytes);

  return (
    <div className="cms-media">
      <div className="cms-field-label">{label}</div>
      <div
        className={`cms-drop${over ? " over" : ""}${src ? " has" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          doUpload(e.dataTransfer.files?.[0]);
        }}
      >
        {src ? (
          <img
            src={src}
            alt=""
            onLoad={(e) => setDims([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
            onError={() => setDims("missing")}
          />
        ) : (
          <div className="cms-drop-empty">{busy ? "Uploading…" : "Drop a PNG or WebP here"}</div>
        )}
      </div>

      {src ? (
        <div className="cms-media-info">
          <span className="cms-mono">{src.split("/").pop()}</span>
          {dims === "missing" ? (
            <span className="cms-weight heavy">File not found</span>
          ) : (
            <>
              {dims ? <span className="cms-mono">{dims[0]}×{dims[1]}</span> : null}
              {bytes ? <span className={`cms-weight ${w}`}>{fmtBytes(bytes)}</span> : null}
            </>
          )}
        </div>
      ) : null}

      <div className="cms-row">
        <button type="button" className="cms-btn sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : src ? "Replace" : "Upload"}
        </button>
        {files.length ? (
          <select
            className="cms-select sm"
            value=""
            onChange={(e) => e.target.value && onChange({ src: e.target.value })}
            aria-label="Use an uploaded file"
          >
            <option value="">Use uploaded…</option>
            {files.map((f) => (
              <option key={f.src} value={f.src}>
                {f.name} ({fmtBytes(f.bytes)})
              </option>
            ))}
          </select>
        ) : null}
        {src ? (
          <button type="button" className="cms-btn sm ghost" onClick={() => onChange({ src: "" })}>
            Remove
          </button>
        ) : null}
        <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => doUpload(e.target.files?.[0])} />
      </div>

      <label className="cms-field">
        <span className="cms-field-label">
          Alt text {src && !alt.trim() ? <em className="cms-need">needed</em> : null}
        </span>
        <textarea
          rows={2}
          value={alt}
          onChange={(e) => onChange({ alt: e.target.value })}
          placeholder={altHelp || "What does the image show?"}
        />
      </label>
    </div>
  );
}
