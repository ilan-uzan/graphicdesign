import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };

export const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
export const isNarrow = () => window.innerWidth < 900;

/* Low-power mode for the WebGL scenes: no ambient motion, and a frame is drawn
   only when its inputs change. On when the browser can only draw WebGL in
   software (no GPU, or a blocklisted one: failIfMajorPerformanceCaveat), and
   switched on later by watchLowPower() if real frames turn out to be slow. */
export const perf = { low: softwareGL() };

function softwareGL() {
  try {
    const c = document.createElement("canvas");
    const opts = { failIfMajorPerformanceCaveat: true };
    const gl = (c.getContext("webgl2", opts) ?? c.getContext("webgl", opts)) as WebGLRenderingContext | null;
    if (!gl) return true;
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // give the probe context back now
    return false;
  } catch {
    return true;
  }
}

/** Once the page has settled, time 90 frames; a median slower than ~28 fps means low power. */
export function watchLowPower() {
  if (perf.low) return;
  const start = () => {
    const samples: number[] = [];
    const tick = (_t: number, dt: number) => {
      if (document.visibilityState !== "visible") return;
      samples.push(dt);
      if (samples.length < 90) return;
      gsap.ticker.remove(tick);
      samples.sort((a, b) => a - b);
      if (samples[45] > 36) perf.low = true;
    };
    gsap.ticker.add(tick);
  };
  const later = () => setTimeout(start, 1500);
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll(sel)) as T[];

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mapRange = (v: number, a: number, b: number, c = 0, d = 1) => c + (d - c) * clamp((v - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** Frame-rate independent damping toward a target. */
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Live numbers every module reads. */
export const state = {
  y: 0,
  vel: 0,
  /** 0..1 over the whole page */
  progress: 0,
  /** pointer, -1..1 from the viewport centre */
  mx: 0,
  my: 0,
  time: 0,
};

export let lenis: Lenis | null = null;

export function initScroll() {
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.095, smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.4 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis!.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    if (import.meta.env.DEV) (window as unknown as { __lenis: Lenis }).__lenis = lenis;
  } else {
    document.documentElement.classList.add("no-motion");
  }

  let lastY = window.scrollY;
  gsap.ticker.add((time, dt) => {
    state.time = time;
    const y = window.scrollY;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const raw = lenis ? lenis.velocity : (y - lastY) / Math.max(dt / 16.67, 0.5);
    state.vel = lerp(state.vel, raw, 0.2);
    state.y = y;
    state.progress = clamp(y / max);
    lastY = y;
  });

  window.addEventListener(
    "pointermove",
    (e) => {
      state.mx = (e.clientX / window.innerWidth) * 2 - 1;
      state.my = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );
  // a finger isn't a cursor: once it lifts, level the wings again instead of
  // staying banked toward wherever the last tap landed
  const recentre = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    state.mx = 0;
    state.my = 0;
  };
  window.addEventListener("pointerup", recentre, { passive: true });
  window.addEventListener("pointercancel", recentre, { passive: true });

  document.addEventListener("click", (e) => {
    const a = (e.target as Element).closest('a[href^="#"]') as HTMLAnchorElement | null;
    if (!a) return;
    const id = a.getAttribute("href")!;
    const target = id === "#top" ? document.body : document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    scrollToTarget(target as HTMLElement);
    history.replaceState(null, "", id === "#top" ? location.pathname : id);
  });
}

export function scrollToTarget(target: HTMLElement | number) {
  if (lenis) {
    lenis.scrollTo(target as HTMLElement, {
      duration: 1.9,
      easing: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    });
  } else if (typeof target === "number") {
    window.scrollTo({ top: target });
  } else {
    target.scrollIntoView();
  }
}

/* ------------------------------------------------------------------ zones
   Every element with data-theme / data-label / data-hdg is a zone; the deepest
   one under the middle of the viewport decides the chrome. Zones are top-level
   sections (or blocks inside them), never inside a pinned element, so their
   page offsets only move when the layout does: they are measured then, not
   every frame (a rect read per frame forced a layout after every style write). */
type Zone = { el: HTMLElement; depth: number; top: number; bottom: number };
let zones: Zone[] = [];

function measureZones() {
  const y = window.scrollY;
  for (const z of zones) {
    const r = z.el.getBoundingClientRect();
    z.top = r.top + y;
    z.bottom = r.bottom + y;
  }
}
const listeners: Array<(z: { theme: string; label: string; hdg: number; id: string }) => void> = [];
let current = { theme: "", label: "", hdg: 360, id: "" };

export function onZone(fn: (z: typeof current) => void) {
  listeners.push(fn);
}

export function initZones() {
  zones = $$<HTMLElement>("[data-theme], [data-label], [data-hdg]")
    .filter((el) => el !== document.documentElement)
    .map((el) => {
      let depth = 0;
      for (let p = el.parentElement; p; p = p.parentElement) depth++;
      return { el, depth, top: 0, bottom: 0 };
    });
  measureZones();
  ScrollTrigger.addEventListener("refresh", measureZones);
  // content that arrives late (the quote wall, lazy images) moves everything below it
  const main = document.querySelector("main");
  if (main) new ResizeObserver(() => measureZones()).observe(main);
  gsap.ticker.add(updateZones);
}

function pick(attr: string, mid: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestDepth = -1;
  for (const z of zones) {
    if (!z.el.hasAttribute(attr)) continue;
    if (z.top <= mid && z.bottom > mid && z.depth > bestDepth) {
      best = z.el;
      bestDepth = z.depth;
    }
  }
  return best;
}

let atTop: boolean | null = null;
function updateZones() {
  const mid = window.scrollY + window.innerHeight * 0.5;
  const themeEl = pick("data-theme", mid);
  const labelEl = pick("data-label", mid);
  const hdgEl = pick("data-hdg", mid);
  const sectionEl = (labelEl?.closest("[data-section]") as HTMLElement) ?? null;
  const next = {
    theme: themeEl?.dataset.theme ?? "night",
    label: labelEl?.dataset.label ?? "",
    hdg: Number(hdgEl?.dataset.hdg ?? 360),
    id: sectionEl?.dataset.section ?? "",
  };
  if (next.theme !== current.theme) document.documentElement.dataset.theme = next.theme;
  const top = window.scrollY < window.innerHeight * 0.6;
  if (top !== atTop) document.documentElement.classList.toggle("at-top", (atTop = top));
  if (next.theme !== current.theme || next.label !== current.label || next.hdg !== current.hdg || next.id !== current.id) {
    current = next;
    listeners.forEach((fn) => fn(current));
  }
}

/** Runs `fn` every frame only while `el` is near the viewport. */
export function whileVisible(el: Element, fn: (time: number, dt: number) => void, margin = "10% 0px") {
  let on = false;
  const tick = (time: number, dt: number) => fn(time, dt);
  const io = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting && !on) {
        on = true;
        gsap.ticker.add(tick);
      } else if (!e.isIntersecting && on) {
        on = false;
        gsap.ticker.remove(tick);
      }
    },
    { rootMargin: margin },
  );
  io.observe(el);
  return () => {
    io.disconnect();
    gsap.ticker.remove(tick);
  };
}

/** Resolves once `el` comes within `margin` of the viewport. */
export function whenNear(el: Element, margin = "100% 0px") {
  return new Promise<void>((resolve) => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          io.disconnect();
          resolve();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
  });
}

let toastTimer = 0;
export function toast(msg: string) {
  const t = $(".toast");
  t.textContent = msg;
  t.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove("is-on"), 1800);
}

export async function copy(text: string, label = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} ✓`);
  } catch {
    toast(text);
  }
}
