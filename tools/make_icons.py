"""Erzeugt die App-Icons (PNG) aus einer einfachen Zielscheiben-Grafik.

Aufruf (im Projektordner):  python tools/make_icons.py
Benötigt: Pillow (pip install pillow). Nur für die Icon-Erzeugung, nicht für die App.
"""
from pathlib import Path
from PIL import Image, ImageDraw

GREEN = (27, 127, 85, 255)      # --c-accent-strong
WHITE = (255, 255, 255, 255)
SS = 4                          # Supersampling für glatte Kanten

OUT = Path(__file__).resolve().parent.parent / "assets" / "icons"


def target(size, rounded):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.22), fill=GREEN)
    else:
        d.rectangle((0, 0, s, s), fill=GREEN)
    c = s / 2
    # Ringe von außen nach innen; alles liegt innerhalb von 40 % der Breite (Maskable-Sicherheitszone)
    for radius, color in ((0.38, WHITE), (0.30, GREEN), (0.22, WHITE), (0.14, GREEN), (0.065, WHITE)):
        r = s * radius
        d.ellipse((c - r, c - r, c + r, c + r), fill=color)
    return img.resize((size, size), Image.LANCZOS)


def save(name, size, rounded):
    img = target(size, rounded)
    if not rounded:  # vollflächig, ohne Transparenz (iOS füllt Transparenz sonst schwarz)
        img = img.convert("RGB")
    img.save(OUT / name, optimize=False)
    print("geschrieben:", name, f"{size}x{size}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    save("icon-192.png", 192, True)
    save("icon-512.png", 512, True)
    save("icon-maskable-512.png", 512, False)
    save("apple-touch-icon-180.png", 180, False)
    save("favicon-32.png", 32, True)
