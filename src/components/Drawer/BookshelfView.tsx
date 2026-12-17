import React, { useMemo, useState } from 'react';
import { AlignLeft, ArrowDownUp, BookOpen, DownloadCloud, LayoutGrid, List, Palette, Search, Trash2, Upload, X } from 'lucide-react';
import { Book } from '../../types/reader';
import { CoverCustomizerModal } from '../CoverCustomizerModal';

interface BookshelfViewProps {
  books: Book[];
  activeBookId: string | null;
  onSelectBook: (id: string) => void;
  onDeleteBook: (id: string) => void;
  onImportLocal: () => void;
  onOpenSearch: () => void;
  onOpenOffline?: (id: string) => void;
  onUpdateBookCover?: (bookId: string, cover: string) => void;
}

export type BookshelfViewMode = 'grid' | 'list' | 'minimal';
type ShelfOrder = 'recent' | 'title';
const layouts = [
  { id: 'list', label: '列表', Icon: List },
  { id: 'grid', label: '网格', Icon: LayoutGrid },
  { id: 'minimal', label: '极简', Icon: AlignLeft }
] as const;

function preference(key: string): string | null {
  try { return localStorage.getItem('reader.shelf.' + key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem('reader.shelf.' + key, value); } catch { /* Preferences are optional. */ }
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books, activeBookId, onSelectBook, onDeleteBook, onImportLocal, onOpenSearch, onOpenOffline, onUpdateBookCover
}) => {
  const [viewMode, setViewMode] = useState<BookshelfViewMode>(() => {
    const value = preference('layout');
    return value === 'grid' || value === 'minimal' ? value : 'list';
  });
  const [order, setOrder] = useState<ShelfOrder>(() => preference('order') === 'title' ? 'title' : 'recent');
  const [query, setQuery] = useState('');
  const [editingCoverBook, setEditingCoverBook] = useState<Book | null>(null);
  const term = query.trim().toLocaleLowerCase();
  const orderedBooks = useMemo(() => [...books].sort((a, b) =>
    order === 'title'
      ? a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
      : b.lastReadTime - a.lastReadTime
  ), [books, order]);
  const filtered = useMemo(() => orderedBooks.filter(book =>
    !term || book.title.toLocaleLowerCase().includes(term) || (book.author ?? '').toLocaleLowerCase().includes(term)
  ), [orderedBooks, term]);
  const recent = !term ? orderedBooks.reduce<Book | null>((latest, book) =>
    book.lastReadTime > (latest?.lastReadTime ?? 0) ? book : latest, null) : null;

  return (
    <section className="reader-shelf tauri-no-drag" aria-label="我的书架">
      <div className="reader-shelf-actions">
        <button className="frosted-btn frosted-btn-primary" onClick={onImportLocal}><Upload size={15} /> 导入本地</button>
        <button className="frosted-btn" onClick={onOpenSearch}><Search size={15} /> 在线搜书</button>
      </div>
      <div className="reader-shelf-tools">
        <div className="reader-shelf-search">
          <Search size={14} aria-hidden="true" />
          <input className="frosted-input" aria-label="搜索书名或作者" placeholder="书名或作者" value={query}
            onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="清空书架搜索" onClick={() => setQuery('')}><X size={14} /></button>}
        </div>
        <div className="reader-shelf-layout" role="group" aria-label="书架布局">
          {layouts.map(({ id, label, Icon }) => <button key={id} className="frosted-btn"
            aria-label={label} title={label} aria-pressed={viewMode === id} onClick={() => {
              setViewMode(id); savePreference('layout', id);
            }}><Icon size={15} /></button>)}
        </div>
      </div>
      <div className="reader-shelf-summary">
        <span role="status">{term ? `${filtered.length} 项匹配` : `${books.length} 本藏书`}</span>
        {books.length > 1 && <button className="frosted-btn" title="切换书架排序" onClick={() => {
          const next = order === 'recent' ? 'title' : 'recent';
          setOrder(next); savePreference('order', next);
        }}><ArrowDownUp size={13} />{order === 'recent' ? '最近阅读' : '按书名'}</button>}
      </div>
      <div className="reader-shelf-scroll smooth-scroll">
        {recent && <button className="reader-shelf-resume frosted-btn" onClick={() => onSelectBook(recent.id)}>
          <span><BookOpen size={15} /> 继续阅读</span><strong>{recent.title}</strong>
        </button>}
        {filtered.length === 0 ? (
          <div className="reader-shelf-empty">
            <BookOpen size={30} strokeWidth={1.5} />
            <strong>{term ? '没有匹配的书籍' : '书架还是空的'}</strong>
            <span>{term ? '试试其他书名或作者。' : '导入 TXT、EPUB、Markdown 或漫画包，开始阅读。'}</span>
          </div>
        ) : (
          <ul className={`reader-shelf-books reader-shelf-${viewMode}`}>
            {filtered.map(book => {
              const current = book.id === activeBookId;
              const index = Math.min(Math.max(0, book.currentChapterIndex || 0), Math.max(0, book.chapters.length - 1));
              return (
                <li className="reader-shelf-book" key={book.id} data-current={current}>
                  <button className="reader-shelf-open" aria-current={current ? 'true' : undefined} onClick={() => onSelectBook(book.id)}>
                    {viewMode !== 'minimal' && <span className="reader-shelf-cover" aria-hidden="true">
                      {Array.from(book.title)[0] || '书'}
                      {book.cover && <img key={book.cover} src={book.cover} alt="" referrerPolicy="no-referrer" loading="lazy"
                        onError={event => { event.currentTarget.hidden = true; }} />}
                    </span>}
                    <span className="reader-shelf-book-label">
                      <strong title={book.title}>{book.title}</strong>
                      <small>{book.author || '佚名'} · {book.chapters.length ? `${index + 1}/${book.chapters.length} 章` : '未载入目录'}</small>
                    </span>
                  </button>
                  <div className="reader-shelf-book-actions">
                    {book.isOnlineSource && onOpenOffline && <button className="frosted-btn" title="离线阅读"
                      aria-label={'管理《' + book.title + '》的离线缓存'} onClick={() => onOpenOffline(book.id)}><DownloadCloud size={14} /></button>}
                    {onUpdateBookCover && <button className="frosted-btn" title="更换封面" aria-label={`更换《${book.title}》封面`}
                      onClick={() => setEditingCoverBook(book)}><Palette size={14} /></button>}
                    <button className="frosted-btn" title="移出书架" aria-label={`移出《${book.title}》`}
                      onClick={() => { if (confirm(`确定从书架移除《${book.title}》吗？`)) onDeleteBook(book.id); }}><Trash2 size={14} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <CoverCustomizerModal book={editingCoverBook} isOpen={Boolean(editingCoverBook)}
        onClose={() => setEditingCoverBook(null)} onUpdateCover={(id, cover) => onUpdateBookCover?.(id, cover)} />
    </section>
  );
};
