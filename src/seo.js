// SEO for every page, shared by the browser (titles as you navigate) and the build
// (real HTML per page, so link previews on LinkedIn, WhatsApp, Slack and X work).
// Plain JS on purpose: the build script runs it in Node.

// Change this one line when the site moves to its own domain.
export const SITE_URL = "https://ashlendesign.vercel.app";
export const SITE_NAME = "Ashlen Singh";
export const PERSON = {
  name: "Ashlen Singh",
  jobTitle: "Product & Brand Designer",
  city: "Kolkata",
  country: "IN",
  sameAs: ["https://www.linkedin.com/in/ashlensingh", "https://github.com/nolesscolour"],
};

const DEFAULT_IMAGE = "/og/home.png";

// A case study is only indexed once it has real content; placeholders stay out of search.
export function isReady(proj) {
  if (!proj) return false;
  return JSON.stringify(proj.body || []).length >= 1500;
}

const clean = (s, max = 160) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
};

const personLd = () => ({
  "@context": "https://schema.org",
  "@type": "Person",
  name: PERSON.name,
  jobTitle: PERSON.jobTitle,
  url: SITE_URL + "/",
  image: SITE_URL + DEFAULT_IMAGE,
  address: { "@type": "PostalAddress", addressLocality: PERSON.city, addressCountry: PERSON.country },
  sameAs: PERSON.sameAs,
});

// Everything a page needs in its <head>. `data` is { projects, about }.
export function pageMeta(pathname, data = {}) {
  const path = ("/" + String(pathname || "/").replace(/^\/+|\/+$/g, "")).replace(/^\/$/, "/") || "/";
  const projects = data.projects || [];
  const about = data.about || {};
  const base = {
    path,
    image: DEFAULT_IMAGE,
    imageAlt: "Ashlen Singh, product and brand designer",
    type: "website",
    noindex: false,
    jsonld: null,
  };

  if (path === "/") {
    return {
      ...base,
      title: "Ashlen Singh · Product & Brand Designer in Kolkata",
      description:
        "Ashlen Singh, product and brand designer in Kolkata. I design and build digital products, from editorial tools used across 10+ Condé Nast brands to brand sites and browser experiments.",
      jsonld: [
        personLd(),
        {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: SITE_NAME,
          alternateName: "Ashlen Singh, Product & Brand Designer",
          url: SITE_URL + "/",
        },
      ],
    };
  }
  if (path === "/work") {
    return {
      ...base,
      title: "Work by Ashlen Singh · Product & Brand Designer",
      description:
        "Ashlen Singh, product and brand designer in Kolkata. Selected product, web and brand projects, including the Condé Nast editorial block system used across 10+ brands.",
      image: "/og/work.png",
    };
  }
  if (path === "/gallery") {
    return {
      ...base,
      title: "Gallery by Ashlen Singh · Product & Brand Designer",
      description:
        "Ashlen Singh, product and brand designer in Kolkata. Design work, AI experiments and photography: a browser game, a groovebox, particle and clock experiments, and image tools.",
      image: "/og/gallery.png",
    };
  }
  if (path === "/about") {
    const intro = Array.isArray(about.intro) ? about.intro.join(" ") : about.intro;
    return {
      ...base,
      title: "About Ashlen Singh · Product & Brand Designer",
      description: clean("Ashlen Singh, product and brand designer in Kolkata. " + (intro || "")),
      image: "/og/about.png",
      type: "profile",
      jsonld: [personLd()],
    };
  }
  const m = path.match(/^\/work\/([^/]+)$/);
  if (m) {
    const proj = projects.find((p) => p.slug === m[1]);
    if (proj) {
      const ready = isReady(proj);
      return {
        ...base,
        title: `${proj.title} · Ashlen Singh, Product Designer`,
        description: clean(`Case study by Ashlen Singh, product designer. ${proj.summary || proj.subtitle || ""}`),
        image: `/og/work-${proj.slug}.png`,
        imageAlt: proj.title,
        type: "article",
        noindex: !ready,
        jsonld: ready
          ? [
              {
                "@context": "https://schema.org",
                "@type": "CreativeWork",
                name: proj.title,
                headline: proj.title,
                description: clean(proj.summary || proj.subtitle, 300),
                url: SITE_URL + path,
                dateCreated: proj.year || undefined,
                author: { "@type": "Person", name: PERSON.name, url: SITE_URL + "/" },
              },
            ]
          : null,
      };
    }
  }
  return {
    ...base,
    path: null, // no canonical for a page that doesn't exist
    title: "Page not found · Ashlen Singh",
    description: "This page doesn't exist.",
    noindex: true,
  };
}

// Pages that belong in the sitemap.
export function sitemapPaths(data = {}) {
  const ready = (data.projects || []).filter(isReady).map((p) => `/work/${p.slug}`);
  return ["/", "/work", ...ready, "/gallery", "/about"];
}
