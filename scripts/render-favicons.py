"""Render the static site icons with Pillow from the original USS logo."""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageOps

PUBLIC_DIR = Path(__file__).resolve().parents[1] / "public"
BACKGROUND = "#070707"
LOGO_WIDTH = 0.8
PNG_SIZES = {
    "favicon-48.png": 48,
    "favicon-96.png": 96,
    "favicon-192.png": 192,
    "apple-touch-icon.png": 180,
}
ICO_SIZES = [(16, 16), (32, 32), (48, 48)]


def favicon_mark(source: Image.Image) -> Image.Image:
    """Mask the registered symbol where it meets the right edge of the lettering."""
    if source.size != (502, 184):
        raise ValueError("Review the favicon mask when replacing the source logo.")

    alpha = source.getchannel("A")
    mask = Image.new("L", source.size, 0)
    ImageDraw.Draw(mask).polygon(
        [(0, 0), (406, 0), (406, 52), (414, 53), (421, 54), (422, 61), (424, 65),
         (426, 69), (428, 73), (428, 83), (427, 84), (427, 183), (0, 183)],
        fill=255,
    )
    mark = ImageChops.multiply(alpha, mask)
    return mark.crop(mark.getbbox())


def render_icon(mark: Image.Image, size: int) -> Image.Image:
    side = round(size * LOGO_WIDTH)
    logo = ImageOps.contain(mark, (side, side), Image.Resampling.LANCZOS)
    icon = Image.new("RGB", (size, size), BACKGROUND)
    offset = ((size - logo.width) // 2, (size - logo.height) // 2)
    icon.paste("white", (*offset, offset[0] + logo.width, offset[1] + logo.height), logo)
    return icon


def main() -> None:
    with Image.open(PUBLIC_DIR / "uss-logo.png") as source:
        mark = favicon_mark(source.convert("RGBA"))

    for filename, size in PNG_SIZES.items():
        render_icon(mark, size).save(PUBLIC_DIR / filename, optimize=True)

    small_icons = [render_icon(mark, width) for width, _ in ICO_SIZES[:-1]]
    render_icon(mark, 48).save(
        PUBLIC_DIR / "favicon.ico", sizes=ICO_SIZES, append_images=small_icons
    )


if __name__ == "__main__":
    main()
