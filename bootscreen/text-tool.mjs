import { WIDTH, HEIGHT } from './format.mjs';
import { crop, makeLayer } from './raster.mjs';

const fonts = {
  'Pixel & terminal': {
    'press-start-2p': 'Press Start 2P', silkscreen: 'Silkscreen', vt323: 'VT323', 'jersey-10': 'Jersey 10',
  },
  'Sci-fi & technical': {
    audiowide: 'Audiowide', 'chakra-petch': 'Chakra Petch', orbitron: 'Orbitron',
    oxanium: 'Oxanium', rajdhani: 'Rajdhani', teko: 'Teko',
  },
  'Stencil & display': {
    'archivo-black': 'Archivo Black', 'bebas-neue': 'Bebas Neue', 'black-ops-one': 'Black Ops One',
    bungee: 'Bungee', 'saira-stencil-one': 'Saira Stencil One',
  },
  'Monospace': {
    'ibm-plex-mono': 'IBM Plex Mono', 'jetbrains-mono': 'JetBrains Mono', 'space-mono': 'Space Mono',
  },
};
const loadedFonts = new Map();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

async function loadFont(id) {
  if (!loadedFonts.has(id)) {
    const family = `OSD ${id}`;
    const url = new URL(`./fonts/${id}.woff2`, import.meta.url);
    const face = new FontFace(family, `url("${url}") format("woff2")`);
    loadedFonts.set(id, face.load().then(() => {
      document.fonts.add(face);
      return family;
    }).catch(() => {
      loadedFonts.delete(id);
      throw new Error('This font could not load. Try another font or select it again.');
    }));
  }
  return loadedFonts.get(id);
}

async function renderText(settings) {
  const family = await loadFont(settings.font);
  const lines = settings.value.split('\n');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const font = `${settings.size}px "${family}", sans-serif`;
  const lineHeight = Math.ceil(settings.size * 1.2);
  ctx.font = font;
  const metrics = lines.map(line => ctx.measureText(line));
  const left = Math.floor(Math.min(0, ...metrics.map(metric => -metric.actualBoundingBoxLeft)));
  const right = Math.ceil(Math.max(1, ...metrics.map(metric => metric.actualBoundingBoxRight)));
  const top = Math.floor(Math.min(...metrics.map((metric, i) => i * lineHeight - metric.actualBoundingBoxAscent)));
  const bottom = Math.ceil(Math.max(...metrics.map((metric, i) => i * lineHeight + metric.actualBoundingBoxDescent)));
  const width = right - left;
  const height = Math.max(1, bottom - top);
  if (width > 4096 || height > 1024) throw new Error('Text is too large. Reduce the size or shorten the longest line.');
  canvas.width = width;
  canvas.height = height;
  ctx.font = font;
  ctx.fillStyle = settings.ink === 'black' ? '#000' : '#fff';
  lines.forEach((line, i) => ctx.fillText(line, -left, i * lineHeight - top));
  const { data } = ctx.getImageData(0, 0, width, height);
  return { data, width, height, originalWidth: width, originalHeight: height, text: settings };
}

export function textLayer(source, existing) {
  const name = source.text.value.split('\n')[0].slice(0, 48);
  if (!existing) return makeLayer(source, name);

  const previousCrop = crop(existing);
  const trimLeft = Math.min(existing.trimLeft, source.width - 1);
  const trimRight = Math.min(existing.trimRight, source.width - trimLeft - 1);
  const trimTop = Math.min(existing.trimTop, source.height - 1);
  const trimBottom = Math.min(existing.trimBottom, source.height - trimTop - 1);
  const resized = { ...existing, name, source, trimLeft, trimRight, trimTop, trimBottom };
  const nextCrop = crop(resized);
  const width = clamp(Math.round(existing.width * nextCrop.width / previousCrop.width), 1, 4096);
  const height = clamp(Math.round(existing.height * nextCrop.height / previousCrop.height), 1, 4096);
  return { ...resized, width, height };
}

export function createTextTool({ preview, save }) {
  const $ = id => document.getElementById(id);
  const dialog = $('text-dialog');
  const value = $('text-value');
  const font = $('text-font');
  const slider = $('text-size-slider');
  const number = $('text-size');
  const ink = $('text-ink');
  const apply = $('apply-text');
  const status = $('text-status');
  let layer;
  let draft;
  let timer;
  let version = 0;

  for (const [category, members] of Object.entries(fonts)) {
    const group = document.createElement('optgroup');
    group.label = category;
    for (const [id, label] of Object.entries(members)) group.append(new Option(label, id));
    font.append(group);
  }

  function refresh() {
    clearTimeout(timer);
    const revision = ++version;
    draft = undefined;
    apply.disabled = true;
    status.classList.remove('error');
    const settings = { value: value.value.trim(), font: font.value, size: number.valueAsNumber, ink: ink.value };
    if (!settings.value || !number.validity.valid || !Number.isInteger(settings.size)) {
      preview(null, layer);
      status.textContent = settings.value ? 'Enter a size from 4 to 144 pixels.' : 'Type text to preview it.';
      return;
    }
    status.textContent = 'Updating preview…';
    timer = setTimeout(async () => {
      try {
        const source = await renderText(settings);
        if (!dialog.open || revision !== version) return;
        draft = textLayer(source, layer);
        preview(draft, layer);
        const fits = !layer && (draft.width < source.width || draft.height < source.height);
        status.textContent = draft.width > WIDTH || draft.height > HEIGHT
          ? 'Text extends past the canvas. Reduce the size or fit the layer after saving.'
          : `${draft.width} × ${draft.height} px layer${fits ? ' · fitted to logo' : ''}`;
        apply.disabled = false;
      } catch (error) {
        if (!dialog.open || revision !== version) return;
        status.classList.add('error');
        status.textContent = error.message;
      }
    }, 80);
  }

  slider.addEventListener('input', () => {
    number.value = slider.value;
    refresh();
  });
  number.addEventListener('input', () => {
    if (number.validity.valid) slider.value = number.value;
    refresh();
  });
  for (const field of [value, font, ink]) field.addEventListener('input', refresh);
  $('close-text').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    version++;
    draft = undefined;
  });
  apply.addEventListener('click', () => {
    if (!draft) return;
    try {
      save(draft, layer);
      dialog.close();
    } catch (error) {
      status.classList.add('error');
      status.textContent = error.message;
    }
  });

  return (existing, preferredInk = 'white') => {
    layer = existing;
    const settings = existing?.source.text ?? { value: '', font: 'oxanium', size: 18, ink: preferredInk };
    value.value = settings.value;
    font.value = settings.font;
    slider.value = number.value = settings.size;
    ink.value = settings.ink;
    apply.textContent = existing ? 'Save text changes' : 'Add text layer';
    dialog.showModal();
    value.focus();
    refresh();
  };
}
