import { WIDTH, HEIGHT } from './format.mjs';

export const EMPTY = 3;
export const blank = () => new Uint8Array(WIDTH * HEIGHT).fill(EMPTY);

export function compose(base, background, overlays) {
  const pixels = base.map(color => color === EMPTY ? background : color);
  for (const overlay of overlays) {
    overlay.forEach((color, index) => {
      if (color !== EMPTY) pixels[index] = color;
    });
  }
  return pixels;
}

function stamp(pixels, x, y, color, size) {
  const offset = Math.floor(size / 2);
  for (let row = Math.max(0, y - offset); row < Math.min(HEIGHT, y - offset + size); row++) {
    const start = Math.max(0, x - offset);
    const end = Math.min(WIDTH, x - offset + size);
    if (start < end) pixels.fill(color, row * WIDTH + start, row * WIDTH + end);
  }
}

function line(pixels, [x, y], [endX, endY], color, size) {
  const dx = Math.abs(endX - x);
  const dy = -Math.abs(endY - y);
  const stepX = x < endX ? 1 : -1;
  const stepY = y < endY ? 1 : -1;
  let error = dx + dy;
  while (true) {
    stamp(pixels, x, y, color, size);
    if (x === endX && y === endY) break;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

export function draw(pixels, tool, start, end, color, size, solid = false) {
  if (tool !== 'rectangle') {
    line(pixels, start, end, color, size);
    return;
  }
  const [x, y] = start;
  const [right, bottom] = end;
  if (solid) {
    for (let row = Math.min(y, bottom); row <= Math.max(y, bottom); row++) {
      pixels.fill(color, row * WIDTH + Math.min(x, right), row * WIDTH + Math.max(x, right) + 1);
    }
    return;
  }
  line(pixels, start, [right, y], color, size);
  line(pixels, [right, y], end, color, size);
  line(pixels, end, [x, bottom], color, size);
  line(pixels, [x, bottom], start, color, size);
}

export function flood(pixels, [x, y], color, background = EMPTY) {
  const effective = index => pixels[index] === EMPTY ? background : pixels[index];
  const start = y * WIDTH + x;
  const target = effective(start);
  if (target === color) return;
  const stack = [start];
  pixels[start] = color;
  while (stack.length) {
    const index = stack.pop();
    const column = index % WIDTH;
    const neighbours = [
      column > 0 ? index - 1 : -1,
      column < WIDTH - 1 ? index + 1 : -1,
      index - WIDTH,
      index + WIDTH,
    ];
    for (const next of neighbours) {
      if (next >= 0 && next < pixels.length && effective(next) === target) {
        pixels[next] = color;
        stack.push(next);
      }
    }
  }
}

export class History {
  past = [];
  future = [];

  constructor(initial) {
    this.current = initial;
  }

  set(next) {
    this.past.push(this.current);
    if (this.past.length > 60) this.past.shift();
    this.current = next;
    this.future.length = 0;
    return this.current;
  }

  undo() {
    if (this.past.length) {
      this.future.push(this.current);
      this.current = this.past.pop();
    }
    return this.current;
  }

  redo() {
    if (this.future.length) {
      this.past.push(this.current);
      this.current = this.future.pop();
    }
    return this.current;
  }
}
