import { ArrowRight, BookOpen, FolderOpen, Library, Search } from 'lucide-react';
import { Book } from '../types/reader';

interface Props {
  books: Book[];
  onImport: () => void;
  onSearch: () => void;
  onLibrary: () => void;
  onOpen: (id: string) => void;
}
export function ReaderHome({ books, onImport, onSearch, onLibrary, onOpen }: Props) {
  const recent = [...books].sort((a, b) => b.lastReadTime - a.lastReadTime).slice(0, 4);
  return (
    <main className="reading-home smooth-scroll">
      <div className="reading-home-inner">
        <section className="reading-intro" aria-labelledby="reading-home-heading">
          <div className="reading-intro-copy">
            <span className="reading-eyebrow"><span /> 私人阅读空间</span>
            <h1 id="reading-home-heading">今天，读点什么？</h1>
            <p>把喜欢的书留在这里，下次从读到的地方继续。</p>
            <div className="reading-home-actions">
              <button className="reading-action-primary" onClick={onImport}><FolderOpen size={16} /> 导入本地</button>
              <button onClick={onSearch}><Search size={16} /> 在线搜书</button>
            </div>
          </div>
          <div className="reading-emblem" aria-hidden="true"><i /><i /><BookOpen strokeWidth={1.35} /></div>
        </section>
        <section className="reading-home-library" aria-labelledby="reading-home-library">
          <header><div><h2 id="reading-home-library">{recent.length ? '最近阅读' : '你的书架'}</h2><p>{books.length ? `${books.length} 本藏书` : '还没有导入书籍'}</p></div>
            <button className="reading-soft-button" onClick={onLibrary}><Library size={15} /> 打开书架</button>
          </header>
          {recent.length ? <ul>
            {recent.map(book => (
              <li key={book.id}><button onClick={() => onOpen(book.id)}>
                <span className="reading-home-tile-icon"><BookOpen size={16} /></span>
                <span><strong>{book.title}</strong><small>{book.chapters[book.currentChapterIndex]?.title || book.author || '查看目录'}</small></span>
                <ArrowRight size={15} aria-hidden="true" />
              </button></li>
            ))}
          </ul> : <p className="reading-empty-note">支持 TXT、EPUB、Markdown 和 CBZ／ZIP 漫画包。</p>}
        </section>
      </div>
    </main>
  );
}
