import type { Book } from '../../types/reader';
import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function IdeaMode({ book, ...props }: Omit<ChameleonProps, 'currentChapter'> & { book: Book | null }) {
  return <ChameleonShell kind="idea" currentChapter={book?.chapters[book.currentChapterIndex]} {...props} />;
}
