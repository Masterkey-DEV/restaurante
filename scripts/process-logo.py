#!/usr/bin/env python3
"""
Procesa el logo para impresión térmica y marca de agua del ticket.

Uso:
  python scripts/process-logo.py public/logo-raw.png

Genera:
  - public/logo-watermark.png   (marca de agua para ticket HTML)
  - src-tauri/resources/logo.png (logo para impresión nativa ESC/POS)
"""
from __future__ import annotations
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError as exc:  # pragma: no cover
    raise SystemExit("Falta Pillow. Instálalo con: pip install Pillow") from exc

ROOT = Path(__file__).resolve().parent.parent


def remove_black_background(img: Image.Image, threshold: int = 45) -> Image.Image:
    """Convierte píxeles cercanos al negro en transparentes."""
    rgba = img.convert("RGBA")
    data = list(rgba.getdata())
    new_data = []
    for r, g, b, a in data:
        if max(r, g, b) < threshold and a > 0:
            new_data.append((255, 255, 255, 0))
        else:
            new_data.append((r, g, b, a))
    rgba.putdata(new_data)
    return rgba


def to_printable_grayscale(img: Image.Image) -> Image.Image:
    """Escala de grises con fondo transparente conservado."""
    r, g, b, a = img.split()
    gray = ImageOps.grayscale(img)
    gray.putalpha(a)
    return gray


def main(src: Path) -> None:
    if not src.exists():
        raise SystemExit(f"No se encontró la imagen: {src}")

    img = Image.open(src)
    img = remove_black_background(img)
    img = to_printable_grayscale(img)

    # Marca de agua para ticket HTML (transparencia lista, CSS se encarga de opacidad)
    watermark = img.copy()
    watermark_path = ROOT / "public" / "logo-watermark.png"
    watermark_path.parent.mkdir(parents=True, exist_ok=True)
    watermark.save(watermark_path, "PNG")
    print(f"Guardado: {watermark_path}")

    # Logo para impresora térmica nativa. Se limita a un ancho razonable para ESC/POS.
    header = img.copy()
    max_width = 512
    w, h = header.size
    if w > max_width:
        ratio = max_width / w
        header = header.resize((max_width, int(h * ratio)), Image.Resampling.LANCZOS)
    header_path = ROOT / "src-tauri" / "resources" / "logo.png"
    header_path.parent.mkdir(parents=True, exist_ok=True)
    header.save(header_path, "PNG")
    print(f"Guardado: {header_path}")


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public" / "logo-raw.png"
    main(source)
