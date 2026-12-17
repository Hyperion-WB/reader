export interface Bounds { x: number; y: number; width: number; height: number }
export interface Display {
  name: string | null;
  screenX: number;
  screenY: number;
  work: Bounds;
  scale: number;
}
export interface WindowPlacement {
  name: string | null;
  screenX: number;
  screenY: number;
  scale: number;
  bounds: Bounds;
  work: Bounds;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e7;
const positive = (value: unknown): value is number => finite(value) && value > 0;
const validBounds = (r?: Partial<Bounds>): r is Bounds => Boolean(r && finite(r.x) && finite(r.y) && positive(r.width) && positive(r.height));
const validScale = (scale: unknown): scale is number => positive(scale) && scale >= 0.5 && scale <= 8;
const clamp = (num: number, min: number, max: number) => Math.min(max, Math.max(min, num));

export function parseWindowPlacement(value: unknown): WindowPlacement | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Partial<WindowPlacement>;
  return (data.name === null || typeof data.name === 'string') && finite(data.screenX) &&
    finite(data.screenY) && validScale(data.scale) && validBounds(data.bounds) && validBounds(data.work)
    ? data as WindowPlacement : null;
}

function overlap(a: Bounds, b: Bounds): number {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}

export function captureWindowPlacement(bounds: Bounds, displays: Display[]): WindowPlacement | null {
  if (!validBounds(bounds)) return null;
  let best: Display | undefined;
  let score = 0;
  for (const display of displays) {
    if (!validBounds(display.work) || !validScale(display.scale)) continue;
    const amount = overlap(bounds, display.work);
    if (amount > score) { best = display; score = amount; }
  }
  return best ? parseWindowPlacement({ ...best, bounds }) : null;
}

export function restoreWindowPlacement(saved: WindowPlacement, displays: Display[], primary?: Display): Bounds | null {
  if (!parseWindowPlacement(saved)) return null;
  const valid = displays.filter(d => validBounds(d.work) && validScale(d.scale));
  if (!valid.length) return null;
  const byName = saved.name ? valid.filter(d => d.name === saved.name) : [];
  const exact = valid.find(d => d.screenX === saved.screenX && d.screenY === saved.screenY && d.name === saved.name);
  const primaryFallback = primary && valid.find(d => d.screenX === primary.screenX && d.screenY === primary.screenY);
  const target = exact ?? (byName.length === 1 ? byName[0] : undefined) ?? primaryFallback ?? valid[0];
  const work = target.work;
  const scaleRatio = target.scale / saved.scale;
  const width = Math.round(clamp(saved.bounds.width * scaleRatio, Math.min(work.width, Math.ceil(260 * target.scale)), work.width));
  const height = Math.round(clamp(saved.bounds.height * scaleRatio, Math.min(work.height, Math.ceil(26 * target.scale)), work.height));
  function anchor(pos: number, oldStart: number, oldSize: number, oldWin: number, start: number, size: number, win: number) {
    const oldRoom = oldSize - oldWin;
    const fraction = oldRoom > 0 ? clamp((pos - oldStart) / oldRoom, 0, 1) : 0.5;
    return Math.round(start + fraction * Math.max(0, size - win));
  }
  return {
    x: anchor(saved.bounds.x, saved.work.x, saved.work.width, saved.bounds.width, work.x, work.width, width),
    y: anchor(saved.bounds.y, saved.work.y, saved.work.height, saved.bounds.height, work.y, work.height, height),
    width, height
  };
}
