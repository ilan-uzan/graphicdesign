import { $, $$, gsap, perf, reduced } from "./core";

export function initHero(onReady: () => void) {
  buildLadder();
  // no GPU (html.low-gl, set by index.html): the terrain would sit still anyway, so
  // show a frame of it rendered on a real GPU instead of compiling shaders on the CPU
  if (perf.low) {
    onReady();
    return { intro };
  }
  // three.js is ~550 kB: fetch it alongside, not inside, the first bundle
  import("./hero-gl")
    .then((m) => m.startHeroGL(onReady))
    .catch(() => {
      $(".hero").classList.add("no-gl");
      onReady();
    });
  return { intro };
}

function buildLadder() {
  const NS = "http://www.w3.org/2000/svg";
  const ladder = $<SVGGElement>(".hh-ladder");
  for (let a = -30; a <= 30; a += 5) {
    if (a === 0) {
      const l = document.createElementNS(NS, "path");
      l.setAttribute("d", "M-420 0H-90M90 0H420");
      l.setAttribute("stroke", "currentColor");
      l.setAttribute("stroke-width", "1.4");
      ladder.append(l);
      continue;
    }
    const y = -a * 12;
    const g = document.createElementNS(NS, "g");
    const p = document.createElementNS(NS, "path");
    const tip = a > 0 ? 10 : -10;
    p.setAttribute("d", `M-150 ${y + tip}V${y}H-70M70 ${y}H150V${y + tip}`);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.2");
    if (a < 0) p.setAttribute("stroke-dasharray", "10 7");
    g.append(p);
    if (a % 10 === 0) {
      for (const x of [-176, 176]) {
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", String(x));
        t.setAttribute("y", String(y + 4));
        t.setAttribute("text-anchor", "middle");
        t.textContent = String(Math.abs(a));
        g.append(t);
      }
    }
    ladder.append(g);
  }
  const ticks = $<SVGGElement>(".hh-bank-ticks");
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {
    const r = 280;
    const rad = ((a - 90) * Math.PI) / 180;
    const len = Math.abs(a) % 30 === 0 ? 16 : 9;
    const x1 = Math.cos(rad) * r;
    const y1 = Math.sin(rad) * r + 130;
    const x2 = Math.cos(rad) * (r + len);
    const y2 = Math.sin(rad) * (r + len) + 130;
    const l = document.createElementNS(NS, "path");
    l.setAttribute("d", `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
    l.setAttribute("stroke", "currentColor");
    l.setAttribute("stroke-width", "1.2");
    ticks.append(l);
  }
}

/** The name and lines arrive once the boot checklist clears. */
export function intro() {
  const chars: HTMLElement[] = [];
  $$("[data-split]").forEach((line) => {
    const text = line.textContent ?? "";
    line.textContent = "";
    for (const ch of text) {
      const s = document.createElement("span");
      s.className = "char";
      s.textContent = ch;
      line.append(s);
      chars.push(s);
    }
  });
  if (reduced || perf.low) return; // a slow device gets the page, not the entrance
  const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
  tl.from(chars, { yPercent: 115, duration: 1.3, stagger: 0.055 })
    .from(".hero-kicker", { opacity: 0, y: 14, duration: 0.9 }, 0.25)
    .from(".hero-line", { opacity: 0, y: 26, duration: 1.1 }, 0.45)
    .from(".hero-sorties li", { opacity: 0, y: 18, duration: 0.9, stagger: 0.08 }, 0.65)
    .from(".hero-hud", { opacity: 0, scale: 1.08, duration: 1.6, ease: "expo.out" }, 0.1)
    .from(".hero-throttle", { opacity: 0, duration: 1 }, 1)
    .from(".hud", { opacity: 0, duration: 1.2 }, 0.4)
    .from(".topbar", { opacity: 0, y: -12, duration: 1, clearProps: "transform" }, 0.5);
}
