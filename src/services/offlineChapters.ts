import type { Book, Chapter } from '../types/reader';

const LIMIT = 24 * 1024 * 1024;
const TOTAL_LIMIT = 128 * 1024 * 1024;
interface Total { count: number; bytes: number }
interface Entry { key: string; bookId: string; text: string; bytes: number }
const empty = (): Total => ({ count: 0, bytes: 0 });
const globalKey = ['all-books'];
let opening: Promise<IDBDatabase> | undefined;

function database() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('moyu-offline-chapters', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('chapters', { keyPath: 'key' }).createIndex('book', 'bookId');
      request.result.createObjectStore('totals');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => { opening = undefined; throw error; });
}

function get<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completion(tx: IDBTransaction) {
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('未能写入离线缓存'));
  });
  void done.catch(() => {});
  return done;
}

export function offlineChapterKey(book: Book, chapter: Chapter) {
  return JSON.stringify([book.id, book.sourceId, book.sourceUrl ?? '', chapter.id, chapter.url ?? '']);
}

export async function readOfflineChapter(book: Book, chapter: Chapter): Promise<string | null> {
  const db = await database();
  const entry: Entry | undefined = await get(db.transaction('chapters').objectStore('chapters').get(offlineChapterKey(book, chapter)));
  return entry?.text ?? null;
}

export async function offlineBookStats(bookId: string): Promise<Total> {
  const db = await database();
  return (await get(db.transaction('totals').objectStore('totals').get(bookId))) ?? empty();
}

export async function saveOfflineChapter(book: Book, chapter: Chapter, text: string): Promise<void> {
  if (!text.trim() || text.split('\n').filter(line => line.trim()).every(line => /^\s*!\[.*?\]\(/.test(line))) {
    throw new Error('未找到可缓存的文字正文');
  }
  const db = await database();
  const tx = db.transaction(['chapters', 'totals'], 'readwrite');
  const done = completion(tx);
  const chapters = tx.objectStore('chapters');
  const totals = tx.objectStore('totals');
  const key = offlineChapterKey(book, chapter);
  const bytes = new TextEncoder().encode(text).byteLength;
  const [old, total, combined]: [Entry | undefined, Total | undefined, Total | undefined] =
    await Promise.all([get(chapters.get(key)), get(totals.get(book.id)), get(totals.get(globalKey))]);
  const delta = bytes - (old?.bytes ?? 0);
  const size = (total?.bytes ?? 0) + delta;
  const totalSize = (combined?.bytes ?? 0) + delta;
  if (size > LIMIT || totalSize > TOTAL_LIMIT) {
    tx.abort();
    throw new Error(size > LIMIT ? '这本书已达到 24 MiB 缓存上限' : '离线缓存已达到 128 MiB 总上限');
  }
  chapters.put({ key, bookId: book.id, text, bytes } satisfies Entry);
  totals.put({ count: (total?.count ?? 0) + (old ? 0 : 1), bytes: size }, book.id);
  totals.put({ count: (combined?.count ?? 0) + (old ? 0 : 1), bytes: totalSize }, globalKey);
  await done;
}

export async function clearOfflineBook(bookId: string): Promise<void> {
  const db = await database();
  const tx = db.transaction(['chapters', 'totals'], 'readwrite');
  const done = completion(tx);
  const store = tx.objectStore('chapters');
  const totals = tx.objectStore('totals');
  const [perBook, combined]: [Total | undefined, Total | undefined] =
    await Promise.all([get(totals.get(bookId)), get(totals.get(globalKey))]);
  const cursor = store.index('book').openKeyCursor(IDBKeyRange.only(bookId));
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (row) { store.delete(row.primaryKey); row.continue(); }
  };
  totals.put({ count: Math.max(0, (combined?.count ?? 0) - (perBook?.count ?? 0)), bytes: Math.max(0, (combined?.bytes ?? 0) - (perBook?.bytes ?? 0)) }, globalKey);
  totals.delete(bookId);
  await done;
}
export function formatOfflineBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MiB' : (bytes / 1024).toFixed(1) + ' KiB';
}
