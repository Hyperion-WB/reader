import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, CircleStop, Code2, Columns3, FileText, FolderOpen, Inbox, Mail, Minus, Plus, PanelLeft, MessageCircle, Notebook, Play, Presentation, Sheet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Chapter } from '../../types/reader';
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
  excel: { name: '数据表', heading: '工作表', file: '表格视图', accent: '#167251', unit: '组', count: 16, icon: Sheet },
  word: { name: '文档', heading: '文档视图', file: '本地文档', accent: '#2b5e9e', unit: '页', count: 8, icon: FileText },
  vscode: { name: '代码编辑器', heading: '项目资源', file: 'notes.ts', accent: '#61b7ef', unit: '组', count: 14, icon: Code2 },
  idea: { name: '开发工作台', heading: '项目', file: 'ReadingNotes.java', accent: '#a997f1', unit: '组', count: 14, icon: Code2 },
  pdf: { name: 'PDF 阅读器', heading: '页面', file: '本地预览', accent: '#be453d', unit: '页', count: 8, icon: FileText },
  email: { name: '邮件布局', heading: '邮件预览', file: '本地草稿', accent: '#3168a2', unit: '页', count: 12, icon: Mail },
  chat: { name: '聊天布局', heading: '对话预览', file: '本地对话', accent: '#1a7669', unit: '组', count: 10, icon: MessageCircle },
  ppt: { name: '幻灯片', heading: '幻灯片', file: '本地演示文稿', accent: '#ac4c39', unit: '张', count: 4, icon: Presentation },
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
    if (total > 1) onPageProgress?.(target / (total - 1) * 100);
  }
  const offset = page * mode.count;
  const sections = spans.slice(offset, offset + mode.count);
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
      if (event.key === 'Escape') { event.preventDefault(); onExit(); return; }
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
  const showingRail = hasRail && railExpanded;
  const changeZoom = (delta: number) => setZoom(value => Math.max(75, Math.min(150, value + delta)));
  return (
    <div className={`cm-root cm-${kind}${dark ? ' cm-dark' : ''}`}
      style={{ '--cm-accent': mode.accent, '--cm-copy': (zoom * 0.14) + 'px' } as React.CSSProperties}>
      <header className="cm-header" data-tauri-drag-region>
        <div className="cm-brand"><ModeIcon icon={mode.icon} /><span>{mode.name}</span></div>
        <span className="cm-file" title={mode.file}>{mode.file}</span>
        <div className="cm-spacer" data-tauri-drag-region />
        <button className="cm-button cm-exit" type="button" onClick={onExit} title="返回阅读器（Esc）">
          <ArrowLeft size={16} aria-hidden="true" /><span>返回阅读器</span>
        </button>
      </header>
      {!ticker && kind !== 'stickynote' && <div className="cm-tools">
        {hasRail && <button className="cm-button cm-nav" type="button" aria-label={showingRail ? '收起导航栏' : '展开导航栏'}
          aria-expanded={showingRail} onClick={() => setRailExpanded(value => !value)}><PanelLeft size={16} /></button>}
        {sheet || kind === 'word' || kind === 'ppt'
          ? <div className="cm-ribbon-sections"><span>开始</span><span>{sheet ? '视图' : kind === 'ppt' ? '幻灯片' : '页面布局'}</span></div>
          : code ? <div className="cm-breadcrumb"><FolderOpen size={15} /> workspace <ChevronRight size={13} /> {mode.file}</div>
          : kind === 'email' || kind === 'chat' ? <div className="cm-breadcrumb"><Inbox size={15} /> {kind === 'email' ? '本地邮件' : '本地会话'}</div>
          : <span className="cm-pdf-chrome"><FileText size={15} /> PDF · {page + 1} / {total}</span>}
        <div className="cm-spacer" />
        <button className="cm-button cm-nav" type="button" disabled={zoom <= 75} aria-label="缩小文字" onClick={() => changeZoom(-10)}><Minus size={15} /></button>
        <span className="cm-zoom">{zoom}%</span>
        <button className="cm-button cm-nav" type="button" disabled={zoom >= 150} aria-label="放大文字" onClick={() => changeZoom(10)}><Plus size={15} /></button>
      </div>}
      {sheet && <div className="cm-formula" aria-label="所选单元格内容"><b>A{offset + selectedRow + 1}</b><i>fx</i><span title={sections[selectedRow] || ''}>{sections[selectedRow] || '—'}</span></div>}
      <div className="cm-work">
        {showingRail && <aside className="cm-rail" aria-label={mode.heading}>
          <div className="cm-rail-title">{mode.heading}</div>
          {code ? <>
            <div className="cm-tree"><FolderOpen size={14} /> workspace</div>
            <div className="cm-file-active"><ModeIcon icon={mode.icon} />{mode.file}</div>
          </> : Array.from({ length: railCount }, (_, i) => {
              const number = Math.max(0, Math.min(page - 3, total - railCount)) + i;
              const preview = spans[number * mode.count];
              return <button key={number} type="button" className="cm-page-tile"
                aria-current={page === number ? 'page' : undefined} onClick={() => openPage(number)}>
                {(kind === 'pdf' || kind === 'ppt') && <span className="cm-thumbnail" aria-hidden="true"><span /><span /><span /></span>}
                <span>{kind === 'email' ? '邮件片段' : kind === 'chat' ? '会话片段' : mode.unit} {number + 1}</span>
                {(kind === 'email' || kind === 'chat') && preview && <small>{preview}</small>}
              </button>;
          })}
        </aside>}
        <main className="cm-viewport" tabIndex={0} ref={viewport} aria-label={mode.name}>
          {comic ? <div className="cm-empty"><BookOpen size={28} aria-hidden="true" /><p>当前是漫画章节，请返回阅读器浏览图片。</p><button type="button" className="cm-button" onClick={onExit}>返回阅读器</button></div>
            : isLoading ? <div className="cm-empty" role="status">正在打开章节…</div>
            : error ? <div className="cm-empty" role="alert"><p>{error}</p><button className="cm-button" onClick={onRetry}>重试</button></div>
            : !sections.length ? <div className="cm-empty"><ModeIcon icon={mode.icon} /><p>这一章暂时没有可显示的文字。</p></div>
            : <div key={page} className="cm-page-body">{sheet ? <table className="cm-table"><thead><tr><th scope="col" aria-label="行号" /><th scope="col">A</th><th scope="col" className="cm-table-b">B</th></tr></thead>
                <tbody>{sections.map((text, i) => <tr key={i}><th scope="row">{offset + i + 1}</th><td data-selected={selectedRow === i}><button className="cm-cell" type="button" onClick={() => setSelectedRow(i)}>{text}</button></td><td className="cm-table-b" /></tr>)}</tbody></table>
            : code ? <div className="cm-editor"><div className="cm-editor-tab"><FileText size={14} /> {mode.file}</div><div className="cm-code-comment">// {mode.file} · 只读预览</div>
              {sections.map((text, i) => <div className="cm-code-line" key={i}><span className="cm-line-number" aria-hidden="true">{offset + i + 1}</span><span><span className="cm-code-comment">// </span>{text}</span></div>)}
              </div>
            : <article className={`cm-content${document || kind === 'ppt' ? ' cm-paper' : ''}`}>
              {!ticker && kind !== 'chat' && <h1>{currentChapter?.title || mode.file}</h1>}
              {kind === 'email' && <p className="cm-local"><Mail size={15} /> 本地草稿 · 不会发送邮件</p>}
              {kind === 'chat' && <header className="cm-conversation"><span><MessageCircle size={15} /></span><div><strong>个人笔记</strong><small>本地预览，不发送消息</small></div></header>}
              {sections.map((text, i) => <p className="cm-paragraph" key={i}>{text}</p>)}
              </article>}</div>}
        </main>
      </div>
      <footer className="cm-footer">
        <span className="cm-local-label">{sheet ? "工作表 1" : "只读预览"}</span>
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
