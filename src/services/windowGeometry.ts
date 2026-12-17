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

/** First use: readable but compact, on the previous window's display. */
export function defaultOverlayPlacement(displays: Display[], previous?: WindowPlacement | null, primary?: Display): Bounds | null {
  const valid = displays.filter(d => validBounds(d.work) && validScale(d.scale));
  if (!valid.length) return null;
  const target = (previous && valid.find(d => d.screenX === previous.screenX && d.screenY === previous.screenY))
    ?? (primary && valid.find(d => d.screenX === primary.screenX && d.screenY === primary.screenY)) ?? valid[0];
  const { work, scale } = target;
  const width = Math.min(work.width, Math.round(450 * scale));
  const height = Math.min(work.height, Math.round(190 * scale));
  const margin = Math.round(28 * scale);
  return { width, height, x: Math.max(work.x, work.x + work.width - width - margin), y: Math.max(work.y, work.y + work.height - height - margin) };
}

/** Keyboard adjustments remain reachable on the intersecting monitor and respect native minimums. */
export function nudgeWindowBounds(bounds: Bounds, displays: Display[], direction: 'up' | 'down' | 'left' | 'right', resize: boolean): Bounds | null {
  const saved = captureWindowPlacement(bounds, displays);
  if (!saved) return null;
  const { work, scale } = saved;
  const step = Math.round(18 * scale);
  const dx = direction === 'left' ? -step : direction === 'right' ? step : 0;
  const dy = direction === 'up' ? -step : direction === 'down' ? step : 0;
  const width = resize ? Math.round(clamp(bounds.width + dx, Math.min(work.width, Math.ceil(260 * scale)), work.width)) : bounds.width;
  const height = resize ? Math.round(clamp(bounds.height + dy, Math.min(work.height, Math.ceil(26 * scale)), work.height)) : bounds.height;
  return {
    x: Math.round(clamp(bounds.x + (resize ? 0 : dx), work.x, Math.max(work.x, work.x + work.width - width))),
    y: Math.round(clamp(bounds.y + (resize ? 0 : dy), work.y, Math.max(work.y, work.y + work.height - height))),
    width, height
  };
}
