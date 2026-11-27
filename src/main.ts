import "@fontsource-variable/big-shoulders-display";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/geist";
import "@fontsource-variable/nunito";

import "./styles/base.css";
import "./styles/sections.css";
import "./styles/kesef.css";
import "./styles/doom.css";
import "./styles/preflight.css";

import { initScroll, initZones, ScrollTrigger, scrollToTarget } from "./core";
import { initHud } from "./hud";
import { initHero } from "./hero";
import { boot } from "./boot";
import { initBrief, initCounters, initLog, initRepoStats, initCopy, initCursor, initPalette, initExtras } from "./ui";
import { initKesef } from "./kesef";
import { initDoom } from "./doom";
import { initPreflight } from "./preflight";
import { initLand } from "./land";

document.documentElement.classList.add("js");
// the flight starts on the ground: always load at the top (ScrollTrigger owns this setting)
ScrollTrigger.clearScrollMemory("manual");
window.scrollTo(0, 0);
const deepLink = location.hash ? document.querySelector<HTMLElement>(location.hash) : null;

initScroll();

let glDone: () => void = () => {};
const glReady = new Promise<void>((r) => (glDone = r));
const hero = initHero(() => glDone());

initZones();
initHud();
initBrief();
initCounters();
initKesef();
initDoom();
initPreflight();
initLog();
initLand();
initCopy();
initCursor();
initPalette();
initExtras();
initRepoStats();

boot(glReady).then(() => {
  hero.intro();
  ScrollTrigger.refresh();
  if (deepLink) setTimeout(() => scrollToTarget(deepLink), 400);
});

window.addEventListener("load", () => ScrollTrigger.refresh());
