import { $, $$, gsap, lenis, perf, reduced } from "./core";

/* A thirty-second preflight squeezed into two: each line ticks when the thing
   it names is actually ready (fonts loaded, WebGL up). Once per session. */

export async function boot(glReady: Promise<void>) {
  const html = document.documentElement;
  const el = $("#boot");
  const KEY = "iu-booted";
  let seen = false;
  try {
    seen = sessionStorage.getItem(KEY) === "1";
  } catch {}
  // The checklist is the loading screen (index.html raises it before this
  // bundle arrives). If the bundle itself took this long, the visitor has
  // waited enough: open the canopy now instead of running the checklist.
  const slow = performance.now() > 6000;
  if (reduced || perf.low || seen || slow) {
    html.classList.add("booted");
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {}
    return;
  }

  lenis?.stop();
  let skip = false;
  const onSkip = () => (skip = true);
  window.addEventListener("keydown", onSkip, { once: true });
  window.addEventListener("pointerdown", onSkip, { once: true });

  const rows = $$("li", el);
  const tick = (step: string) => rows.find((r) => r.dataset.step === step)?.classList.add("is-on");
  const wait = (ms: number) => new Promise((r) => setTimeout(r, skip ? 0 : ms));
  const cap = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

  await wait(180);
  tick("canopy");
  await cap(document.fonts.ready, 1400);
  await wait(140);
  tick("fonts");
  await cap(glReady, 1200);
  await wait(120);
  tick("gl");
  await wait(140);
  tick("kesef");
  await wait(120);
  tick("doom");
  const count = $(".boot-count", el);
  await new Promise<void>((resolve) => {
    const o = { v: 0 };
    gsap.to(o, {
      v: 1774,
      duration: skip ? 0 : 0.55,
      ease: "power2.in",
      onUpdate: () => (count.textContent = `${String(Math.round(o.v)).padStart(4, "0")} / 1774`),
      onComplete: () => resolve(),
    });
  });
  tick("checks");
  await wait(120);
  gsap.to(".boot-clear", { opacity: 1, duration: 0.15, repeat: 3, yoyo: true, ease: "steps(1)" });
  await wait(520);

  try {
    sessionStorage.setItem(KEY, "1");
  } catch {}

  await new Promise<void>((resolve) => {
    gsap
      .timeline({ onComplete: resolve })
      .to(".boot-inner", { opacity: 0, duration: 0.25 })
      .to(".boot-top", { yPercent: -100, duration: 0.95, ease: "power4.inOut" }, 0.1)
      .to(".boot-bottom", { yPercent: 100, duration: 0.95, ease: "power4.inOut" }, 0.1);
  });
  html.classList.add("booted");
  lenis?.start();
}
