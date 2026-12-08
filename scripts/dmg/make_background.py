"""Draws the .dmg window background (1x and 2x, combined into one TIFF).

Run once when the design changes; the result, src-tauri/dmg/background.tiff, is
committed and used by every release:

    .venv-release/bin/python scripts/dmg/make_background.py
"""

import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src-tauri" / "dmg"

# Must match the window and icon positions in scripts/dmg/settings.py.
W, H = 660, 440
APP_X, APPS_X, ICON_Y = 180, 480, 196

BG = (246, 245, 242)  # Folio light, the app's own paper colour
INK = (42, 41, 48)
DIM = (110, 108, 117)
ACCENT = (91, 69, 214)
PANEL = (236, 234, 229)

SANS = "/System/Library/Fonts/SFNS.ttf"


def font(path: str, size: float, weight: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(path, round(size))
    try:
        axes = f.get_variation_axes()
        values = []
        for axis in axes:
            name = axis.get("name", b"")
            name = name.decode() if isinstance(name, bytes) else str(name)
            values.append(weight if name.lower().startswith("weight") or name == "wght" else axis["default"])
        f.set_variation_by_axes(values)
    except Exception:
        pass
    return f


def centered(draw: ImageDraw.ImageDraw, y: float, text: str, f, fill, cx: float) -> None:
    w = draw.textlength(text, font=f)
    draw.text((cx - w / 2, y), text, font=f, fill=fill)


def render(scale: int) -> Image.Image:
    s = scale
    img = Image.new("RGB", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)

    # Title
    centered(d, 42 * s, "Drag Hantudoo into Applications", font(SANS, 22 * s, 700), INK, W * s / 2)

    # Arrow from the app to the Applications folder
    x0, x1, y = (APP_X + 74) * s, (APPS_X - 74) * s, ICON_Y * s
    d.line([(x0, y), (x1 - 10 * s, y)], fill=ACCENT, width=round(4 * s))
    d.ellipse([x0 - 3 * s, y - 3 * s, x0 + 3 * s, y + 3 * s], fill=ACCENT)
    d.polygon([(x1, y), (x1 - 16 * s, y - 10 * s), (x1 - 16 * s, y + 10 * s)], fill=ACCENT)

    # First-launch help
    px0, py0, px1, py1 = 52 * s, 318 * s, (W - 52) * s, 404 * s
    d.rounded_rectangle([px0, py0, px1, py1], radius=14 * s, fill=PANEL)
    d.text((px0 + 20 * s, py0 + 14 * s), "Opening it for the first time?", font=font(SANS, 13.5 * s, 650), fill=INK)
    body = font(SANS, 12.5 * s, 400)
    d.text(
        (px0 + 20 * s, py0 + 36 * s),
        "If macOS says it can’t verify Hantudoo, click Done, then open",
        font=body,
        fill=DIM,
    )
    d.text(
        (px0 + 20 * s, py0 + 54 * s),
        "System Settings › Privacy & Security and click Open Anyway.",
        font=body,
        fill=DIM,
    )
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    one, two = OUT / "background.png", OUT / "background@2x.png"
    render(1).save(one)
    render(2).save(two)
    # One TIFF holding both sizes, so the window is sharp on Retina screens.
    subprocess.run(["tiffutil", "-cathidpicheck", str(one), str(two), "-out", str(OUT / "background.tiff")], check=True)
    print(f"Wrote {OUT / 'background.tiff'}")


if __name__ == "__main__":
    main()
