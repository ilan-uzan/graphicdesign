import { $, $$, clamp, damp, lerp, reduced, ScrollTrigger, state, whileVisible, isNarrow } from "./core";

/* Final approach at night. Scrolling through the contact section is the
   descent: the runway grows, the approach lights' strobe runs toward the
   threshold, and the PAPI reads your glide slope. Scroll gently and you see
   two white, two red: on slope. Fling the page and it goes all white. */

type Light = { x: number; z: number; c: string; s: number; flash?: number };

export function initLand() {
  const section = $("#contact");
  const canvas = $<HTMLCanvasElement>(".land-gl", section);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const papi = $$(".papi i", section);
  const touch = $("[data-touchdown]", section);

  const sprites: Record<string, HTMLCanvasElement> = {};
  const sprite = (color: string) => {
    if (sprites[color]) return sprites[color];
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "#ffffff");
    grd.addColorStop(0.12, color);
    grd.addColorStop(0.4, color + "55");
    grd.addColorStop(1, color + "00");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return (sprites[color] = c);
  };

  // scenery: town lights scattered to the horizon
  const town: Light[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 700; i++) {
    const x = (rnd() - 0.5) * 9000;
    if (Math.abs(x) < 220) continue;
    town.push({ x, z: 500 + rnd() * 12000, c: rnd() > 0.7 ? "#ffd59a" : rnd() > 0.5 ? "#ffb36b" : "#cfe3ff", s: 0.5 + rnd() * 0.8 });
  }

  const stars = Array.from({ length: 160 }, () => ({ x: rnd(), y: rnd() * rnd() * 0.5, a: 0.2 + rnd() * 0.6, k: rnd() * 6 }));

  let w = 0;
  let h = 0;
  let dpr = 1;
  const resize = () => {
    // soft points of light on a phone don't need 3× pixels; 1.5 keeps them crisp
    const nextDpr = Math.min(window.devicePixelRatio, isNarrow() ? 1.5 : 2);
    const nw = section.clientWidth;
    const nh = section.clientHeight;
    // mobile toolbars fire resize without changing this svh-sized section, and
    // assigning canvas.width (even the same value) clears and reallocates it
    if (nw === w && nh === h && nextDpr === dpr) return;
    dpr = nextDpr;
    w = nw;
    h = nh;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  resize();
  window.addEventListener("resize", resize);

  let p = 0;
  ScrollTrigger.create({ trigger: section, start: "top bottom", end: "bottom bottom", onUpdate: (s) => (p = s.progress) });

  let dev = 0;
  let sp = 0;
  let bank = 0;
  let touched = false;

  const draw = (time: number, dtMs: number) => {
    const t = reduced ? 0 : time; // reduced motion: no twinkle, no strobe
    const dt = Math.min(dtMs / 1000, 0.05);
    sp = damp(sp, p, 5, dt);
    dev = damp(dev, reduced ? 0 : clamp(state.vel * 0.05, -1.1, 1.4), 2.5, dt);
    bank = damp(bank, reduced ? 0 : state.mx * 0.025, 2, dt);
    const theta = ((3 + dev) * Math.PI) / 180;
    const hc = lerp(95, 7, Math.pow(sp, 0.8));
    const dT = hc / Math.tan(theta); // on a 3° slope to the threshold

    // PAPI: whites on the left, reds nearest the runway
    const deg = 3 + dev;
    const whites = deg >= 3.5 ? 4 : deg >= 3.2 ? 3 : deg >= 2.8 ? 2 : deg >= 2.5 ? 1 : 0;
    papi.forEach((el, i) => el.classList.toggle("red", i >= whites));

    if (sp > 0.985 && !touched) {
      touched = true;
      touch.classList.add("is-on");
    } else if (sp < 0.9 && touched) {
      touched = false;
      touch.classList.remove("is-on");
    }

    const W = w * dpr;
    const H = h * dpr;
    const hy = H * 0.52;
    const cx = W * (isNarrow() ? 0.55 : 0.74) + state.mx * 30 * dpr;
    const f = H * 1.15;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, "#020309");
    sky.addColorStop(1, "#0b1426");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    for (const st of stars) {
      ctx.globalAlpha = st.a * (0.75 + 0.25 * Math.sin(t * 1.3 + st.k));
      ctx.fillStyle = "#dfe8ff";
      ctx.fillRect(st.x * W, st.y * hy * 2, 1.4 * dpr, 1.4 * dpr);
    }
    ctx.globalAlpha = 1;

    ctx.translate(cx, hy);
    ctx.rotate(bank);
    ctx.translate(-cx, -hy);

    const ground = ctx.createLinearGradient(0, hy, 0, H);
    ground.addColorStop(0, "#070b12");
    ground.addColorStop(1, "#020305");
    ctx.fillStyle = ground;
    ctx.fillRect(-W, hy, W * 3, H * 2);
    const glow = ctx.createLinearGradient(0, hy - 40 * dpr, 0, hy + 30 * dpr);
    glow.addColorStop(0, "rgba(120,160,255,0)");
    glow.addColorStop(0.6, "rgba(120,160,255,0.08)");
    glow.addColorStop(1, "rgba(120,160,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-W, hy - 40 * dpr, W * 3, 70 * dpr);

    const near = 4;
    const project = (x: number, z: number) => [cx + (x / z) * f, hy + (hc / z) * f] as const;

    // runway surface
    const z0 = Math.max(dT, near);
    const z1 = dT + 3000;
    if (z1 > near) {
      const [ax, ay] = project(-22.5, z0);
      const [bx] = project(22.5, z0);
      const [cx1, cy1] = project(22.5, z1);
      const [dx1] = project(-22.5, z1);
      ctx.fillStyle = "#0d1118";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, ay);
      ctx.lineTo(cx1, cy1);
      ctx.lineTo(dx1, cy1);
      ctx.closePath();
      ctx.fill();
      // centreline stripes
      ctx.fillStyle = "rgba(220,225,235,0.32)";
      for (let z = Math.ceil(Math.max(dT + 60, near) / 50) * 50; z < z1; z += 50) {
        const za = z;
        const zb = z + 30;
        const [x1, y1] = project(-0.45, za);
        const [x2] = project(0.45, za);
        const [x3, y3] = project(0.45, zb);
        const [x4] = project(-0.45, zb);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y1);
        ctx.lineTo(x3, y3);
        ctx.lineTo(x4, y3);
        ctx.fill();
      }
      // threshold piano keys
      if (dT > near) {
        ctx.fillStyle = "rgba(220,225,235,0.3)";
        for (let k = -7; k <= 7; k++) {
          if (k === 0) continue;
          const xa = k * 2.6 - 0.8;
          const [x1, y1] = project(xa, dT + 6);
          const [x2] = project(xa + 1.6, dT + 6);
          const [x3, y3] = project(xa + 1.6, dT + 36);
          const [x4] = project(xa, dT + 36);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y1);
          ctx.lineTo(x3, y3);
          ctx.lineTo(x4, y3);
          ctx.fill();
        }
      }
    }

    // lights
    const lights: Light[] = [];
    for (let z = Math.max(dT, near); z <= dT + 3000; z += 60) {
      lights.push({ x: -23.5, z, c: "#fff2d6", s: 1 }, { x: 23.5, z, c: "#fff2d6", s: 1 });
    }
    for (let x = -22.5; x <= 22.5; x += 3) lights.push({ x, z: dT, c: "#38ff8e", s: 1.1 });
    for (let x = -22.5; x <= 22.5; x += 4.5) lights.push({ x, z: dT + 3000, c: "#ff3b30", s: 1 });
    for (let z = dT + 300; z < dT + 900; z += 30) lights.push({ x: -1.2, z, c: "#ffffff", s: 0.6 }, { x: 1.2, z, c: "#ffffff", s: 0.6 });
    // approach lights: crossbars every 30 m, and the strobe "rabbit"
    const rabbit = (t * 2) % 1;
    for (let d = 30; d <= 900; d += 30) {
      const z = dT - d;
      for (let x = -6; x <= 6; x += 3) lights.push({ x, z, c: "#fff6e6", s: 0.75 });
      if (d === 300) for (let x = -15; x <= 15; x += 3) lights.push({ x, z, c: "#fff6e6", s: 0.75 });
      if (d >= 300) {
        const k = (900 - d) / 600;
        const hit = Math.abs(k - rabbit) < 0.03 ? 1 : 0;
        if (hit) lights.push({ x: 0, z, c: "#e6f0ff", s: 3.6, flash: 1 });
      }
    }

    ctx.globalCompositeOperation = "lighter";
    const draw1 = (x: number, z: number, c: string, s: number, twinkle = 1) => {
      if (z <= near) return;
      const sx = cx + (x / z) * f;
      const sy = hy + (hc / z) * f;
      if (sx < -50 || sx > W + 50 || sy > H + 50) return;
      const size = clamp((s * 95 * dpr) / Math.sqrt(z), 1.8 * dpr, 54 * dpr) * twinkle;
      ctx.drawImage(sprite(c), sx - size / 2, sy - size / 2, size, size);
    };
    const townShift = Math.max(0, dT);
    for (const l of town) draw1(l.x, l.z + townShift, l.c, l.s, 0.85 + 0.15 * Math.sin(t * 2 + l.x));
    for (const l of lights) draw1(l.x, l.z, l.c, l.s);
    ctx.globalCompositeOperation = "source-over";
  };

  draw(0, 16);
  whileVisible(section, draw, "20% 0px");
}
