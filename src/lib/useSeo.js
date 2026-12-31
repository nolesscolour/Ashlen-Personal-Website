import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { pageMeta, SITE_URL } from "../seo";
import { projects } from "../data/projects";
import about from "../content/about.json";

// Keeps the tab title and the head tags in step with the page as visitors move around.
// The build writes the same tags into real HTML for each page (scripts/seo-build.mjs).
function setMeta(attr, key, value) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (value == null) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", value);
}

export default function useSeo() {
  const { pathname } = useLocation();
  useEffect(() => {
    try {
      const m = pageMeta(pathname, { projects, about });
      const url = m.path ? SITE_URL + (m.path === "/" ? "/" : m.path) : null;
      const img = SITE_URL + m.image;
      document.title = m.title;
      setMeta("name", "description", m.description);
      setMeta("name", "robots", m.noindex ? "noindex, follow" : null);
      setMeta("property", "og:title", m.title);
      setMeta("property", "og:description", m.description);
      setMeta("property", "og:url", url);
      setMeta("property", "og:type", m.type);
      setMeta("property", "og:image", img);
      setMeta("name", "twitter:title", m.title);
      setMeta("name", "twitter:description", m.description);
      setMeta("name", "twitter:image", img);
      let link = document.head.querySelector('link[rel="canonical"]');
      if (!url) {
        if (link) link.remove();
        return;
      }
      if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
      }
      link.href = url;
    } catch {
      /* never let SEO break a page */
    }
  }, [pathname]);
}
