import { BLACK, GREEN, WHITE, WIDTH, HEIGHT } from './format.mjs';
import { blank } from './pixels.mjs';

const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const byte = n => clamp(n, 0, 255);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function crop(layer) {
  const { width, height } = layer.source;
  return {
    left: layer.trimLeft,
    top: layer.trimTop,
    width: width - layer.trimLeft - layer.trimRight,
    height: height - layer.trimTop - layer.trimBottom,
  };
}

export function fit(layer, enlarge = true) {
  const trimmed = crop(layer);
  const startWidth = layer.aspect ? trimmed.width : layer.width;
  const startHeight = layer.aspect ? trimmed.height : layer.height;
  const radians = layer.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const rotatedWidth = startWidth * cos + startHeight * sin;
  const rotatedHeight = startWidth * sin + startHeight * cos;
  const ratio = Math.min(WIDTH / rotatedWidth, HEIGHT / rotatedHeight, enlarge ? Infinity : 1);
  const width = clamp(Math.round(startWidth * ratio), 1, 4096);
  const height = clamp(Math.round(startHeight * ratio), 1, 4096);
  return { ...layer, width, height, x: Math.floor((WIDTH - width) / 2), y: Math.floor((HEIGHT - height) / 2) };
}

export function makeLayer(source, name) {
  return fit({
    source, name, visible: true, rotation: 0, opacity: 100, aspect: true,
    trimLeft: 0, trimTop: 0, trimRight: 0, trimBottom: 0,
    sampling: 'nearest', antialias: true, matte: 'transparent',
    brightness: 0, contrast: 0, saturation: 100, grayscale: false, invert: false,
    conversion: 'palette', greenKey: true, knockout: 'none', threshold: 128, alphaThreshold: 128, dither: false,
  }, false);
}

function cubic(distance) {
  const x = Math.abs(distance);
  if (x <= 1) return (1.5 * x - 2.5) * x * x + 1;
  if (x < 2) return ((-0.5 * x + 2.5) * x - 4) * x + 2;
  return 0;
}

function sample(data, stride, bounds, x, y, method, rgba) {
  const left = bounds.left;
  const top = bounds.top;
  const right = left + bounds.width - 1;
  const bottom = top + bounds.height - 1;
  if (method === 'nearest') {
    const offset = (clamp(Math.round(y), top, bottom) * stride + clamp(Math.round(x), left, right)) * 4;
    for (let channel = 0; channel < 4; channel++) rgba[channel] = data[offset + channel];
    return;
  }

  // Filter premultiplied samples so invisible pixels do not bleed color.
  const kernel = method === 'bicubic' ? cubic : distance => Math.max(0, 1 - Math.abs(distance));
  const radius = method === 'bicubic' ? 1 : 0;
  const baseX = Math.floor(x);
  const baseY = Math.floor(y);
  rgba.fill(0);
  for (let row = baseY - radius; row <= baseY + 1 + radius; row++) {
    const vertical = kernel(y - row);
    const offset = clamp(row, top, bottom) * stride;
    for (let col = baseX - radius; col <= baseX + 1 + radius; col++) {
      const index = (offset + clamp(col, left, right)) * 4;
      const alpha = data[index + 3] * vertical * kernel(x - col);
      for (let channel = 0; channel < 3; channel++) rgba[channel] += data[index + channel] * alpha;
      rgba[3] += alpha;
    }
  }
  if (rgba[3] > 0) {
    for (let channel = 0; channel < 3; channel++) rgba[channel] = byte(rgba[channel] / rgba[3]);
  }
  rgba[3] = byte(rgba[3]);
}

function sampleSvg(source, bounds, u, v, transform, method, rgba, tap) {
  // Integrate coverage across the destination pixel. A single point sample
  // can drop thin SVG strokes entirely when a large viewBox is reduced.
  const [duX, duY, dvX, dvY] = transform;
  rgba.fill(0);
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const s = u + (col * duX + row * duY) / 3;
      const t = v + (col * dvX + row * dvY) / 3;
      if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
      sample(source.data, source.width, bounds, bounds.left + s * bounds.width - 0.5,
        bounds.top + t * bounds.height - 0.5, method, tap);
      for (let channel = 0; channel < 3; channel++) rgba[channel] += tap[channel] * tap[3];
      rgba[3] += tap[3];
    }
  }
  if (rgba[3]) {
    for (let channel = 0; channel < 3; channel++) rgba[channel] /= rgba[3];
    rgba[3] /= 9;
  }
}

function reduceColor(r, g, b, layer, phase) {
  const exactGreen = r === 0 && g === 255 && b === 0;
  if (layer.greenKey && exactGreen) return GREEN;

  const gray = luma(r, g, b);
  const saturation = layer.grayscale ? 0 : layer.saturation / 100;
  const contrast = 2 ** (layer.contrast / 50);
  const shift = layer.dither ? (phase - 0.5) * 192 : 0;
  const adjust = value => {
    const saturated = gray + (value - gray) * saturation;
    const adjusted = byte((saturated - 128) * contrast + 128 + layer.brightness * 2.55);
    return byte((layer.invert ? 255 - adjusted : adjusted) + shift);
  };
  r = adjust(r);
  g = adjust(g);
  b = adjust(b);

  if (layer.conversion === 'threshold') return luma(r, g, b) >= layer.threshold ? WHITE : BLACK;

  // Factoring out the common sum of squared RGB values gives these
  // comparisons for the squared distances to black, white and green.
  const whiteDistance = 3 * 255 - 2 * (r + g + b);
  const greenDistance = 255 - 2 * g;
  if (layer.greenKey && !layer.grayscale && greenDistance < Math.min(0, whiteDistance)) return GREEN;
  return whiteDistance < 0 ? WHITE : BLACK;
}

export function rasterize(layer) {
  const pixels = blank();
  if (!layer.visible || layer.opacity === 0) return pixels;
  const bounds = crop(layer);
  const { source, width, height, matte } = layer;
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const centerX = layer.x + halfWidth;
  const centerY = layer.y + halfHeight;
  const radians = layer.rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const method = source.svg && !layer.antialias ? 'nearest' : layer.sampling;
  const antialias = Boolean(source.svg && layer.antialias);
  const transform = [cos / width, sin / width, -sin / height, cos / height];
  const rgba = new Float64Array(4);
  const tap = new Float64Array(4);
  for (let y = 0; y < HEIGHT; y++) {
    const dy = y + 0.5 - centerY;
    for (let x = 0; x < WIDTH; x++) {
      const dx = x + 0.5 - centerX;
      const u = (cos * dx + sin * dy + halfWidth) / width;
      const v = (-sin * dx + cos * dy + halfHeight) / height;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      const phase = (bayer[(y % 4) * 4 + x % 4] + 0.5) / 16;
      if (layer.opacity / 100 < phase) continue;
      if (antialias) sampleSvg(source, bounds, u, v, transform, method, rgba, tap);
      else sample(source.data, source.width, bounds, bounds.left + u * bounds.width - 0.5,
        bounds.top + v * bounds.height - 0.5, method, rgba);
      let r = rgba[0];
      let g = rgba[1];
      let b = rgba[2];
      let alpha = rgba[3];
      if (source.svg && !layer.antialias) alpha = alpha >= 128 ? 255 : 0;
      if (matte === 'transparent') {
        if (alpha === 0 || alpha < layer.alphaThreshold) continue;
      } else if (!(layer.greenKey && r === 0 && g === 255 && b === 0 && alpha === 255)) {
        const amount = alpha / 255;
        const backdrop = matte === 'white' ? 255 * (1 - amount) : 0;
        r = r * amount + backdrop;
        g = g * amount + backdrop;
        b = b * amount + backdrop;
      }
      const color = reduceColor(r, g, b, layer, phase);
      const knockout = (color === WHITE && layer.knockout === 'white') || (color === BLACK && layer.knockout === 'black');
      if (color !== GREEN && !knockout) pixels[y * WIDTH + x] = color;
    }
  }
  return pixels;
}
