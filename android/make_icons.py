"""Gera os icones do app Android (res/mipmap-*) a partir de icons/lume-mobile.png.
Uso: python android/make_icons.py   (precisa do Pillow)"""
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
src = Image.open(os.path.join(ROOT, "icons", "lume-mobile.png")).convert("RGBA")
for name, px in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
    d = os.path.join(HERE, "app", "src", "main", "res", "mipmap-" + name); os.makedirs(d, exist_ok=True)
    src.resize((px, px), Image.LANCZOS).save(os.path.join(d, "ic_launcher.png"))
print("ok: icones gerados")
