import { $, $$, damp, gsap, isNarrow, perf, reduced, ScrollTrigger, scrollToTarget, state, whenNear, whileVisible, lerp } from "./core";

/* Kesef's section is a Kesef Cinema timeline you scrub with the scroll
   wheel: four shots, a shot strip and a play bar, the same grammar as the app.
   The 3D phone shows real Kesef screens cropped from its App Store art. */

type Pose = { rx: number; ry: number; rz: number; x: number; y: number; z: number; camZ: number };
type Key = [number, Pose];

const TAU = Math.PI * 2;

// progress → pose. Shots: 0 turnabout, 1 every angle, 2 push in, 3 settle.
const KEYS_WIDE: Key[] = [
  [0.0, { rx: 0.3, ry: -2.5, rz: 0.08, x: 0.95, y: -0.9, z: 0, camZ: 10 }],
  [0.1, { rx: 0.08, ry: -0.42, rz: 0.02, x: 0.95, y: 0, z: 0, camZ: 7.6 }],
  [0.24, { rx: -0.02, ry: 0.32, rz: -0.03, x: 0.9, y: 0.02, z: 0, camZ: 7.3 }],
  [0.34, { rx: 0.12, ry: 1.5, rz: 0.04, x: 0.85, y: 0.05, z: 0, camZ: 7.6 }],
  [0.43, { rx: 0.22, ry: Math.PI + 0.5, rz: 0.08, x: 0.8, y: 0.04, z: 0, camZ: 7.4 }],
  [0.52, { rx: 0.05, ry: TAU - 0.35, rz: 0.0, x: 0.8, y: 0, z: 0, camZ: 7.2 }],
  [0.6, { rx: -0.5, ry: TAU + 0.28, rz: -0.06, x: 0.62, y: -0.22, z: 0.2, camZ: 5.6 }],
  [0.72, { rx: -0.58, ry: TAU + 0.12, rz: -0.04, x: 0.55, y: -0.28, z: 0.4, camZ: 5.2 }],
  [0.8, { rx: 0.04, ry: TAU - 0.3, rz: 0.05, x: 0.9, y: 0, z: 0, camZ: 7.0 }],
  [1.0, { rx: 0.02, ry: TAU - 0.12, rz: 0.02, x: 0.9, y: 0.06, z: 0, camZ: 7.2 }],
];

const SHOT_AT = [0, 0.27, 0.54, 0.77];
/** World height seen per unit of camera distance: 2·tan(fov/2), fov 30°. */
const VIEW_PER_UNIT = 2 * Math.tan(Math.PI / 12);
const SCREEN_FOR_SHOT = [0, 0, 1, 2];
const FILM_SECONDS = 19;

function poseAt(keys: Key[], p: number): Pose {
  if (p <= keys[0][0]) return { ...keys[0][1] };
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, pa] = keys[i];
    const [b, pb] = keys[i + 1];
    if (p <= b) {
      let t = (p - a) / (b - a);
      t = t * t * (3 - 2 * t);
      const out = {} as Pose;
      (Object.keys(pa) as (keyof Pose)[]).forEach((k) => (out[k] = lerp(pa[k], pb[k], t)));
      return out;
    }
  }
  return { ...keys[keys.length - 1][1] };
}

export function initKesef() {
  const section = $("#kesef");
  const pin = $(".kesef-pin", section);
  const canvas = $<HTMLCanvasElement>(".kesef-gl", section);
  const shots = $$(".kshot", section);
  const chips = $$(".ktl-shots span", section);
  const fill = $(".ktl-fill", section);
  const thumb = $(".ktl-thumb", section);
  const time = $(".ktl-time", section);

  let progress = 0;
  let shot = -1;

  const setShot = (i: number) => {
    if (i === shot) return;
    shot = i;
    shots.forEach((s, j) => s.classList.toggle("is-on", j === i));
    chips.forEach((c, j) => c.classList.toggle("is-on", j === i));
    scene?.setScreen(SCREEN_FOR_SHOT[i]);
  };

  const update = (p: number) => {
    progress = p;
    const s = SHOT_AT.reduce((acc, at, i) => (p >= at ? i : acc), 0);
    setShot(s);
    fill.style.width = `${(p * 100).toFixed(2)}%`;
    thumb.style.left = `${(p * 100).toFixed(2)}%`;
    time.textContent = `${(p * FILM_SECONDS).toFixed(1)}s`;
  };

  let pinST: ScrollTrigger | null = null;
  // the shot chips work like the app's: tap one to jump to it
  chips.forEach((c, i) => {
    c.style.cursor = "pointer";
    c.addEventListener("click", () => {
      if (pinST) scrollToTarget(Math.round(pinST.start + (pinST.end - pinST.start) * (SHOT_AT[i] + 0.06)));
      else update(SHOT_AT[i] + 0.01);
    });
  });
  $(".ktimeline", section).removeAttribute("aria-hidden");
  chips.forEach((c, i) => {
    c.setAttribute("role", "button");
    c.setAttribute("aria-label", `Go to shot ${i + 1}`);
    c.tabIndex = 0;
    c.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        c.click();
      }
    });
  });

  if (!reduced) {
    pinST = ScrollTrigger.create({
      trigger: pin,
      start: "top top",
      end: () => `+=${window.innerHeight * (isNarrow() ? 2.6 : 3.4)}`,
      pin: true,
      scrub: true,
      anticipatePin: 1,
      onUpdate: (self) => update(self.progress),
    });
    // letterbox closes as you arrive and opens as you leave
    gsap
      .timeline({ scrollTrigger: { trigger: section, start: "top 70%", end: "top top", scrub: true } })
      .to(".letterbox", { scaleY: 1, ease: "none" });
    gsap.fromTo(
      ".kesef-copy, .kesef-controls, .ktimeline",
      { opacity: 0 },
      { opacity: 1, ease: "none", scrollTrigger: { trigger: section, start: "top 40%", end: "top top", scrub: true } },
    );
  } else {
    update(0.12);
  }

  // filmstrip of the real App Store art slides sideways with the scroll
  const track = $(".filmstrip-track", section);
  if (!reduced) {
    gsap.fromTo(
      track,
      { x: () => window.innerWidth * 0.15 },
      {
        x: () => -(track.scrollWidth - window.innerWidth * 0.85),
        ease: "none",
        scrollTrigger: { trigger: ".filmstrip", start: "top bottom", end: "bottom top", scrub: true, invalidateOnRefresh: true },
      },
    );
  }

  // the looks panel
  $$<HTMLButtonElement>("[data-bg]", section).forEach((b) =>
    b.addEventListener("click", () => {
      $$("[data-bg]", section).forEach((x) => x.classList.toggle("is-on", x === b));
      scene?.setBackground(Number(b.dataset.bg));
    }),
  );
  $$<HTMLButtonElement>("[data-finish]", section).forEach((b) =>
    b.addEventListener("click", () => {
      $$("[data-finish]", section).forEach((x) => x.classList.toggle("is-on", x === b));
      scene?.setFinish(Number(b.dataset.finish));
    }),
  );

  // On phones the copy sits under the looks panel and over the timeline, so the
  // phone gets the gap between them. Measured when the layout changes.
  const controls = $(".kesef-controls", section);
  const copyBox = $(".kesef-copy", section);
  const gap = { top: 0, bottom: 1, h: 1 };
  const measureGap = () => {
    const pr = pin.getBoundingClientRect();
    gap.top = controls.getBoundingClientRect().bottom - pr.top;
    gap.bottom = copyBox.getBoundingClientRect().top - pr.top;
    gap.h = Math.max(pr.height, 1);
  };
  ScrollTrigger.addEventListener("refresh", measureGap);
  new ResizeObserver(measureGap).observe(pin);
  document.fonts?.ready.then(measureGap);
  measureGap();

  // the 3D scene loads only when you get close
  let scene: import("./kesef-scene").KesefScene | null = null;
  whenNear(section, "120% 0px").then(async () => {
    try {
      const { createKesefScene } = await import("./kesef-scene");
      scene = createKesefScene(canvas, ["/kesef/screen-1.webp", "/kesef/screen-2.webp", "/kesef/screen-3.webp"]);
    } catch {
      return;
    }
    scene.setScreen(SCREEN_FOR_SHOT[Math.max(shot, 0)]);
    const pose: Pose = poseAt(KEYS_WIDE, 0);
    let smoothP = progress;
    let mx = 0;
    let my = 0;
    let lastKey = "";
    whileVisible(pin, (t, dtMs) => {
      const ambient = !reduced && !perf.low;
      const dt = Math.min(dtMs / 1000, 0.05);
      smoothP = damp(smoothP, progress, 7, dt);
      const target = poseAt(KEYS_WIDE, smoothP);
      if (isNarrow()) {
        // fit the 3-unit phone (plus room to tilt) into the gap, centred on it;
        // the shot's own push-in and drift survive at a reduced strength
        const room = Math.max(170, gap.bottom - gap.top - 12);
        const visible = ((3 * gap.h) / room) * 1.12; // world height in view at the phone
        const centre = (gap.top + gap.bottom) / 2;
        target.x = 0;
        target.y = ((gap.h / 2 - centre) / gap.h) * visible + target.y * 0.35;
        target.camZ = (visible / VIEW_PER_UNIT) * (1 + (target.camZ / 7.2 - 1) * 0.6);
      } else {
        // keep the phone clear of the timeline bar on short, wide screens
        const vh = window.innerHeight;
        const fit = Math.max(1, 860 / Math.max(vh, 1)) ** 0.8;
        target.camZ *= fit;
        target.y += 0.12;
      }
      mx = damp(mx, ambient ? state.mx : 0, 3, dt);
      my = damp(my, ambient ? state.my : 0, 3, dt);
      const out: Pose = {
        rx: target.rx + my * 0.1,
        ry: target.ry + mx * 0.22,
        rz: target.rz + (ambient ? Math.sin(t * 0.8) * 0.015 : 0),
        x: target.x,
        y: target.y + (ambient ? Math.sin(t * 1.1) * 0.04 : 0),
        z: target.z,
        camZ: target.camZ,
      };
      Object.assign(pose, out);
      // low power: nothing moves on its own, so draw only when the pose or a transition changed
      const key = `${out.rx.toFixed(4)} ${out.ry.toFixed(4)} ${out.y.toFixed(4)} ${out.camZ.toFixed(4)} ${out.rz.toFixed(4)} ${out.x.toFixed(4)} ${window.innerWidth}x${window.innerHeight}`;
      if (!ambient && key === lastKey && scene!.idle()) return;
      lastKey = key;
      scene!.render(dt, ambient ? t : 0, pose); // reduced motion / low power: background holds still
    });
  });
}

