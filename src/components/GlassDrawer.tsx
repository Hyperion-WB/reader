import React, { useState, useEffect, useRef } from 'react';
import { Book, Bookmark, BookSource, ChameleonModeType, StealthConfig, ThemeConfig } from '../types/reader';
import { BookshelfView } from './Drawer/BookshelfView';
import { ReadingHistoryView } from './Drawer/ReadingHistoryView';
import type { ReadingPlace } from '../services/readingHistory';
import { TocView } from './Drawer/TocView';
import { BookmarksView } from './Drawer/BookmarksView';
import { OnlineSearchView } from './Drawer/OnlineSearchView';
import { SourceManagerView } from './Drawer/SourceManagerView';
import { StyleStudioView } from './Drawer/StyleStudioView';
import { StealthConsoleView } from './Drawer/StealthConsoleView';
import { ReadingHeatmapView } from './Drawer/ReadingHeatmapView';
import {
  Clock3,
  Library,
  ListTree,
  Bookmark as BookmarkIcon,
  Search,
  Globe,
  Palette,
  ShieldCheck,
  Flame,
  HelpCircle,
  Keyboard,
  X
} from 'lucide-react';

export type DrawerTab = 'bookshelf' | 'toc' | 'bookmarks' | 'history' | 'search' | 'sources' | 'style' | 'stealth' | 'stats';

interface GlassDrawerProps {
  isOpen: boolean;
  searchRequest?: { tab: DrawerTab };
  onClose: () => void;
  books: Book[];
  activeBook: Book | null;
  activeBookId: string | null;
  bookmarks: Bookmark[];
  readingHistory: ReadingPlace[];
  onRestorePlace: (place: ReadingPlace) => void;
  onRemovePlace: (place: ReadingPlace) => void;
  sources: BookSource[];
  themeConfig: ThemeConfig;
  stealthConfig: StealthConfig;
  onOpenOffline: (id: string) => void;
  onSelectBook: (id: string) => void;
  onDeleteBook: (id: string) => void;
  onImportLocal: () => void;
  onSelectChapter: (index: number) => void;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onAddBookToShelf: (book: Book) => boolean;
  onUpdateSources: (sources: BookSource[]) => void;
  onUpdateTheme: (theme: ThemeConfig) => void;
  onUpdateStealth: (config: StealthConfig) => void;
  onReloadAllData: () => void;
  onUpdateBookCover?: (bookId: string, cover: string) => void;
  onChangeChameleonMode?: (mode: ChameleonModeType) => void;
  onOpenGuide?: () => void;
  onOpenShortcuts?: () => void;
  todayReadingMinutes?: number;
}

export const GlassDrawer: React.FC<GlassDrawerProps> = ({
  isOpen,
  searchRequest,
  onClose,
  books,
  activeBook,
  activeBookId,
  bookmarks,
  readingHistory,
  onRestorePlace,
  onRemovePlace,
  sources,
  themeConfig,
  stealthConfig,
  onSelectBook,
  onOpenOffline,
  onDeleteBook,
  onImportLocal,
  onSelectChapter,
  onSelectBookmark,
  onDeleteBookmark,
  onAddBookToShelf,
  onUpdateSources,
  onUpdateTheme,
  onUpdateStealth,
  onReloadAllData,
  onUpdateBookCover,
  onChangeChameleonMode,
  onOpenGuide,
  onOpenShortcuts,
  todayReadingMinutes
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('bookshelf');
  const dismissRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (searchRequest) setActiveTab(searchRequest.tab);
  }, [searchRequest]);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    const frame = requestAnimationFrame(() => dismissRef.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const navItems: { id: DrawerTab; label: string; icon: React.ReactNode }[] = [
    { id: 'bookshelf', label: '书架', icon: <Library size={13} /> },
    { id: 'toc', label: '目录', icon: <ListTree size={13} /> },
    { id: 'bookmarks', label: '书签', icon: <BookmarkIcon size={13} /> },
    { id: 'history', label: '历史', icon: <Clock3 size={13} /> },
    { id: 'search', label: '搜书', icon: <Search size={13} /> },
    { id: 'sources', label: '书源', icon: <Globe size={13} /> },
    { id: 'style', label: '排版', icon: <Palette size={13} /> },
    { id: 'stealth', label: '摸鱼', icon: <ShieldCheck size={13} /> },
    { id: 'stats', label: '打卡', icon: <Flame size={13} /> }
  ];

  const activeItem = navItems.find(item => item.id === activeTab)!;
  const sections = [
    { title: '阅读', tabs: navItems.slice(0, 4) },
    { title: '发现', tabs: navItems.slice(4, 6) },
    { title: '偏好', tabs: navItems.slice(6) }
  ];

  return (
    <div
      className="reader-drawer-backdrop"
      data-open={isOpen}
      inert={!isOpen}
      aria-hidden={!isOpen}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        pointerEvents: isOpen ? 'auto' : 'none',
        opacity: isOpen ? 1 : 0,
        background: 'rgba(0, 0, 0, 0.45)',
        backdropFilter: 'blur(5px)'
      }}
      onClick={onClose}
    >
      <div className="reader-drawer-panel"
        role="dialog" aria-label="阅读控制中心"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.stopPropagation();
            onClose();
          }
        }}>
        <header className="reading-panel-header">
          <div><span className="reading-eyebrow">阅读空间</span><h2>{activeItem.label}</h2></div>
          <div className="reading-panel-buttons">
            {onOpenShortcuts && <button className="reading-soft-button" title="快捷键" aria-label="快捷键" onClick={onOpenShortcuts}><Keyboard size={17} /></button>}
            {onOpenGuide && <button className="reading-soft-button" title="帮助" aria-label="帮助" onClick={onOpenGuide}><HelpCircle size={17} /></button>}
            <button ref={dismissRef} className="reading-soft-button" title="关闭控制中心" aria-label="关闭控制中心" onClick={onClose}><X size={17} /></button>
          </div>
        </header>
        <div className="reading-panel-grid">
          <nav className="reading-panel-nav" aria-label="阅读控制中心导航">
            {sections.map(section => <div key={section.title}><span>{section.title}</span>
              {section.tabs.map(item => <button key={item.id} type="button" aria-current={item.id === activeTab ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}>{item.icon}<span>{item.label}</span></button>)}
            </div>)}
          </nav>
          <div className="reading-panel-content tauri-no-drag">
          <div className="reading-view-transition" key={activeTab}>
          {activeTab === 'bookshelf' && (
            <BookshelfView
              books={books}
              activeBookId={activeBookId}
              onSelectBook={(id) => {
                onSelectBook(id);
                onClose();
              }}
              onDeleteBook={onDeleteBook}
              onImportLocal={onImportLocal}
              onOpenSearch={() => setActiveTab('search')}
              onOpenOffline={onOpenOffline}
              onUpdateBookCover={onUpdateBookCover}
            />
          )}

          {activeTab === 'toc' && (
            <TocView
              chapters={activeBook?.chapters || []}
              currentChapterIndex={activeBook?.currentChapterIndex || 0}
              onSelectChapter={(idx) => {
                onSelectChapter(idx);
                onClose();
              }}
            />
          )}

          {activeTab === 'bookmarks' && (
            <BookmarksView
              bookmarks={bookmarks}
              activeBookId={activeBookId}
              onSelectBookmark={(bm) => {
                onSelectBookmark(bm);
                onClose();
              }}
              onDeleteBookmark={onDeleteBookmark}
            />
          )}

          {activeTab === 'history' && <ReadingHistoryView books={books} entries={readingHistory} onOpen={onRestorePlace} onRemove={onRemovePlace} />}

          {activeTab === 'search' && (
            <OnlineSearchView
              sources={sources}
              onAddBookToShelf={(book) => {
                if (onAddBookToShelf(book)) onClose();
              }}
            />
          )}

          {activeTab === 'sources' && (
            <SourceManagerView
              sources={sources}
              onUpdateSources={onUpdateSources}
            />
          )}

          {activeTab === 'style' && (
            <StyleStudioView
              themeConfig={themeConfig}
              onUpdateTheme={onUpdateTheme}
            />
          )}

          {activeTab === 'stealth' && (
            <StealthConsoleView
              stealthConfig={stealthConfig}
              onUpdateStealth={onUpdateStealth}
              onReloadAllData={onReloadAllData}
              onChangeChameleonMode={(mode) => {
                onChangeChameleonMode?.(mode);
                onClose();
              }}
            />
          )}

          {activeTab === 'stats' && (
            <ReadingHeatmapView
              todayReadingMinutes={todayReadingMinutes || 0}
            />
          )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
