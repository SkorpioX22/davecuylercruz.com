"""Check album assets and interactive browsing without publishing the album."""
import hashlib
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
source = Path(r"C:\Users\dcuyl\Pictures\Christmas Party Selection\chosen-refined")
text = (root / "photos.js").read_text(encoding="utf-8")
album = json.loads(text.removeprefix("window.ALBUM = ").removesuffix(";\n"))
photos = [photo for segment in album["segments"] for photo in segment["photos"]]
assert len(photos) == len(list(source.glob("*.JPG")))
assert len({p["file"] for p in photos}) == len(photos)
for photo in photos:
    for kind in ("thumb", "display", "full"):
        assert (root / photo[kind]).is_file(), photo[kind]
    def digest(path):
        return hashlib.sha256(path.read_bytes()).digest()
    assert digest(root / photo["full"]) == digest(source / photo["file"]), photo["file"]

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    for size in ({"width": 1440, "height": 900}, {"width": 390, "height": 844}):
        page = browser.new_page(viewport=size, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((root / "index.html").as_uri(), wait_until="load")
        assert page.locator(".seg").count() == len(album["segments"])
        assert page.locator(".tile").count() + page.locator(".interlude").count() == len(photos)
        assert page.locator("#heroImg").evaluate("(img) => img.complete && img.naturalWidth > 0")
        tile = page.locator(".tile").first
        tile.scroll_into_view_if_needed()
        tile.click()
        assert page.locator("#lightbox").is_visible()
        assert page.locator("#lbDownload").get_attribute("href") == photos[1]["full"] or page.locator("#lbDownload").get_attribute("href") in [photo["full"] for photo in photos]
        page.locator("#lbClose").click()
        assert page.locator("#lightbox").is_hidden()
        page.locator(".interlude").first.click()
        assert page.locator("#lightbox").is_visible()
        assert page.locator("#lbDownload").get_attribute("href") == album["segments"][0]["photos"][0]["full"]
        page.locator("#lbClose").click()
        assert not errors, errors
        page.close()
    browser.close()
print(f"Verified {len(photos)} photos, original downloads, and desktop/mobile gallery interactions.")
