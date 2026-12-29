import { useEffect, useState } from "react";

// Click sounds, made in code (no audio files to download), modelled on real objects.
// On by default; a visitor who turns them off stays off (kept in localStorage, "sound").
// Picked on the sound board: open image = shutter, close image / links = paper tap,
// menu = drawer open / shut, tabs = pencil tap, buttons = key, theme switch = light switch.
// Scrolling: a low, quiet tick about every 120px, like a scroll wheel notch.
// Browsing in the viewer (arrows, keys, swipe): pencil tap.

const KEY = "sound";
let ac = null;
let master = null;
let noiseBuf = null;
const listeners = new Set();

const read = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};
let enabled = typeof window !== "undefined" && read();

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.55;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}

const rnd = (a) => 1 + (Math.random() * 2 - 1) * a; // small random change on every play

function noise(c, { t = 0, dur = 0.05, type = "bandpass", f = 2000, q = 1, gain = 0.5, attack = 0.002, sweepTo = null }) {
  const t0 = c.currentTime + t;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = rnd(0.1);
  const flt = c.createBiquadFilter();
  flt.type = type;
  flt.frequency.setValueAtTime(f * rnd(0.06), t0);
  flt.Q.value = q;
  if (sweepTo) flt.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain * rnd(0.12), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(flt).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.02);
}

function modes(c, { t = 0, freqs, decays, gains }) {
  const t0 = c.currentTime + t;
  const k = rnd(0.04);
  freqs.forEach((fr, i) => {
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(fr * k, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime((gains[i] || 0.3) * rnd(0.1), t0 + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + decays[i]);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + decays[i] + 0.02);
  });
}

const SOUNDS = {
  open: (c) => {
    // camera shutter
    noise(c, { dur: 0.012, type: "highpass", f: 2200, gain: 0.4 });
    modes(c, { t: 0.004, freqs: [210], decays: [0.04], gains: [0.2] });
    noise(c, { t: 0.07, dur: 0.016, type: "highpass", f: 2600, gain: 0.3 });
  },
  close: (c) => noise(c, { dur: 0.035, f: 2600, q: 0.9, gain: 0.5 }), // paper tap
  link: (c) => noise(c, { dur: 0.035, f: 2600, q: 0.9, gain: 0.5 }), // paper tap
  menuOpen: (c) => {
    // drawer
    noise(c, { dur: 0.12, type: "lowpass", f: 900, q: 0.5, gain: 0.35, attack: 0.03 });
    modes(c, { t: 0.1, freqs: [240, 610], decays: [0.08, 0.05], gains: [0.3, 0.1] });
  },
  menuClose: (c) => {
    // drawer shut
    noise(c, { dur: 0.08, type: "lowpass", f: 800, q: 0.5, gain: 0.3, attack: 0.02 });
    modes(c, { t: 0.06, freqs: [190, 480], decays: [0.1, 0.05], gains: [0.4, 0.12] });
  },
  tab: (c) => {
    // pencil tap
    modes(c, { freqs: [2350, 4100], decays: [0.03, 0.018], gains: [0.18, 0.08] });
    noise(c, { dur: 0.008, type: "highpass", f: 4000, q: 0.5, gain: 0.22 });
  },
  button: (c) => {
    // mechanical key, down and up
    noise(c, { dur: 0.01, type: "highpass", f: 2400, q: 0.6, gain: 0.35 });
    noise(c, { t: 0.045, dur: 0.008, type: "highpass", f: 3000, q: 0.6, gain: 0.16 });
    modes(c, { freqs: [1180], decays: [0.02], gains: [0.08] });
  },
  scroll: (c) => {
    // scroll wheel notch: low, soft, short
    modes(c, { freqs: [165, 410], decays: [0.045, 0.02], gains: [0.16, 0.04] });
    noise(c, { dur: 0.007, type: "lowpass", f: 1100, q: 0.6, gain: 0.07 });
  },
  mode: (c) => {
    // wall light switch
    noise(c, { dur: 0.006, type: "highpass", f: 3000, gain: 0.45 });
    modes(c, { freqs: [1650, 3300], decays: [0.025, 0.015], gains: [0.12, 0.05] });
    noise(c, { t: 0.012, dur: 0.01, type: "bandpass", f: 1200, gain: 0.3 });
  },
};

export function play(name, { force = false } = {}) {
  if (!enabled && !force) return;
  const fn = SOUNDS[name];
  if (!fn) return;
  try {
    const c = ctx();
    if (c) fn(c);
  } catch {
    /* sound is a nicety; never break a click over it */
  }
}

export function setSound(on) {
  enabled = !!on;
  try {
    localStorage.setItem(KEY, enabled ? "on" : "off");
  } catch {
    /* private mode: keep it for this visit only */
  }
  listeners.forEach((fn) => fn(enabled));
  if (enabled) play("button");
}

export function useSound() {
  const [on, setOn] = useState(enabled);
  useEffect(() => {
    listeners.add(setOn);
    return () => listeners.delete(setOn);
  }, []);
  return [on, () => setSound(!enabled)];
}

// Which sound a click gets. An element can name its own with data-sound="…";
// data-sound="none" silences it and everything inside it (the image viewer plays its own).
function soundFor(target) {
  if (!target.closest) return null;
  const el = target.closest("button, a, [role='button']");
  if (!el || el.disabled) return null;
  // the nearest data-sound wins, on the control itself or on a group around it
  const group = target.closest("[data-sound]");
  const named = group ? group.getAttribute("data-sound") : null;
  if (named === "none") return null;
  if (named === "menu") return group.getAttribute("aria-expanded") === "true" ? "menuClose" : "menuOpen";
  if (named) return named;
  return el.tagName === "A" ? "link" : "button";
}

let installed = false;
export function installClickSounds() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  // capture phase: read the menu's state before React flips it
  document.addEventListener(
    "click",
    (e) => {
      if (!enabled) return;
      const s = soundFor(e.target);
      if (s) play(s);
    },
    true
  );

  // scroll ticks: one per ~120px, never faster than every 45ms so a fast fling doesn't rattle.
  // They wait for the first click or tap: browsers keep audio locked until then.
  let lastY = window.scrollY;
  let lastT = 0;
  window.addEventListener(
    "scroll",
    () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 120) return;
      lastY = y;
      if (!enabled || !ac || ac.state !== "running") return;
      const now = performance.now();
      if (now - lastT < 45) return;
      lastT = now;
      play("scroll");
    },
    { passive: true }
  );
}
