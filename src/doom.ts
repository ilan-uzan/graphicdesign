import { $, $$, clamp, gsap, mapRange, reduced, ScrollTrigger, isNarrow, whenNear } from "./core";

/* DoomPush, in miniature. The rules are the app's (PoseRepCounter,
   DifficultyScaler, AvatarState, HomeCards): a rep must last 0.6 s with
   0.4 s between reps, a push-up banks 30 s, and the stage thresholds are
   the real lifetime-rep numbers. Only evolution is sped up (×40). */

const MIN_HOLD = 600;
const MIN_GAP = 400;
const SECONDS_PER_PUSHUP = 30;
const DEMO_MULT = 40;

const STAGES = [
  { key: "hatchling", name: "Hatchling", at: 0, sub: "" },
  { key: "sprout", name: "Sprout", at: 20, sub: "Wings are budding. Keep showing up." },
  { key: "adept", name: "Adept", at: 100, sub: "Fit, focused and finally airborne." },
  { key: "ascended", name: "Ascended", at: 300, sub: "Powerful and glowing. Your consistency did this." },
  { key: "legendary", name: "Legendary", at: 800, sub: "Months of earned scroll, made visible. Only a streak takes it further." },
];
// DoomState: the hatchling is pocket-sized, the mythic fills the stage (0.68× → 1.42×)
const SCALE = [0.68, 0.8, 0.92, 1.04, 1.16, 1.3, 1.42];

const MOODS = {
  thriving: "Thriving. Keep it up.",
  neutral: "Doing okay. Earn some time.",
  struggling: "Fading. A few reps will help.",
  critical: "Barely hanging on. Move!",
} as const;
type Mood = keyof typeof MOODS;
const TOO_FAST = "Too fast — slow down, full range";

export function initDoom() {
  initIris();
  initFilm();
  initPlayground();
  initPano();
}

/* ------------------------------------------------------------------ iris */
function initIris() {
  const iris = $(".doom-iris");
  const cream = $(".doom-iris-cream", iris);
  const egg = $(".hatch-egg", iris);
  const cracked = $(".hatch-cracked", iris);
  const baby = $(".hatch-baby", iris);
  const flash = $(".hatch-flash", iris);
  const hatch = $(".doom-hatch", iris);
  const intro = $(".doom-intro", iris);
  iris.dataset.theme = "night";

  const apply = (p: number) => {
    const vmax = Math.max(window.innerWidth, window.innerHeight);
    const vmin = Math.min(window.innerWidth, window.innerHeight);
    // the porthole opens into the whole cream world
    const open = mapRange(p, 0.42, 0.74);
    const r = 0.13 * vmin + open * open * vmax * 0.9;
    cream.style.setProperty("--iris", `${r.toFixed(1)}px`);
    iris.dataset.theme = open > 0.55 ? "doom" : "night";

    // the egg wobbles harder and harder, cracks, flashes, hatches
    const wob = mapRange(p, 0.04, 0.3);
    const ang = Math.sin(p * 120) * 9 * wob * wob;
    const cracking = p > 0.26;
    const hatched = p > 0.36;
    egg.style.opacity = cracking ? "0" : "1";
    cracked.style.opacity = cracking && !hatched ? "1" : "0";
    egg.style.transform = cracked.style.transform = `rotate(${ang.toFixed(2)}deg)`;
    flash.style.opacity = String(clamp(1 - Math.abs(p - 0.37) / 0.05));
    const pop = mapRange(p, 0.36, 0.46);
    const rise = mapRange(p, 0.55, 0.86);
    baby.style.opacity = hatched ? "1" : "0";
    baby.style.transform = `scale(${(0.6 + 0.5 * Math.sin(pop * Math.PI * 0.75) + pop * 0.12).toFixed(3)})`;
    const lift = isNarrow() ? 0.25 : 0.27;
    hatch.style.transform = `translate(-50%, calc(-50% - ${(rise * lift * vmin).toFixed(1)}px)) scale(${(1 - rise * 0.22).toFixed(3)})`;
    const show = mapRange(p, 0.6, 0.9);
    intro.style.opacity = show.toFixed(3);
    intro.style.transform = `translate(-50%, calc(-50% + ${((1 - show) * 40).toFixed(1)}px))`;
  };

  if (reduced) {
    apply(1);
    return;
  }
  apply(0);
  ScrollTrigger.create({ trigger: iris, start: "top top", end: "bottom bottom", scrub: true, onUpdate: (s) => apply(s.progress) });
}

/* ------------------------------------------------------------------ playground */
function initPlayground() {
  const root = $("#doom-play");
  const stage = $(".dp-stage", root);
  const scene = $<HTMLImageElement>(".dp-scene", root);
  const wrap = $(".dp-creature-wrap", root);
  const creature = $<HTMLImageElement>(".dp-creature", root);
  const flashImg = $<HTMLImageElement>(".dp-flash", root);
  const btn = $<HTMLButtonElement>(".dp-rep", root);
  const ring = $<SVGCircleElement>(".dp-ring-fill", root);
  const feedback = $(".dp-feedback", root);
  const out = {
    reps: $('[data-dp="reps"]', root),
    bank: $('[data-dp="bank"]', root),
    mood: $('[data-dp="mood"]', root),
    bar: $('[data-dp="bar"]', root),
    window: $('[data-dp="window"]', root),
    evoTitle: $('[data-dp="evo-title"]', root),
    evoSub: $('[data-dp="evo-sub"]', root),
  };
  const spendBtns = $$<HTMLButtonElement>("[data-spend]", root);
  const ladder = $$("li", $(".dp-ladder", root));

  // the scene follows the visitor's own clock, like the app's Home scene
  const h = new Date().getHours();
  const part = h >= 5 && h < 8 ? "dawn" : h >= 8 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night";
  scene.src = `/doom/scene_${part}.webp`;

  // preload every look so evolutions never flash empty, but only once the
  // playground is close: 25 images on page load cost phones ~600 KB up front
  whenNear(root, "100% 0px").then(() =>
    STAGES.forEach((s) =>
      (["thriving", "neutral", "struggling", "critical", "flash"] as const).forEach((m) => {
        const img = new Image();
        img.decoding = "async";
        img.src = `/doom/${s.key}_${m}.webp`;
      }),
    ),
  );

  let reps = 0;
  let bank = 0; // seconds
  let stageIdx = 0;
  let mood: Mood = "critical";
  let holding = false;
  let holdStart = 0;
  let lastRepEnd = -Infinity;
  let windowLeft = 0; // seconds of unlocked app time
  let evolving = false;
  let raf = 0;

  const fmtBank = (s: number) => `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, "0")}s`;
  const say = (msg: string, bad = false) => {
    feedback.textContent = msg;
    feedback.classList.toggle("is-bad", bad);
  };

  const moodFor = (s: number): Mood => (s >= 240 ? "thriving" : s >= 90 ? "neutral" : s > 0 ? "struggling" : "critical");

  const render = () => {
    out.reps.textContent = String(reps);
    out.bank.textContent = fmtBank(bank);
    mood = moodFor(bank);
    stage.dataset.mood = mood;
    out.mood.textContent = MOODS[mood];
    out.bar.style.width = `${Math.max(4, Math.min(100, (bank / 300) * 100)).toFixed(1)}%`;
    if (!evolving) creature.src = `/doom/${STAGES[stageIdx].key}_${mood}.webp`;
    creature.alt = `Your creature, a ${STAGES[stageIdx].name}, ${mood === "critical" ? "barely hanging on" : mood}`;
    wrap.style.setProperty("--s", String(SCALE[stageIdx]));
    spendBtns.forEach((b) => (b.disabled = b.dataset.spend === "all" ? bank <= 0 : bank < Number(b.dataset.spend)));
    ladder.forEach((li, i) => {
      li.classList.toggle("is-reached", i <= stageIdx && i < STAGES.length);
      li.classList.toggle("is-current", i === stageIdx);
    });
  };

  let evolveTl: gsap.core.Timeline | null = null;
  const evolve = (to: number) => {
    evolveTl?.kill();
    evolving = true;
    stage.classList.add("is-evolving");
    out.evoTitle.textContent = `Evolved to ${STAGES[to].name}!`;
    out.evoSub.textContent = STAGES[to].sub;
    flashImg.src = `/doom/${STAGES[to].key}_flash.webp`;
    say(`Evolved to ${STAGES[to].name}!`);
    const tl = (evolveTl = gsap.timeline({
      onComplete() {
        evolving = false;
        stage.classList.remove("is-evolving");
        render();
      },
    }));
    tl.to(flashImg, { opacity: 1, duration: 0.25, ease: "power2.in" })
      .add(() => {
        creature.src = `/doom/${STAGES[to].key}_thriving.webp`;
        wrap.style.setProperty("--s", String(SCALE[to]));
      })
      .to(flashImg, { opacity: 0, duration: 0.8, ease: "power2.out" })
      .to({}, { duration: 1.6 });
  };

  const rep = () => {
    reps++;
    bank += SECONDS_PER_PUSHUP;
    wrap.classList.remove("is-rep");
    void wrap.offsetWidth;
    wrap.classList.add("is-rep");
    const lifetime = reps * DEMO_MULT;
    let next = stageIdx;
    while (next + 1 < STAGES.length && lifetime >= STAGES[next + 1].at) next++;
    if (next > stageIdx) {
      stageIdx = next;
      render();
      evolve(next);
    } else {
      say(`+30 s banked. That's ${reps} push-up${reps === 1 ? "" : "s"}.`);
      render();
    }
  };

  const ringTick = () => {
    if (!holding) return;
    const t = clamp((performance.now() - holdStart) / MIN_HOLD);
    ring.style.strokeDashoffset = String(119.4 * (1 - t));
    ring.style.stroke = t >= 1 ? "#1e7757" : "";
    raf = requestAnimationFrame(ringTick);
  };

  const press = () => {
    if (holding) return;
    const now = performance.now();
    if (now - lastRepEnd < MIN_GAP) {
      say(TOO_FAST, true);
      return;
    }
    holding = true;
    holdStart = now;
    btn.classList.add("is-down");
    wrap.classList.add("is-holding");
    say("Down… and hold.");
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(ringTick);
  };

  const release = () => {
    if (!holding) return;
    holding = false;
    btn.classList.remove("is-down");
    wrap.classList.remove("is-holding");
    cancelAnimationFrame(raf);
    ring.style.strokeDashoffset = "119.4";
    ring.style.stroke = "";
    const now = performance.now();
    if (now - holdStart >= MIN_HOLD) {
      lastRepEnd = now;
      rep();
    } else {
      lastRepEnd = now;
      say(TOO_FAST, true);
    }
  };

  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    press();
  });
  btn.addEventListener("pointerup", release);
  btn.addEventListener("pointercancel", release);
  btn.addEventListener("lostpointercapture", release);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      press();
    } else if (e.key === " " || e.key === "Enter") e.preventDefault();
  });
  btn.addEventListener("keyup", (e) => {
    if (e.key === " " || e.key === "Enter") release();
  });

  // Space works anywhere while the playground fills the screen
  let inView = false;
  new IntersectionObserver(([e]) => (inView = e.intersectionRatio > 0.55), { threshold: [0, 0.55, 1] }).observe(stage);
  window.addEventListener("keydown", (e) => {
    if (e.key !== " " || !inView || document.activeElement === btn) return;
    if ((e.target as Element).closest("input, textarea, button, a")) return;
    e.preventDefault();
    if (!e.repeat) press();
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === " " && document.activeElement !== btn) release();
  });

  // spending: a minute of unlock lasts one real second here
  let timer = 0;
  const tickWindow = () => {
    windowLeft = Math.max(0, windowLeft - 60 / 20);
    const m = Math.floor(windowLeft / 60);
    out.window.textContent = `${m}:${String(Math.floor(windowLeft % 60)).padStart(2, "0")}`;
    if (windowLeft <= 0) {
      clearInterval(timer);
      timer = 0;
      stage.classList.remove("is-open");
      stage.classList.add("is-shielded");
      say("Window closed. The shield is back.");
      setTimeout(() => stage.classList.remove("is-shielded"), 1900);
    }
  };
  spendBtns.forEach((b) =>
    b.addEventListener("click", () => {
      const amount = b.dataset.spend === "all" ? bank : Math.min(bank, Number(b.dataset.spend));
      if (amount <= 0) return;
      bank -= amount;
      windowLeft += amount;
      stage.classList.remove("is-shielded");
      stage.classList.add("is-open");
      say(`Apps unlocked for ${fmtBank(amount).replace(" 00s", "")}. Your creature feels it.`);
      render();
      if (!timer) timer = window.setInterval(tickWindow, 50);
    }),
  );

  render();
}

/* ------------------------------------------------------------------ header loop */
function initFilm() {
  const video = $<HTMLVideoElement>(".doom-film-video");
  if (reduced) return; // the poster stands in
  new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) {
        video.preload = "auto";
        video.play().catch(() => {});
      } else video.pause();
    },
    { threshold: 0.25 },
  ).observe(video);
  gsap.fromTo(
    video,
    { scale: 0.92, borderRadius: "64px" },
    { scale: 1, borderRadius: "40px", ease: "none", scrollTrigger: { trigger: video, start: "top bottom", end: "center 60%", scrub: true } },
  );
}

/* ------------------------------------------------------------------ store panorama */
function initPano() {
  const pin = $(".pano-pin");
  const track = $(".pano-track", pin);
  const thumb = $(".pano-progress b", pin);
  if (reduced) return;
  const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
  gsap.to(track, {
    x: () => -distance(),
    ease: "none",
    scrollTrigger: {
      trigger: pin,
      start: "top top",
      end: () => `+=${distance()}`,
      pin: true,
      scrub: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (st) => (thumb.style.left = `${(st.progress * 100).toFixed(2)}%`),
    },
  });
  // the strip is lazy: once it has a real width, measure again
  const img = $<HTMLImageElement>("img", track);
  const refresh = () => ScrollTrigger.refresh();
  if (img.complete) refresh();
  else img.addEventListener("load", refresh, { once: true });
}
