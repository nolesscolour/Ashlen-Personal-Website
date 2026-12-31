import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useTheme } from "../lib/theme";
import { useSound } from "../lib/sound";
import { projectBySlug } from "../data/projects";

// Desktop strip. "Ashlen" goes home.
const pages = [
  { to: "/work", label: "Work", num: "01" },
  { to: "/gallery", label: "Gallery", num: "02" },
  { to: "/about", label: "About", num: "03" },
];

// Mobile sheet also lists Home.
const mobilePages = [{ to: "/", label: "Home", end: true }, ...pages];

// Dummy links: swap in your real profile URLs.
const socials = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/ashlensingh" },
  { label: "Instagram", href: "https://www.instagram.com/" },
  { label: "Twitter", href: "https://twitter.com/" },
];

const EMAIL = "hi@ashlen.studio";
const RESUME = "/resume.pdf";
const MOBILE_QUERY = "(max-width: 760px)";

const readProgress = () => {
  const h = document.documentElement;
  const max = h.scrollHeight - h.clientHeight;
  return max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0;
};

const SoundIcon = ({ on }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" />
    {on ? (
      <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.6a6 6 0 0 1 0 8.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="square" />
    ) : (
      <path d="M10.5 6l4 4M14.5 6l-4 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="square" />
    )}
  </svg>
);

const ThemeIcon = ({ dark }) =>
  dark ? (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="3.2" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="square">
        <path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9 13 13M3 13l1.1-1.1M11.9 4.1 13 3" />
      </g>
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M13.5 10.2A6 6 0 0 1 5.8 2.5a6 6 0 1 0 7.7 7.7Z" fill="currentColor" />
    </svg>
  );

export default function Nav() {
  const [theme, toggleTheme] = useTheme();
  const [soundOn, toggleSound] = useSound();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);

  const dFillRef = useRef(null);
  const barRef = useRef(null);
  const fillRef = useRef(null);
  const hideTimer = useRef(0);
  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  const connectRef = useRef(null);
  const connectBtnRef = useRef(null);
  const firstConnectRef = useRef(null);
  const menuOpenRef = useRef(false);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);

  const paintProgress = () => {
    const pct = readProgress() + "%";
    if (dFillRef.current) dFillRef.current.style.width = pct;
    if (fillRef.current) fillRef.current.style.width = pct;
  };

  // scroll progress: desktop bar always tracks, mobile bar flashes then hides
  useEffect(() => {
    const onScroll = () => {
      paintProgress();
      if (barRef.current && !menuOpenRef.current) barRef.current.classList.add("show");
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => {
        if (barRef.current) barRef.current.classList.remove("show");
      }, 1500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(hideTimer.current);
    };
  }, []);

  // any navigation (links, back button) closes everything and resets progress
  useEffect(() => {
    setMenuOpen(false);
    setConnectOpen(false);
    const id = requestAnimationFrame(paintProgress);
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  // crossing the breakpoint closes both, so a locked body can't leak to desktop
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => {
      setMenuOpen(false);
      setConnectOpen(false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  // mobile sheet: scroll lock, hide progress, keep closed links out of tab order
  useEffect(() => {
    if (panelRef.current) panelRef.current.inert = !menuOpen;
    if (!menuOpen) return;
    if (barRef.current) barRef.current.classList.remove("show");
    // pin the body in place: overflow:hidden alone doesn't stop iOS Safari scrolling
    const y = window.scrollY;
    const lockedOn = window.location.pathname;
    const b = document.body.style;
    const prev = { position: b.position, top: b.top, width: b.width, overflow: b.overflow };
    b.position = "fixed";
    b.top = `-${y}px`;
    b.width = "100%";
    b.overflow = "hidden";
    return () => {
      Object.assign(b, prev);
      // same page: put the reader back where they were; new page: start at the top
      window.scrollTo(0, window.location.pathname === lockedOn ? y : 0);
    };
  }, [menuOpen]);

  // desktop dropdown: focus first item on open, close on outside click
  useEffect(() => {
    if (!connectOpen) return;
    if (firstConnectRef.current) firstConnectRef.current.focus();
    const onDown = (e) => {
      if (connectRef.current && !connectRef.current.contains(e.target)) {
        setConnectOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [connectOpen]);

  // Escape closes whichever is open and returns focus to its button
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (connectOpen) {
        setConnectOpen(false);
        if (connectBtnRef.current) connectBtnRef.current.focus();
      }
      if (menuOpen) {
        setMenuOpen(false);
        if (toggleRef.current) toggleRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [connectOpen, menuOpen]);

  const dLink = ({ isActive }) => (isActive ? "dnav-link active" : "dnav-link");
  const mLink = ({ isActive }) => (isActive ? "nav-link active" : "nav-link");
  const year = new Date().getFullYear();

  // long-form case studies use the wide frame, so the strip lines up with that instead
  const slug = pathname.startsWith("/work/") ? pathname.slice(6).replace(/\/$/, "") : "";
  const proj = slug ? projectBySlug(slug) : null;
  const wide = !!(proj && Array.isArray(proj.body) && proj.body.some((b) => b && typeof b === "object"));

  return (
    <>
      {/* ---------- desktop strip ---------- */}
      <header className={wide ? "dnav wide" : "dnav"}>
        <div className="dnav-inner">
          <Link to="/" className="dnav-name">
            Ashlen Singh
          </Link>

          <nav className="dnav-links" aria-label="Primary">
            {pages.map((p) => (
              <NavLink key={p.to} to={p.to} className={dLink}>
                <span className="dnav-num">{p.num}</span>
                {p.label}
              </NavLink>
            ))}
          </nav>

          <div className="dnav-actions">
            <button
              type="button"
              className="dnav-btn dnav-icon"
              data-sound="none"
              onClick={toggleSound}
              aria-pressed={soundOn}
              aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
              title={soundOn ? "Sound on" : "Sound off"}
            >
              <SoundIcon on={soundOn} />
            </button>
            <button
              type="button"
              className="dnav-btn dnav-icon dnav-mode"
              data-sound="mode"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              <ThemeIcon dark={theme === "dark"} />
            </button>
            <a className="dnav-btn dnav-btn-solid" href={RESUME} target="_blank" rel="noopener">
              Résumé
              <span aria-hidden="true">↗</span>
            </a>

            <div
              className="dnav-connect"
              ref={connectRef}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setConnectOpen(false);
              }}
            >
              <button
                ref={connectBtnRef}
                type="button"
                className="dnav-btn"
                aria-expanded={connectOpen}
                aria-controls="dnav-connect-menu"
                onClick={() => setConnectOpen((o) => !o)}
              >
                Connect
                <span className="dnav-plus" aria-hidden="true">+</span>
              </button>

              {connectOpen && (
                <ul id="dnav-connect-menu" className="dnav-menu">
                  {socials.map((s, i) => (
                    <li key={s.label}>
                      <a
                        ref={i === 0 ? firstConnectRef : undefined}
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setConnectOpen(false)}
                      >
                        {s.label}
                        <span aria-hidden="true">↗</span>
                      </a>
                    </li>
                  ))}
                  <li>
                    <a href={`mailto:${EMAIL}`} draggable="false" onClick={() => setConnectOpen(false)}>
                      Email
                      <span aria-hidden="true">→</span>
                    </a>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
        <span className="dnav-progress" ref={dFillRef} aria-hidden="true" />
      </header>

      {/* ---------- mobile bar + sheet (unchanged look) ---------- */}
      <div className={menuOpen ? "nav open" : "nav"}>
        <div className="nav-bar">
          <div className="nav-inner">
            <div className="nav-row">
              <Link to="/" className="nav-name" onClick={() => setMenuOpen(false)}>
                Ashlen
              </Link>
              <button
                type="button"
                className="nav-mode"
                data-sound="mode"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                <ThemeIcon dark={theme === "dark"} />
              </button>
              <button
                ref={toggleRef}
                type="button"
                className="nav-toggle"
                data-sound="menu"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-controls="nav-panel"
              >
                <span>{menuOpen ? "Close" : "Menu"}</span>
                <span className="nav-toggle-icon" aria-hidden="true">+</span>
              </button>
            </div>
            <div className="nav-progress" ref={barRef}>
              <span className="nav-progress-fill" ref={fillRef} />
            </div>
          </div>
        </div>

        <div className="nav-panel" id="nav-panel" ref={panelRef}>
          <div className="nav-panel-inner">
            <nav className="nav-links" aria-label="Primary">
              {mobilePages.map((p) => (
                <NavLink
                  key={p.to}
                  to={p.to}
                  end={p.end}
                  className={mLink}
                  onClick={() => setMenuOpen(false)}
                >
                  {p.label}
                </NavLink>
              ))}
            </nav>

            <div className="nav-foot">
              <button type="button" className="nav-sound" data-sound="none" onClick={toggleSound} aria-pressed={soundOn}>
                <SoundIcon on={soundOn} />
                {soundOn ? "Sound on" : "Sound off"}
              </button>
              <div className="nav-legal">© {year} Ashlen. All rights reserved.</div>
              <div className="nav-socials">
                {socials.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer">
                    {s.label}
                  </a>
                ))}
                <a href={`mailto:${EMAIL}`} draggable="false">Email</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}