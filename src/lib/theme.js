import { useEffect, useState } from "react";

// Light or dark. The visitor's own choice is remembered; until they choose, the site follows their device.
// index.html sets data-theme on <html> before the page draws, so there's no flash.
const KEY = "theme";
const saved = () => {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : null;
  } catch {
    return null;
  }
};
const system = () => (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function apply(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#111111" : "#ffffff");
}

export function useTheme() {
  const [theme, setThemeState] = useState(() => document.documentElement.dataset.theme || saved() || system());
  useEffect(() => {
    apply(theme);
  }, [theme]);
  // follow the device while the visitor hasn't picked one
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const on = () => {
      if (!saved()) setThemeState(system());
    };
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  const toggle = () =>
    setThemeState((t) => {
      const next = t === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* private mode: the choice lasts for this visit */
      }
      return next;
    });
  return [theme, toggle];
}
