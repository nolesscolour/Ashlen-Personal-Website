import { useEffect, useRef, useState } from "react";

// true while a position: sticky bar is stuck to the top of the screen.
// Watches an invisible marker placed just above the bar: once the marker has scrolled off the top, the bar is stuck.
// (Measuring the bar itself isn't reliable: iOS 26 Safari reports stuck bars a few pixels off.)
// Used to cover the strip behind the iPhone status bar, which iOS 26 Safari shows the page through.
export default function useStuck() {
  const marker = useRef(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = marker.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [marker, stuck];
}
