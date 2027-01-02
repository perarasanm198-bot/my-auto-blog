#!/usr/bin/env python3
"""Create static Satori-compatible instances from the bundled OFL variable fonts."""
import base64
import io
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "assets" / "fonts"

def make_static(source_name: str, output_name: str) -> None:
    encoded = (FONT_DIR / source_name).read_text(encoding="ascii").strip()
    font = TTFont(io.BytesIO(base64.b64decode(encoded)))
    axes = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
    if "wght" in axes:
        axes["wght"] = 700
    static_font = instantiateVariableFont(font, axes, inplace=True)
    static_font.flavor = None
    output = io.BytesIO()
    static_font.save(output)
    (FONT_DIR / output_name).write_text(base64.b64encode(output.getvalue()).decode("ascii") + "\n", encoding="ascii")
    print(f"Prepared static poster font: {output_name}")

make_static("Fraunces-VF.ttf.b64", "Fraunces-Bold.ttf.b64")
make_static("PlusJakartaSans-VF.ttf.b64", "PlusJakartaSans-Bold.ttf.b64")
