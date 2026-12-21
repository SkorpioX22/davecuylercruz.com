import { BLACK, GREEN, WHITE, WIDTH, HEIGHT, encodeBmp, validateBmp } from './format.mjs';
import { EMPTY, History, blank, compose, draw, flood } from './pixels.mjs';
import { crop, fit, makeLayer, rasterize } from './raster.mjs';
import { loadFile, loadSvg } from './imports.mjs';
import { renderGrid, renderPixels, renderSource } from './render.mjs?v=2';
import { layerControls } from './layer-controls.mjs';
import { createTextTool } from './text-tool.mjs';

const $ = id => document.getElementById(id);
const artwork = $('artwork');
const viewport = $('viewport');
const output = $('output');
const outputFrame = $('output-frame');
const grid = $('grid-overlay');
const history = new History({ pixels: blank(), background: GREEN, layers: [] });
const projected = new WeakMap();
const toolButtons = [...document.querySelectorAll('[data-tool]')];
const swatches = [...document.querySelectorAll('[data-color]')];
const toolKeys = { b: 'pencil', e: 'eraser', i: 'eyedropper', f: 'fill', l: 'line', r: 'rectangle', m: 'move' };
const toolHelp = {
  pencil: 'Drag on the canvas to draw.',
  eraser: 'Drag to erase painted pixels.',
  fill: 'Click an area to fill it with the selected color.',
  line: 'Drag from the start of the line to the end.',
  rectangle: 'Drag between opposite corners.',
  eyedropper: 'Click a pixel to use its color.',
  move: 'Drag on the canvas to move the selected layer.',
};
const MAX_LAYERS = 12;
let selectedId;
let nextId = 1;
let layerListKey;
let originalSource;
let shownLayer;
let tool = 'pencil';
let color = WHITE;
let zoom = 0;
let previewZoom = 0;
let gesture;
let keyboardCursor;
let keyboardAnchor;
let pendingFrame;
let fileQueue = Promise.resolve();

const selected = () => history.current.layers.find(layer => layer.id === selectedId);
const brushSize = () => Math.max(1, Math.min(24, Math.round($('brush').valueAsNumber || 1)));
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const samePixels = (a, b) => a.every((pixel, i) => pixel === b[i]);
const status = (text, error = false) => {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
};

function layerPixels(layer) {
  if (!projected.has(layer)) projected.set(layer, rasterize(layer));
  return projected.get(layer);
}

function overlays(state) {
  return state.layers.filter(layer => layer.visible).map(layerPixels);
}

function displayState() {
  if (gesture?.pixels) return { ...history.current, pixels: gesture.pixels };
  if (gesture?.layer) return withLayer(gesture.layer);
  return history.current;
}

function outputPixels(state) {
  return compose(state.pixels, state.background, overlays(state));
}

function checkedExport(pixels) {
  const bytes = encodeBmp(pixels, artwork.width, artwork.height);
  if (!samePixels(pixels, validateBmp(bytes))) throw new Error('BMP pixels do not match the preview.');
  return bytes;
}

function render() {
  pendingFrame = undefined;
  const pixels = outputPixels(displayState());
  renderPixels(artwork, pixels);
  renderGrid(grid, zoom, $('grid').checked, keyboardCursor, keyboardAnchor);
  const mode = $('preview-mode').value;
  outputFrame.dataset.mode = mode;
  renderPixels(output, pixels, mode !== 'export');
  $('preview-description').textContent = {
    export: 'Exact file pixels. Key green becomes transparent on the OSD.',
    analog: 'The gray area represents your camera feed. Green pixels disappear on the OSD.',
    transparent: 'Key green is transparent; gray indicates uncovered pixels.',
  }[mode];

  let message;
  let valid = false;
  try {
    checkedExport(pixels);
    valid = true;
    message = pixels.every(pixel => pixel === GREEN)
      ? 'Valid BMP · empty logo. Draw or import an image to show it here.'
      : 'Ready to download · 288 × 72 · 24-bit BMP';
  } catch (error) {
    message = error.message;
  }
  const validation = $('validation');
  if (validation.textContent !== message) validation.textContent = message;
  validation.classList.toggle('error', !valid);
  $('export').disabled = !valid || Boolean(gesture);
}

function refresh() {
  if (pendingFrame === undefined) pendingFrame = requestAnimationFrame(render);
}

function setTool(value) {
  if (value === 'move' && !selected()) return;
  tool = value;
  keyboardAnchor = undefined;
  artwork.dataset.tool = value;
  toolButtons.forEach(button => button.setAttribute('aria-pressed', button.dataset.tool === value));
  $('tool-help').textContent = toolHelp[value];
  $('solid').disabled = value !== 'rectangle';
  $('solid-option').hidden = $('solid').disabled;
  $('brush').disabled = !['pencil', 'eraser', 'line', 'rectangle'].includes(value);
  $('brush-option').hidden = $('brush').disabled;
  refresh();
}

function setColor(value) {
  color = value;
  swatches.forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.color) === value));
}

function renderLayerList(layers) {
  const list = $('layers');
  const key = JSON.stringify([selectedId, layers.map(({ id, name, visible }) => [id, name, visible])]);
  if (layerListKey === key) return;
  layerListKey = key;
  const focused = list.contains(document.activeElement) && document.activeElement.id;
  list.replaceChildren();
  for (const layer of [...layers].reverse()) {
    const row = document.createElement('li');
    row.className = 'layer-row';
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'layer-name';
    item.id = `select-${layer.id}`;
    item.textContent = layer.name;
    item.title = layer.name;
    item.setAttribute('aria-pressed', layer.id === selectedId);
    item.addEventListener('click', () => {
      selectedId = layer.id;
      sync();
    });
    const visible = document.createElement('input');
    visible.type = 'checkbox';
    visible.id = `visible-${layer.id}`;
    visible.checked = layer.visible;
    visible.setAttribute('aria-label', `Show ${layer.name}`);
    visible.addEventListener('change', () => {
      const current = history.current.layers.find(entry => entry.id === layer.id);
      if (current) updateLayer({ ...current, visible: visible.checked });
    });
    row.append(item, visible);
    list.append(row);
  }
  if (focused) $(focused)?.focus({ preventScroll: true });
}

function sync() {
  const { layers, background } = history.current;
  selectedId = selected()?.id ?? layers.at(-1)?.id;
  const layer = selected();
  renderLayerList(layers);
  $('background').value = background;
  $('undo').disabled = !history.past.length;
  $('redo').disabled = !history.future.length;
  $('reset-background').disabled = background === GREEN;
  $('layer-count').textContent = `${layers.length}/${MAX_LAYERS}`;
  $('inspector').hidden = !layers.length;
  $('layout').toggleAttribute('data-imports', layers.length > 0);
  $('layer-settings').hidden = !layer;
  $('layer-delete').disabled = !layer;
  $('commit').disabled = !layers.some(entry => entry.visible);
  const moveButton = toolButtons.find(button => button.dataset.tool === 'move');
  moveButton.disabled = !layer;
  moveButton.hidden = !layer;
  if (!layer && tool === 'move') setTool('pencil');

  const index = layers.indexOf(layer);
  $('layer-up').disabled = index < 0 || index === layers.length - 1;
  $('layer-down').disabled = index < 1;
  if (layer) {
    $('edit-svg').hidden = !layer.source.svg;
    $('edit-text').hidden = !layer.source.text;
    if (originalSource !== layer.source) {
      originalSource = layer.source;
      renderSource($('original'), layer.source);
      $('original-caption').textContent = `Source ${layer.source.originalWidth} × ${layer.source.originalHeight}`;
    }
    if (layer !== shownLayer) {
      shownLayer = layer;
      const pixels = layer.visible ? layerPixels(layer) : rasterize({ ...layer, visible: true });
      renderPixels($('converted'), pixels, true);
    }
  }
  syncLayerControls(layer);
  refresh();
}

function commit(state) {
  history.set(state);
  sync();
}

function withLayer(layer) {
  return {
    ...history.current,
    layers: history.current.layers.map(old => old.id === layer.id ? layer : old),
  };
}

function updateLayer(layer) {
  if (history.current.layers.some(old => old.id === layer.id)) commit(withLayer(layer));
}

const syncLayerControls = layerControls((key, value) => {
  const layer = selected();
  if (layer[key] === value || Number.isNaN(value)) {
    syncLayerControls(layer);
    return;
  }
  const next = { ...layer, [key]: value };
  if (next.aspect) {
    const trimmed = crop(next);
    const ratio = trimmed.width / trimmed.height;
    if (key === 'height') next.width = clamp(Math.round(next.height * ratio), 1, 4096);
    if (key === 'width' || key === 'aspect' || key.startsWith('trim')) {
      next.height = clamp(Math.round(next.width / ratio), 1, 4096);
    }
  }
  updateLayer(next);
});

function navigateHistory(direction) {
  gesture = undefined;
  keyboardAnchor = undefined;
  history[direction]();
  sync();
}

function reorder(amount) {
  const layers = [...history.current.layers];
  const index = layers.indexOf(selected());
  const other = index + amount;
  if (index < 0 || other < 0 || other >= layers.length) return;
  [layers[index], layers[other]] = [layers[other], layers[index]];
  commit({ ...history.current, layers });
}

function changeBackground(value) {
  if (history.current.background !== value) commit({ ...history.current, background: value });
}

for (const button of toolButtons) button.addEventListener('click', () => setTool(button.dataset.tool));
for (const button of swatches) button.addEventListener('click', () => setColor(Number(button.dataset.color)));
$('undo').addEventListener('click', () => navigateHistory('undo'));
$('redo').addEventListener('click', () => navigateHistory('redo'));
$('background').addEventListener('change', event => changeBackground(Number(event.target.value)));
$('reset-background').addEventListener('click', () => changeBackground(GREEN));
$('clear').addEventListener('click', () => {
  commit({ ...history.current, pixels: blank(), layers: [] });
  status('Canvas cleared. Undo restores artwork and imported layers.');
});
$('layer-up').addEventListener('click', () => reorder(1));
$('layer-down').addEventListener('click', () => reorder(-1));
$('layer-delete').addEventListener('click', () => {
  commit({ ...history.current, layers: history.current.layers.filter(layer => layer.id !== selectedId) });
});
$('fit').addEventListener('click', () => updateLayer(fit(selected())));
$('commit').addEventListener('click', () => {
  const state = history.current;
  commit({
    ...state,
    pixels: compose(state.pixels, EMPTY, overlays(state)),
    layers: state.layers.filter(layer => !layer.visible),
  });
  status('Visible layers committed to pixel artwork.');
});

function fitZoom(container) {
  const style = getComputedStyle(container);
  const width = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return clamp(Math.floor(width / WIDTH), 1, 5);
}

function setZoom(value) {
  if (value === zoom) return;
  zoom = value;
  artwork.style.width = `${WIDTH * zoom}px`;
  artwork.style.height = `${HEIGHT * zoom}px`;
  grid.width = WIDTH * zoom;
  grid.height = HEIGHT * zoom;
  viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
  refresh();
}

function resizeCanvases() {
  const setting = $('zoom').value;
  setZoom(setting === 'fit' ? fitZoom(viewport) : Number(setting));
  const value = fitZoom(outputFrame);
  if (value === previewZoom) return;
  previewZoom = value;
  output.style.width = `${WIDTH * value}px`;
  output.style.height = `${HEIGHT * value}px`;
}

$('zoom').addEventListener('change', resizeCanvases);
$('grid').addEventListener('change', refresh);
$('preview-mode').addEventListener('change', refresh);

function pixelPosition(event, bounded = true) {
  const rect = artwork.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) * WIDTH / rect.width);
  const y = Math.floor((event.clientY - rect.top) * HEIGHT / rect.height);
  return bounded ? [clamp(x, 0, WIDTH - 1), clamp(y, 0, HEIGHT - 1)] : [x, y];
}

function showPosition([x, y]) {
  $('position').textContent = `x ${String(x).padStart(3, '0')}  y ${String(y).padStart(2, '0')}`;
}

function paint(pixels, start, end) {
  draw(pixels, tool, start, end, tool === 'eraser' ? EMPTY : color, brushSize(), $('solid').checked);
}

function applyPoint(point, start = point) {
  const state = history.current;
  if (tool === 'eyedropper') {
    const [x, y] = point;
    setColor(outputPixels(state)[y * WIDTH + x]);
    setTool('pencil');
    return;
  }
  const pixels = state.pixels.slice();
  if (tool === 'fill') flood(pixels, point, color, state.background);
  else paint(pixels, start, point);
  if (!samePixels(pixels, state.pixels)) commit({ ...state, pixels });
}

function moveLayer(layer, x, y) {
  return { ...layer, x: clamp(x, -4096, 4096), y: clamp(y, -4096, 4096) };
}

artwork.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || gesture) return;
  const point = pixelPosition(event);
  artwork.focus({ preventScroll: true });
  keyboardCursor = undefined;
  keyboardAnchor = undefined;
  showPosition(point);
  if (tool === 'eyedropper' || tool === 'fill') {
    applyPoint(point);
    refresh();
    return;
  }
  artwork.setPointerCapture(event.pointerId);
  gesture = { id: event.pointerId, start: point, last: point, tool };
  if (tool === 'move') gesture.originalLayer = selected();
  else gesture.pixels = history.current.pixels.slice();
  updateGesture(event);
});

function updateGesture(event) {
  const stroke = gesture;
  if (stroke?.id !== event.pointerId) return;
  const point = pixelPosition(event, !stroke.originalLayer);
  if (stroke.originalLayer) {
    const original = stroke.originalLayer;
    stroke.layer = moveLayer(original, original.x + point[0] - stroke.start[0],
      original.y + point[1] - stroke.start[1]);
  } else {
    const shape = stroke.tool === 'line' || stroke.tool === 'rectangle';
    if (shape) stroke.pixels.set(history.current.pixels);
    draw(stroke.pixels, stroke.tool, shape ? stroke.start : stroke.last, point,
      stroke.tool === 'eraser' ? EMPTY : color, brushSize(), $('solid').checked);
  }
  stroke.last = point;
  refresh();
}

artwork.addEventListener('pointermove', event => {
  if (!event.isPrimary) return;
  showPosition(pixelPosition(event));
  updateGesture(event);
});
artwork.addEventListener('pointerup', event => {
  if (gesture?.id !== event.pointerId) return;
  updateGesture(event);
  const { layer, originalLayer, pixels } = gesture;
  gesture = undefined;
  if (layer && (layer.x !== originalLayer.x || layer.y !== originalLayer.y)) updateLayer(layer);
  if (pixels && !samePixels(pixels, history.current.pixels)) commit({ ...history.current, pixels });
  refresh();
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  artwork.addEventListener(type, event => {
    if (gesture?.id === event.pointerId) {
      gesture = undefined;
      refresh();
    }
  });
}
artwork.addEventListener('blur', () => {
  keyboardCursor = undefined;
  keyboardAnchor = undefined;
  refresh();
});

artwork.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const steps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  if (event.key in steps) {
    event.preventDefault();
    const [dx, dy] = steps[event.key];
    const layer = selected();
    if (tool === 'move' && layer) {
      updateLayer(moveLayer(layer, layer.x + dx, layer.y + dy));
      return;
    }
    const [x, y] = keyboardCursor || [0, 0];
    keyboardCursor = [clamp(x + dx, 0, WIDTH - 1), clamp(y + dy, 0, HEIGHT - 1)];
    showPosition(keyboardCursor);
    const left = artwork.getBoundingClientRect().left - viewport.getBoundingClientRect().left +
      viewport.scrollLeft + keyboardCursor[0] * zoom;
    if (left < viewport.scrollLeft) viewport.scrollLeft = left;
    if (left + zoom > viewport.scrollLeft + viewport.clientWidth) viewport.scrollLeft = left + zoom - viewport.clientWidth;
    refresh();
  } else if (event.key === ' ' && tool !== 'move') {
    event.preventDefault();
    if (event.repeat) return;
    keyboardCursor ??= [0, 0];
    if ((tool === 'line' || tool === 'rectangle') && !keyboardAnchor) {
      keyboardAnchor = keyboardCursor;
    } else {
      applyPoint(keyboardCursor, keyboardAnchor);
      keyboardAnchor = undefined;
    }
    refresh();
  } else if (event.key === 'Escape') {
    keyboardAnchor = undefined;
    refresh();
  }
});

function textControl(target) {
  return target instanceof HTMLElement && (target.matches('textarea, input:not([type=checkbox]), select') || target.isContentEditable);
}

document.addEventListener('keydown', event => {
  if (textControl(event.target) || document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
    event.preventDefault();
    navigateHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    if (key === 't' && !event.repeat) {
      event.preventDefault();
      openText(undefined, color === BLACK ? 'black' : 'white');
    } else if (Object.hasOwn(toolKeys, key)) {
      setTool(toolKeys[key]);
    }
  }
});

function addLayer(draft) {
  if (history.current.layers.length >= MAX_LAYERS) throw new Error('Layer limit reached. Commit or delete a layer first.');
  const layer = { ...draft, id: nextId++ };
  selectedId = layer.id;
  commit({ ...history.current, layers: [...history.current.layers, layer] });
  setTool('move');
}

function addSource(source, name) {
  const draft = makeLayer(source, name);
  if (source.svg) draft.sampling = 'bilinear';
  addLayer(draft);
}

const openText = createTextTool({
  preview(draft, existing) {
    let state = history.current;
    if (draft) {
      const visibleDraft = draft.visible ? draft : { ...draft, visible: true };
      state = existing ? withLayer(visibleDraft) : { ...state, layers: [...state.layers, visibleDraft] };
    }
    renderPixels($('text-preview'), outputPixels(state), true);
  },
  save(draft, existing) {
    if (existing) updateLayer(draft);
    else addLayer(draft);
    status('Text ready. Drag to position it, or use Edit text & size to make changes.');
  },
});
$('add-text').addEventListener('click', () => openText(undefined, color === BLACK ? 'black' : 'white'));
$('edit-text').addEventListener('click', () => openText(selected()));

function importFiles(files) {
  fileQueue = fileQueue.then(async () => {
    const failures = [];
    for (const file of files) {
      try {
        if (history.current.layers.length >= MAX_LAYERS) throw new Error('Layer limit reached.');
        addSource(await loadFile(file), file.name || 'Clipboard image');
      } catch (error) {
        failures.push(`${file.name || 'Clipboard image'}: ${error.message}`);
      }
    }
    status(failures.length ? failures.join(' / ') : 'Image ready. Drag on the canvas to position it.', Boolean(failures.length));
  });
}

$('choose-files').addEventListener('click', () => $('files').click());
$('files').addEventListener('change', event => {
  importFiles([...event.target.files]);
  event.target.value = '';
});

const dropzone = $('dropzone');
document.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault();
    dropzone.dataset.over = '';
  }
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) delete dropzone.dataset.over;
});
document.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  delete dropzone.dataset.over;
  importFiles([...event.dataTransfer.files]);
});

const dialog = $('svg-dialog');
const markup = $('svg-text');
let editingId;
let svgSource;
let svgRevision = 0;
let svgTimer;

function previewSvg() {
  clearTimeout(svgTimer);
  const revision = ++svgRevision;
  svgSource = undefined;
  $('apply-svg').disabled = true;
  $('svg-status').classList.remove('error');
  renderSource($('svg-preview'));
  if (!markup.value.trim()) {
    $('svg-status').textContent = 'Paste markup to preview it.';
    return;
  }
  $('svg-status').textContent = 'Rendering SVG…';
  svgTimer = setTimeout(async () => {
    try {
      const source = await loadSvg(markup.value);
      if (revision !== svgRevision || !dialog.open) return;
      svgSource = source;
      renderSource($('svg-preview'), source);
      $('svg-status').textContent = `SVG source: ${source.originalWidth} × ${source.originalHeight}`;
      $('apply-svg').disabled = false;
    } catch (error) {
      if (revision !== svgRevision || !dialog.open) return;
      $('svg-status').classList.add('error');
      $('svg-status').textContent = error.message;
    }
  }, 140);
}

function openSvg(text = '', layer) {
  editingId = layer?.id;
  markup.value = text;
  $('apply-svg').textContent = layer ? 'Update SVG layer' : 'Add SVG layer';
  dialog.showModal();
  markup.focus();
  previewSvg();
}

document.addEventListener('paste', event => {
  if (!event.clipboardData || document.querySelector('dialog[open]')) return;
  const images = [...event.clipboardData.items]
    .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .map(item => item.getAsFile()).filter(Boolean);
  if (images.length) {
    event.preventDefault();
    importFiles(images);
    return;
  }
  const text = event.clipboardData.getData('text/plain').trim();
  if (!textControl(event.target) && /^(?:<\?xml[^>]*\?>\s*)?<svg[\s/>]/i.test(text)) {
    event.preventDefault();
    openSvg(text);
  }
});

$('open-svg').addEventListener('click', () => openSvg());
$('edit-svg').addEventListener('click', () => openSvg(selected().source.svg, selected()));
$('close-svg').addEventListener('click', () => dialog.close());
markup.addEventListener('input', previewSvg);
dialog.addEventListener('close', () => {
  clearTimeout(svgTimer);
  svgRevision++;
  svgSource = undefined;
});
$('apply-svg').addEventListener('click', () => {
  if (!svgSource) return;
  const layer = history.current.layers.find(entry => entry.id === editingId);
  try {
    if (layer) {
      const height = layer.aspect
        ? clamp(Math.round(layer.width * svgSource.height / svgSource.width), 1, 4096) : layer.height;
      updateLayer({ ...layer, source: svgSource, height, trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0 });
    } else {
      addSource(svgSource, 'SVG markup');
    }
    dialog.close();
    status('SVG ready. Use Move layer to position it on the canvas.');
  } catch (error) {
    $('svg-status').classList.add('error');
    $('svg-status').textContent = error.message;
  }
});

$('export').addEventListener('click', () => {
  try {
    const bytes = checkedExport(outputPixels(history.current));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/bmp' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'betaflight-boot-logo.bmp';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(`Downloaded betaflight-boot-logo.bmp (${bytes.length.toLocaleString()} bytes).`);
  } catch (error) {
    status(error.message, true);
    refresh();
  }
});

setTool('pencil');
sync();
resizeCanvases();
const canvasResize = new ResizeObserver(resizeCanvases);
canvasResize.observe(viewport);
canvasResize.observe(outputFrame);
