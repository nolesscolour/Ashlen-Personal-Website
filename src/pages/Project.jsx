import { useParams, Link, Navigate } from "react-router-dom";
import Frame from "../components/Frame";
import SectionRail from "../components/SectionRail";
import { projects, projectBySlug } from "../data/projects";

const list = (v) => (Array.isArray(v) ? v : []);

function Placeholder({ label }) {
  return <div className="proj-ph">{label}</div>;
}

function Img({ img }) {
  if (!img) return <Placeholder label="image" />;
  return img.src ? (
    <img src={img.src} alt={img.alt || ""} className="proj-img" loading="lazy" />
  ) : (
    <Placeholder label={img.alt || "image"} />
  );
}

function Block({ b, nested }) {
  if (!b || typeof b !== "object") return null;

  if (b.type === "text") {
    const H = nested ? "h3" : "h2";
    return (
      <section id={b.id || undefined} className="proj-text" data-cms={b._k}>
        {b.label ? <div className="proj-eyebrow">{b.label}</div> : null}
        {b.heading ? <H className={nested ? "proj-h3" : "proj-h2"}>{b.heading}</H> : null}
        {typeof b.html === "string" ? (
          // html comes from our own CMS editor (bold, italic, links, lists only)
          <div className="proj-rich" dangerouslySetInnerHTML={{ __html: b.html }} />
        ) : (
          list(b.paras).map((p, j) => (
            <p key={j} className="proj-p">{p}</p>
          ))
        )}
      </section>
    );
  }

  if (b.type === "image") {
    return (
      <figure className="proj-figure" data-cms={b._k}>
        <Img img={b} />
        {b.caption ? <figcaption className="proj-caption">{b.caption}</figcaption> : null}
      </figure>
    );
  }

  if (b.type === "pair") {
    return (
      <div className="proj-pair" data-cms={b._k}>
        <Img img={b.left} />
        <Img img={b.right} />
      </div>
    );
  }

  if (b.type === "subcase") {
    return (
      <section id={b.id || undefined} className="proj-subcase" data-cms={b._k}>
        <h2 className="proj-h2">{b.title}</h2>
        {b.subtitle ? <div className="proj-subtitle">{b.subtitle}</div> : null}
        {b.meta ? <div className="proj-submeta">{b.meta}</div> : null}
        {list(b.blocks).map((inner, j) => (
          <Block key={j} b={inner} nested />
        ))}
      </section>
    );
  }

  return null;
}

export default function Project() {
  const { slug } = useParams();
  const proj = projectBySlug(slug);

  // unknown slug: show the site's real 404
  if (!proj) return <Navigate to="/404" replace />;

  const idx = projects.findIndex((p) => p.slug === slug);
  const prevP = idx > 0 ? projects[idx - 1] : null;
  const nextP = idx < projects.length - 1 ? projects[idx + 1] : null;

  return <ProjectView proj={proj} prevP={prevP} nextP={nextP} />;
}

// Renders one case study. Also used by the CMS preview, so drafts look exactly like the live page.
export function ProjectView({ proj, prevP = null, nextP = null }) {
  if (!proj) return null;
  const body = list(proj.body);
  const images = list(proj.images);
  const isBlocks = body.some((b) => b && typeof b === "object");

  const railSections = isBlocks
    ? body
        .filter((b) => b && b.id && (b.type === "text" || b.type === "subcase"))
        .map((b) => ({
          id: b.id,
          label: b.type === "subcase" ? b.title : b.heading || b.label,
          sub: b.type === "subcase",
        }))
    : [];

  return (
    <>
      {railSections.length > 0 && <SectionRail sections={railSections} />}
      <Frame wide={isBlocks} />
      <div className={isBlocks ? "wrap wide" : "wrap"}>
        <header className="proj-head">
          <Link to="/work" className="inline-link proj-back">
            ← All work
          </Link>
          <h1 className="proj-title">{proj.title}</h1>
          {proj.subtitle ? <p className="proj-lede">{proj.subtitle}</p> : null}
          {proj.meta ? (
            <div className="proj-meta">
              <div className="proj-meta-cols">
                <div><div className="proj-meta-k">Role</div>{proj.meta.role}</div>
                <div><div className="proj-meta-k">Timeline</div>{proj.meta.timeline}</div>
                <div><div className="proj-meta-k">Year</div>{proj.meta.year}</div>
              </div>
              {proj.meta.team ? (
                <div><div className="proj-meta-k">Team</div>{proj.meta.team}</div>
              ) : null}
            </div>
          ) : (
            <div className="proj-meta-line">
              {[proj.type, proj.year, proj.role].filter(Boolean).join(" · ")}
            </div>
          )}
        </header>

        {isBlocks ? (
          <div className="proj-body">
            {body.map((b, i) => (
              <Block key={i} b={b} />
            ))}
          </div>
        ) : (
          <div className="proj-body">
            <figure className="proj-figure">
              <Img img={images[0] || { alt: "lead image" }} />
            </figure>
            <section className="proj-text">
              {body.map((para, i) =>
                typeof para === "string" ? <p key={i} className="proj-p">{para}</p> : null
              )}
            </section>
            {images.slice(1).map((im, i) => (
              <figure key={i} className="proj-figure">
                <Img img={im} />
              </figure>
            ))}
          </div>
        )}

        <nav className="proj-pager" aria-label="More projects">
          <span>
            {prevP ? (
              <Link className="inline-link" to={`/work/${prevP.slug}`}>← {prevP.title}</Link>
            ) : null}
          </span>
          <span>
            {nextP ? (
              <Link className="inline-link" to={`/work/${nextP.slug}`}>{nextP.title} →</Link>
            ) : null}
          </span>
        </nav>
      </div>
    </>
  );
}
