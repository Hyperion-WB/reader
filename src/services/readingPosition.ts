/** Shared conversion for stored, mode-independent chapter progress. */
export function clampReadingProgress(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
}

/** Existing page progress records store the visible page as a one-based share. */
export function pageForProgress(progress: number, totalPages: number): number {
  if (totalPages <= 1) return 0;
  return Math.max(0, Math.min(totalPages - 1, Math.ceil(clampReadingProgress(progress) * totalPages / 100 - 0.5) - 1));
}

export function scrollForProgress(progress: number, scrollHeight: number, clientHeight: number): number {
  return Math.max(0, scrollHeight - clientHeight) * clampReadingProgress(progress) / 100;
}

export function isChapterIndex(index: number, total: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < total;
}
