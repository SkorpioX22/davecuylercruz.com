// Betaflight's LogoManager accepts opaque PNG/BMP RGB pixels. These indices
// match the MAX7456 two-bit values that the app writes to the font glyphs.
export const BLACK = 0;
export const GREEN = 1;
export const WHITE = 2;
export const WIDTH = 288;
export const HEIGHT = 72;
export const PALETTE = [[0, 0, 0], [0, 255, 0], [255, 255, 255]];

const HEADER = 54;
const STRIDE = Math.ceil(WIDTH * 3 / 4) * 4;
const FILE_SIZE = HEADER + STRIDE * HEIGHT;

export function encodeBmp(pixels, width = WIDTH, height = HEIGHT) {
  if (width !== WIDTH || height !== HEIGHT || pixels.length !== WIDTH * HEIGHT) {
    throw new Error('Boot logo dimensions must be 288 × 72.');
  }

  const bytes = new Uint8Array(FILE_SIZE);
  const header = new DataView(bytes.buffer);
  header.setUint16(0, 0x4d42, true); // BM
  header.setUint32(2, FILE_SIZE, true);
  header.setUint32(10, HEADER, true);
  header.setUint32(14, 40, true); // BITMAPINFOHEADER
  header.setInt32(18, WIDTH, true);
  header.setInt32(22, HEIGHT, true); // Positive height: bottom-up rows
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  header.setUint32(34, STRIDE * HEIGHT, true);

  for (let y = 0; y < HEIGHT; y++) {
    const row = HEADER + (HEIGHT - 1 - y) * STRIDE;
    for (let x = 0; x < WIDTH; x++) {
      const rgb = PALETTE[pixels[y * WIDTH + x]];
      if (!rgb) throw new Error(`Unsupported color at (${x}, ${y}).`);
      const offset = row + x * 3;
      bytes[offset] = rgb[2];
      bytes[offset + 1] = rgb[1];
      bytes[offset + 2] = rgb[0];
    }
  }
  return bytes;
}

export function validateBmp(bytes) {
  if (bytes.length !== FILE_SIZE) throw new Error('Incorrect BMP file length.');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getInt32(18, true) !== WIDTH || header.getInt32(22, true) !== HEIGHT) {
    throw new Error('Incorrect BMP dimensions.');
  }
  if (header.getUint16(0, true) !== 0x4d42 || header.getUint32(2, true) !== FILE_SIZE ||
      header.getUint32(10, true) !== HEADER || header.getUint32(14, true) !== 40 ||
      header.getUint16(26, true) !== 1 || header.getUint16(28, true) !== 24 ||
      header.getUint32(30, true) !== 0 || header.getUint32(34, true) !== STRIDE * HEIGHT) {
    throw new Error('Expected an uncompressed 24-bit BMP.');
  }

  const pixels = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    const row = HEADER + (HEIGHT - 1 - y) * STRIDE;
    for (let x = 0; x < WIDTH; x++) {
      const offset = row + x * 3;
      const b = bytes[offset];
      const g = bytes[offset + 1];
      const r = bytes[offset + 2];
      let color;
      if (r === 0 && b === 0 && g === 0) color = BLACK;
      else if (r === 0 && b === 0 && g === 255) color = GREEN;
      else if (r === 255 && b === 255 && g === 255) color = WHITE;
      else throw new Error(`Unsupported BMP color at (${x}, ${y}).`);
      pixels[y * WIDTH + x] = color;
    }
  }
  return pixels;
}
