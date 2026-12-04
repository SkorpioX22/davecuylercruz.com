"""Build local album assets from the refined Christmas photo selection."""
import json
import math
import shutil
from pathlib import Path
from PIL import Image, ImageOps

SOURCE = Path(r"C:\Users\dcuyl\Pictures\Christmas Party Selection\chosen-refined")
ROOT = Path(__file__).resolve().parent
NAMES = [
    "A Season Together", "Christmas Cheer", "Joy in Every Moment",
    "Merry and Bright", "Making Memories", "The Gift of Togetherness",
    "A Little Christmas Magic", "Celebrating Together",
]


def prepare():
    files = sorted(SOURCE.glob("*.JPG"))
    if not files:
        raise SystemExit(f"No JPEG photos found in {SOURCE}")
    segment_size = math.ceil(len(files) / len(NAMES))
    segments = []
    for start in range(0, len(files), segment_size):
        name = NAMES[len(segments)]
        slug = f"moments-{len(segments) + 1:02}"
        photos = []
        for path in files[start:start + segment_size]:
            relative = {kind: f"photos/{kind}/{path.name}" for kind in ("thumbs", "display", "full")}
            for dest in relative.values():
                (ROOT / dest).parent.mkdir(parents=True, exist_ok=True)
            with Image.open(path) as im:
                image = ImageOps.exif_transpose(im).convert("RGB")
                display = image.copy()
                display.thumbnail((1600, 1600))
                width, height = display.size
                display.save(ROOT / relative["display"], "JPEG", quality=85, optimize=True)
                image.thumbnail((640, 640))
                image.save(ROOT / relative["thumbs"], "JPEG", quality=80, optimize=True)
            shutil.copy2(path, ROOT / relative["full"])
            photos.append(dict(file=path.name, thumb=relative["thumbs"],
                               display=relative["display"], full=relative["full"],
                               w=width, h=height))
        segments.append(dict(id=slug, name=name, photos=photos))
        print(f"Prepared {start + len(photos)} / {len(files)}", flush=True)
    album = dict(title="Filipino Homeschoolers Christmas Party 2026",
                 photographer="Dave Cuyler Cruz", year=2026, segments=segments)
    (ROOT / "photos.js").write_text("window.ALBUM = " + json.dumps(album, indent=2) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    prepare()
