import test from 'node:test';
import assert from 'node:assert/strict';
import { formatOfflineBytes, offlineChapterKey } from '../src/services/offlineChapters.ts';
test('offline chapters cannot bleed between books or editions', () => {
  const book = { id:'one',sourceId:'a',sourceUrl:'https://source.invalid' };
  const chapter = { id:'first',url:'https://source.invalid/ch/1' };
  const key = offlineChapterKey(book,chapter);
  assert.notEqual(key,offlineChapterKey({...book,id:'two'},chapter));
  assert.notEqual(key,offlineChapterKey({...book,sourceId:'b'},chapter));
  assert.notEqual(key,offlineChapterKey(book,{...chapter,url:'https://source.invalid/ch/2'}));
});
test('sizes are readable in the offline panel', () => {
  assert.equal(formatOfflineBytes(600),'600 B');
  assert.equal(formatOfflineBytes(1536),'1.5 KiB');
  assert.equal(formatOfflineBytes(1048576),'1.0 MiB');
});
