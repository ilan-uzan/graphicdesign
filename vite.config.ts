import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/* The boot screen and the hero need these four faces before anything else;
   without a hint the browser only finds them after the CSS has been parsed.
   Their names are hashed at build time, so the tags are written from the bundle. */
const FIRST_PAINT_FONTS = [
  "big-shoulders-display-latin-wght-normal",
  "jetbrains-mono-latin-wght-normal",
  "instrument-serif-latin-400-normal",
  "geist-latin-wght-normal",
];

function preloadFonts(): Plugin {
  return {
    name: "preload-first-paint-fonts",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        if (!ctx.bundle) return;
        const files = Object.keys(ctx.bundle);
        return FIRST_PAINT_FONTS.map((name) => {
          const file = files.find((f) => f.endsWith(".woff2") && f.includes(`/${name}-`));
          if (!file) throw new Error(`preload-first-paint-fonts: no bundled file for ${name}`);
          return {
            tag: "link",
            attrs: {
              rel: "preload", href: `/${file}`, as: "font", type: "font/woff2", crossorigin: "",
              // the two faces that set the hero's layout (it waits for them) go first
              ...(/^(big-shoulders|instrument-serif)/.test(name) ? { fetchpriority: "high" } : {}),
            },
            injectTo: "head" as const,
          };
        });
      },
    },
  };
}

/* index.html carries one inline script (it raises the boot screen before the
   bundle loads). The CSP in netlify.toml allows it by hash, so an edit to the
   script without a new hash would ship a page whose boot never lifts: fail the
   build instead. */
function checkInlineScriptHashes(): Plugin {
  return {
    name: "check-inline-script-csp",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const csp = readFileSync(new URL("./netlify.toml", import.meta.url), "utf8");
        for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
          const hash = `'sha256-${createHash("sha256").update(body).digest("base64")}'`;
          if (!csp.includes(hash)) throw new Error(`netlify.toml CSP is missing ${hash} for the inline script in index.html`);
        }
      },
    },
  };
}

/* One page, one 12 kB (gzip) stylesheet: inlining it removes the only
   render-blocking request. CSP already allows inline styles. */
function inlineCss(): Plugin {
  return {
    name: "inline-css",
    apply: "build",
    enforce: "post",
    generateBundle(_opts, bundle) {
      const html = bundle["index.html"];
      if (!html || html.type !== "asset") return;
      let src = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (!name.endsWith(".css") || file.type !== "asset") continue;
        const tag = new RegExp(`<link rel="stylesheet"[^>]*href="/${name.replace(/[.]/g, "\\.")}"[^>]*>`);
        if (!tag.test(src)) continue;
        src = src.replace(tag, () => `<style>${String(file.source)}</style>`);
        delete bundle[name];
      }
      html.source = src;
    },
  };
}

export default defineConfig({
  plugins: [preloadFonts(), checkInlineScriptHashes(), inlineCss()],
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    sourcemap: true, // the repo is public anyway; lets Lighthouse and DevTools map the bundle
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5199 },
});
