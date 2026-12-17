import test from 'node:test';
import assert from 'node:assert/strict';
import { storedBooks, storedBookmarks } from '../src/services/shelfMigration.ts';

test('an empty install stays empty; only exact legacy sample identities are removed', () => {
  const demo = { id: 'demo-book-1', sourceId: 'local-demo', title: '样本', chapters: [] };
  const user = { ...demo, sourceId: 'local-txt' };
  const ordinary = { ...demo, id: 'local-123' };
  assert.deepEqual(storedBooks(null), []);
  assert.deepEqual(storedBooks([null, demo, user, ordinary]), [user, ordinary]);
});

test('sample bookmarks disappear without removing a legitimate matching book', () => {
  const sampleBookmark = { bookId: 'demo-book-2' };
  const userBookmark = { bookId: 'my-book' };
  assert.deepEqual(storedBookmarks([sampleBookmark, userBookmark], []), [userBookmark]);
  assert.deepEqual(storedBookmarks([sampleBookmark], [{ id: 'demo-book-2' }]), [sampleBookmark]);
});
