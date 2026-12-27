"""Generate crisp Android launcher icons (legacy, round, adaptive) and splash drawables
matching the Apex Hand Drive / Hand Tracking Lane Game twilight highway branding.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"
BRAND_DIR = ROOT / "assets"
BRAND_DIR.mkdir(exist_ok=True)

NAVY_TOP = (12, 23, 41)
NAVY_MID = (26, 46, 74)
AMBER = (245, 158, 11)
AMBER_LIGHT = (253, 224, 71)
SUNSET = (224, 138, 88)
EMERALD = (34, 197, 94)
EMERALD_SOFT = (74, 222, 128)
ASPHALT = (28, 33, 42)
SILVER = (232, 237, 243)
GLASS = (18, 28, 42)
RED = (239, 68, 68)


def lerp(a, b, t):
    return int(a + (b - a) * t)


def lerp_rgb(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t))


def draw_sky_bg(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (*NAVY_TOP, 255))
    px = img.load()
    horizon_y = int(size * 0.48)
    for y in range(size):
        if y <= horizon_y:
            t = y / max(1, horizon_y)
            c = lerp_rgb(NAVY_TOP, NAVY_MID, t ** 0.9)
            glow = max(0.0, (t - 0.52) / 0.48) ** 2
            c = lerp_rgb(c, SUNSET, glow * 0.65)
        else:
            c = (15, 21, 32)
        for x in range(size):
            px[x, y] = (*c, 255)

    # Warm horizon sun glow
    glow_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    cx = size // 2
    cy = int(size * 0.45)
    gd.ellipse(
        [cx - size * 0.28, cy - size * 0.28, cx + size * 0.28, cy + size * 0.28],
        fill=(*AMBER, 130),
    )
    gd.ellipse(
        [cx - size * 0.13, cy - size * 0.13, cx + size * 0.13, cy + size * 0.13],
        fill=(255, 240, 195, 235),
    )
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=size * 0.04))
    img = Image.alpha_composite(img, glow_layer)

    # Crisp sun core
    draw = ImageDraw.Draw(img)
    r_core = size * 0.095
    draw.ellipse([cx - r_core, cy - r_core, cx + r_core, cy + r_core], fill=(255, 244, 210, 255))
    # Mask ground below horizon so sun halo stays cleanly in the sky
    draw.rectangle([0, int(size * 0.48), size, size], fill=(15, 21, 32, 255))
    return img


def draw_highway_and_car(img: Image.Image, scale: float = 1.0, transparent_bg: bool = False) -> Image.Image:
    size = img.width
    cx = size / 2
    horizon_y = size * 0.46

    def pt(nx, ny):
        """Scale normalized coordinates around center for safe adaptive icon margins."""
        return (cx + (nx - 0.5) * size * scale, size / 2 + (ny - 0.5) * size * scale)

    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)

    # Mountains silhouette
    if not transparent_bg:
        m_left = [pt(-0.08, 0.52), pt(0.18, 0.24), pt(0.46, 0.52)]
        m_right = [pt(0.54, 0.52), pt(0.82, 0.25), pt(1.08, 0.52)]
        d.polygon(m_left, fill=(22, 34, 52, 255))
        d.polygon(m_right, fill=(20, 31, 48, 255))

    # Perspective 3-lane highway trapezoid (wider & crisp)
    road_poly = [pt(0.41, 0.48), pt(0.59, 0.48), pt(0.99, 1.02), pt(0.01, 1.02)]
    d.polygon(road_poly, fill=(*ASPHALT, 255))

    # Outer glowing amber curb shoulders
    d.polygon([pt(0.41, 0.48), pt(0.427, 0.48), pt(0.055, 1.02), pt(0.00, 1.02)], fill=(*AMBER, 255))
    d.polygon([pt(0.573, 0.48), pt(0.59, 0.48), pt(1.00, 1.02), pt(0.945, 1.02)], fill=(*AMBER, 255))

    # Centre lane green guide ribbon (matches active lane indicator)
    d.polygon([pt(0.478, 0.49), pt(0.522, 0.49), pt(0.62, 0.72), pt(0.38, 0.72)], fill=(*EMERALD, 90))

    # Dashed lane dividers
    for side in (-1, 1):
        for seg_t0, seg_t1 in [(0.08, 0.19), (0.31, 0.45), (0.59, 0.78)]:
            def road_x(t, lane_frac):
                half_w = 0.09 + t * 0.40
                return 0.5 + side * half_w * lane_frac
            y0 = 0.48 + seg_t0 * 0.54
            y1 = 0.48 + seg_t1 * 0.54
            w0 = 0.004 + seg_t0 * 0.010
            w1 = 0.004 + seg_t1 * 0.010
            xc0 = road_x(seg_t0, 0.34)
            xc1 = road_x(seg_t1, 0.34)
            d.polygon(
                [pt(xc0 - w0, y0), pt(xc0 + w0, y0), pt(xc1 + w1, y1), pt(xc1 - w1, y1)],
                fill=(243, 244, 246, 225),
            )

    # Stylized GT coupe viewed from rear (bold geometry legible at 48x48)
    # Shadow
    d.ellipse([*pt(0.30, 0.84), *pt(0.70, 0.92)], fill=(4, 6, 10, 175))
    # Rear wheels
    d.rounded_rectangle([*pt(0.32, 0.77), *pt(0.39, 0.88)], radius=int(size * 0.015 * scale), fill=(12, 14, 18, 255))
    d.rounded_rectangle([*pt(0.61, 0.77), *pt(0.68, 0.88)], radius=int(size * 0.015 * scale), fill=(12, 14, 18, 255))
    # Main body
    d.rounded_rectangle([*pt(0.315, 0.675), *pt(0.685, 0.84)], radius=int(size * 0.03 * scale), fill=(*SILVER, 255))
    # Lower dark diffuser
    d.rounded_rectangle([*pt(0.34, 0.795), *pt(0.66, 0.845)], radius=int(size * 0.012 * scale), fill=(22, 26, 33, 255))
    # Cabin greenhouse
    d.polygon([pt(0.35, 0.68), pt(0.40, 0.595), pt(0.60, 0.595), pt(0.65, 0.68)], fill=(*GLASS, 255))
    # Painted roof highlight
    d.rounded_rectangle([*pt(0.40, 0.585), *pt(0.60, 0.608)], radius=int(size * 0.008 * scale), fill=(*SILVER, 255))
    # Rear wing spoiler
    d.rounded_rectangle([*pt(0.325, 0.648), *pt(0.675, 0.668)], radius=int(size * 0.008 * scale), fill=(20, 24, 31, 255))
    # LED taillight glow + bar
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.rounded_rectangle([*pt(0.335, 0.72), *pt(0.665, 0.775)], radius=int(size * 0.02 * scale), fill=(*RED, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=size * 0.018 * scale))
    overlay = Image.alpha_composite(overlay, glow)
    d = ImageDraw.Draw(overlay)
    d.rounded_rectangle([*pt(0.345, 0.735), *pt(0.655, 0.762)], radius=int(size * 0.009 * scale), fill=(255, 80, 80, 255))
    # Subtle side amber turn-signal dots
    d.rounded_rectangle([*pt(0.345, 0.774), *pt(0.395, 0.790)], radius=int(size * 0.005 * scale), fill=(*AMBER_LIGHT, 255))
    d.rounded_rectangle([*pt(0.605, 0.774), *pt(0.655, 0.790)], radius=int(size * 0.005 * scale), fill=(*AMBER_LIGHT, 255))
    # Exhaust pipes
    for ex in (0.405, 0.595):
        r = size * 0.016 * scale
        px_e, py_e = pt(ex, 0.822)
        d.ellipse([px_e - r, py_e - r, px_e + r, py_e + r], fill=(209, 213, 219, 255))

    return Image.alpha_composite(img, overlay)


def make_round(img: Image.Image) -> Image.Image:
    size = img.width
    mask = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([0, 0, size - 1, size - 1], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def make_splash(w: int, h: int, emblem: Image.Image) -> Image.Image:
    img = Image.new("RGBA", (w, h), (*NAVY_TOP, 255))
    # Subtle radial glow centered behind emblem
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    r = int(min(w, h) * 0.36)
    cx, cy = w // 2, h // 2
    gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*AMBER, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=min(w, h) * 0.08))
    img = Image.alpha_composite(img, glow)

    # Centered rounded emblem badge
    badge_size = int(min(w, h) * 0.28)
    badge = emblem.resize((badge_size, badge_size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (badge_size, badge_size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, badge_size - 1, badge_size - 1], radius=int(badge_size * 0.22), fill=255)
    img.paste(badge, (cx - badge_size // 2, cy - badge_size // 2), mask)
    return img.convert("RGB")


def main():
    base = 1024
    # Full square master icon
    full_icon = draw_highway_and_car(draw_sky_bg(base), scale=1.0, transparent_bg=False)
    full_icon.save(BRAND_DIR / "icon-1024.png", "PNG")

    # Adaptive icon foreground (safe-zone scaled inside 108dp canvas)
    fg_base = Image.new("RGBA", (base, base), (0, 0, 0, 0))
    # Subtle inner sky disc glow behind road/car
    disc = Image.new("RGBA", (base, base), (0, 0, 0, 0))
    dd = ImageDraw.Draw(disc)
    dd.ellipse([base * 0.22, base * 0.22, base * 0.78, base * 0.78], fill=(*AMBER, 46))
    disc = disc.filter(ImageFilter.GaussianBlur(radius=42))
    fg_base = Image.alpha_composite(fg_base, disc)
    fg_icon = draw_highway_and_car(fg_base, scale=0.66, transparent_bg=True)

    # Adaptive background (sky gradient only)
    bg_icon = draw_sky_bg(base)

    # Mipmap sizes
    legacy_sizes = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    fg_sizes = {
        "mipmap-mdpi": 108,
        "mipmap-hdpi": 162,
        "mipmap-xhdpi": 216,
        "mipmap-xxhdpi": 324,
        "mipmap-xxxhdpi": 432,
    }

    for folder, px in legacy_sizes.items():
        d = RES_DIR / folder
        d.mkdir(parents=True, exist_ok=True)
        sq = full_icon.resize((px, px), Image.Resampling.LANCZOS)
        sq.save(d / "ic_launcher.png", "PNG")
        make_round(sq).save(d / "ic_launcher_round.png", "PNG")

    for folder, px in fg_sizes.items():
        d = RES_DIR / folder
        d.mkdir(parents=True, exist_ok=True)
        fg_icon.resize((px, px), Image.Resampling.LANCZOS).save(d / "ic_launcher_foreground.png", "PNG")

    # Background PNG (referenced by ic_launcher_background XML or drawable)
    bg_dir = RES_DIR / "drawable"
    bg_dir.mkdir(parents=True, exist_ok=True)
    bg_icon.resize((432, 432), Image.Resampling.LANCZOS).save(bg_dir / "ic_launcher_background_img.png", "PNG")

    # Splash screens (portrait, landscape, and default)
    splash_targets = {
        "drawable/splash.png": (720, 1280),
        "drawable-port-mdpi/splash.png": (320, 480),
        "drawable-port-hdpi/splash.png": (480, 800),
        "drawable-port-xhdpi/splash.png": (720, 1280),
        "drawable-port-xxhdpi/splash.png": (960, 1600),
        "drawable-port-xxxhdpi/splash.png": (1280, 1920),
        "drawable-land-mdpi/splash.png": (480, 320),
        "drawable-land-hdpi/splash.png": (800, 480),
        "drawable-land-xhdpi/splash.png": (1280, 720),
        "drawable-land-xxhdpi/splash.png": (1600, 960),
        "drawable-land-xxxhdpi/splash.png": (1920, 1280),
    }
    for rel, (sw, sh) in splash_targets.items():
        out = RES_DIR / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        make_splash(sw, sh, full_icon).save(out, "PNG")

    print(f"Generated icons and splash screens into {RES_DIR}")


if __name__ == "__main__":
    main()
