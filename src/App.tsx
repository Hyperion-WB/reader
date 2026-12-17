import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Book,
  Bookmark,
  BookSource,
  ChameleonModeType,
  StealthConfig,
  ThemeConfig
} from './types/reader';
import { StorageService } from './services/storageService';
import { clampReadingProgress, isChapterIndex } from './services/readingPosition';
import { addHistory, currentPlace, HISTORY_KEY, readHistory, resolvePlace, samePlace, type ReadingPlace } from './services/readingHistory';
import { FloatingTabBar } from './components/FloatingTabBar';
import { useWindowPlacement } from './services/windowPlacementMemory';
import { OfflineBookModal } from './components/OfflineBookModal';
import { DesktopTextOverlay } from './components/DesktopTextOverlay';
import { MainReader } from './components/MainReader';
import { ChameleonShell } from './components/ChameleonModes/ChameleonShell';
import { BookSourceEngine } from './services/bookSourceEngine';
import { clearOfflineBook, readOfflineChapter } from './services/offlineChapters';
import { GlassDrawer, type DrawerTab } from './components/GlassDrawer';
import {
  isTauri,
  openLocalFileDialog,
  readLocalBinaryFile,
  registerBossKeyShortcut,
  windowControls
} from './services/tauriBridge';
import { parseUniversalLocalFile } from './services/localFileParser';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import { ReaderHome } from './components/ReaderHome';
import { WindowResizeHandles } from './components/WindowResizeHandles';
import { OnboardingModal } from './components/OnboardingModal';
import { CloseConfirmModal } from './components/CloseConfirmModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import './styles/glass.css';
import './styles/reader-workspace.css';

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
  const [offlineBookId, setOfflineBookId] = useState<string | null>(null);
  const offlineBook = books.find(book => book.id === offlineBookId);
  const [drawerRequest, setDrawerRequest] = useState<{ tab: DrawerTab }>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean; undo?: ReadingPlace } | null>(null);
  const [readingHistory, setReadingHistory] = useState<ReadingPlace[]>(() => {
    try { return readHistory(localStorage.getItem(HISTORY_KEY)); } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(readingHistory)); } catch { /* history remains usable this session */ }
  }, [readingHistory]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timeout = setTimeout(() => setNotice(null), notice.undo ? 6500 : 3500);
    return () => clearTimeout(timeout);
  }, [notice]);
  const [chameleonMode, setChameleonMode] = useState<ChameleonModeType>('none');
  const saveWindowPlacement = useWindowPlacement(chameleonMode);
  const previousLayout = useRef<Exclude<ChameleonModeType, 'overlay'>>('none');
  const selectLayout = useCallback((mode: ChameleonModeType) => {
    if (mode === 'overlay') {
      if (chameleonMode !== 'overlay') previousLayout.current = chameleonMode;
      setIsDrawerOpen(false);
    }
    setChameleonMode(mode);
  }, [chameleonMode]);
  const exitOverlay = useCallback(() => setChameleonMode(previousLayout.current), []);
  useEffect(() => {
    if (chameleonMode !== 'none' && chameleonMode !== 'overlay') {
      try { localStorage.setItem('moyu.reader.last-layout', chameleonMode); } catch { /* optional preference */ }
    }
  }, [chameleonMode]);

  const [isMouseFaded, setIsMouseFaded] = useState(false);
  const [isBossHidden, setIsBossHidden] = useState(false);
  useEffect(() => {
    if (!isDrawerOpen || showOnboarding || showShortcutsModal || showCloseConfirmModal) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setIsDrawerOpen(false);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [isDrawerOpen, showOnboarding, showShortcutsModal, showCloseConfirmModal]);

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

  const overlayActive = chameleonMode === 'overlay';
  useEffect(() => {
    void windowControls.setAlwaysOnTop(overlayActive || stealthConfig.alwaysOnTop).catch(error => {
      console.warn('Could not change window stacking:', error);
    });
    if (overlayActive) void windowControls.setClickThrough(false);
    else if (stealthConfig.clickThrough) void windowControls.setClickThrough(true);
  }, [overlayActive, stealthConfig.alwaysOnTop, stealthConfig.clickThrough]);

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
    if (!activeBookId) return;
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
  }, [isBossHidden, activeBookId]);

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
      if (e.defaultPrevented || e.isComposing) return;
      if (e.altKey && e.code === 'Digit2' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        if (e.repeat) return;
        if (overlayActive) exitOverlay();
        else if (!isDrawerOpen && !showOnboarding && !showShortcutsModal && !showCloseConfirmModal && !offlineBookId) selectLayout('overlay');
        return;
      }
      if (overlayActive) {
        if (!isTauri() && e.altKey && e.key === '`') {
          e.preventDefault();
          void handleBossKeyTrigger();
        }
        return;
      }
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
  }, [stealthConfig, handleBossKeyTrigger, chameleonMode, activeBookId, activeBook?.currentChapterIndex,
    activeBook?.chapters.length, overlayActive, exitOverlay, selectLayout, isDrawerOpen, showOnboarding,
    showShortcutsModal, showCloseConfirmModal, offlineBookId]);

  // Window Close Behavior (Tray vs Exit)
  const handleRequestClose = async () => {
    flushBooks();
    const action = localStorage.getItem('liquid_reader_close_action') || 'ask';
    if (action === 'ask') { setShowCloseConfirmModal(true); return; }
    await saveWindowPlacement();
    if (action === 'tray') void windowControls.hide();
    else if (action === 'exit') void windowControls.close();
    else setShowCloseConfirmModal(true);
  };

  const handleConfirmClose = async (action: 'tray' | 'exit', remember: boolean) => {
    flushBooks();
    if (remember) localStorage.setItem('liquid_reader_close_action', action);
    setShowCloseConfirmModal(false);
    await saveWindowPlacement();
    if (action === 'tray') void windowControls.hide();
    else void windowControls.close();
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
      setNotice({ text: '书架已有此书，已打开原来的阅读进度。' });
      return true;
    }

    // Commit the import to disk before changing visible state, so quota errors
    // cannot show a book that then silently disappears on restart.
    const next = [newBook, ...current];
    if (!StorageService.saveBooks(next)) {
      setNotice({ error: true, text: '书架存储空间不足或不可写，未导入。原有书籍不受影响；可备份后清理空间，或尝试较小的文件。' });
      return false;
    }
    latestBooks.current = next;
    setBooks(next);
    handleSelectBook(newBook.id);
    setNotice({ text: `已加入书架：${newBook.title}` });
    return true;
  };

  const handleDeleteBook = (id: string) => {
    const next = latestBooks.current.filter(book => book.id !== id);
    if (!StorageService.saveBooks(next)) {
      setNotice({ error: true, text: '无法写入书架，没有移除这本书。' });
      return;
    }
    latestBooks.current = next;
    setBooks(next);
    setBookmarks(previous => previous.filter(bookmark => bookmark.bookId !== id));
    setReadingHistory(previous => previous.filter(place => place.bookId !== id));
    void clearOfflineBook(id).catch(() => setNotice({error:true,text:'已移除书籍，但离线缓存清理失败。'}));
    setNotice({ text: '已从书架移除。' });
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

  const handleUpdateLayoutProgress = (percent: number) => {
    if (activeBookId && activeBook) updateBookPosition(activeBookId, activeBook.currentChapterIndex, percent);
  };

  const rememberCurrentPlace = () => {
    const place = currentPlace(activeBook);
    if (!place) return;
    setReadingHistory(previous => addHistory(previous, place));
    setNotice({ text: '已记下跳转前的位置。', undo: place });
  };

  const jumpToChapter = (index: number) => {
    if (!activeBook || !isChapterIndex(index, activeBook.chapters.length)) return;
    if (index === activeBook.currentChapterIndex && activeBook.currentProgressPercent === 0) return;
    rememberCurrentPlace();
    if (index === activeBook.currentChapterIndex) setSeekRevision(value => value + 1);
    handleUpdateBookProgress(index, 0);
  };

  const handleNextChapter = () => { if (activeBook) jumpToChapter(activeBook.currentChapterIndex + 1); };
  const handlePrevChapter = () => { if (activeBook) jumpToChapter(activeBook.currentChapterIndex - 1); };
  const handleJumpChapter = jumpToChapter;

  const handleRestorePlace = (place: ReadingPlace) => {
    const target = resolvePlace(latestBooks.current, place);
    if (!target) { setNotice({ error: true, text: '这个章节已不在书架里，无法返回。' }); return; }
    // Preserve the departure position for forward/back navigation without creating toast loops.
    const departure = currentPlace(activeBook);
    if (departure && !samePlace(departure, place)) setReadingHistory(previous => addHistory(previous, departure));
    updateBookPosition(target.book.id, target.index, place.percent);
    handleSelectBook(target.book.id);
    setSeekRevision(value => value + 1);
    setIsDrawerOpen(false);
    setNotice({ text: '已返回阅读位置。' });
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
      setNotice({ error: true, text: `导入失败：${err.message || err}` });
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
      setNotice({ error: true, text: `导入失败：${err.message || err}` });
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

  const [alternateAttempt, retryAlternate] = useState(0);
  const [alternateText, setAlternateText] = useState<{ key: string; text?: string; error?: string }>();
  const alternateKey = JSON.stringify([activeBook?.id, currentChapter?.id, currentChapter?.url, alternateAttempt]);
  const alternateRemote = chameleonMode !== 'none' && !isBossHidden
    && Boolean(activeBook?.isOnlineSource && !activeBook.isComic && currentChapter?.url && !currentChapter.content);
  useEffect(() => {
    if (!alternateRemote || !activeBook || !currentChapter?.url) return;
    let cancelled = false;
    const source = sources.find(item => item.id === activeBook.sourceId) ?? {
      id: activeBook.sourceId, name: activeBook.sourceName, url: activeBook.sourceUrl ?? '', enabled: true
    };
    readOfflineChapter(activeBook, currentChapter).catch(() => null).then(cached => {
      if (cancelled) return '';
      return cached ?? new BookSourceEngine(sources).fetchChapterContent(currentChapter.url!, source);
    }).then(text => {
      if (!cancelled) setAlternateText({ key: alternateKey, text });
    }).catch(error => {
      if (!cancelled) setAlternateText({ key: alternateKey, error: error instanceof Error ? error.message : '连接书源失败' });
    });
    return () => { cancelled = true; };
  }, [alternateRemote, alternateKey, sources]);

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

  if (chameleonMode !== 'none') {
    const result = alternateText?.key === alternateKey ? alternateText : undefined;
    const chapter = currentChapter && { ...currentChapter, isComic: currentChapter.isComic || activeBook?.isComic,
      content: currentChapter.content || result?.text };
    const readerProps = {
      currentChapter: chapter,
      initialProgressPercent: activeBook?.currentProgressPercent ?? 0,
      onPageProgress: handleUpdateLayoutProgress,
      onExit: overlayActive ? exitOverlay : () => selectLayout('none'),
      onNextChapter: handleNextChapter, onPrevChapter: handlePrevChapter,
      canGoPrev: Boolean(activeBook && activeBook.currentChapterIndex > 0),
      canGoNext: Boolean(activeBook && activeBook.currentChapterIndex + 1 < activeBook.chapters.length),
      isLoading: alternateRemote && !result, error: result?.error,
      onRetry: () => retryAlternate(value => value + 1),
    };
    if (chameleonMode === 'overlay') return <DesktopTextOverlay key={activeBookId ?? 'empty'} {...readerProps} />;
    return <div key={chameleonMode} className="reader-layout-swap"><WindowResizeHandles /><ChameleonShell kind={chameleonMode} {...readerProps} /></div>;
  }

  // Calculate Active Theme & Glass Classes
  const themeClass = `theme-${themeConfig.themePreset} glass-${themeConfig.glassLevel}`;
  const windowOpacity = isMouseFaded ? stealthConfig.mouseLeaveOpacity : 1.0;

  return (
    <div
      className={`app-root reader-workspace ${themeClass}`}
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

      <div style={{ display: 'contents' }} inert={isDrawerOpen || Boolean(offlineBook) || showOnboarding || showCloseConfirmModal || showShortcutsModal}>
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
        onChangeChameleonMode={selectLayout}
        alwaysOnTop={stealthConfig.alwaysOnTop}
        onToggleAlwaysOnTop={() => {
          const newVal = !stealthConfig.alwaysOnTop;
          setStealthConfig((prev) => ({ ...prev, alwaysOnTop: newVal }));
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
            onBeforeComicJump={rememberCurrentPlace}
            themeConfig={themeConfig}
            onUpdateTheme={setThemeConfig}
            onAddBookmark={(bm) => setBookmarks((prev) => [bm, ...prev])}
            onSwitchBookSource={(newBook) => {
              setBooks((prev) => prev.map((b) => (b.id === newBook.id ? newBook : b)));
            }}
          />
        ) : (
          <ReaderHome books={books} onOpen={handleSelectBook}
            onImport={() => { if (isTauri()) void handleImportLocalFile(); else document.getElementById('html5-file-input')?.click(); }}
            onSearch={() => { setDrawerRequest({ tab: 'search' }); setIsDrawerOpen(true); }}
            onLibrary={() => { setDrawerRequest({ tab: 'bookshelf' }); setIsDrawerOpen(true); }} />
        )}
      </div>

      </div>

      <GlassDrawer
        isOpen={isDrawerOpen}
        searchRequest={drawerRequest}
        onClose={() => setIsDrawerOpen(false)}
        books={books}
        activeBook={activeBook}
        activeBookId={activeBookId}
        bookmarks={bookmarks}
        readingHistory={readingHistory}
        onRestorePlace={handleRestorePlace}
        onRemovePlace={place => setReadingHistory(previous => previous.filter(entry => !samePlace(entry, place)))}
        sources={sources}
        themeConfig={themeConfig}
        stealthConfig={stealthConfig}
        onSelectBook={(bookId: string) => {
          handleSelectBook(bookId);
          setIsDrawerOpen(false);
        }}
        onDeleteBook={handleDeleteBook}
        onOpenOffline={id => { setIsDrawerOpen(false); setOfflineBookId(id); }}
        onImportLocal={() => { if (isTauri()) void handleImportLocalFile(); else document.getElementById('html5-file-input')?.click(); }}
        onSelectChapter={(chapterIndex: number) => {
          handleJumpChapter(chapterIndex);
          setIsDrawerOpen(false);
        }}
        onSelectBookmark={(bm: Bookmark) => {
          const target = books.find((book) => book.id === bm.bookId);
          if (!target || !isChapterIndex(bm.chapterIndex, target.chapters.length)) return;
          rememberCurrentPlace();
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
        onChangeChameleonMode={selectLayout}
        onOpenGuide={() => setShowOnboarding(true)}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
        todayReadingMinutes={Math.floor(todayReadingSeconds / 60)}
      />

      {offlineBook && <OfflineBookModal key={offlineBook.id} book={offlineBook} sources={sources} onClose={() => setOfflineBookId(null)} />}

      {notice && <div className="reader-notice" data-error={notice.error || undefined}>
        {notice.error ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
        <span role={notice.error ? 'alert' : 'status'}>{notice.text}</span>
        {notice.undo && <button className="reader-undo-link" onClick={() => { if (notice.undo) handleRestorePlace(notice.undo); }}>返回</button>}
        <button aria-label="关闭提示" onClick={() => setNotice(null)}><X size={16} /></button>
      </div>}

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
