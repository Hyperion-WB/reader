import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOverlayPrefs, DEFAULT_OVERLAY_PREFS, limitOverlayFont } from '../src/services/overlayPreferences.ts';

test('overlay preferences are independent, bounded, and resilient to invalid storage', () => {
  assert.deepEqual(parseOverlayPrefs(null), DEFAULT_OVERLAY_PREFS);
  assert.deepEqual(parseOverlayPrefs('invalid json'), DEFAULT_OVERLAY_PREFS);
  assert.deepEqual(parseOverlayPrefs('{"fontSize":400,"ink":"dark"}'), { fontSize: 40, ink: 'dark' });
  assert.deepEqual(parseOverlayPrefs('{"fontSize":6,"ink":"theme"}'), { fontSize: 12, ink: 'light' });
  assert.equal(limitOverlayFont(Infinity), 19);
});
