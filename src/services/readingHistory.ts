import type { Book } from '../types/reader';
import { clampReadingProgress } from './readingPosition.ts';

export const HISTORY_KEY = 'moyu.reading-jumps.v1';
const MAX_ENTRIES = 40;
export interface ReadingPlace {
  bookId: string;
  chapterId: string;
  sourceId?: string;
  chapterUrl?: string;
  percent: number;
  time: number;
}
export const samePlace = (a: ReadingPlace, b: ReadingPlace) =>
  a.bookId === b.bookId && a.chapterId === b.chapterId && a.sourceId === b.sourceId && a.chapterUrl === b.chapterUrl && Math.abs(a.percent - b.percent) < 0.25;

export function currentPlace(book: Book | null | undefined, time = Date.now()): ReadingPlace | null {
  const chapter = book?.chapters[book.currentChapterIndex];
  return book && chapter?.id ? {
    bookId: book.id, chapterId: chapter.id, ...(book.sourceId ? { sourceId: book.sourceId } : {}), ...(chapter.url ? {chapterUrl: chapter.url} : {}), percent: clampReadingProgress(book.currentProgressPercent), time
  } : null;
}

export function readHistory(raw: string | null): ReadingPlace[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.filter((p): p is ReadingPlace =>
      Boolean(p && typeof p.bookId === 'string' && typeof p.chapterId === 'string'
        && p.bookId && p.chapterId && (p.sourceId === undefined || typeof p.sourceId === 'string')
        && (p.chapterUrl === undefined || typeof p.chapterUrl === 'string') && Number.isFinite(p.percent) && p.percent >= 0 && p.percent <= 100
        && Number.isFinite(p.time))).slice(0, MAX_ENTRIES);
  } catch { return []; }
}

export function addHistory(history: ReadingPlace[], place: ReadingPlace): ReadingPlace[] {
  return [place, ...history.filter(entry => !samePlace(entry, place))].slice(0, MAX_ENTRIES);
}

export function resolvePlace(books: Book[], place: ReadingPlace) {
  const book = books.find(b => b.id === place.bookId && (!place.sourceId || b.sourceId === place.sourceId));
  const index = book?.chapters.findIndex(chapter => place.chapterUrl ? chapter.url === place.chapterUrl : chapter.id === place.chapterId) ?? -1;
  return book && index >= 0 ? { book, index, chapter: book.chapters[index] } : null;
}
