# ilanuzan.dev

Ilan Uzan's portfolio. The page is one flight: you take off in the hero, cruise
through three sorties (Kesef, DoomPush, App Store Preflight) and land on the
contact section. The HUD reads it out the whole way: altitude follows the
flight profile, airspeed follows scroll speed, and the heading turns toward
each section.

Vite + TypeScript, Three.js, GSAP (ScrollTrigger) and Lenis. No framework,
no template.

```
npm install
npm run dev        # http://localhost:5199
npm run build      # type-checks, then builds to dist/
npm run preview    # serves dist/ on http://localhost:4173
```

## Deploy

`netlify.toml` holds the build settings and security headers (CSP allows
`api.github.com` for the live star count). The one inline script in
`index.html` (it raises the boot screen before the bundle loads) is allowed by
its SHA-256 hash; `npm run build` fails if the script and the hash disagree, so
after editing it, put the hash from the error message into the CSP. Either connect this folder's repo to
the existing ilanuzan.dev site in Netlify, or run `npm run build` and drop
`dist/` on the site's Deploys page.

## Where things are

| | |
|---|---|
| `index.html` | All copy and markup. The contact address lives once, in `.land-mail-link`; scripts read it from there |
| `src/styles/fonts.css` | Latin and latin-ext faces only; `vite.config.ts` preloads the four the boot screen and hero need |
| `src/core.ts` | Lenis + ScrollTrigger, shared state, and the zones that pick the theme, HUD label and heading per section |
| `src/hud.ts` | Heading, airspeed and altitude tapes, sortie label, UTC clock |
| `src/hero.ts` | Contour-line terrain, runway and starfield shader; the attitude HUD that banks with the pointer |
| `src/kesef.ts`, `src/kesef-scene.ts` | Procedural 3D iPhone with real Kesef screens, the four background looks, the scroll "Cinema timeline" |
| `src/doom.ts` | Hatching iris, the playable rep demo, the screens fan |
| `src/preflight.ts` | CRT power-on, the sample terminal run, the verbatim-quote wall |
| `src/land.ts` | Night approach on canvas with a PAPI that reads scroll speed as glide slope |
| `src/ui.ts` | Briefing word reveal, counters, ⌘K palette, cursor, copy buttons, easter egg |
| `tools/build_assets.py` | Rebuilds everything in `public/` from the real sources |

## Facts policy

Every number and claim on the page comes from a real source: the App Store
lookup API for versions and dates, the DoomPush source for its rules
(0.6 s rep, 0.4 s gap, 30 s per push-up, stage thresholds, mood and evolution
copy), and the Preflight repo for its checks (parsed by `build_assets.py`,
1,774 of them). The Preflight terminal is labelled a sample run; its check IDs
and questions are real. When an app ships a new version, update `index.html`
(and `boot` list in it) to match.

`python3 tools/build_assets.py <raw-dir>` expects the Kesef App Store images in
`<raw-dir>/kesef/` and reads DoomPush art from `~/Apple Developer/doompush-204`
and Preflight checks from `~/Apple Developer/app-store-preflight`.

Easter eggs: type `doom` anywhere; open the console; ⌘K or `/` for the palette.
