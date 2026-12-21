"""Run with the repository served by python -m http.server on port 8765."""
import base64
import os
import struct
import subprocess
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright


BASE = os.environ.get("BOOTSCREEN_URL", "http://127.0.0.1:8765/bootscreen")
GREEN = [0, 255, 0, 255]
WHITE = [255, 255, 255, 255]
BLACK = [0, 0, 0, 255]
SVG = '<svg viewBox="0 0 288 72"><path fill="white" d="M0 0h144v72H0z"/></svg>'
UPSTREAM = "https://raw.githubusercontent.com/betaflight/betaflight-app/7c0e9f7fe0c6949551af5afe0b97b1f539c57841/src/js/LogoManager.ts"


def pixel(page, x, y, canvas="output"):
    return page.locator(f"#{canvas}").evaluate(
        "(canvas, [x, y]) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data]",
        [x, y],
    )


def expect_pixel(page, x, y, expected, canvas="output"):
    page.wait_for_function(
        """([id, x, y, expected]) => [...document.getElementById(id)
          .getContext('2d').getImageData(x, y, 1, 1).data].join() === expected.join()""",
        arg=[canvas, x, y, expected],
    )


def set_number(page, field, value):
    page.locator(f"#layer-{field}").fill(str(value))
    page.locator(f"#layer-{field}").press("Tab")


def drop_bytes(page, payload, name, mime):
    page.evaluate(
        """([data, name, mime]) => {
          const transfer = new DataTransfer();
          transfer.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))],
            name, {type: mime}));
          document.querySelector('#dropzone').dispatchEvent(
            new DragEvent('drop', {dataTransfer: transfer, bubbles: true, cancelable: true}));
        }""",
        [base64.b64encode(payload).decode(), name, mime],
    )


def png_bytes(page, blank=False):
    return base64.b64decode(page.evaluate(
        """blank => {
          const c = document.createElement('canvas');
          c.width = 4; c.height = 2;
          if (!blank) {
            const ctx = c.getContext('2d');
            ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1, 2);
            ctx.fillStyle = 'black'; ctx.fillRect(1, 0, 1, 2);
            ctx.fillStyle = '#00ff00'; ctx.fillRect(2, 0, 1, 2);
          }
          return c.toDataURL().split(',')[1];
        }""", blank,
    ))


def test_editor(page):
    page.goto(BASE)
    expect(page.locator("#validation")).to_contain_text("empty")
    artwork = page.locator("#artwork")
    assert artwork.bounding_box()["width"] >= 864
    assert page.locator("#output").bounding_box()["width"] == artwork.bounding_box()["width"]
    assert artwork.evaluate("(c) => c.parentElement.clientWidth % c.width") == 0
    expect(page.locator(".inspector")).to_be_hidden()
    expect(page.locator("#preview-mode")).to_have_value("analog")
    page.get_by_role("link", name="Preview & download").click()
    expect(page.locator("#output")).to_be_in_viewport(ratio=1)
    page.locator("#zoom").select_option("1")
    assert artwork.bounding_box()["width"] == 288
    assert page.locator("#output").bounding_box()["width"] >= 864
    page.locator("#preview-mode").select_option("export")
    assert pixel(page, 0, 0, "artwork") == GREEN
    page.locator("#zoom").select_option("3")
    assert artwork.bounding_box()["width"] == 864
    assert artwork.evaluate("(c) => [c.width, c.height]") == [288, 72]
    page.locator("#zoom").select_option("1")
    artwork.click(position={"x": 0, "y": 0})
    expect_pixel(page, 0, 0, WHITE)
    page.keyboard.press("Control+z")
    expect_pixel(page, 0, 0, GREEN)
    page.keyboard.press("Control+Shift+z")
    expect_pixel(page, 0, 0, WHITE)
    page.get_by_role("button", name="Eraser").click()
    artwork.click(position={"x": 0, "y": 0})
    expect_pixel(page, 0, 0, GREEN)
    page.get_by_text("Canvas background & keyboard help").click()
    page.locator("#background").select_option("0")
    expect_pixel(page, 0, 0, BLACK)
    page.get_by_role("button", name="Reset background").click()
    expect_pixel(page, 0, 0, GREEN)
    page.get_by_role("button", name="Rectangle").click()
    page.locator("#solid").check()
    rect = artwork.bounding_box()
    page.mouse.move(rect["x"] + 5, rect["y"] + 5)
    page.mouse.down()
    page.mouse.move(rect["x"] + 9, rect["y"] + 8)
    page.mouse.up()
    expect_pixel(page, 7, 6, WHITE)
    page.get_by_role("button", name="Black", exact=True).click()
    page.get_by_role("button", name="Fill", exact=False).first.click()
    artwork.click(position={"x": 7, "y": 6})
    expect_pixel(page, 7, 6, BLACK)
    expect_pixel(page, 4, 6, GREEN)
    page.get_by_role("button", name="Eyedropper").click()
    artwork.click(position={"x": 7, "y": 6})
    expect(page.get_by_role("button", name="Black", exact=True)).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Line", exact=False).first.click()
    artwork.focus()
    page.keyboard.press("Space")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Space")
    expect_pixel(page, 1, 1, BLACK)
    page.locator("#clear").click()
    expect(page.locator("#validation")).to_contain_text("empty")
    page.locator("#undo").click()
    expect_pixel(page, 7, 6, BLACK)
    page.locator("#clear").click()

    page.get_by_role("button", name="Paste SVG").click()
    page.locator("#svg-text").fill("<svg><oops></svg>")
    expect(page.locator("#svg-status")).to_contain_text("valid SVG")
    expect(page.locator("#apply-svg")).to_be_disabled()
    page.locator("#svg-text").fill(SVG)
    expect(page.locator("#apply-svg")).to_be_enabled()
    page.locator("#apply-svg").click()
    expect(page.locator(".inspector")).to_be_visible()
    expect(page.locator("#layer-settings")).to_be_visible()
    expect(page.get_by_role("button", name="Move layer")).to_have_attribute("aria-pressed", "true")
    assert artwork.bounding_box()["width"] == 288
    assert page.locator("#output").bounding_box()["width"] >= 576
    page.get_by_text("Colors & transparency", exact=True).click()
    expect_pixel(page, 0, 0, WHITE)
    expect_pixel(page, 287, 71, GREEN)
    page.locator("#layer-antialias").uncheck()
    expect(page.locator("#layer-sampling")).to_be_disabled()
    page.get_by_role("button", name="Edit SVG markup").click()
    page.locator("#svg-text").fill(SVG.replace("white", "black"))
    page.locator("#apply-svg").click()
    expect_pixel(page, 0, 0, BLACK)
    page.locator("#files").set_input_files({"name": "white.svg", "mimeType": "image/svg+xml", "buffer": SVG.encode()})
    expect(page.locator("#layer-count")).to_have_text("2/12")
    expect_pixel(page, 0, 0, WHITE)
    page.locator("#layer-down").click()
    expect_pixel(page, 0, 0, BLACK)
    page.get_by_role("checkbox", name="Show SVG markup").uncheck()
    expect_pixel(page, 0, 0, WHITE)
    page.get_by_text("Position, size & rotation", exact=True).click()
    set_number(page, "x", 6)
    page.get_by_role("checkbox", name="Show white.svg").uncheck()
    page.get_by_role("checkbox", name="Show white.svg").check()
    expect(page.locator("#layer-x")).to_have_value("6")
    expect_pixel(page, 0, 0, GREEN)
    expect_pixel(page, 6, 0, WHITE)
    page.locator("#commit").click()
    expect(page.locator("#layer-count")).to_have_text("1/12")
    expect_pixel(page, 6, 0, WHITE)
    page.locator("#undo").click()
    expect(page.locator("#layer-count")).to_have_text("2/12")
    page.locator("#clear").click()

    png = png_bytes(page)
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    page.evaluate(
        """data => navigator.clipboard.write([new ClipboardItem({
          'image/png': new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' })
        })])""",
        base64.b64encode(png).decode(),
    )
    page.locator("#choose-files").focus()
    page.keyboard.press("Control+v")
    expect(page.locator("#layer-count")).to_have_text("1/12")
    expect_pixel(page, 142, 35, WHITE)
    expect_pixel(page, 143, 35, BLACK)
    expect_pixel(page, 144, 35, GREEN)
    expect_pixel(page, 145, 35, GREEN)
    page.locator("#layer-sampling").select_option("bilinear")
    expect_pixel(page, 143, 35, BLACK)
    page.locator("#layer-sampling").select_option("bicubic")
    expect_pixel(page, 142, 35, WHITE)
    page.locator("#layer-conversion").select_option("threshold")
    page.get_by_text("Adjustments", exact=True).click()
    page.locator("#layer-invert").check()
    expect_pixel(page, 142, 35, BLACK)
    expect_pixel(page, 143, 35, WHITE)
    page.locator("#layer-invert").uncheck()
    page.locator("#layer-dither").check()
    page.locator("#layer-dither").uncheck()
    page.get_by_text("Crop source", exact=True).click()
    set_number(page, "trimLeft", 1)
    expect_pixel(page, 142, 35, BLACK)
    set_number(page, "rotation", 90)
    page.get_by_role("button", name="Move layer").click()
    artwork.focus()
    page.keyboard.press("ArrowRight")
    expect(page.locator("#layer-x")).to_have_value("143")
    page.locator("#layer-delete").click()
    expect(page.locator("#validation")).to_contain_text("empty")

    page.locator("#files").set_input_files({
        "name": "transparent.png", "mimeType": "image/png", "buffer": png_bytes(page, blank=True),
    })
    expect(page.locator("#layer-count")).to_have_text("1/12")
    expect(page.locator("#validation")).to_contain_text("empty")
    page.locator("#layer-matte").select_option("white")
    expect_pixel(page, 142, 35, WHITE)
    drop_bytes(page, png, "drop.png", "image/png")
    expect(page.locator("#layer-count")).to_have_text("2/12")
    expect_pixel(page, 143, 35, BLACK)

    page.locator("#preview-mode").select_option("analog")
    expect_pixel(page, 0, 0, [0, 0, 0, 0])
    expect_pixel(page, 143, 35, BLACK)
    page.locator("#preview-mode").select_option("export")
    expect_pixel(page, 0, 0, GREEN)
    exact = page.locator("#output").evaluate(
        "(c) => [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data]"
    )
    with page.expect_download() as download:
        page.locator("#export").click()
    artifact = download.value
    assert artifact.suggested_filename == "betaflight-boot-logo.bmp"
    bmp = Path(artifact.path()).read_bytes()
    assert bmp[:2] == b"BM" and len(bmp) == 62262
    assert struct.unpack_from("<iiHHI", bmp, 18) == (288, 72, 1, 24, 0)
    for y in range(72):
        for x in range(288):
            offset = 54 + ((71 - y) * 288 + x) * 3
            expected = exact[(y * 288 + x) * 4:][:4]
            assert [*bmp[offset:offset + 3][::-1], 255] == expected
    return bmp


def test_small_viewport(browser):
    page = browser.new_page(viewport={"width": 320, "height": 780})
    page.goto(BASE)
    expect(page.locator("#validation")).to_contain_text("Valid BMP")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert page.locator("#artwork").bounding_box()["width"] == 288
    assert page.locator("#output").bounding_box()["width"] == 288
    assert page.get_by_role("button", name="Pencil").bounding_box()["y"] < page.locator("#artwork").bounding_box()["y"]
    page.close()


def test_text_tool(browser):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(BASE)
    page.get_by_role("button", name="Text", exact=True).click()
    expect(page.locator("#apply-text")).to_be_disabled()
    assert page.locator("#text-font option").count() == 18
    assert page.locator("#text-font").evaluate("""async select => {
      const faces = await Promise.all([...select.options].map(option =>
        new FontFace(`Verify ${option.value}`, `url(./fonts/${option.value}.woff2)`).load()
      ));
      return faces.every(face => face.status === 'loaded');
    }""")
    page.locator("#text-font").select_option("press-start-2p")
    page.locator("#text-value").fill("FPV\nREADY")
    expect(page.locator("#apply-text")).to_be_enabled()
    page.locator("#apply-text").click()
    expect(page.locator("#layer-count")).to_have_text("1/12")
    expect(page.get_by_role("button", name="Edit text & size")).to_be_visible()
    page.get_by_text("Position, size & rotation", exact=True).click()
    before = int(page.locator("#layer-width").input_value())
    assert before > 0
    page.get_by_role("button", name="Edit text & size").click()
    expect(page.locator("#text-value")).to_have_value("FPV\nREADY")
    page.locator("#text-size-slider").fill("36")
    expect(page.locator("#text-size")).to_have_value("36")
    expect(page.locator("#apply-text")).to_be_enabled()
    page.locator("#apply-text").click()
    assert int(page.locator("#layer-width").input_value()) > before
    expect(page.locator("#layer-count")).to_have_text("1/12")
    page.locator("#undo").click()
    expect(page.locator("#layer-width")).to_have_value(str(before))
    page.get_by_role("button", name="Edit text & size").click()
    page.locator("#text-font").select_option("black-ops-one")
    page.locator("#text-ink").select_option("black")
    expect(page.locator("#apply-text")).to_be_enabled()
    page.locator("#apply-text").click()
    page.wait_for_function("""() => {
      const ctx = document.querySelector('#output').getContext('2d');
      const pixels = ctx.getImageData(0, 0, 288, 72).data;
      return pixels.some((value, i) => i % 4 === 3 && value === 255
        && pixels[i-1] === 0 && pixels[i-2] === 0 && pixels[i-3] === 0);
    }""")
    with page.expect_download() as download:
        page.locator("#export").click()
    bmp = Path(download.value.path()).read_bytes()
    page.close()
    return bmp


def test_betaflight_loader(page, bmp):
    with urlopen(UPSTREAM, timeout=20) as response:
        typescript = response.read().decode()
    source = "\n".join(line for line in typescript.splitlines() if not line.startswith("import "))
    stripped = subprocess.run(
        ["node", "--input-type=module", "-e", """
            import { readFileSync } from 'node:fs';
            import { stripTypeScriptTypes } from 'node:module';
            process.stdout.write(stripTypeScriptTypes(readFileSync(0, 'utf8')));
        """],
        input=source, encoding="utf-8", stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    ).stdout
    shim = """
        export const fixture = {};
        const FileSystem = {
            pickOpenFile: async () => fixture.blob,
            readFileAsBlob: async file => file,
        };
        const gui_log = () => {};
        const i18n = { addResources() {}, getMessage() { return ''; } };
    """
    page.route("**/bootscreen/upstream-test.mjs", lambda route: route.fulfill(
        content_type="text/javascript", body=shim + stripped,
    ))
    page.evaluate(
        """async bmp => {
          const { default: logo, fixture } = await import('./upstream-test.mjs');
          const font = {
            constants: { SIZES: { CHAR_WIDTH: 12, CHAR_HEIGHT: 18, MAX_NVM_FONT_CHAR_FIELD_SIZE: 64 } },
            data: { characters: [], characters_bytes: [], character_image_urls: [] },
            draw() {},
          };
          logo.init(font, 0xa0);
          const bytes = Uint8Array.from(atob(bmp), c => c.charCodeAt(0));
          fixture.blob = new Blob([bytes], { type: 'image/bmp' });
          logo.replaceLogoInFont(await logo.openImage());
          if (font.data.characters.length !== 256 || font.data.characters[0x9f]) {
            throw Error('Wrong upstream glyph slots');
          }
          for (let y = 0; y < 72; y++) {
            for (let x = 0; x < 288; x++) {
              const address = 0xa0 + Math.floor(y / 18) * 24 + Math.floor(x / 12);
              const bit = (y % 18) * 12 + x % 12;
              const pixel = 54 + ((71 - y) * 288 + x) * 3;
              const expected = bytes[pixel] ? 2 : bytes[pixel + 1] ? 1 : 0;
              if (font.data.characters[address][bit] !== expected) {
                throw Error(`Incorrect upstream pixel at ${x},${y}`);
              }
            }
          }
          for (let address = 0xa0; address <= 0xff; address++) {
            const glyph = font.data.characters_bytes[address];
            if (glyph.length !== 64 || glyph.slice(54).some(byte => byte !== 0x55)) {
              throw Error('Incorrect upstream glyph padding');
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = 288;
          canvas.height = 72;
          canvas.getContext('2d').fillStyle = 'red';
          canvas.getContext('2d').fillRect(0, 0, 1, 1);
          async function expectRejection() {
            fixture.blob = await new Promise(resolve => canvas.toBlob(resolve));
            const accepted = await logo.openImage().then(() => true, () => false);
            if (accepted) throw Error('Upstream accepted an invalid logo');
          }
          await expectRejection();
          canvas.width = 287;
          await expectRejection();
        }""",
        base64.b64encode(bmp).decode(),
    )
    print("Upstream LogoManager accepted the BMP and produced all 96 expected MAX7456 glyphs.")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.environ.get("BOOTSCREEN_BROWSER_CHANNEL"))
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        test_editor(page)
        assert not errors, errors
        test_small_viewport(browser)
        bmp = test_text_tool(browser)
        if os.environ.get("BOOTSCREEN_TEST_UPSTREAM"):
            test_betaflight_loader(page, bmp)
        browser.close()
    print("Browser editing, text resizing and export, SVG/PNG import, transparency, and 320px layout passed.")
