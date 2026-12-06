import { $, $$, gsap, reduced, ScrollTrigger, state, whenNear, whileVisible } from "./core";

/* A sample run of /app-store-preflight. The check IDs and questions are real
   (parsed from the skill's references at build time); the app under test and
   its results are a demo, which the window title says. */

type Check = { id: string; q: string };
type Data = { total: number; stream: Check[]; quotes: Array<{ id: string; t: string }> };

const NA = 743;
const FAILS: Record<number, Check> = {
  38: { id: "5.1.1-02", q: "(i) Does the app itself include an easily accessible link to the privacy policy?" },
  91: { id: "SUBMIT-127", q: "For every API in the code that accesses sensitive user data, does Info.plist contain the corresponding purpose string key?" },
};
const WARN_AT = 64;
const WARN: Check = { id: "2.1-06", q: "If the app has a login, are demo account credentials provided in App Review Information?" };
const STREAM_LINES = 132;

let dataPromise: Promise<Data> | null = null;
const loadData = () =>
  (dataPromise ??= fetch("/data/preflight.json")
    .then((r) => {
      if (!r.ok) throw new Error(`preflight.json ${r.status}`);
      return r.json() as Promise<Data>;
    })
    .catch((err) => {
      dataPromise = null; // let the next visit to the section try again
      throw err;
    }));

export function initPreflight() {
  const section = $("#preflight");
  initCrt(section);
  whenNear(section, "150% 0px").then(async () => {
    let data: Data;
    try {
      data = await loadData();
    } catch {
      return; // the section keeps its static copy; nothing else on the page depends on it
    }
    $('[data-pf="total"]').textContent = data.total.toLocaleString("en-US");
    initQuotes(data);
    initTerminal(data);
    // the quote wall just added a few hundred pixels: every trigger below it
    // (the log reveals, the landing's glide slope) was measured without them
    ScrollTrigger.refresh();
  });
}

/* ------------------------------------------------------------------ CRT */
function initCrt(section: HTMLElement) {
  if (reduced) return;
  const crt = $(".pf-crt", section);
  const beam = $("i", crt);
  ScrollTrigger.create({
    trigger: section,
    start: "top 55%",
    once: true,
    onEnter() {
      gsap
        .timeline()
        .set(crt, { visibility: "visible" })
        .fromTo(beam, { scaleY: 0.004, scaleX: 0.2, opacity: 0 }, { scaleX: 1, opacity: 0.9, duration: 0.18, ease: "power2.out" })
        .to(beam, { scaleY: 1, opacity: 0.35, duration: 0.22, ease: "power3.in" })
        .to(beam, { opacity: 0, duration: 0.45, ease: "power2.out" })
        .set(crt, { visibility: "hidden" });
      gsap.from(".pf-title", { opacity: 0, filter: "blur(8px)", duration: 1.1, delay: 0.25, ease: "power2.out" });
    },
  });
}

/* ------------------------------------------------------------------ terminal */
function initTerminal(data: Data) {
  const term = $("[data-term]");
  const body = $("[data-term-body]", term);
  const nodes = $$("[data-pipeline] li");
  const stat = {
    pass: $('[data-pf="pass"]'),
    fail: $('[data-pf="fail"]'),
    na: $('[data-pf="na"]'),
    done: $('[data-pf="done"]'),
  };
  const counts = { pass: 0, fail: 0, na: 0, warn: 0 };
  const paint = () => {
    stat.pass.textContent = counts.pass.toLocaleString("en-US");
    stat.fail.textContent = String(counts.fail);
    stat.na.textContent = counts.na.toLocaleString("en-US");
    stat.done.textContent = (counts.pass + counts.fail + counts.na + counts.warn).toLocaleString("en-US");
  };

  let run = 0;
  const stopped = (id: number) => id !== run;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

  type Part = [string, string];
  const line = (...parts: Part[]) => {
    const p = document.createElement("p");
    for (const [cls, text] of parts) {
      const s = document.createElement("span");
      if (cls) s.className = cls;
      s.textContent = text;
      p.append(s);
    }
    body.append(p);
    while (body.children.length > 80) body.firstElementChild!.remove();
    return p;
  };
  const type = async (id: number, prefix: Part, text: string, cls = "hi") => {
    const p = line(prefix, [cls, ""]);
    const target = p.lastElementChild!;
    for (const ch of text) {
      if (stopped(id)) return;
      target.textContent += ch;
      await wait(26 + Math.random() * 40);
    }
  };
  const phase = (key: string) => {
    let seen = false;
    nodes.forEach((n) => {
      const on = n.dataset.node === key;
      n.classList.toggle("is-on", on);
      if (on) seen = true;
      n.classList.toggle("is-done", !seen && !on);
    });
  };
  const tween = (key: keyof typeof counts, to: number, duration: number) =>
    new Promise<void>((resolve) => {
      if (reduced) {
        counts[key] = to;
        paint();
        return resolve();
      }
      gsap.to(counts, { [key]: to, duration, ease: "power1.out", snap: { [key]: 1 }, onUpdate: paint, onComplete: () => resolve() });
    });

  const start = async () => {
    const id = ++run;
    body.textContent = "";
    gsap.killTweensOf(counts); // a replay mid-run must not let the old N/A count keep animating
    Object.assign(counts, { pass: 0, fail: 0, na: 0, warn: 0 });
    paint();
    nodes.forEach((n) => n.classList.remove("is-on", "is-done"));

    await type(id, ["prompt", "~/my-app $ "], "claude");
    await wait(420);
    if (stopped(id)) return;
    line(["dim", "✻ Welcome to Claude Code"]);
    await wait(380);
    await type(id, ["prompt", "> "], "/app-store-preflight");
    await wait(500);
    if (stopped(id)) return;
    line(["dim", "  mode: audit + fix · App Store Connect: Claude in Chrome · Simulator: static"]);
    line(["dim", "  guidelines current: Last Updated October 16, 2026 "], ["ok", "✓"]);
    await wait(600);

    phase("scan");
    line(["hi", "◆ scanner   "], ["", "Info.plist · purpose strings · entitlements · privacy manifests · SDKs · StoreKit"]);
    await wait(900);
    if (stopped(id)) return;

    phase("profile");
    line(["hi", "◆ profiler  "], ["", "login "], ["ok", "✓"], ["", "  subscriptions "], ["ok", "✓"], ["", "  camera "], ["ok", "✓"], ["", "  UGC "], ["dim", "–"], ["", "  kids "], ["dim", "–"], ["", "  location "], ["dim", "–"]);
    await tween("na", NA, 0.9);
    if (stopped(id)) return;
    line(["dim", `            ${(data.total - NA).toLocaleString("en-US")} checks apply · ${NA} marked N/A with a reason`]);
    await wait(500);
    if (stopped(id)) return;

    phase("audit");
    line(["hi", "◆ auditors  "], ["", `×${Math.ceil((data.total - NA) / 27)} batches · App Store Connect agent (read-only)`]);
    await wait(300);
    const perLine = (data.total - NA - 3) / STREAM_LINES;
    for (let i = 0; i < STREAM_LINES; i++) {
      if (stopped(id)) return;
      const fail = FAILS[i];
      if (fail) {
        line(["bad", "  ✗ "], ["id", `[${fail.id}] `], ["", fail.q]);
        counts.fail++;
        paint();
        await wait(380);
        continue;
      }
      if (i === WARN_AT) {
        line(["warn", "  ⚠ "], ["id", `[${WARN.id}] `], ["", WARN.q]);
        line(["dim", "      App Store Connect: App Review Information has no demo account"]);
        counts.warn++;
        paint();
        await wait(380);
        continue;
      }
      const c = data.stream[i % data.stream.length];
      line(["ok", "  ✓ "], ["id", `[${c.id}] `], ["dim", c.q]);
      counts.pass = Math.round(perLine * (i + 1));
      paint();
      await wait(i < 12 ? 110 : 30);
    }
    counts.pass = data.total - NA - 3;
    paint();
    await wait(500);
    if (stopped(id)) return;

    phase("skeptic");
    line(["hi", "◆ skeptic   "], ["id", "5.1.1-02 "], ["", "no privacy link in Settings, onboarding or the paywall. "], ["bad", "Failure stands."]);
    await wait(900);
    if (stopped(id)) return;
    line(["hi", "◆ skeptic   "], ["id", "SUBMIT-127 "], ["", "NSCameraUsageDescription is set through INFOPLIST_KEY in build settings. "], ["ok", "Overturned."]);
    counts.fail--;
    counts.pass++;
    paint();
    await wait(900);
    if (stopped(id)) return;

    phase("fix");
    line(["hi", "◆ fixer     "], ["id", "5.1.1-02 "], ["", "Settings › Privacy Policy link added on branch app-store-preflight/fixes"]);
    await wait(700);
    if (stopped(id)) return;
    line(["hi", "◆ build     "], ["", "xcodebuild "], ["ok", "✓"], ["", "   re-verify 5.1.1-02 "], ["ok", "✓"]);
    counts.fail--;
    counts.pass++;
    paint();
    await wait(700);
    if (stopped(id)) return;

    phase("report");
    const rep = line(["hi", "PREFLIGHT_REPORT.md\n"], ["warn", "⚠ READY AFTER YOU CONFIRM\n"], ["dim", "0 blocking · 1 fixed by preflight · 1 to confirm in App Store Connect (demo account)"]);
    rep.className = "report";
    const caret = line(["prompt", "> "]);
    const c = document.createElement("span");
    c.className = "caret";
    caret.append(c);
    nodes.forEach((n) => n.classList.add("is-done"));
  };

  const io = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting && run === 0) start();
    },
    { threshold: 0.45 },
  );
  io.observe(term);
  $("[data-term-replay]", term).addEventListener("click", () => start());
}

/* ------------------------------------------------------------------ quotes */
function initQuotes(data: Data) {
  const rows = $("[data-quotes]");
  const per = Math.ceil(data.quotes.length / 3);
  const tweens: gsap.core.Tween[] = [];
  for (let r = 0; r < 3; r++) {
    const row = document.createElement("div");
    row.className = "q-row";
    const slice = data.quotes.slice(r * per, (r + 1) * per);
    for (let copy = 0; copy < 2; copy++) {
      for (const q of slice) {
        const card = document.createElement("figure");
        card.className = "q";
        if (copy) card.setAttribute("aria-hidden", "true");
        const bq = document.createElement("blockquote");
        bq.textContent = `“${q.t}”`;
        const f = document.createElement("footer");
        const id = document.createElement("b");
        id.textContent = q.id;
        const ok = document.createElement("span");
        ok.textContent = "✓ verbatim";
        f.append(id, ok);
        card.append(bq, f);
        row.append(card);
      }
    }
    rows.append(row);
    if (!reduced) {
      const dir = r % 2 ? 1 : -1;
      const tw = gsap.fromTo(row, { xPercent: dir < 0 ? 0 : -50 }, { xPercent: dir < 0 ? -50 : 0, duration: 110 + r * 18, ease: "none", repeat: -1 });
      tweens.push(tw);
    }
  }
  if (reduced) return;
  // three endless tweens: run them only while the wall is on screen
  tweens.forEach((t) => t.pause());
  new IntersectionObserver(([e]) => tweens.forEach((t) => (e.isIntersecting ? t.resume() : t.pause())), {
    rootMargin: "10% 0px",
  }).observe(rows);
  whileVisible(rows, () => {
    const boost = 1 + Math.min(Math.abs(state.vel) * 0.18, 10);
    tweens.forEach((t) => t.timeScale(gsap.utils.interpolate(t.timeScale(), boost, 0.08)));
  });
}
