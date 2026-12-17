import { Clock3, CornerUpLeft } from 'lucide-react';
import type { Book } from '../../types/reader';
import { resolvePlace, type ReadingPlace } from '../../services/readingHistory';

export function ReadingHistoryView({ books, entries, onOpen, onRemove }: {
  books: Book[];
  entries: ReadingPlace[];
  onOpen: (place: ReadingPlace) => void;
  onRemove: (place: ReadingPlace) => void;
}) {
  const visible = entries.flatMap(place => {
    const position = resolvePlace(books, place);
    return position ? [{ place, ...position }] : [];
  });
  return <section className="reader-jump-history">
    <p>跳章、打开书签或跳转漫画页之前，会自动记下位置。最多保留 40 条，仅保存在本机。</p>
    {!visible.length ? <div className="reader-shelf-empty"><Clock3 size={29} /><strong>还没有可返回的位置</strong><span>跳到别处后，就可以从这里回去。</span></div>
      : <ul className="smooth-scroll">{visible.map(({ place, book, chapter }) =>
          <li key={JSON.stringify([place.bookId,place.chapterId,place.sourceId,place.chapterUrl,place.percent])}>
            <button className="reader-history-main frosted-btn" onClick={() => onOpen(place)}>
              <CornerUpLeft size={15} />
              <span><strong>{chapter.title}</strong><small>{book.title} · {Math.round(place.percent)}%</small></span>
            </button>
            <button className="reading-soft-button" type="button"
              aria-label={`移除《${book.title}》的这条记录`} onClick={() => onRemove(place)}>移除</button>
          </li>)}</ul>}
  </section>;
}
