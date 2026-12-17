import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, AlignLeft, AlignJustify, BookOpen, ChevronLeft, ChevronRight, CircleStop, Code2, Columns3, FileText, FolderOpen, Hash, LayoutGrid, List, Maximize2, Search, Type, Inbox, Mail, Minus, Plus, PanelLeft, MessageCircle, Notebook, Play, Presentation, Sheet, Square, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Chapter } from '../../types/reader';
import { isTauri, windowControls } from '../../services/tauriBridge';
import './chameleon.css';

export interface ChameleonProps {
  currentChapter?: Chapter;
  onExit: () => void;
  onNextChapter: () => void;
  onPrevChapter: () => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  isLoading?: boolean;
  error?: string;
  onRetry?: () => void;
  initialProgressPercent?: number;
  onPageProgress?: (percent: number) => void;
}

const modes = {
  excel: { name: '数据表', heading: '工作表', file: '工作簿 1.xlsx', accent: '#167251', unit: '组', count: 16, icon: Sheet },
  word: { name: '文档', heading: '文档视图', file: '文档 1.docx', accent: '#2b5e9e', unit: '页', count: 8, icon: FileText },
  vscode: { name: '代码编辑器', heading: '项目资源', file: 'notes.ts', accent: '#61b7ef', unit: '组', count: 14, icon: Code2 },
  idea: { name: '开发工作台', heading: '项目', file: 'ReadingNotes.java', accent: '#a997f1', unit: '组', count: 14, icon: Code2 },
  pdf: { name: 'PDF 阅读器', heading: '页面', file: '文档预览.pdf', accent: '#be453d', unit: '页', count: 8, icon: FileText },
  email: { name: '邮件布局', heading: '邮件预览', file: '本地草稿', accent: '#3168a2', unit: '页', count: 12, icon: Mail },
  chat: { name: '聊天布局', heading: '对话预览', file: '本地对话', accent: '#1a7669', unit: '组', count: 10, icon: MessageCircle },
  ppt: { name: '幻灯片', heading: '幻灯片', file: '演示文稿 1.pptx', accent: '#ac4c39', unit: '张', count: 4, icon: Presentation },
  stickynote: { name: '便笺', heading: '笔记', file: '本地笔记', accent: '#826316', unit: '张', count: 3, icon: Notebook },
  ticker: { name: '单行阅读', heading: '状态', file: '单行阅读', accent: '#335640', unit: '段', count: 1, icon: Columns3 },
};

export type ChameleonKind = keyof typeof modes;

function chunks(content: string | undefined, ticker: boolean) {
  return (content ?? '').split(ticker ? /(?<=[。！？；!?;])|\r?\n/ : /\r?\n/)
    .map((line) => line.trim()).filter(Boolean)
    .flatMap((line) => {
      if (line.length <= 900 && !ticker) return [line];
      // Retain Unicode code points so a display chunk never splits a surrogate pair.
      const chars = Array.from(line);
      const length = ticker ? 96 : 900;
      const parts: string[] = [];
      for (let i = 0; i < chars.length; i += length) parts.push(chars.slice(i, i + length).join(''));
      return parts;
    });
}

export function ChameleonShell({ kind, ...props }: ChameleonProps & { kind: ChameleonKind }) {
  return <ChapterView key={kind + ':' + (props.currentChapter?.id ?? 'empty')} kind={kind} {...props} />;
}

function ModeIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={17} strokeWidth={1.8} aria-hidden="true" />;
}

function ChapterView({
  kind, currentChapter, onExit, onNextChapter, onPrevChapter, canGoPrev = false, canGoNext = false, isLoading, error, onRetry, initialProgressPercent = 0, onPageProgress,
}: ChameleonProps & { kind: ChameleonKind }) {
  const mode = modes[kind];
  const dark = kind === 'idea' || kind === 'vscode';
  const comic = currentChapter?.isComic || Boolean(currentChapter?.comicImages?.length);
  const ticker = kind === 'ticker';
  const [index, setIndex] = useState<number>();
  const [zoom, setZoom] = useState(100);
  const [railExpanded, setRailExpanded] = useState(true);
  const [selectedRow, setSelectedRow] = useState(0);
  const [menu, setMenu] = useState(false);
  const [compact, setCompact] = useState(false);
  const [justify, setJustify] = useState(false);
  const [showNumbers, setShowNumbers] = useState(true);
  const [gridlines, setGridlines] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedColumn, setSelectedColumn] = useState(0);
  const [playing, setPlaying] = useState(false);
  const viewport = useRef<HTMLElement>(null);
  const spans = useMemo(() => chunks(currentChapter?.content, ticker), [currentChapter?.content, ticker]);
  const total = Math.max(1, Math.ceil(spans.length / mode.count));
  const opening = useRef(Number.isFinite(initialProgressPercent) ? initialProgressPercent : 0);
  const page = Math.min(index ?? Math.round(Math.max(0, Math.min(100, opening.current)) / 100 * (total - 1)), total - 1);
  function openPage(target: number) {
    if (target < 0 || target >= total || target === page) return;
    setIndex(target);
    setSelectedRow(0);
    setSelectedColumn(0);
    if (total > 1) onPageProgress?.(target / (total - 1) * 100);
  }
  const offset = page * mode.count;
  const sections = spans.slice(offset, offset + mode.count);
  const foundPages = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase();
    return keyword ? [...new Set(spans.flatMap((part, i) => part.toLocaleLowerCase().includes(keyword) ? [Math.floor(i / mode.count)] : []))] : [];
  }, [query, spans, mode.count]);
  function moveCell(event: ReactKeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
    const delta = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!delta) return;
    const targetRow = row + delta[0];
    const targetColumn = column + delta[1];
    if (targetRow < 0 || targetRow >= sections.length || targetColumn < 0 || targetColumn > 3) return;
    const target = viewport.current?.querySelector<HTMLButtonElement>(`button[data-cell="${targetRow}:${targetColumn}"]`);
    if (!target || target.offsetParent === null) return;
    event.preventDefault();
    setSelectedRow(targetRow);
    setSelectedColumn(targetColumn);
    target.focus();
  }
  const previous = !comic && (page > 0 || canGoPrev);
  const next = !comic && (page < total - 1 || canGoNext);

  function move(direction: -1 | 1) {
    if (comic) return;
    setPlaying(false);
    const target = page + direction;
    if (target >= 0 && target < total) openPage(target);
    else if (direction === 1 && canGoNext) onNextChapter();
    else if (direction === -1 && canGoPrev) onPrevChapter();
  }

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') { event.preventDefault(); if (menu) setMenu(false); else onExit(); return; }
      if (event.target instanceof Element
        && event.target.closest('button, input, textarea, select, [contenteditable="true"], a')) return;
      if (event.key === 'PageUp' || event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
      if (event.key === 'PageDown' || event.key === 'ArrowRight') { event.preventDefault(); move(1); }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });

  useEffect(() => { if (viewport.current) viewport.current.scrollTop = 0; }, [page]);

  useEffect(() => {
    if (!playing || !ticker || comic || page + 1 >= total) return;
    const timer = window.setTimeout(() => openPage(page + 1), 3500);
    return () => window.clearTimeout(timer);
  }, [playing, ticker, comic, page, total]);

  const isPlaying = playing && page + 1 < total;
  const sheet = kind === 'excel';
  const code = kind === 'idea' || kind === 'vscode';
  const document = kind === 'word' || kind === 'pdf';
  const hasRail = !comic && (kind === 'ppt' || kind === 'pdf' || kind === 'email' || kind === 'chat' || code);
  const railCount = Math.min(total, kind === 'email' || kind === 'chat' ? 9 : 7);
  const windowedPages = Array.from({ length: railCount }, (_, i) => Math.max(0, Math.min(page - 3, total - railCount)) + i);
  const railPages = query.trim() ? foundPages.slice(0, 60) : windowedPages;
  const presenting = kind === 'ppt' && menu;
  const fitWidth = kind === 'pdf' && menu;
  const showingRail = hasRail && railExpanded && !presenting;
  const numericFooter = useMemo(() => new Intl.NumberFormat('zh-CN')
    .format(spans.reduce((sum, line) => sum + line.length, 0)), [spans]);
  const statusLine = sheet ? '就绪 · 工作表 1' : code ? (kind === 'idea' ? 'Java · UTF-8' : 'UTF-8 · LF · TypeScript')
    : kind === 'word' ? '字数 ' + numericFooter : kind === 'pdf' ? '页面视图'
    : kind === 'email' ? '草稿箱' : kind === 'chat' ? '个人会话' : kind === 'ppt' ? (presenting ? '放映视图 · Esc 退出放映' : '普通视图')
    : kind === 'stickynote' ? '本地便笺' : '状态';
  const changeZoom = (delta: number) => setZoom(value => Math.max(75, Math.min(150, value + delta)));
  return (
    <div className={`cm-root cm-${kind}${dark ? ' cm-dark' : ''}${compact ? ' cm-compact' : ''}${justify ? ' cm-justify' : ''}${showNumbers ? '' : ' cm-no-numbers'}${gridlines ? '' : ' cm-no-grid'}${presenting ? ' cm-presenting' : ''}${fitWidth ? ' cm-fit-width' : ''}`}
      style={{ '--cm-accent': mode.accent, '--cm-copy': (zoom * 0.14) + 'px' } as React.CSSProperties}>
      <header className="cm-header" data-tauri-drag-region>
        <div className="cm-brand"><ModeIcon icon={mode.icon} /><span>{mode.name}</span></div>
        <span className="cm-file" title={mode.file}>{mode.file}</span>
        {!ticker && <span className="cm-chrome-note" data-tauri-drag-region>{code ? '工作区' : kind === 'chat' ? '会话' : '只读'}</span>}
        <div className="cm-spacer" data-tauri-drag-region />
        {isTauri() && !ticker ? <div className="cm-window-menu" aria-label="窗口操作">
          <button type="button" title="最小化" aria-label="最小化" onClick={() => void windowControls.minimize()}><Minus size={13} /></button>
          <button type="button" title="切换窗口大小" aria-label="切换窗口大小" onClick={() => void windowControls.toggleMaximize()}><Square size={11} /></button>
          <button type="button" title="退出此外观（Esc）" aria-label="退出此外观" onClick={onExit}><X size={14} /></button>
        </div> : <button className="cm-button cm-exit" type="button" onClick={onExit} title="返回阅读器（Esc）">
          <ArrowLeft size={16} aria-hidden="true" /><span>返回阅读器</span>
        </button>}
      </header>
      {!ticker && kind !== 'stickynote' && <div className="cm-tools">
        {hasRail && <button className="cm-button cm-nav" type="button" aria-label={showingRail ? '收起导航栏' : '展开导航栏'}
          aria-expanded={showingRail} onClick={() => setRailExpanded(value => !value)}><PanelLeft size={16} /></button>}
        {sheet || kind === 'word' || kind === 'ppt'
          ? <div className="cm-ribbon-sections"><button type="button" className="cm-button" aria-pressed={!menu} onClick={() => setMenu(false)}>开始</button><button type="button" className="cm-button" aria-pressed={menu} onClick={() => setMenu(true)}>{sheet ? '视图' : kind === 'ppt' ? '放映视图' : '页面布局'}</button></div>
          : code ? <div className="cm-breadcrumb"><FolderOpen size={15} /> workspace <ChevronRight size={13} /> {mode.file}</div>
          : kind === 'email' || kind === 'chat' ? <div className="cm-breadcrumb"><Inbox size={15} /> {kind === 'email' ? '文件夹 / 草稿箱' : '消息 / 个人笔记'}</div>
          : <span className="cm-pdf-chrome"><FileText size={15} /> {page + 1} / {total}
            <button type="button" className="cm-button" aria-pressed={fitWidth} onClick={() => setMenu(value => !value)}>适合宽度</button>
          </span>}
        <div className="cm-spacer" />
        <button className="cm-button cm-nav" type="button" disabled={zoom <= 75} aria-label="缩小文字" onClick={() => changeZoom(-10)}><Minus size={15} /></button>
        <button className="cm-button cm-zoom" type="button" title="恢复原始大小" onClick={() => setZoom(100)}>{zoom}%</button>
        <button className="cm-button cm-nav" type="button" disabled={zoom >= 150} aria-label="放大文字" onClick={() => changeZoom(10)}><Plus size={15} /></button>
      </div>}
      {(sheet || kind === 'word' || kind === 'ppt' || code) && <div className="cm-commandstrip" aria-label="本地视图工具">
        {sheet && menu ? <button type="button" className="cm-button" aria-pressed={gridlines} onClick={() => setGridlines(value => !value)}><LayoutGrid size={15} /> 网格线</button>
          : code ? <button type="button" className="cm-button" aria-pressed={showNumbers} onClick={() => setShowNumbers(value => !value)}><Hash size={15} /> 行号</button>
          : presenting ? <button type="button" className="cm-button" onClick={() => setMenu(false)}><CircleStop size={15} /> 结束放映</button>
          : menu ? <button type="button" className="cm-button" aria-pressed={justify} onClick={() => setJustify(value => !value)}>{justify ? <AlignJustify size={15} /> : <AlignLeft size={15} />} 两端对齐</button>
          : <button type="button" className="cm-button" onClick={() => setZoom(100)}><Type size={15} /> 原始字号</button>}
        <span className="cm-tool-divider" />
        <button type="button" className="cm-button" aria-pressed={compact} onClick={() => setCompact(value => !value)}>{compact ? <Maximize2 size={15} /> : <List size={15} />} 紧凑显示</button>
      </div>}
      {sheet && <div className="cm-formula" aria-label="所选单元格内容"><b>{String.fromCharCode(65 + selectedColumn)}{offset + selectedRow + 1}</b><i>fx</i><span title={!selectedColumn ? sections[selectedRow] || '' : ''}>{!selectedColumn && sections[selectedRow] || '—'}</span></div>}
      <div className="cm-work">
        {showingRail && <aside className="cm-rail" aria-label={mode.heading}>
          <div className="cm-rail-title">{mode.heading}</div>
          {code ? <>
            <div className="cm-tree"><FolderOpen size={14} /> workspace</div>
            <div className="cm-file-active"><ModeIcon icon={mode.icon} />{mode.file}</div>
          </> : <>
            <label className="cm-rail-search"><Search size={13} aria-hidden="true" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索本章" aria-label="搜索本章" /></label>
            {query.trim() && railPages.length === 0 && <small className="cm-rail-title" role="status">没有匹配内容</small>}
            {railPages.map((number) => {
              const preview = spans[number * mode.count];
              return <button key={number} type="button" className="cm-page-tile"
                aria-current={page === number ? 'page' : undefined} onClick={() => openPage(number)}>
                {(kind === 'pdf' || kind === 'ppt') && <span className="cm-thumbnail" aria-hidden="true"><span /><span /><span /></span>}
                <span>{kind === 'email' ? '邮件片段' : kind === 'chat' ? '会话片段' : mode.unit} {number + 1}</span>
                {(kind === 'email' || kind === 'chat') && preview && <small>{preview}</small>}
              </button>;
          })}
            {foundPages.length > railPages.length && <small className="cm-rail-title">仅显示前 {railPages.length} 项</small>}
          </>}
        </aside>}
        <main className="cm-viewport" tabIndex={0} ref={viewport} aria-label={mode.name}>
          {comic ? <div className="cm-empty"><BookOpen size={28} aria-hidden="true" /><p>当前是漫画章节，请返回阅读器浏览图片。</p><button type="button" className="cm-button" onClick={onExit}>返回阅读器</button></div>
            : isLoading ? <div className="cm-empty" role="status">正在打开章节…</div>
            : error ? <div className="cm-empty" role="alert"><p>{error}</p><button className="cm-button" onClick={onRetry}>重试</button></div>
            : !sections.length ? <div className="cm-empty"><ModeIcon icon={mode.icon} /><p>这一章暂时没有可显示的文字。</p></div>
            : <div key={page} className="cm-page-body">{sheet ? <table className="cm-table"><thead><tr><th scope="col" aria-label="行号" /><th scope="col">A</th>{['B','C','D'].map(column => <th key={column} scope="col" className="cm-table-b">{column}</th>)}</tr></thead>
                <tbody>{sections.map((text, i) => <tr key={i}><th scope="row">{offset + i + 1}</th>{[0, 1, 2, 3].map(column => <td key={column} className={column ? 'cm-table-b' : undefined} data-selected={selectedRow === i && selectedColumn === column}><button className="cm-cell" type="button" data-cell={i + ':' + column} aria-pressed={selectedRow === i && selectedColumn === column} onKeyDown={event => moveCell(event, i, column)} aria-label={column ? String.fromCharCode(65 + column) + (offset + i + 1) + '，空白' : undefined} onClick={() => { setSelectedRow(i); setSelectedColumn(column); }}>{column === 0 ? text : ''}</button></td>)}</tr>)}</tbody></table>
            : code ? <div className="cm-editor"><div className="cm-editor-tab"><FileText size={14} /> {mode.file}</div><div className="cm-code-comment">// {mode.file} · 只读预览</div>
              {sections.map((text, i) => <div className="cm-code-line" key={i}><span className="cm-line-number" aria-hidden="true">{offset + i + 1}</span><span><span className="cm-code-comment">// </span>{text}</span></div>)}
              </div>
            : <article className={`cm-content${document || kind === 'ppt' ? ' cm-paper' : ''}`}>
              {!ticker && kind !== 'chat' && <h1>{currentChapter?.title || mode.file}</h1>}
              {kind === 'email' && <div className="cm-mail-envelope"><div className="cm-mail-avatar"><Mail size={18} /></div><div><strong>本地草稿</strong><small>收件人：未添加</small></div><span>草稿 {page + 1}</span></div>}
              {kind === 'chat' && <header className="cm-conversation"><span><MessageCircle size={15} /></span><div><strong>个人笔记</strong><small>收藏与草稿</small></div></header>}
              {sections.map((text, i) => <p className="cm-paragraph" key={i}>{text}</p>)}
              </article>}</div>}
        </main>
      </div>
      <footer className="cm-footer">
        <span className="cm-local-label">{statusLine}</span>
        <div className="cm-spacer" />
        {ticker && <button className="cm-button cm-nav" type="button" disabled={page + 1 >= total} aria-label={isPlaying ? '暂停' : '自动播放'}
          onClick={() => setPlaying(!isPlaying)}>{isPlaying ? <CircleStop size={16} /> : <Play size={16} />}</button>}
        <button className="cm-button cm-nav" type="button" aria-label={page ? '上一' + mode.unit : '上一章'} disabled={!previous}
          onClick={() => move(-1)}><ChevronLeft size={17} /></button>
        <span className="cm-index" role={isPlaying ? undefined : "status"} data-tauri-drag-region>{page + 1} / {total} {mode.unit}</span>
        <button className="cm-button cm-nav" type="button" aria-label={page < total - 1 ? '下一' + mode.unit : '下一章'} disabled={!next}
          onClick={() => move(1)}><ChevronRight size={17} /></button>
      </footer>
    </div>
  );
}
