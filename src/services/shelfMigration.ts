import type { Book, Bookmark } from '../types/reader';

const DEMO_IDS = new Set(['demo-book-1', 'demo-book-2']);
export function isLegacyDemoBook(book: Pick<Book, 'id' | 'sourceId'>): boolean {
  return book.sourceId === 'local-demo' && DEMO_IDS.has(book.id);
}
export function storedBooks(value: unknown): Book[] {
  return Array.isArray(value) ? value.filter((book): book is Book => Boolean(
    book && typeof book.id === 'string' && typeof book.title === 'string' &&
    Array.isArray(book.chapters) && !isLegacyDemoBook(book)
  )) : [];
}
export function storedBookmarks(value: unknown, books: Book[]): Bookmark[] {
  if (!Array.isArray(value)) return [];
  const owned = new Set(books.map(book => book.id));
  return value.filter((bookmark): bookmark is Bookmark =>
    Boolean(bookmark && (owned.has(bookmark.bookId) || !DEMO_IDS.has(bookmark.bookId)))
  );
}
