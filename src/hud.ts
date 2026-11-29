import { $, $$, clamp, damp, gsap, onZone, state, smooth, mapRange } from "./core";

/* The fixed instruments. The page is one flight: you take off in the hero,
   cruise through the work and land on the contact section, so altitude is a
   flight profile over scroll, airspeed follows scroll speed and the heading
   turns toward each section's waypoint. */

const HDG_STEP = 5; // degrees per tick
const HDG_PX = 10; // px per tick
const SPD_STEP = 10; // knots per tick
const ALT_STEP = 100; // feet per tick
const TICK_PX = 14;
const CRUISE = 35000;

export function initHud() {
  const hud = $("#hud");
  const hdgTape = $(".hud-heading-tape", hud);
  const spdTape = $('[data-tape="speed"]', hud);
  const altTape = $('[data-tape="alt"]', hud);
  const out = {
    hdg: $('[data-hud="hdg"]', hud),
    ias: $('[data-hud="ias"]', hud),
    alt: $('[data-hud="alt"]', hud),
    sortie: $('[data-hud="sortie"]', hud),
    clock: $('[data-hud="clock"]', hud),
  };

  // heading strip: two full turns so it can wrap
  const hdgStrip = document.createElement("div");
  hdgStrip.className = "strip";
  const names: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
  for (let d = 0; d < 720 + 360; d += HDG_STEP) {
    const s = document.createElement("span");
    const deg = d % 360;
    if (deg % 10 === 0) s.className = "major";
    if (deg % 30 === 0) {
      const b = document.createElement("b");
      b.textContent = names[deg] ?? String(deg / 10).padStart(2, "0");
      s.append(b);
    }
    hdgStrip.append(s);
  }
  hdgTape.append(hdgStrip);

  const spdStrip = buildVertical(0, 700, SPD_STEP, 50, (v) => String(v));
  spdTape.append(spdStrip);
  const altStrip = buildVertical(0, 40000, ALT_STEP, 500, (v) => (v % 1000 === 0 ? `${v / 1000}K` : ""));
  altTape.append(altStrip);

  let hdgTarget = 360;
  let hdg = 360;
  let ias = 0;
  let alt = 0;
  let lastLabel = "";

  onZone((z) => {
    hdgTarget = z.hdg;
    if (z.label && z.label !== lastLabel) {
      lastLabel = z.label;
      scramble(out.sortie, z.label);
    }
  });

  // waypoint nav highlight
  const wpts = $$<HTMLAnchorElement>("[data-wpt]");
  onZone((z) => {
    wpts.forEach((a) => a.classList.toggle("is-on", a.dataset.wpt === z.id));
    // the tapes are loud where you fly (take-off, landing) and quiet over the work
    document.documentElement.classList.toggle("hud-loud", z.id === "top" || z.id === "contact" || z.id === "");
  });

  // Sizes are read when the layout changes, not per frame: reading them after
  // the frame's style writes forced a synchronous layout every tick.
  let tapeHalf = 140;
  let hdgHalf = 160;
  const measure = () => {
    tapeHalf = (spdTape.clientHeight || 280) / 2;
    hdgHalf = (hdgTape.clientWidth || 320) / 2;
  };
  measure();
  new ResizeObserver(measure).observe(hud);
  // The tapes and the heading strip are hidden on narrower screens (base.css);
  // there is no point moving them there.
  const tapesShown = window.matchMedia("not all and (max-width: 1100px)");
  const headingShown = window.matchMedia("not all and (max-width: 900px)");
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };

  gsap.ticker.add((_t, dtMs) => {
    const dt = Math.min(dtMs / 1000, 0.05);
    // heading: shortest turn toward the section's waypoint, nudged by the pointer
    const target = hdgTarget + state.mx * 8;
    const diff = ((target - hdg + 540) % 360) - 180;
    hdg = (hdg + damp(0, diff, 2.2, dt) + 360) % 360;
    if (headingShown.matches) {
      const hx = -(hdg / HDG_STEP) * HDG_PX - (360 / HDG_STEP) * HDG_PX + hdgHalf;
      hdgStrip.style.transform = `translate3d(${hx.toFixed(1)}px,0,0)`;
      write(out.hdg, String(Math.round(hdg) % 360 || 360).padStart(3, "0"));
    }

    // altitude: climb, cruise, descend
    const p = state.progress;
    const climb = smooth(mapRange(p, 0, 0.16));
    const descent = smooth(mapRange(p, 0.8, 1));
    const wobble = Math.sin(state.time * 0.4) * 60 * climb * (1 - descent);
    const altTarget = clamp(climb * (1 - descent)) * CRUISE + wobble;
    alt = damp(alt, altTarget, 4, dt);

    // airspeed: taxi on the ground, cruise in the air, faster while you scroll
    const rollout = smooth(mapRange(p, 0.975, 1));
    const base = 14 + (1 - descent) * climb * 300 + descent * (1 - rollout) * 140;
    const spdTarget = base + Math.min(Math.abs(state.vel) * 4.5, 260);
    ias = damp(ias, spdTarget, 3, dt);
    if (tapesShown.matches) {
      write(out.alt, String(Math.max(0, Math.round(alt / 10) * 10)).padStart(5, "0"));
      altStrip.style.transform = `translate3d(0,${((-(40000 - alt) / ALT_STEP) * TICK_PX + tapeHalf).toFixed(1)}px,0)`;
      write(out.ias, String(Math.round(ias)).padStart(3, "0"));
      spdStrip.style.transform = `translate3d(0,${((-(700 - ias) / SPD_STEP) * TICK_PX + tapeHalf).toFixed(1)}px,0)`;
    }
  });

  const tickClock = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    write(out.clock, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`);
  };
  tickClock();
  setInterval(tickClock, 1000);
}

/** A vertical tape, highest value at the top. */
function buildVertical(min: number, max: number, step: number, major: number, label: (v: number) => string) {
  const strip = document.createElement("div");
  strip.className = "strip";
  for (let v = max; v >= min; v -= step) {
    const s = document.createElement("span");
    if (v % major === 0) {
      s.className = "major";
      const text = label(v);
      if (text) {
        const b = document.createElement("b");
        b.textContent = text;
        s.append(b);
      }
    }
    strip.append(s);
  }
  return strip;
}

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·/";
const scrambling = new WeakMap<HTMLElement, gsap.core.Tween>();
export function scramble(el: HTMLElement, text: string, duration = 0.7) {
  // a new label replaces the one still settling, instead of both writing at once
  scrambling.get(el)?.kill();
  const from = el.textContent ?? "";
  const len = Math.max(from.length, text.length);
  const obj = { p: 0 };
  const tween = gsap.to(obj, {
    p: 1,
    duration,
    ease: "none",
    onUpdate() {
      let s = "";
      for (let i = 0; i < len; i++) {
        const settle = i / len;
        if (obj.p >= settle * 0.7 + 0.3) s += text[i] ?? "";
        else if (obj.p >= settle * 0.7) s += GLYPHS[(Math.random() * GLYPHS.length) | 0];
        else s += from[i] ?? "";
      }
      el.textContent = s;
    },
    onComplete() {
      el.textContent = text;
      scrambling.delete(el);
    },
  });
  scrambling.set(el, tween);
}
