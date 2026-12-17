import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Book, BookSource, SearchResultItem } from '../../types/reader';
import { BookSourceEngine, type SourceCheckKind } from '../../services/bookSourceEngine';
import { enabledSearchSources } from '../../services/searchPolicy';
import { isPublicDomainSource, searchPublicDomainCatalog } from '../../services/publicDomainCatalog';
import { Search, Loader2, BookPlus, Library } from 'lucide-react';

interface OnlineSearchViewProps {
  sources: BookSource[];
  onAddBookToShelf: (book: Book) => void;
}

export const OnlineSearchView: React.FC<OnlineSearchViewProps> = ({
  sources,
  onAddBookToShelf
}) => {
  const [keyword, setKeyword] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loadingBookUrl, setLoadingBookUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [bookError, setBookError] = useState<string>('');

  const engine = useMemo(() => new BookSourceEngine(sources), [sources]);
  const pending = useRef<AbortController | null>(null);
  const pendingBook = useRef<symbol | null>(null);
  const presets = useMemo(() => enabledSearchSources(sources).filter(isPublicDomainSource)
    .flatMap(source => searchPublicDomainCatalog('经典', source)), [sources]);
  useEffect(() => () => {
    pending.current?.abort();
    pendingBook.current = null;
  }, []);
  function browsePresets() {
    pending.current?.abort();
    pending.current = null;
    setIsSearching(false);
    setKeyword('');
    setBookError('');
    setResults(presets);
    setStatusMessage(`内置书目 · ${presets.length} 部公版小说`);
  }
  function cancelSearch() {
    pending.current?.abort();
    pending.current = null;
    setIsSearching(false);
    setStatusMessage('搜索已停止，保留已找到的结果');
  }

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!keyword.trim()) return;

    pending.current?.abort();
    const own = new AbortController();
    pending.current = own;
    setIsSearching(true);
    setBookError('');
    setResults([]);
    const active = enabledSearchSources(sources).length;
    setStatusMessage(active ? `正在检索 ${active} 个已启用的书源…` : '没有启用可搜索的书源');
    const checks: SourceCheckKind[] = [];

    try {
      const searchResults = await engine.searchAcrossSources(keyword, streaming => {
        if (pending.current === own) setResults(streaming);
      }, undefined, own.signal, (_source, check) => { checks.push(check.kind); });
      if (pending.current !== own) return;
      setResults(searchResults);
      const count = (kind: SourceCheckKind) => checks.filter(check => check === kind).length;
      const labels = {network: '请求失败', 'search-rule': '搜索规则异常', uncertain: '结果无法确认', cooldown: '暂缓重试（30 秒）', unsupported: '仅桌面端可用'} as const;
      const partial = (Object.keys(labels) as Array<keyof typeof labels>).filter(kind => count(kind)).map(kind => count(kind) + ' 个' + labels[kind]).join('；');
      const summary = searchResults.length ? '共找到 ' + searchResults.length + ' 条结果'
        : count('empty') ? count('empty') + ' 个书源确认未搜到匹配书籍'
        : '未能确认是否有匹配书籍';
      setStatusMessage(partial ? summary + '；' + partial : summary);
    } catch (err) {
      if (pending.current === own) setStatusMessage(err instanceof Error ? err.message : '搜索失败，请重试');
    } finally {
      if (pending.current === own) {
        pending.current = null;
        setIsSearching(false);
      }
    }
  };

  const handleSelectResult = async (item: SearchResultItem) => {
    if (pendingBook.current) return;
    const own = Symbol();
    pendingBook.current = own;
    setBookError('');
    setLoadingBookUrl(item.detailUrl);
    try {
      const source = sources.find((s) => s.id === item.sourceId) || {
        id: item.sourceId,
        name: item.sourceName,
        url: item.sourceUrl,
        enabled: true
      };

      const chapters = await engine.fetchToc(item.detailUrl, source);
      if (pendingBook.current !== own) return;
      if (chapters.length === 0) {
        setBookError(`《${item.title}》打开了书页，但目录规则没有提取出章节。可重试或选择其他书源。`);
        return;
      }

      const newBook: Book = {
        id: `online-book-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: item.title,
        author: item.author,
        cover: item.cover,
        intro: item.intro,
        sourceId: item.sourceId,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        detailUrl: item.detailUrl,
        chapters,
        currentChapterIndex: 0,
        currentProgressPercent: 0,
        lastReadTime: Date.now(),
        isOnlineSource: true
      };

      onAddBookToShelf(newBook);
    } catch (err: unknown) {
      if (pendingBook.current === own) {
        setBookError(`《${item.title}》暂时打不开：${err instanceof Error ? err.message : '加载目录失败'}。可点“加入书架并阅读”重试。`);
      }
    } finally {
      if (pendingBook.current === own) {
        pendingBook.current = null;
        setLoadingBookUrl(null);
      }
    }
  };

  return (
    <div className="tauri-no-drag" style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0px', minHeight: 0, overflow: 'hidden', gap: '10px' }}>
      {/* Search Input Bar */}
      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '8px', padding: '2px 2px 4px 2px', flexShrink: 0 }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)'
            }}
          />
          <input
            type="text"
            aria-label="搜书名或作者"
            placeholder="搜书名或作者，例如：红楼梦、西游记"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="frosted-input"
            style={{ paddingLeft: '34px' }}
          />
        </div>
        <button
          type={isSearching ? 'button' : 'submit'}
          onClick={isSearching ? cancelSearch : undefined}
          className="frosted-btn frosted-btn-primary"
          style={{ padding: '0 16px', minWidth: '78px', borderRadius: '12px', flexShrink: 0 }}
        >
          {isSearching ? '停止' : '搜索'}
        </button>
      </form>

      {presets.length > 0 && (
        <button type="button" className="frosted-btn" onClick={browsePresets}
          style={{ alignSelf: 'flex-start', flexShrink: 0, gap: '6px' }}>
          <Library size={14} aria-hidden="true" /> 浏览内置书目
        </button>
      )}
      {bookError && <p role="alert" style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)' }}>{bookError}</p>}

      {/* Status Bar */}
      {statusMessage && (
        <div role="status"
          style={{
            fontSize: '12px',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0
          }}
        >
          {isSearching && <Loader2 size={12} className="animate-spin" />}
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Results List */}
      <div
        className="smooth-scroll tauri-no-drag"
        style={{
          flex: '1 1 0px',
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          paddingRight: '2px',
          paddingBottom: '48px',
          boxSizing: 'border-box'
        }}
      >
        {results.map((item, idx) => {
          const isLoadingThis = loadingBookUrl === item.detailUrl;

          return (
            <div
              key={`${item.sourceId}-${item.detailUrl}-${idx}`}
              className="frosted-panel"
              style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                borderRadius: '14px',
                background: 'var(--glass-surface)',
                border: '1px solid var(--glass-border)'
              }}
            >
              {/* Cover with no-referrer bypass and stylish gradient fallback */}
              <div
                style={{
                  width: '54px',
                  height: '74px',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  position: 'relative',
                  background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.8) 0%, rgba(139, 92, 246, 0.8) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '12px',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                  border: '1px solid var(--glass-border)'
                }}
              >
                {item.cover && (
                  <img
                    src={item.cover}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1 }}
                  />
                )}
                <span style={{ zIndex: 0, textAlign: 'center', padding: '4px', lineHeight: 1.2, wordBreak: 'break-all' }}>
                  {item.title.slice(0, 4)}
                </span>
              </div>

              {/* Info */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
                      {item.title}
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        padding: '1px 6px',
                        borderRadius: '6px',
                        background: 'rgba(0,0,0,0.15)',
                        color: 'var(--accent-color)'
                      }}
                    >
                      {item.sourceName}
                    </span>
                  </div>

                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    作者：{item.author}
                  </div>

                  {item.latestChapter && (
                    <div
                      style={{
                        fontSize: '11px',
                        color: 'var(--text-muted)',
                        marginTop: '2px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      最新：{item.latestChapter}
                    </div>
                  )}
                </div>

                <div style={{ marginTop: '8px' }}>
                  <button
                    disabled={loadingBookUrl !== null}
                    onClick={() => handleSelectResult(item)}
                    className="frosted-btn frosted-btn-primary"
                    style={{ padding: '5px 12px', fontSize: '12px', borderRadius: '10px' }}
                  >
                    {isLoadingThis ? (
                      <>
                        <Loader2 size={12} className="animate-spin" />
                        <span>正在解析章节...</span>
                      </>
                    ) : (
                      <>
                        <BookPlus size={12} />
                        <span>加入书架并阅读</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
