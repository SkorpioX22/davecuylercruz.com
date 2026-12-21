import assert from 'node:assert/strict';
import test from 'node:test';
import { WIDTH, HEIGHT, GREEN, BLACK, WHITE, encodeBmp, validateBmp } from '../format.mjs';
import { blank, compose, draw, flood, History } from '../pixels.mjs';
import { fit, makeLayer, rasterize } from '../raster.mjs';

test('BMP is opaque 24-bit BGR, in bottom-up order, and round-trips all three colors', () => {
  const pixels = compose(blank(), GREEN, []);
  pixels[0] = BLACK;
  pixels[WIDTH - 1] = WHITE;
  const bmp = encodeBmp(pixels);
  const view = new DataView(bmp.buffer);
  assert.equal(bmp.length, 62262);
  assert.equal(view.getUint16(28, true), 24);
  assert.equal(view.getInt32(22, true), 72);
  assert.deepEqual([...bmp.slice(54, 57)], [0, 255, 0]);
  const firstRow = 54 + (HEIGHT - 1) * WIDTH * 3;
  assert.deepEqual([...bmp.slice(firstRow, firstRow + 6)], [0, 0, 0, 0, 255, 0]);
  assert.deepEqual([...bmp.slice(-3)], [255, 255, 255]);
  assert.deepEqual(validateBmp(bmp), pixels);
  bmp[54] = 4;
  assert.throws(() => validateBmp(bmp), /color/i);
  view.setInt32(18, 287, true);
  assert.throws(() => validateBmp(bmp), /dimensions/i);
});

test('export rejects wrong dimensions and invalid palette indices', () => {
  assert.throws(() => encodeBmp(new Uint8Array(36)), /dimensions/i);
  assert.throws(() => encodeBmp(compose(blank(), GREEN, []), 72, 288), /dimensions/i);
  const invalid = compose(blank(), GREEN, []);
  invalid[0] = 255;
  assert.throws(() => encodeBmp(invalid), /color/i);
});

test('line, fill and rectangle stay on the pixel grid; history restores the background', () => {
  const pixels = blank();
  draw(pixels, 'line', [1, 1], [3, 3], WHITE, 1);
  assert.equal(pixels[2 * WIDTH + 2], WHITE);
  assert.notEqual(pixels[WIDTH + 2], WHITE);
  draw(pixels, 'rectangle', [4, 1], [6, 3], BLACK, 1);
  flood(pixels, [5, 2], WHITE);
  assert.equal(pixels[2 * WIDTH + 5], WHITE);
  assert.equal(pixels[2 * WIDTH + 6], BLACK);
  const history = new History({ pixels, background: GREEN, layers: [] });
  history.set({ ...history.current, pixels: blank(), background: BLACK });
  assert.equal(history.undo().pixels[2 * WIDTH + 5], WHITE);
  assert.equal(history.redo().background, BLACK);
});

test('every sampling mode preserves exact colors at native scale and skips transparent pixels', () => {
  const source = { width: 3, height: 1, data: Uint8ClampedArray.of(
    255, 255, 255, 255, 25, 0, 0, 0, 0, 255, 0, 255,
  ) };
  const layer = { ...makeLayer(source, 'Test'), x: 0, y: 0 };
  for (const sampling of ['nearest', 'bilinear', 'bicubic']) {
    const result = compose(blank(), BLACK, [rasterize({ ...layer, sampling })]);
    assert.deepEqual([...result.slice(0, 4)], [WHITE, BLACK, BLACK, BLACK]);
  }
  const result = compose(blank(), GREEN, [rasterize({ ...layer, x: 10, trimLeft: 1, matte: 'white' })]);
  assert.deepEqual([...result.slice(9, 13)], [GREEN, WHITE, GREEN, GREEN]);
});

test('SVG antialiasing preserves subpixel coverage that nearest-neighbour can miss', () => {
  const data = new Uint8ClampedArray(12 * 4);
  data.set([255, 255, 255, 255], 2 * 4);
  const layer = {
    ...makeLayer({ width: 12, height: 1, data, svg: '<svg/>' }, 'SVG'),
    x: 0, y: 0, width: 1, height: 1, alphaThreshold: 20,
  };
  assert.equal(compose(blank(), GREEN, [rasterize(layer)])[0], WHITE);
  assert.equal(compose(blank(), GREEN, [rasterize({ ...layer, antialias: false })])[0], GREEN);
});

test('fit accounts for a rotated wide layer', () => {
  const layer = makeLayer({ width: 288, height: 36 }, 'Wide image');
  const result = fit({ ...layer, rotation: 90 });
  assert.equal(result.width, 72);
  assert.equal(result.height, 9);
});

test('knockout and ordered opacity produce discrete transparent pixels', () => {
  const data = Uint8ClampedArray.from({ length: 4 * 4 * 4 }, () => 255);
  const layer = { ...makeLayer({ width: 4, height: 4, data }, 'White'), x: 0, y: 0 };
  const flattened = settings => compose(blank(), GREEN, [rasterize({ ...layer, ...settings })]);
  assert.equal(flattened({ opacity: 50 }).filter(color => color === WHITE).length, 8);
  assert.ok(flattened({ knockout: 'white' }).every(color => color === GREEN));
});
