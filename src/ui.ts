import { $, $$, copy, finePointer, gsap, reduced, scrollToTarget, ScrollTrigger, state, toast, lerp, lenis } from "./core";

/** The contact address lives once, in the page's contact link. */
const contactAddress = () => ($<HTMLAnchorElement>(".land-mail-link")?.textContent ?? "").trim();

/* ------------------------------------------------------------------ briefing */
export function initBrief() {
  const p = $("[data-words]");
  const words = (p.textContent ?? "").trim().split(/\s+/);
  p.textContent = "";
  const spans = words.map((w, i) => {
    const s = document.createElement("span");
    s.className = "w";
    s.textContent = w;
    p.append(s);
    if (i < words.length - 1) p.append(" ");
    return s;
  });
  if (reduced) return;
  const shown = spans.map(() => "");
  ScrollTrigger.create({
    trigger: p,
    start: "top 82%",
    end: "bottom 42%",
    scrub: true,
    onUpdate(self) {
      const n = spans.length;
      const head = self.progress * (n + 6);
      for (let i = 0; i < n; i++) {
        // most words sit at 0.52 or 1 at any moment: only touch the ones changing
        const o = Math.min(1, Math.max(0.52, (head - i) / 6)).toFixed(2);
        if (o !== shown[i]) spans[i].style.opacity = shown[i] = o;
      }
    },
  });
}

/* ------------------------------------------------------------------ counters */
export function initCounters() {
  $$("[data-count]").forEach((el) => {
    const pad = Number(el.dataset.pad ?? 0);
    const fmt = (v: number) => {
      const s = Math.round(v).toLocaleString("en-US");
      return pad ? s.padStart(pad, "0") : s;
    };
    // the HTML ships the real figure for crawlers and link previews; the count-up starts from zero
    if (!reduced) el.textContent = fmt(0);
    const run = () => {
      // the target is read on every frame: the live star count can land mid-count
      const to = () => Number(el.dataset.count);
      if (reduced) {
        el.textContent = fmt(to());
        return;
      }
      const o = { t: 0 };
      gsap.to(o, { t: 1, duration: 1.8, ease: "expo.out", onUpdate: () => (el.textContent = fmt(o.t * to())) });
    };
    ScrollTrigger.create({ trigger: el, start: "top 88%", once: true, onEnter: run });
  });
}

/* ------------------------------------------------------------------ log */
export function initLog() {
  if (reduced) return;
  $$(".lb-row:not(.lb-head)").forEach((row) => {
    gsap.from(row.children, {
      opacity: 0,
      y: 16,
      duration: 0.9,
      stagger: 0.06,
      ease: "power3.out",
      scrollTrigger: { trigger: row, start: "top 90%" },
    });
  });
  gsap.from(".log-title", {
    yPercent: 30,
    opacity: 0,
    duration: 1.2,
    ease: "power4.out",
    scrollTrigger: { trigger: ".log-title", start: "top 85%" },
  });
}

/* ------------------------------------------------------------------ live repo numbers */
export async function initRepoStats() {
  const KEY = "iu-repo";
  let data: { stars: number; forks: number } | null = null;
  try {
    const cached = sessionStorage.getItem(KEY);
    if (cached) data = JSON.parse(cached);
  } catch {}
  if (!data) {
    try {
      const r = await fetch("https://api.github.com/repos/ilan-uzan/app-store-preflight", {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (r.ok) {
        const j = await r.json();
        data = { stars: j.stargazers_count, forks: j.forks_count };
        sessionStorage.setItem(KEY, JSON.stringify(data));
      }
    } catch {}
  }
  if (!data) return;
  $$("[data-stars]").forEach((el) => {
    el.dataset.count = String(data!.stars);
    if (el.textContent !== "0") el.textContent = data!.stars.toLocaleString("en-US");
  });
  $$("[data-forks]").forEach((el) => (el.textContent = data!.forks.toLocaleString("en-US")));
}

/* ------------------------------------------------------------------ copy buttons */
const copyTimers = new WeakMap<HTMLElement, number>();
export function initCopy() {
  document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("[data-copy]") as HTMLElement | null;
    if (!b) return;
    const text = b.dataset.copy === "contact" ? contactAddress() : b.dataset.copy!;
    copy(text, b.dataset.copy === "contact" ? "Email copied" : "Copied");
    // remember the real label once: a second tap inside 1.4 s used to save
    // "Copied" as the label and leave the button stuck on it
    const label = (b.dataset.label ??= b.textContent ?? "");
    b.textContent = "Copied";
    clearTimeout(copyTimers.get(b));
    copyTimers.set(b, window.setTimeout(() => (b.textContent = label), 1400));
  });
}

/* ------------------------------------------------------------------ cursor */
export function initCursor() {
  if (!finePointer || reduced) return;
  const html = document.documentElement;
  const c = $(".cursor");
  let x = -100;
  let y = -100;
  let tx = -100;
  let ty = -100;
  window.addEventListener(
    "pointermove",
    (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!html.classList.contains("has-cursor")) {
        html.classList.add("has-cursor");
        x = tx;
        y = ty;
      }
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => html.classList.remove("has-cursor"));
  document.addEventListener("pointerover", (e) => {
    const hot = (e.target as Element).closest("a, button, [data-cursor], input, .fan figure");
    html.classList.toggle("cursor-hover", !!hot);
  });
  window.addEventListener("pointerdown", () => html.classList.add("cursor-down"));
  window.addEventListener("pointerup", () => html.classList.remove("cursor-down"));
  gsap.ticker.add(() => {
    x = lerp(x, tx, 0.32);
    y = lerp(y, ty, 0.32);
    const tilt = Math.max(-25, Math.min(25, state.vel * 0.6));
    c.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg)`;
  });
}

/* ------------------------------------------------------------------ command palette */
type Cmd = { icon: string; label: string; hint: string; run: () => void };

export function initPalette() {
  const root = $("#palette");
  const box = $(".palette-box", root);
  box.tabIndex = -1;
  const input = $<HTMLInputElement>(".palette-input", root);
  const list = $(".palette-list", root);
  const go = (sel: string) => () => {
    const el = sel === "#top" ? 0 : document.querySelector<HTMLElement>(sel);
    if (el !== null) scrollToTarget(el as HTMLElement | number);
  };
  const open = (url: string) => () => window.open(url, "_blank", "noopener");
  const cmds: Cmd[] = [
    { icon: "↑", label: "Back to the top", hint: "Go", run: go("#top") },
    { icon: "00", label: "Briefing", hint: "Go", run: go("#brief") },
    { icon: "01", label: "Kesef: mockups & Cinema", hint: "Go", run: go("#kesef") },
    { icon: "02", label: "DoomPush: earn a rep", hint: "Go", run: go("#doom-play") },
    { icon: "03", label: "App Store Preflight", hint: "Go", run: go("#preflight") },
    { icon: "04", label: "Flight log", hint: "Go", run: go("#log") },
    { icon: "05", label: "Contact", hint: "Go", run: go("#contact") },
    { icon: "@", label: "Copy email address", hint: "Copy", run: () => copy(contactAddress(), "Email copied") },
    { icon: "↗", label: "GitHub", hint: "Open", run: open("https://github.com/ilan-uzan") },
    { icon: "↗", label: "LinkedIn", hint: "Open", run: open("https://www.linkedin.com/in/ilan-uzan-646825204") },
    { icon: "↗", label: "Preflight on GitHub", hint: "Open", run: open("https://github.com/ilan-uzan/app-store-preflight") },
    { icon: "↗", label: "Kesef on the App Store", hint: "Open", run: open("https://apps.apple.com/app/id6763616119") },
    { icon: "↗", label: "DoomPush on the App Store", hint: "Open", run: open("https://apps.apple.com/app/id6809687436") },
  ];
  let shown = cmds;
  let sel = 0;
  let lastFocus: Element | null = null;

  const render = () => {
    list.innerHTML = "";
    shown.forEach((c, i) => {
      const li = document.createElement("li");
      li.id = `palette-opt-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === sel));
      li.innerHTML = `<span class="pi"></span><span class="pl"></span><span class="pk"></span>`;
      li.querySelector(".pi")!.textContent = c.icon;
      li.querySelector(".pl")!.textContent = c.label;
      li.querySelector(".pk")!.textContent = c.hint;
      li.addEventListener("pointermove", () => {
        if (sel !== i) {
          sel = i;
          render();
        }
      });
      li.addEventListener("click", () => run(i));
      list.append(li);
    });
    // the focus stays in the field; this tells a screen reader which option the arrows reached
    if (shown[sel]) input.setAttribute("aria-activedescendant", `palette-opt-${sel}`);
    else input.removeAttribute("aria-activedescendant");
  };
  const show = () => {
    lastFocus = document.activeElement;
    root.hidden = false;
    lenis?.stop();
    input.value = "";
    shown = cmds;
    sel = 0;
    render();
    // on a phone, focusing the field would throw the keyboard over the list
    if (finePointer) input.focus();
    else box.focus({ preventScroll: true });
  };
  const hide = () => {
    root.hidden = true;
    lenis?.start();
    (lastFocus as HTMLElement | null)?.focus?.();
  };
  const run = (i: number) => {
    const c = shown[i];
    if (!c) return;
    hide();
    setTimeout(c.run, 60);
  };
  input.addEventListener("input", () => {
    const q = input.value.toLowerCase().trim();
    shown = q ? cmds.filter((c) => c.label.toLowerCase().includes(q)) : cmds;
    sel = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      sel = (sel + 1) % Math.max(shown.length, 1);
      render();
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      sel = (sel - 1 + shown.length) % Math.max(shown.length, 1);
      render();
      e.preventDefault();
    } else if (e.key === "Enter") {
      run(sel);
    } else if (e.key === "Escape") {
      hide();
    } else if (e.key === "Tab") {
      e.preventDefault();
    }
  });
  root.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-close-palette]")) hide();
  });
  $$("[data-open-palette]").forEach((b) => b.addEventListener("click", show));
  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      root.hidden ? show() : hide();
    } else if (e.key === "Escape" && !root.hidden) {
      hide();
    } else if (e.key === "/" && root.hidden && !(e.target as Element).closest("input, textarea")) {
      e.preventDefault();
      show();
    }
  });
}

/* ------------------------------------------------------------------ small delights */
export function initExtras() {
  const title = document.title;
  document.addEventListener("visibilitychange", () => {
    document.title = document.hidden ? "Your creature misses you · Ilan Uzan" : title;
  });
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  if (!isMac) $$(".cmdk-btn kbd:first-child").forEach((k) => (k.textContent = "Ctrl"));

  console.log(
    "%c✓ PREFLIGHT COMPLETE%c\n\nYou opened the console, so you're my kind of person.\nThis site is hand-written: Vite, TypeScript, Three.js, GSAP and Lenis, no template.\nType “doom” anywhere on the page. Then say hi from the contact section.",
    "font: 700 14px monospace; color: #031208; background: #8dffb6; padding: 4px 8px; border-radius: 4px;",
    "font: 12px monospace; color: inherit;",
  );

  // typing "doom" anywhere sends the creature for a run along the bottom
  let buf = "";
  window.addEventListener("keydown", (e) => {
    if ((e.target as Element).closest("input, textarea")) return;
    buf = (buf + e.key.toLowerCase()).slice(-4);
    if (buf === "doom") runner();
  });
}

function runner() {
  const img = document.createElement("img");
  img.src = "/doom/hatchling_thriving.webp";
  img.alt = "";
  Object.assign(img.style, {
    position: "fixed",
    bottom: "56px",
    left: "0",
    width: "96px",
    zIndex: "140",
    pointerEvents: "none",
  });
  document.body.append(img);
  gsap
    .timeline({ onComplete: () => img.remove() })
    .fromTo(img, { x: -120 }, { x: window.innerWidth + 40, duration: 3.6, ease: "none" })
    .to(img, { y: -26, duration: 0.18, yoyo: true, repeat: 19, ease: "sine.out" }, 0);
  toast("It's out for a run");
}
