import { useCallback, useEffect, useRef } from 'react';
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi';
import { availableMonitors, getCurrentWindow, primaryMonitor, type Monitor } from '@tauri-apps/api/window';
import type { ChameleonModeType } from '../types/reader';
import { isTauri } from './tauriBridge';
import { captureWindowPlacement, defaultOverlayPlacement, nudgeWindowBounds, parseWindowPlacement, restoreWindowPlacement, type Display, type WindowPlacement } from './windowGeometry';

const prefix = 'moyu.window-placement.v1.';
const display = (m: Monitor): Display => ({
  name: m.name, screenX: m.position.x, screenY: m.position.y, scale: m.scaleFactor,
  work: { x: m.workArea.position.x, y: m.workArea.position.y, width: m.workArea.size.width, height: m.workArea.size.height }
});

function read(mode: ChameleonModeType) {
  try { return parseWindowPlacement(JSON.parse(localStorage.getItem(prefix + mode) ?? 'null')); }
  catch { return null; }
}

function write(mode: ChameleonModeType, value: WindowPlacement) {
  try { localStorage.setItem(prefix + mode, JSON.stringify(value)); } catch { /* optional preference */ }
}

function start(initial: ChameleonModeType) {
  const win = getCurrentWindow();
  let applied: ChameleonModeType | undefined;
  let requested = initial;
  let stopped = false;
  let restoring = false;
  let preOverlayMaximized: ChameleonModeType | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> = Promise.resolve();
  const listeners: (() => void)[] = [];
  const blocked = async () => (await Promise.all([win.isMaximized(), win.isMinimized(), win.isFullscreen()])).some(Boolean);
  const enqueue = (task: () => Promise<void>) => {
    pending = pending.then(() => stopped ? undefined : task()).catch(err => console.warn('Window placement not available:', err));
    return pending;
  };

  async function capture(mode: ChameleonModeType) {
    if (await blocked()) return;
    const [position, size, monitors] = await Promise.all([win.outerPosition(), win.innerSize(), availableMonitors()]);
    if (stopped || await blocked()) return;
    const placement = captureWindowPlacement({ x: position.x, y: position.y, width: size.width, height: size.height }, monitors.map(display));
    if (placement) write(mode, placement);
  }

  function changeMode(target: ChameleonModeType) {
    requested = target;
    clearTimeout(timeout);
    return enqueue(async () => {
      if (requested !== target || applied === target) return;
      restoring = true;
      try {
        if (target === 'overlay' && applied !== undefined && await win.isMaximized()) {
          preOverlayMaximized = applied;
          await win.unmaximize();
        }
        if (applied !== undefined) await capture(applied).catch(() => {});
        if (stopped || requested !== target) return;
        // The transparent overlay, like the ticker, never becomes the default size of another layout.
        const saved = read(target) ?? ((applied === 'ticker' || applied === 'overlay') && target !== 'overlay' && target !== 'ticker' ? read('none') : null);
        if ((saved || target === 'overlay') && !(await win.isMinimized()) && !(await win.isFullscreen())) {
          const [monitors, primary] = await Promise.all([availableMonitors(), primaryMonitor().catch(() => null)]);
          const displays = monitors.map(display);
          const primaryDisplay = primary ? display(primary) : undefined;
          const fit = saved ? restoreWindowPlacement(saved, displays, primaryDisplay)
            : defaultOverlayPlacement(displays, applied ? read(applied) : null, primaryDisplay);
          if (stopped || requested !== target) return;
          if (fit) {
            if (await win.isMaximized()) await win.unmaximize();
            // Move to the receiving monitor before applying its DPI-adjusted size.
            await win.setPosition(new PhysicalPosition(fit.x, fit.y));
            await win.setSize(new PhysicalSize(fit.width, fit.height));
            await win.setPosition(new PhysicalPosition(fit.x, fit.y));
          }
        }
        if (applied === 'overlay' && target !== 'overlay') {
          const maximize = preOverlayMaximized === target;
          preOverlayMaximized = undefined;
          if (maximize) await win.maximize();
        }
        applied = target;
      } catch (err) {
        if (!stopped && requested === target) applied = target;
        throw err;
      } finally { restoring = false; }
    });
  }

  function save() {
    clearTimeout(timeout);
    return enqueue(async () => {
      if (applied !== undefined && applied === requested && !restoring) await capture(applied);
    });
  }

  function touched() {
    if (stopped || restoring || applied === undefined || applied !== requested) return;
    clearTimeout(timeout);
    timeout = setTimeout(() => { void save(); }, 240);
  }

  for (const listening of [win.onResized(touched), win.onMoved(touched)]) {
    void listening.then(unlisten => stopped ? unlisten() : listeners.push(unlisten)).catch(() => {});
  }
  void changeMode(initial);
  return {
    changeMode,
    save,
    stop: () => {
      stopped = true;
      clearTimeout(timeout);
      listeners.forEach(remove => remove());
    }
  };
}

export function useWindowPlacement(mode: ChameleonModeType) {
  const controller = useRef<ReturnType<typeof start> | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    if (controller.current) void controller.current.changeMode(mode);
    else controller.current = start(mode);
  }, [mode]);
  useEffect(() => () => { controller.current?.stop(); controller.current = null; }, []);
  return useCallback(() => controller.current?.save() ?? Promise.resolve(), []);
}

type Nudge = Parameters<typeof nudgeWindowBounds>[2];
let pendingNudge: Promise<void> = Promise.resolve();
export function nudgeDesktopOverlay(direction: Nudge, resize: boolean, stillActive: () => boolean) {
  if (!isTauri()) return;
  pendingNudge = pendingNudge.then(async () => {
    if (!stillActive()) return;
    const win = getCurrentWindow();
    const [position, size, monitors] = await Promise.all([win.outerPosition(), win.innerSize(), availableMonitors()]);
    const fit = nudgeWindowBounds({ x: position.x, y: position.y, width: size.width, height: size.height }, monitors.map(display), direction, resize);
    if (!fit || !stillActive()) return;
    if (fit.width !== size.width || fit.height !== size.height) await win.setSize(new PhysicalSize(fit.width, fit.height));
    if (stillActive() && (fit.x !== position.x || fit.y !== position.y)) await win.setPosition(new PhysicalPosition(fit.x, fit.y));
  }).catch(error => console.warn('Cannot adjust overlay window:', error));
}
