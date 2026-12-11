#!/usr/bin/env python3
"""Make the app icons and the link-preview picture.

Run from the repo root:  python3 tools/make-images.py
Needs Pillow. Writes icons/icon.svg, icons/icon-192.png, icons/icon-512.png and og-image.png.
The site does not need this script to run; it only re-creates the pictures.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BLUE = (37, 99, 235)
BLUE_DARK = (29, 78, 216)
GREY = (203, 213, 225)
WHITE = (255, 255, 255)
INK = (17, 24, 39)
MUTED = (75, 85, 99)

# Icon on a 512 grid. Full-bleed background so it also works as a "maskable" icon:
# the two panels sit well inside the safe zone.
PANELS = [  # (x0, y0, x1, y1, colour)
    (136, 136, 250, 376, GREY),
    (262, 136, 376, 376, WHITE),
]
RADIUS = 22

SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#2563eb"/>
  <rect x="136" y="136" width="114" height="240" rx="{RADIUS}" fill="#cbd5e1"/>
  <rect x="262" y="136" width="114" height="240" rx="{RADIUS}" fill="#ffffff"/>
</svg>
"""


def font(name, size):
    for path in (f"/usr/share/fonts/opentype/inter/{name}.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def icon(size):
    ss = 4  # draw big, then shrink, for smooth edges
    s = size * ss / 512
    img = Image.new("RGB", (size * ss, size * ss), BLUE)
    d = ImageDraw.Draw(img)
    for x0, y0, x1, y1, col in PANELS:
        d.rounded_rectangle([x0 * s, y0 * s, x1 * s, y1 * s], radius=RADIUS * s, fill=col)
    return img.resize((size, size), Image.LANCZOS)


def og_image():
    ss = 2
    W, H = 1200 * ss, 630 * ss
    img = Image.new("RGB", (W, H), WHITE)
    d = ImageDraw.Draw(img)
    # left: a sample card
    cx, cy, cw, ch = 70 * ss, 75 * ss, 480 * ss, 480 * ss
    d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=24 * ss, fill=(243, 244, 246))
    pad, gap = 24 * ss, 14 * ss
    pw = (cw - pad * 2 - gap) // 2
    left = (cx + pad, cy + pad, cx + pad + pw, cy + ch - pad)
    right = (cx + pad + pw + gap, cy + pad, cx + cw - pad, cy + ch - pad)
    d.rounded_rectangle(left, radius=14 * ss, fill=(148, 163, 184))
    d.rounded_rectangle(right, radius=14 * ss, fill=(191, 219, 254))
    # a few "dirt" marks on the before side, clean lines on the after side
    for i, (dx, dy, r) in enumerate([(40, 90, 26), (120, 200, 18), (70, 300, 30), (150, 360, 16), (90, 150, 12)]):
        x, y, rr = left[0] + dx * ss, left[1] + dy * ss, r * ss
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=(100, 116, 139))
    for i in range(4):
        y = right[1] + (90 + i * 80) * ss
        d.rounded_rectangle([right[0] + 30 * ss, y, right[2] - 30 * ss, y + 10 * ss], radius=5 * ss, fill=WHITE)
    lab = font("Inter-ExtraBold", 22 * ss)
    for box, text in ((left, "BEFORE"), (right, "AFTER")):
        tw = d.textlength(text, font=lab)
        bx, by = box[0] + 14 * ss, box[1] + 14 * ss
        d.rounded_rectangle([bx, by, bx + tw + 28 * ss, by + 40 * ss], radius=20 * ss, fill=BLUE)
        d.text((bx + 14 * ss, by + 20 * ss), text, font=lab, fill=WHITE, anchor="lm")
    # right: words
    tx = 610 * ss
    title = font("Inter-ExtraBold", 64 * ss)
    d.text((tx, 170 * ss), "Before & After", font=title, fill=INK)
    d.text((tx, 245 * ss), "Post Maker", font=title, fill=INK)
    body = font("Inter-Regular", 30 * ss)
    d.text((tx, 350 * ss), "Turn job photos into a post", font=body, fill=MUTED)
    d.text((tx, 392 * ss), "in seconds. Free, on your phone.", font=body, fill=MUTED)
    small = font("Inter-SemiBold", 26 * ss)
    d.text((tx, 480 * ss), "Captions for Google, Facebook", font=small, fill=BLUE_DARK)
    d.text((tx, 516 * ss), "and Instagram, if you want them.", font=small, fill=BLUE_DARK)
    return img.resize((1200, 630), Image.LANCZOS)


def main():
    (ROOT / "icons").mkdir(exist_ok=True)
    (ROOT / "icons" / "icon.svg").write_text(SVG)
    for size in (192, 512):
        icon(size).save(ROOT / "icons" / f"icon-{size}.png", optimize=True)
    og_image().save(ROOT / "og-image.png", optimize=True)
    print("done")


if __name__ == "__main__":
    main()
