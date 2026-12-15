import Frame from "../components/Frame";
import ContactForm from "../components/ContactForm";
import ExperienceAccordion from "../components/ExperienceAccordion";
import about from "../content/about.json";

// Content lives in src/content/about.json. Edit it in the CMS (npm run cms).
const list = (v) => (Array.isArray(v) ? v : []);
const experience = list(about?.experience).map((e) => ({ ...e, detail: list(e?.detail).filter(Boolean) }));
const email = about?.email || "hi@ashlen.studio";

export default function About() {
  return (
    <>
      <Frame />
      <div className="wrap">
        <header className="head">
          <div>
            <div className="name">About</div>
            <div className="role">Ashlen</div>
          </div>
        </header>

        <section className="intro">
          {/* paragraphs come from the CMS editor: plain text plus bold, italic and links */}
          {list(about?.intro).map((html, i) => (
            <p key={i} dangerouslySetInnerHTML={{ __html: html }} />
          ))}
          {about?.introNote ? <p className="soft">{about.introNote}</p> : null}
        </section>

        <section>
          <div className="label">
            <span>Experience</span>
          </div>
          <ExperienceAccordion items={experience} />
        </section>

        <section>
          <div className="label">
            <span>Aspirations</span>
          </div>
          <p style={{ fontSize: 17, letterSpacing: "-0.01em", maxWidth: "60ch" }}>{about?.aspirations}</p>
        </section>

        <section className="contact">
          <div className="line" style={{ marginBottom: "clamp(28px, 4vw, 44px)" }}>
            Say hello.{" "}
            <a className="inline-link" href={`mailto:${email}`}>
              {email}
            </a>
          </div>
          <ContactForm />
        </section>
      </div>
    </>
  );
}
