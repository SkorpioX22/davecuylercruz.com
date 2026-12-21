import { crop } from './raster.mjs';

const sections = {
  transform: [
    ['x', 'X position', -4096, 4096], ['y', 'Y position', -4096, 4096],
    ['width', 'Width (px)', 1, 4096], ['height', 'Height (px)', 1, 4096],
    ['aspect', 'Lock aspect ratio'], ['rotation', 'Rotation (°)', -360, 360],
    ['opacity', 'Opacity (%)', 0, 100, 'Opacity uses ordered pixel coverage; each OSD pixel is on or off.'],
  ],
  crop: [
    ['trimLeft', 'Trim left (px)', 0], ['trimTop', 'Trim top (px)', 0],
    ['trimRight', 'Trim right (px)', 0], ['trimBottom', 'Trim bottom (px)', 0],
  ],
  conversion: [
    ['sampling', 'Resample', { nearest: 'Nearest-neighbour', bilinear: 'Bilinear', bicubic: 'Bicubic' }],
    ['antialias', 'Antialias SVG edges'],
    ['matte', 'Alpha background', { transparent: 'Preserve transparency', white: 'White matte', black: 'Black matte' }],
    ['greenKey', 'Remove key green'],
    ['knockout', 'Make transparent', { none: 'Neither', white: 'White', black: 'Black' }],
    ['conversion', 'Palette reduction', { palette: 'Nearest palette', threshold: 'Luma threshold' }],
    ['threshold', 'Luma threshold', 0, 255],
    ['alphaThreshold', 'Alpha cutoff', 0, 255],
    ['dither', 'Ordered dithering'],
  ],
  adjustments: [
    ['brightness', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100],
    ['saturation', 'Saturation (%)', 0, 200], ['grayscale', 'Grayscale'], ['invert', 'Invert'],
  ],
};

export function layerControls(change) {
  const fields = new Map();
  for (const [section, definitions] of Object.entries(sections)) {
    const container = document.getElementById(section);
    for (const [key, name, min, max, hint] of definitions) {
      const label = document.createElement('label');
      const field = document.createElement(typeof min === 'object' ? 'select' : 'input');
      field.id = `layer-${key}`;
      label.className = 'field';
      if (typeof min === 'object') {
        for (const [value, title] of Object.entries(min)) field.add(new Option(title, value));
      } else if (typeof min === 'number') {
        field.type = 'number';
        field.min = min;
        if (max !== undefined) field.max = max;
      } else {
        field.type = 'checkbox';
        label.className = 'check';
      }
      if (hint) label.title = hint;
      if (field.type === 'checkbox') label.append(field, name);
      else label.append(name, field);
      container.append(label);
      fields.set(key, field);
      field.addEventListener('change', () => {
        let value = field.value;
        if (field.type === 'checkbox') value = field.checked;
        if (field.type === 'number') {
          value = field.valueAsNumber;
          if (Number.isFinite(value)) value = Math.min(Number(field.max), Math.max(Number(field.min), Math.round(value)));
        }
        change(key, value);
      });
    }
  }

  return layer => {
    if (!layer) return;
    const { width, height } = crop(layer);
    fields.get('trimLeft').max = layer.trimLeft + width - 1;
    fields.get('trimRight').max = layer.trimRight + width - 1;
    fields.get('trimTop').max = layer.trimTop + height - 1;
    fields.get('trimBottom').max = layer.trimBottom + height - 1;
    fields.get('antialias').parentElement.hidden = !layer.source.svg;
    fields.get('sampling').disabled = Boolean(layer.source.svg && !layer.antialias);
    fields.get('threshold').disabled = layer.conversion !== 'threshold';
    fields.get('alphaThreshold').disabled = layer.matte !== 'transparent';
    fields.get('saturation').disabled = layer.grayscale;
    for (const [key, field] of fields) {
      if (field.type === 'checkbox') field.checked = layer[key];
      else field.value = layer[key];
    }
  };
}
