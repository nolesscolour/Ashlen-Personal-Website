import { useEffect, useRef, useState } from "react";

// an <img> that shows a skeleton until it has loaded (shown straight away when already cached)
export default function SkelImg({ src, boxClass = "", ...props }) {
  const ref = useRef(null);
  const [loadedSrc, setLoadedSrc] = useState(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth) setLoadedSrc(src);
  }, [src]);
  const loading = !broken && loadedSrc !== src;
  return (
    <span className={`skel-box ${boxClass}${loading ? " skel" : ""}`}>
      <img ref={ref} src={src} {...props} onLoad={() => setLoadedSrc(src)} onError={() => setBroken(true)} />
    </span>
  );
}
