import { EMPTY } from './pixels.mjs';
import { GREEN, PALETTE, WIDTH, HEIGHT } from './format.mjs';

export function renderPixels(canvas, pixels, keyGreen = false) {
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(WIDTH, HEIGHT);
  pixels.forEach((color, i) => {
    if (color === EMPTY || (keyGreen && color === GREEN)) return;
    const offset = i * 4;
    image.data.set(PALETTE[color], offset);
    image.data[offset + 3] = 255;
  });
  ctx.putImageData(image, 0, 0);
}

export function renderSource(canvas, source) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!source) return;
  const original = document.createElement('canvas');
  original.width = source.width;
  original.height = source.height;
  original.getContext('2d').putImageData(new ImageData(source.data, source.width, source.height), 0, 0);
  const ratio = Math.min(canvas.width / source.width, canvas.height / source.height, 1);
  const width = Math.max(1, Math.round(source.width * ratio));
  const height = Math.max(1, Math.round(source.height * ratio));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(original, Math.floor((canvas.width - width) / 2), Math.floor((canvas.height - height) / 2), width, height);
}

export function renderGrid(canvas, zoom, showGrid, cursor, anchor) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (showGrid && zoom >= 3) {
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    for (let x = zoom; x < canvas.width; x += zoom) ctx.fillRect(x, 0, 1, canvas.height);
    for (let y = zoom; y < canvas.height; y += zoom) ctx.fillRect(0, y, canvas.width, 1);
  }
  for (const point of [anchor, cursor]) {
    if (!point) continue;
    const [x, y] = point.map(value => value * zoom);
    ctx.strokeStyle = '#070809';
    ctx.strokeRect(x - 1.5, y - 1.5, zoom + 2, zoom + 2);
    ctx.strokeStyle = '#f0f1f2';
    ctx.strokeRect(x - 0.5, y - 0.5, zoom, zoom);
  }
}
