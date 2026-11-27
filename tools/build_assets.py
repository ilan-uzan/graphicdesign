"""Builds every image and data file under public/ from the real sources.

Nothing here is invented: Kesef screens are cropped from its live App Store
screenshots, DoomPush art comes from the app's own asset catalog, and the
Preflight checks are parsed from the skill's reference files.

Run: python3 tools/build_assets.py
"""
import glob
import json
import os
import random
import re
import subprocess
import sys

from PIL import Image, ImageDraw

HOME = os.path.expanduser("~")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "tools", "raw")

DOOM_CAT = os.path.join(HOME, "Apple Developer/doompush-204/doompush/Assets.xcassets/Doom")
PREFLIGHT = os.path.join(HOME, "Apple Developer/app-store-preflight/skills/app-store-preflight/references")
# The newest DoomPush art (2026-11-27): the connected store panorama and the v3 header loop.
DOOM_PANO = os.path.join(HOME, "Apple Developer/doompush/assets/marketing/store_screens/out/2026-11-27/en-US/iphone")
DOOM_HEADER = os.path.join(HOME, "Apple Developer/doompush/assets/doom/store_creative")


def out(*parts):
    p = os.path.join(PUB, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def webp(im, path, q=84):
    im.save(path, "WEBP", quality=q, method=6)
    print("  wrote", os.path.relpath(path, ROOT), os.path.getsize(path) // 1024, "KB")


def fit(im, w):
    if im.width <= w:
        return im
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


# ---------------------------------------------------------------- Kesef
def kesef():
    print("kesef")
    src = os.path.join(RAW, "kesef")
    posters = [
        "kesef-iphone-00-3d-terracotta",
        "kesef-iphone-01-duo-hinge",
        "kesef-iphone-02-cinema",
        "kesef-iphone-03-templates",
    ]
    for i, name in enumerate(posters):
        im = Image.open(os.path.join(src, name + ".png")).convert("RGB")
        # The poster's phone screen, inside the orange frame's inner line
        # (measured: frame 202-1003 x 619-2290, inner line at 213/992 and 630/2280).
        # Poster 0 repeats poster 1's screen, so only posters 1-3 give screens.
        if i > 0:
            screen = im.crop((222, 640, 984, 2271))
            # The crop's corners still hold the frame's curve: black them out
            # so they melt into the 3D phone's glass.
            mask = Image.new("L", screen.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle(
                (2, 2, screen.width - 3, screen.height - 3), radius=128, fill=255
            )
            black = Image.new("RGB", screen.size, (0, 0, 0))
            screen = Image.composite(screen, black, mask)
            webp(screen, out("kesef", f"screen-{i}.webp"), 86)
        webp(fit(im, 600), out("kesef", f"poster-{i}.webp"), 82)
    for i, name in enumerate(["Group_19", "Group_20", "Group_21", "Group_22"]):
        im = Image.open(os.path.join(src, name + ".png")).convert("RGB")
        webp(fit(im, 900), out("kesef", f"ipad-{i}.webp"), 80)
    for name in ("kesef-icon", "doompush-icon"):
        im = Image.open(os.path.join(src, name + ".png")).convert("RGB")
        webp(fit(im, 256), out("icons", name + ".webp"), 88)
        webp(fit(im, 512), out("icons", name + "@2x.webp"), 88)


# ---------------------------------------------------------------- DoomPush
def doom_png(name):
    files = sorted(glob.glob(os.path.join(DOOM_CAT, f"doom_{name}.imageset", "*.*")))
    files = [f for f in files if not f.endswith(".json")]
    return files[-1]


def doompush():
    print("doompush")
    stages = ["hatchling", "sprout", "adept", "ascended", "legendary", "titan", "mythic"]
    moods = ["thriving", "neutral", "struggling", "critical"]
    for s in stages:
        # the demo only reaches Legendary; Titan and Mythic appear as silhouettes
        looks = ["flash"] if s in ("titan", "mythic") else moods + ["flash"]
        for m in looks:
            im = Image.open(doom_png(f"{s}_{m}")).convert("RGBA")
            webp(fit(im, 480), out("doom", f"{s}_{m}.webp"), 84)
    for name in ("egg", "egg_cracked", "flame"):
        im = Image.open(doom_png(name)).convert("RGBA")
        webp(fit(im, 360), out("doom", f"{name}.webp"), 86)
    im = Image.open(doom_png("logo_word")).convert("RGBA")
    webp(fit(im, 640), out("doom", "logo_word.webp"), 90)
    for t in ("dawn", "day", "dusk", "night"):
        im = Image.open(doom_png(f"scene_wide_{t}")).convert("RGB")
        webp(fit(im, 1400), out("doom", f"scene_{t}.webp"), 78)
    for name in ("shield", "lock", "unlock", "camera", "heart", "hourglass", "crown"):
        im = Image.open(doom_png(f"ic_{name}")).convert("RGBA")
        webp(fit(im, 120), out("doom", f"ic_{name}.webp"), 88)


def doompush_latest():
    """The 2026-11-27 store set joins edge to edge, so it ships as one strip
    (no seams), plus the v3 App Store header loop as a silent web video."""
    print("doompush latest")
    frames = [Image.open(os.path.join(DOOM_PANO, f"en-US-iphone-0{i}.jpg")).convert("RGB") for i in range(1, 9)]
    w, h = frames[0].size
    strip = Image.new("RGB", (w * len(frames), h))
    for i, f in enumerate(frames):
        strip.paste(f, (i * w, 0))
    for height, name in ((1240, "pano"), (760, "pano-sm")):
        im = strip.resize((round(strip.width * height / strip.height), height), Image.LANCZOS)
        webp(im, out("doom", f"{name}.webp"), 80)
    key = Image.open(os.path.join(DOOM_HEADER, "header_v3_keyframe.png")).convert("RGB")
    webp(fit(key, 1600), out("doom", "header-poster.webp"), 80)
    src = os.path.join(DOOM_HEADER, "doompush_header_loop_v3_single_3840x1646.mp4")
    dst = out("doom", "header-loop.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-an", "-vf", "scale=1600:-2:flags=lanczos",
         "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", dst],
        check=True,
    )
    print("  wrote", os.path.relpath(dst, ROOT), os.path.getsize(dst) // 1024, "KB")


# ---------------------------------------------------------------- Preflight
CHECK_RE = re.compile(r"^- \*\*\[([A-Za-z0-9.()\-]+)\]\*\* (.+)$")
QUOTE_RE = re.compile(r'^\s+- quote: "(.+)"\s*$')
SECTION_RE = re.compile(r"^## (.+)$")


def preflight():
    print("preflight")
    files = sorted(glob.glob(os.path.join(PREFLIGHT, "guidelines", "*.md"))) + sorted(
        glob.glob(os.path.join(PREFLIGHT, "asc", "*.md"))
    )
    checks = []
    for f in files:
        section = ""
        cur = None
        for line in open(f, encoding="utf-8"):
            m = SECTION_RE.match(line)
            if m:
                section = m.group(1).strip()
                continue
            m = CHECK_RE.match(line.rstrip("\n"))
            if m:
                cur = {"id": m.group(1), "q": m.group(2).strip(), "s": section, "quote": ""}
                checks.append(cur)
                continue
            m = QUOTE_RE.match(line.rstrip("\n"))
            if m and cur is not None and not cur["quote"]:
                cur["quote"] = m.group(1)
    print("  parsed", len(checks), "checks")
    random.seed(1774)
    # A stream for the terminal: short questions read best.
    pool = [c for c in checks if 30 <= len(c["q"]) <= 120]
    stream = random.sample(pool, 220)
    # A wall of Apple's own words: medium quotes, no list fragments.
    qpool = [c for c in checks if 70 <= len(c["quote"]) <= 170 and "…" not in c["quote"]]
    quotes = random.sample(qpool, 36)
    data = {
        "total": len(checks),
        "stream": [{"id": c["id"], "q": c["q"]} for c in stream],
        "quotes": [{"id": c["id"], "t": c["quote"]} for c in quotes],
    }
    p = out("data", "preflight.json")
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print("  wrote", os.path.relpath(p, ROOT), os.path.getsize(p) // 1024, "KB")


if __name__ == "__main__":
    kesef()
    doompush()
    doompush_latest()
    preflight()
