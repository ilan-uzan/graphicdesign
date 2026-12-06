import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/sections.css";
import "./styles/kesef.css";
import "./styles/doom.css";
import "./styles/preflight.css";

import { initScroll, initZones, ScrollTrigger, scrollToTarget, watchLowPower } from "./core";
import { initHud } from "./hud";
import { initHero } from "./hero";
import { boot } from "./boot";
import { initBrief, initCounters, initLog, initRepoStats, initCopy, initCursor, initPalette, initExtras } from "./ui";
import { initKesef } from "./kesef";
import { initDoom } from "./doom";
import { initPreflight } from "./preflight";
import { initLand } from "./land";

document.documentElement.classList.add("js", "app"); // "app": the bundle ran (doom.css failsafe keys on it)
// the flight starts on the ground: always load at the top (ScrollTrigger owns this setting)
ScrollTrigger.clearScrollMemory("manual");
window.scrollTo(0, 0);
// getElementById, not querySelector: a hash like "#123" or "#/x" is not a valid selector and would throw here, before anything boots
const deepLink = (() => {
  try {
    const id = decodeURIComponent(location.hash.slice(1));
    return id ? document.getElementById(id) : null;
  } catch {
    return null;
  }
})();

initScroll();

let glDone: () => void = () => {};
const glReady = new Promise<void>((r) => (glDone = r));
const hero = initHero(() => glDone());

// what the first screen needs, now
initZones();
initHud();
initBrief();
initCounters();
initCopy();
initPalette();

// everything below the fold, one section per task, so no single task blocks input for long
const yieldToMain = () =>
  new Promise<void>((r) => {
    const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (s?.yield) s.yield().then(r);
    else setTimeout(r, 0);
  });
const rest = (async () => {
  for (const init of [initKesef, initDoom, initPreflight, initLog, initLand, initCursor, initExtras, initRepoStats, watchLowPower]) {
    await yieldToMain();
    init();
  }
})();

Promise.all([boot(glReady), rest]).then(() => {
  hero.intro();
  ScrollTrigger.refresh();
  if (deepLink) setTimeout(() => scrollToTarget(deepLink), 400);
});

window.addEventListener("load", () => ScrollTrigger.refresh());
