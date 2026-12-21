const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const MAX_FILE_SIZE = 24 * 1024 * 1024;
const MAX_SVG_SIZE = 1024 * 1024;
const MAX_SOURCE_EDGE = 2048;

function decodeImage(blob) {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image).catch(() => {
    throw new Error('This image could not be decoded.');
  }).finally(() => URL.revokeObjectURL(url));
}

function imagePixels(image, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

export async function loadSvg(markup) {
  if (markup.length > MAX_SVG_SIZE) throw new Error('SVG markup must be under 1 MB.');
  if (/<!DOCTYPE|<!ENTITY/i.test(markup)) throw new Error('SVG document types and entities are not supported.');
  const rootText = markup.trim().replace(/<svg(?=[\s/>])([^>]*?)>/i, (tag, attributes) => (
    /\sxmlns\s*=/.test(attributes) ? tag : tag.replace(/^<svg/i, `<svg xmlns="${SVG_NAMESPACE}"`)
  ));
  const doc = new DOMParser().parseFromString(rootText, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.namespaceURI !== SVG_NAMESPACE || svg.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) {
    throw new Error('Enter valid SVG markup with an <svg> root.');
  }

  // SVG is decoded in image mode (no script or external resource loading).
  // Strip animation and embedded HTML so the sampled frame is deterministic.
  const excluded = new Set(['script', 'foreignObject', 'animate', 'animateMotion', 'animateTransform', 'set']);
  for (const element of [...svg.querySelectorAll('*')]) {
    if (excluded.has(element.localName)) element.remove();
  }

  const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const viewSize = viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0;
  const length = attribute => {
    const match = /^(\d*\.?\d+)(?:px)?$/.exec((svg.getAttribute(attribute) || '').trim());
    return match ? Number(match[1]) : 0;
  };
  const declaredWidth = length('width');
  const declaredHeight = length('height');
  const ratio = viewSize ? viewBox[2] / viewBox[3] : 2;
  const originalWidth = declaredWidth || (declaredHeight && viewSize ? declaredHeight * ratio : viewSize ? viewBox[2] : 300);
  const originalHeight = declaredHeight || (declaredWidth && viewSize ? declaredWidth / ratio : viewSize ? viewBox[3] : 150);
  if (!Number.isFinite(originalWidth) || !Number.isFinite(originalHeight)) throw new Error('Invalid SVG dimensions.');
  const scale = MAX_SOURCE_EDGE / Math.max(originalWidth, originalHeight);
  const width = Math.max(1, Math.round(originalWidth * scale));
  const height = Math.max(1, Math.round(originalHeight * scale));
  if (!viewSize) svg.setAttribute('viewBox', `0 0 ${originalWidth} ${originalHeight}`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.style.setProperty('width', `${width}px`, 'important');
  svg.style.setProperty('height', `${height}px`, 'important');
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  const image = await decodeImage(blob);
  const { data } = imagePixels(image, width, height);
  return { width, height, data, svg: markup, originalWidth, originalHeight };
}

export async function loadFile(file) {
  if (file.size > MAX_FILE_SIZE) throw new Error('Image files must be under 24 MB.');
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    if (file.size > MAX_SVG_SIZE) throw new Error('SVG files must be under 1 MB.');
    return loadSvg(await file.text());
  }
  if (file.type && !file.type.startsWith('image/')) throw new Error('Choose an SVG or raster image file.');
  const image = await decodeImage(file);
  const { naturalWidth: originalWidth, naturalHeight: originalHeight } = image;
  const scale = Math.min(1, MAX_SOURCE_EDGE / Math.max(originalWidth, originalHeight));
  const width = Math.max(1, Math.round(originalWidth * scale));
  const height = Math.max(1, Math.round(originalHeight * scale));
  const { data } = imagePixels(image, width, height);
  return { width, height, data, originalWidth, originalHeight };
}
