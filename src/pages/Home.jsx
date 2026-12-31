import { useState } from "react";
import { Link } from "react-router-dom";
import Frame from "../components/Frame";
import Strip from "../components/Strip";
import Lightbox from "../components/Lightbox";
import { projects } from "../data/projects";
import { craft } from "../data/gallery";
import ContactForm from "../components/ContactForm";

const logos = [
  { name: "Logo 1", src: "" },
  { name: "Logo 2", src: "" },
  { name: "Logo 3", src: "" },
  { name: "Logo 4", src: "" },
  { name: "Logo 5", src: "" },
  { name: "Logo 6", src: "" },
  { name: "Logo 7", src: "" },
  { name: "Logo 8", src: "" },
  { name: "Logo 9", src: "" },
  { name: "Logo 10", src: "" },
];

export default function Home() {
  const [lb, setLb] = useState(null);
  const close = () => setLb(null);
  const prev = () => setLb((i) => (i - 1 + craft.length) % craft.length);
  const next = () => setLb((i) => (i + 1) % craft.length);

  return (
    <>
      <Frame />
      <div className="wrap">
        <section className="hero-card">
          <div className="hero-visual">
            <picture>
              {/* reduced motion gets a still frame instead of the loop */}
              <source srcSet="/brand/hero-still.webp" media="(prefers-reduced-motion: reduce)" />
              <img src="/brand/hero.gif" alt="" className="hero-gif" width="740" height="740" />
            </picture>
          </div>
          <div className="hero-info">
            <div className="hero-head">
              <h1 className="name">Ashlen Singh</h1>
              <div className="role">Product &amp; Brand Designer</div>
            </div>
            <p className="hero-bio">
              I design and build digital products, taming enterprise tools and the interfaces people use.
            </p>
            <p className="hero-coverage">
              Product &amp; UX · Web design · Visual design
            </p>
            <div className="hero-actions">
              <a className="btn btn-solid" href="/resume.pdf" target="_blank" rel="noopener">
                Download résumé
              </a>
              <a className="btn btn-outline" href="mailto:hi@ashlen.studio" draggable="false">
                Get in touch
              </a>
            </div>
          </div>
        </section>

        <section className="logos">
          <div className="logo-grid">
            {logos.map((l, i) => (
              <div className="logo-cell" key={i}>
                {l.src ? (
                  <img src={l.src} alt={l.name} className="logo-img" />
                ) : (
                  <span className="logo-ph">{l.name}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {craft.length ? (
      <section className="set set-wide">
        <div className="set-inner">
          <div className="label">
            <span>Craft</span>
            <Link className="view-all" to="/gallery">
              View all
            </Link>
          </div>
          <Strip items={craft} onOpen={(i) => setLb(i)} />
        </div>
      </section>
      ) : null}

      <section className="set set-wide">
        <div className="set-inner">
          <div className="label">
            <span>Projects</span>
            <Link className="view-all" to="/work">View more</Link>
          </div>
          <div className="home-projects-grid">
            {projects.slice(0, 4).map((p) => (
              <Link className="work-tile" to={`/work/${p.slug}`} key={p.slug}>
                {p.images[0]?.src ? (
                  <img src={p.images[0].src} alt={p.images[0].alt || p.title} className="work-cover" />
                ) : (
                  <div className="work-cover work-ph">{p.title}</div>
                )}
                <div className="work-info">
                  <div className="work-ttl">{p.title}</div>
                  <div className="work-pills">
                    <span className="pill">{p.type}</span>
                    <span className="pill">{p.year}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="wrap">
        <section className="contact">
          <div className="line">
            Let's build something for the world.{" "}
            <a className="inline-link" href="mailto:hi@ashlen.studio" draggable="false">
              hi@ashlen.studio
            </a>
          </div>
          <ContactForm />
        </section>
      </div>

      <Lightbox
        items={craft}
        index={lb}
        onClose={close}
        onPrev={prev}
        onNext={next}
      />
    </>
  );
}