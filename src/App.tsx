import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Book,
  Chapter,
  Bookmark,
  BookSource,
  ChameleonModeType,
  StealthConfig,
  ThemeConfig
} from './types/reader';
import { StorageService } from './services/storageService';
import { clampReadingProgress, isChapterIndex } from './services/readingPosition';
import { FloatingTabBar } from './components/FloatingTabBar';
import { MainReader } from './components/MainReader';
import { GlassDrawer } from './components/GlassDrawer';
import { ExcelMode } from './components/ChameleonModes/ExcelMode';
import { VSCodeMode } from './components/ChameleonModes/VSCodeMode';
import { IdeaMode } from './components/ChameleonModes/IdeaMode';
import { WordMode } from './components/ChameleonModes/WordMode';
import { PdfMode } from './components/ChameleonModes/PdfMode';
import { EmailMode } from './components/ChameleonModes/EmailMode';
import { ChatMode } from './components/ChameleonModes/ChatMode';
import { PptMode } from './components/ChameleonModes/PptMode';
import { StickyNoteMode } from './components/ChameleonModes/StickyNoteMode';
import { TickerBarMode } from './components/ChameleonModes/TickerBarMode';
import {
  isTauri,
  openLocalFileDialog,
  readLocalBinaryFile,
  registerBossKeyShortcut,
  windowControls
} from './services/tauriBridge';
import { parseUniversalLocalFile } from './services/localFileParser';
import { Upload, Plus } from 'lucide-react';
import { CuteAppIcon } from './components/CuteAppIcon';
import { WindowResizeHandles } from './components/WindowResizeHandles';
import { OnboardingModal } from './components/OnboardingModal';
import { CloseConfirmModal } from './components/CloseConfirmModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import './styles/glass.css';

export default function App() {
  // Main State
  const [books, setBooks] = useState<Book[]>(() => StorageService.getBooks());
  const [showCloseConfirmModal, setShowCloseConfirmModal] = useState<boolean>(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return localStorage.getItem('liquid_reader_has_seen_onboarding_v2') !== 'true';
    } catch {
      return false;
    }
  });
  const [openTabIds, setOpenTabIds] = useState<string[]>(() => {
    const saved = StorageService.getOpenTabs().filter((id) => books.some((book) => book.id === id));
    return StorageService.hasSavedOpenTabs() ? [...new Set(saved)] : books.slice(0, 1).map((book) => book.id);
  });
  const [activeBookId, setActiveBookId] = useState<string | null>(() => {
    const saved = StorageService.getActiveBookId();
    return saved && openTabIds.includes(saved) ? saved : openTabIds[0] ?? null;
  });
  const [seekRevision, setSeekRevision] = useState(0);

  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => StorageService.getThemeConfig());
  const [stealthConfig, setStealthConfig] = useState<StealthConfig>(() =>
    StorageService.getStealthConfig()
  );
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => StorageService.getBookmarks());
  const [sources, setSources] = useState<BookSource[]>(() => StorageService.getSources());

  // UI Transient States
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerSearchRequest, setDrawerSearchRequest] = useState(0);
  const [chameleonMode, setChameleonMode] = useState<ChameleonModeType>('none');
  const [isMouseFaded, setIsMouseFaded] = useState(false);
  const [isBossHidden, setIsBossHidden] = useState(false);

  // Active Book computation
  const activeBook = books.find((b) => b.id === activeBookId) || null;
  const currentChapter =
    activeBook && activeBook.chapters[activeBook.currentChapterIndex]
      ? activeBook.chapters[activeBook.currentChapterIndex]
      : undefined;

  // Sync to Storage on changes
  const latestBooks = useRef(books);
  useEffect(() => {
    latestBooks.current = books;
    const timer = setTimeout(() => StorageService.saveBooks(latestBooks.current), 800);
    return () => clearTimeout(timer);
  }, [books]);

  const flushBooks = useCallback(() => StorageService.saveBooks(latestBooks.current), []);
  useEffect(() => {
    window.addEventListener('pagehide', flushBooks);
    return () => window.removeEventListener('pagehide', flushBooks);
  }, [flushBooks]);

  useEffect(() => {
    StorageService.saveActiveBookId(activeBookId);
  }, [activeBookId]);

  useEffect(() => {
    StorageService.saveOpenTabs(openTabIds);
  }, [openTabIds]);

  useEffect(() => {
    StorageService.saveThemeConfig(themeConfig);
  }, [themeConfig]);

  useEffect(() => {
    StorageService.saveStealthConfig(stealthConfig);
  }, [stealthConfig]);

  useEffect(() => {
    StorageService.saveBookmarks(bookmarks);
  }, [bookmarks]);

  useEffect(() => {
    StorageService.saveSources(sources);
  }, [sources]);

  // Today Active Reading Timer (Tracks reading minutes for stats)
  const [todayReadingSeconds, setTodayReadingSeconds] = useState<number>(() => {
    try {
      const todayKey = `moyu_reading_${new Date().toISOString().slice(0, 10)}`;
      const val = localStorage.getItem(todayKey);
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !isBossHidden) {
        setTodayReadingSeconds((prev) => {
          const next = prev + 5;
          const todayKey = `moyu_reading_${new Date().toISOString().slice(0, 10)}`;
          localStorage.setItem(todayKey, String(next));
          return next;
        });
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [isBossHidden]);

  // Global Boss Key Handler
  const handleBossKeyTrigger = useCallback(async () => {
    if (isTauri()) {
      if (isBossHidden) {
        await windowControls.show();
        setIsBossHidden(false);
      } else {
        await windowControls.hide();
        setIsBossHidden(true);
      }
    } else {
      setIsBossHidden((prev) => !prev);
    }
  }, [isBossHidden]);

  // Register Global Boss Key in Desktop Mode
  useEffect(() => {
    if (stealthConfig.bossKeyShortcut) {
      registerBossKeyShortcut(stealthConfig.bossKeyShortcut, handleBossKeyTrigger);
    }
  }, [stealthConfig.bossKeyShortcut, handleBossKeyTrigger]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // Toggle Menu Drawer on Alt+M
      if (e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        setIsDrawerOpen((prev) => !prev);
      }
      // Toggle Excel Camouflage on Alt+E
      else if (e.altKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        setChameleonMode((prev) => (prev === 'excel' ? 'none' : 'excel'));
      }
      // Toggle Word Camouflage on Alt+W
      else if (e.altKey && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        setChameleonMode((prev) => (prev === 'word' ? 'none' : 'word'));
      }
      // Toggle VS Code Camouflage on Alt+C
      else if (e.altKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setChameleonMode((prev) => (prev === 'vscode' ? 'none' : 'vscode'));
      }
      // Toggle IDEA Camouflage on Alt+I
      else if (e.altKey && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        setChameleonMode((prev) => (prev === 'idea' ? 'none' : 'idea'));
      }
      // Toggle Ticker Bar on Alt+1
      else if (e.altKey && e.key === '1') {
        e.preventDefault();
        setChameleonMode((prev) => (prev === 'ticker' ? 'none' : 'ticker'));
      }
      // Toggle Click Through on Alt+P
      else if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        const newVal = !stealthConfig.clickThrough;
        setStealthConfig((prev) => ({ ...prev, clickThrough: newVal }));
        windowControls.setClickThrough(newVal);
      }
      // Boss key in web fallback
      else if (e.altKey && e.key === '`') {
        e.preventDefault();
        handleBossKeyTrigger();
      }
      // Open Shortcuts Modal on F1 or ?
      else if ((e.key === 'F1' || e.key === '?') && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        setShowShortcutsModal((prev) => !prev);
      }
      // Chapter Navigation Shortcuts: [ and ]
      else if (chameleonMode !== 'none' && e.key === '[' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        handlePrevChapter();
      } else if (chameleonMode !== 'none' && e.key === ']' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        handleNextChapter();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [stealthConfig, handleBossKeyTrigger, chameleonMode, activeBookId, activeBook?.currentChapterIndex, activeBook?.chapters.length]);

  // Window Close Behavior (Tray vs Exit)
  const handleRequestClose = () => {
    flushBooks();
    const action = localStorage.getItem('liquid_reader_close_action') || 'ask';
    if (action === 'tray') {
      windowControls.hide();
    } else if (action === 'exit') {
      windowControls.close();
    } else {
      setShowCloseConfirmModal(true);
    }
  };

  const handleConfirmClose = (action: 'tray' | 'exit', remember: boolean) => {
    flushBooks();
    if (remember) {
      localStorage.setItem('liquid_reader_close_action', action);
    }
    setShowCloseConfirmModal(false);
    if (action === 'tray') {
      windowControls.hide();
    } else {
      windowControls.close();
    }
  };

  // Tab & Book Actions
  const handleSelectBook = (id: string) => {
    setActiveBookId(id);
    if (!openTabIds.includes(id)) {
      setOpenTabIds((prev) => [...prev, id]);
    }
  };

  const handleCloseTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newTabs = openTabIds.filter((tabId) => tabId !== id);
    setOpenTabIds(newTabs);
    if (activeBookId === id) {
      if (newTabs.length > 0) {
        setActiveBookId(newTabs[newTabs.length - 1]);
      } else {
        setActiveBookId(null);
      }
    }
  };

  const handleAddBookToShelf = (newBook: Book): boolean => {
    const current = latestBooks.current;
    const existing = current.find((book) =>
      book.id === newBook.id || (book.title === newBook.title && book.author === newBook.author)
    );
    if (existing) {
      handleSelectBook(existing.id);
      return true;
    }

    // Commit the import to disk before changing visible state, so quota errors
    // cannot show a book that then silently disappears on restart.
    const next = [newBook, ...current];
    if (!StorageService.saveBooks(next)) {
      alert('本机书架存储空间不足或不可写，本次未导入。已有书籍不受影响。请先备份，再清理不需要的书籍或尝试导入更小的文件。');
      return false;
    }
    latestBooks.current = next;
    setBooks(next);
    handleSelectBook(newBook.id);
    return true;
  };

  const handleDeleteBook = (id: string) => {
    setBooks((prev) => prev.filter((b) => b.id !== id));
    setOpenTabIds((prev) => prev.filter((tabId) => tabId !== id));
    if (activeBookId === id) {
      const remaining = openTabIds.filter((tabId) => tabId !== id);
      setActiveBookId(remaining.length > 0 ? remaining[0] : null);
    }
  };

  const updateBookPosition = (id: string, chapterIndex: number, progressPercent: number) => {
    const progress = clampReadingProgress(progressPercent);
    setBooks((prev) => prev.map((book) => {
      if (book.id !== id || !isChapterIndex(chapterIndex, book.chapters.length)) return book;
      if (book.currentChapterIndex === chapterIndex && book.currentProgressPercent === progress) return book;
      return { ...book, currentChapterIndex: chapterIndex, currentProgressPercent: progress, lastReadTime: Date.now() };
    }));
  };

  const handleUpdateBookProgress = (chapterIndex: number, progressPercent: number) => {
    if (activeBookId) updateBookPosition(activeBookId, chapterIndex, progressPercent);
  };

  const handleNextChapter = () => {
    if (!activeBook) return;
    const nextIdx = activeBook.currentChapterIndex + 1;
    if (nextIdx < activeBook.chapters.length) {
      handleUpdateBookProgress(nextIdx, 0);
    }
  };

  const handlePrevChapter = () => {
    if (!activeBook) return;
    const prevIdx = activeBook.currentChapterIndex - 1;
    if (prevIdx >= 0) {
      handleUpdateBookProgress(prevIdx, 0);
    }
  };

  const handleJumpChapter = (index: number) => {
    if (!activeBook) return;
    if (index >= 0 && index < activeBook.chapters.length) {
      if (index === activeBook.currentChapterIndex) setSeekRevision((value) => value + 1);
      handleUpdateBookProgress(index, 0);
    }
  };

  // Send native and browser files through the same format validation and parser.
  const handleImportLocalFile = async () => {
    try {
      const filePath = await openLocalFileDialog([
        { name: '小说与漫画书籍', extensions: ['txt', 'text', 'epub', 'md', 'markdown', 'cbz', 'zip'] }
      ]);
      if (!filePath) return;

      const fileName = filePath.split(/[/\\]/).pop() || '未命名书籍';
      const buffer = await readLocalBinaryFile(filePath);
      const imported = await parseUniversalLocalFile(new File([buffer], fileName));
      if (handleAddBookToShelf(imported)) setIsDrawerOpen(false);
    } catch (err: any) {
      alert(`导入文件失败: ${err.message || err}`);
    }
  };

  // HTML5 Fallback File Picker (Supports all formats)
  const handleHTML5FileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const imported = await parseUniversalLocalFile(file);
      if (handleAddBookToShelf(imported)) setIsDrawerOpen(false);
    } catch (err: any) {
      alert(`导入文件失败: ${err.message || err}`);
    }
  };

  const [isFadeLocked, setIsFadeLocked] = useState(false);

  // Mouse Auto-Fade on Hover Leave (Stealth Feature)
  const handleWindowMouseEnter = () => {
    if (stealthConfig.mouseAutoFade && !isFadeLocked) {
      setIsMouseFaded(false);
    }
  };

  const handleWindowMouseLeave = () => {
    // Dispatch event to auto-close any floating popups or dropdowns immediately
    window.dispatchEvent(new Event('close-all-popups'));

    const activeEl = document.activeElement;
    const isInputFocused =
      activeEl &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.getAttribute('contenteditable') === 'true');

    if (stealthConfig.mouseAutoFade && !isFadeLocked && !isInputFocused) {
      setIsMouseFaded(true);
    }
  };

  // If Boss Key is Triggered in Web Fallback
  if (isBossHidden) {
    return (
      <div
        onClick={handleBossKeyTrigger}
        style={{
          width: '100vw',
          height: '100vh',
          background: 'transparent',
          cursor: 'default'
        }}
      />
    );
  }

  // Chameleon Fullscreen Modes with fallback safeChapter
  const safeChapter: Chapter = currentChapter || {
    id: 'demo-chapter',
    title: '暂无章节',
    content: '暂无章节内容，请在书架选择书籍或导入本地小说开始阅读。',
    index: 0
  };

  if (chameleonMode === 'excel') {
    return (
      <ExcelMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'word') {
    return (
      <WordMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'vscode') {
    return (
      <VSCodeMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'idea') {
    return (
      <IdeaMode
        book={activeBook}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'pdf') {
    return (
      <PdfMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'email') {
    return (
      <EmailMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'chat') {
    return (
      <ChatMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'ppt') {
    return (
      <PptMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'stickynote') {
    return (
      <StickyNoteMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  if (chameleonMode === 'ticker') {
    return (
      <TickerBarMode
        currentChapter={safeChapter}
        onExit={() => setChameleonMode('none')}
        onNextChapter={handleNextChapter}
        onPrevChapter={handlePrevChapter}
      />
    );
  }

  // Calculate Active Theme & Glass Classes
  const themeClass = `theme-${themeConfig.themePreset} glass-${themeConfig.glassLevel}`;
  const windowOpacity = isMouseFaded ? stealthConfig.mouseLeaveOpacity : 1.0;

  return (
    <div
      className={`app-root ${themeClass}`}
      onMouseEnter={handleWindowMouseEnter}
      onMouseLeave={handleWindowMouseLeave}
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '16px',
        border: '1px solid var(--glass-border)',
        boxShadow: 'inset 0 0 0 1px var(--glass-border), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
        background: 'var(--bg-app)',
        backdropFilter: 'blur(var(--glass-blur)) saturate(var(--glass-saturate))',
        WebkitBackdropFilter: 'blur(var(--glass-blur)) saturate(var(--glass-saturate))',
        opacity: windowOpacity,
        transition: `opacity ${stealthConfig.mouseAutoFadeDuration}ms var(--ios-spring)`,
        boxSizing: 'border-box'
      }}
    >
      {/* Frameless Window Edge Resize Handles */}
      <WindowResizeHandles />

      {/* Hidden HTML5 File Input for Web Mode */}
      <input
        id="html5-file-input"
        type="file"
        accept=".txt,.text,.epub,.md,.markdown,.cbz,.zip"
        onChange={handleHTML5FileInput}
        style={{ display: 'none' }}
      />

      {/* Dynamic Liquid Glass Tab Bar with Android Drag Handle */}
      <FloatingTabBar
        books={books}
        openTabIds={openTabIds}
        activeBookId={activeBookId}
        onSelectBook={handleSelectBook}
        onCloseTab={handleCloseTab}
        onOpenNewBook={() => {
          if (isTauri()) {
            handleImportLocalFile();
          } else {
            document.getElementById('html5-file-input')?.click();
          }
        }}
        onToggleDrawer={() => setIsDrawerOpen((prev) => !prev)}
        chameleonMode={chameleonMode}
        onChangeChameleonMode={setChameleonMode}
        alwaysOnTop={stealthConfig.alwaysOnTop}
        onToggleAlwaysOnTop={() => {
          const newVal = !stealthConfig.alwaysOnTop;
          setStealthConfig((prev) => ({ ...prev, alwaysOnTop: newVal }));
          windowControls.setAlwaysOnTop(newVal);
        }}
        isFadeLocked={isFadeLocked}
        onToggleFadeLock={() => setIsFadeLocked((prev) => !prev)}
        onTriggerBossKey={handleBossKeyTrigger}
        onRequestClose={handleRequestClose}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
      />

      {/* Main Reading Workspace or Empty Welcome State */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {activeBook ? (
          <MainReader
            key={`${activeBook.id}:${seekRevision}`}
            book={activeBook}
            sources={sources}
            onUpdateBookProgress={handleUpdateBookProgress}
            onPrevChapter={handlePrevChapter}
            onNextChapter={handleNextChapter}
            onJumpChapter={handleJumpChapter}
            themeConfig={themeConfig}
            onUpdateTheme={setThemeConfig}
            onAddBookmark={(bm) => setBookmarks((prev) => [bm, ...prev])}
            onSwitchBookSource={(newBook) => {
              setBooks((prev) => prev.map((b) => (b.id === newBook.id ? newBook : b)));
            }}
          />
        ) : (
          <div
            className="reader-welcome"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              gap: '18px',
              padding: '24px',
              textAlign: 'center'
            }}
          >
            <CuteAppIcon size={80} />
            <div>
              <div style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
                欢迎使用 摸鱼阅读
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', maxWidth: '340px', lineHeight: '1.5' }}>
                把小说、漫画和书签收进一个安静的阅读空间。
              </div>
            </div>

            <div className="reader-welcome-actions" style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => {
                  if (isTauri()) {
                    handleImportLocalFile();
                  } else {
                    document.getElementById('html5-file-input')?.click();
                  }
                }}
                className="frosted-btn frosted-btn-primary"
                style={{ padding: '8px 16px', fontSize: '13px' }}
              >
                <Upload size={14} />
                <span>导入本地图书</span>
              </button>

              <button
                onClick={() => { setDrawerSearchRequest(value => value + 1); setIsDrawerOpen(true); }}
                className="frosted-btn"
                style={{ padding: '8px 14px', fontSize: '13px' }}
              >
                <Plus size={14} />
                <span>全网搜书 & 书源</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Glassmorphic Side Drawer */}
      <GlassDrawer
        isOpen={isDrawerOpen}
        searchRequest={drawerSearchRequest}
        onClose={() => setIsDrawerOpen(false)}
        books={books}
        activeBook={activeBook}
        activeBookId={activeBookId}
        bookmarks={bookmarks}
        sources={sources}
        themeConfig={themeConfig}
        stealthConfig={stealthConfig}
        onSelectBook={(bookId: string) => {
          handleSelectBook(bookId);
          setIsDrawerOpen(false);
        }}
        onDeleteBook={handleDeleteBook}
        onImportLocal={() => { if (isTauri()) void handleImportLocalFile(); else document.getElementById('html5-file-input')?.click(); }}
        onSelectChapter={(chapterIndex: number) => {
          handleJumpChapter(chapterIndex);
          setIsDrawerOpen(false);
        }}
        onSelectBookmark={(bm: Bookmark) => {
          const target = books.find((book) => book.id === bm.bookId);
          if (!target || !isChapterIndex(bm.chapterIndex, target.chapters.length)) return;
          updateBookPosition(target.id, bm.chapterIndex, bm.progressPercent ?? 0);
          handleSelectBook(target.id);
          setSeekRevision((value) => value + 1);
          setIsDrawerOpen(false);
        }}
        onDeleteBookmark={(id: string) => setBookmarks((prev) => prev.filter((b) => b.id !== id))}
        onAddBookToShelf={handleAddBookToShelf}
        onUpdateSources={setSources}
        onUpdateTheme={setThemeConfig}
        onUpdateStealth={setStealthConfig}
        onReloadAllData={() => {
          setBooks(StorageService.getBooks());
          setSources(StorageService.getSources());
          setThemeConfig(StorageService.getThemeConfig());
          setStealthConfig(StorageService.getStealthConfig());
          setBookmarks(StorageService.getBookmarks());
        }}
        onUpdateBookCover={(bookId: string, cover: string) => {
          setBooks((prev) => prev.map((b) => (b.id === bookId ? { ...b, cover } : b)));
        }}
        onChangeChameleonMode={setChameleonMode}
        onOpenGuide={() => setShowOnboarding(true)}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
        todayReadingMinutes={Math.floor(todayReadingSeconds / 60)}
      />

      {/* Close Action Preference Confirmation Modal (Tray vs Exit) */}
      <CloseConfirmModal
        isOpen={showCloseConfirmModal}
        onCancel={() => setShowCloseConfirmModal(false)}
        onConfirm={handleConfirmClose}
      />

      {/* Global Keyboard Shortcuts Cheatsheet Modal */}
      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      {/* First-Time Welcome & User Onboarding Modal */}
      <OnboardingModal
        isOpen={showOnboarding}
        onClose={() => {
          setShowOnboarding(false);
          try {
            localStorage.setItem('liquid_reader_has_seen_onboarding_v2', 'true');
          } catch {}
        }}
      />
    </div>
  );
}
