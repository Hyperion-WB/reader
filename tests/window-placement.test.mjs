import assert from 'node:assert/strict';
import test from 'node:test';
import { captureWindowPlacement, defaultOverlayPlacement, nudgeWindowBounds, parseWindowPlacement, restoreWindowPlacement } from '../src/services/windowGeometry.ts';

const main = { name: 'main', screenX: 0, screenY: 0, scale: 1,
  work: { x: 0, y: 0, width: 1920, height: 1040 } };
const left = { name: 'side', screenX: -2560, screenY: -400, scale: 1.5,
  work: { x: -2560, y: -370, width: 2560, height: 1410 } };
const keepLeft = { x: -781, y: 240, width: 450, height: 180 };
const lowMain = { x: 1540, y: 975, width: 360, height: 54 };
const savedLeft = captureWindowPlacement(keepLeft, [main, left]);

test('negative coordinates, taskbar inset and exact same-screen placement round trip', () => {
  assert.equal(savedLeft.name, 'side');
  assert.deepEqual(restoreWindowPlacement(savedLeft, [main, left], main), keepLeft);
  assert.deepEqual(restoreWindowPlacement(captureWindowPlacement(lowMain, [main, left]), [main, left]), lowMain);
});

test('unplugged monitor restores to primary and preserves logical window size', () => {
  const restored = restoreWindowPlacement(savedLeft, [main], main);
  assert.equal(restored.width, 300);
  assert.equal(restored.height, 120);
  assert.ok(restored.x >= 0 && restored.x + restored.width <= 1920);
  assert.ok(restored.y >= 0 && restored.y + restored.height <= 1040);
});

test('moving a monitor retains its name and adjusts to changed scale and safe area', () => {
  const moved = { ...left, screenX: 1920, screenY: -200, scale: 1, work: { x: 1946, y: -200, width: 1200, height: 700 } };
  const restored = restoreWindowPlacement(savedLeft, [main, moved], main);
  assert.ok(restored.x >= 1946 && restored.x + restored.width <= 3146);
  assert.equal(restored.width, 300);
  assert.equal(restored.height, 120);
});

test('oversized or partly offscreen visits are clamped, nothing moves with no screens', () => {
  const saved = captureWindowPlacement({ x: -30, y: 920, width: 2150, height: 240 }, [main]);
  assert.deepEqual(restoreWindowPlacement(saved, [main]), { x: 0, y: 800, width: 1920, height: 240 });
  assert.equal(restoreWindowPlacement(saved, []), null);
  assert.equal(captureWindowPlacement({ x: -32000, y: -32000, width: 400, height: 150 }, [main]), null);
});

test('broken or non-finite saved preferences are ignored', () => {
  assert.equal(parseWindowPlacement(null), null);
  assert.equal(parseWindowPlacement({ ...savedLeft, scale: 0 }), null);
  assert.equal(parseWindowPlacement({ ...savedLeft, bounds: { ...keepLeft, x: Infinity } }), null);
});

test('first overlay uses the prior window work area and logical compact size', () => {
  assert.deepEqual(defaultOverlayPlacement([main, left], savedLeft, main), {
    x: -717, y: 713, width: 675, height: 285,
  });
  assert.deepEqual(defaultOverlayPlacement([main], savedLeft, main), { x: 1442, y: 822, width: 450, height: 190 });
  assert.equal(defaultOverlayPlacement([]), null);
});

test('keyboard moves stay on-screen and resizing keeps the minimums', () => {
  const small = { x: 0, y: 0, width: 260, height: 26 };
  assert.deepEqual(nudgeWindowBounds(small, [main], 'left', false), small);
  assert.deepEqual(nudgeWindowBounds(small, [main], 'up', true), small);
  assert.deepEqual(nudgeWindowBounds(small, [main], 'right', true), { ...small, width: 278 });
  assert.deepEqual(nudgeWindowBounds(small, [main], 'down', false), { ...small, y: 18 });
  assert.equal(nudgeWindowBounds(small, [], 'left', false), null);
});
