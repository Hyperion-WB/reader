import test from 'node:test';
import assert from 'node:assert/strict';
import { clampReadingProgress, isChapterIndex, pageForProgress, scrollForProgress } from '../src/services/readingPosition.ts';

test('scrolling restores a bounded share of the actual range', () => {
  assert.equal(scrollForProgress(65, 2000, 800), 780);
  assert.equal(scrollForProgress(105, 2000, 800), 1200);
  assert.equal(scrollForProgress(40, 500, 800), 0);
  assert.equal(clampReadingProgress(NaN), 0);
});

test('pages round-trip legacy rounded percentages at ordinary chapter sizes', () => {
  for (let total = 2; total <= 100; total++) {
    assert.equal(pageForProgress(0, total), 0);
    for (let page = 0; page < total; page++) {
      assert.equal(pageForProgress(Math.round((page + 1) / total * 100), total), page);
    }
  }
  assert.equal(pageForProgress(100, 2), 1);
  assert.equal(pageForProgress(45, 10), 3);
});

test('stale or malformed bookmark indices are never accepted', () => {
  for (const chapter of [-1, 3, 0.7, NaN, Infinity]) assert.equal(isChapterIndex(chapter, 3), false);
  assert.equal(isChapterIndex(2, 3), true);
});
