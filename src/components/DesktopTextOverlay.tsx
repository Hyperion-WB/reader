import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownUp, ArrowLeft, ChevronLeft, ChevronRight, Grip, Minus, Palette, Plus, RotateCcw } from 'lucide-react';
import type { ChameleonProps } from './ChameleonModes/ChameleonShell';
import { isTauri, windowControls } from '../services/tauriBridge';
import { DEFAULT_OVERLAY_PREFS, limitOverlayFont, OVERLAY_PREFS_KEY, parseOverlayPrefs } from '../services/overlayPreferences';
import { nudgeDesktopOverlay } from '../services/windowPlacementMemory';
import './desktop-text-overlay.css';

export function DesktopTextOverlay(props: ChameleonProps) {
  const [prefs, setPrefs] = useState(() => {
    try { return parseOverlayPrefs(localStorage.getItem(OVERLAY_PREFS_KEY)); }
    catch { return { ...DEFAULT_OVERLAY_PREFS }; }
  });
  useEffect(() => {
    try { localStorage.setItem(OVERLAY_PREFS_KEY, JSON.stringify(prefs)); } catch { /* optional preference */ }
  }, [prefs]);
  const adjust = (delta: number) => setPrefs(saved => ({ ...saved, fontSize: delta ? limitOverlayFont(saved.fontSize + delta) : DEFAULT_OVERLAY_PREFS.fontSize }));
  return <OverlayChapter key={props.currentChapter?.id ?? 'empty'} {...props}
    fontSize={prefs.fontSize} ink={prefs.ink} adjust={adjust}
    flip={() => setPrefs(saved => ({ ...saved, ink: saved.ink === 'light' ? 'dark' : 'light' }))} />;
}

type Extra = { fontSize: number; ink: string; adjust: (delta: number) => void; flip: () => void };

function OverlayChapter({ currentChapter, onExit, onNextChapter, onPrevChapter, canGoPrev, canGoNext, isLoading, error, onRetry, initialProgressPercent = 0, onPageProgress, fontSize, ink, adjust, flip }: ChameleonProps & Extra) {
  const area = useRef<HTMLElement>(null);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const progress = useRef(initialProgressPercent);
  const geometry = useRef({ width: 0, height: 0, scroll: 0 });
  const lastReport = useRef(Math.round(initialProgressPercent));
  const copy = currentChapter?.isComic ? undefined : currentChapter?.content;
  const report = () => {
    const el = area.current;
    if (!el || !copy) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return; // Keep the resume point if wider layout fits the full chapter.
    progress.current = 100 * el.scrollTop / max;
    const rounded = Math.round(progress.current);
    if (rounded !== lastReport.current) {
      lastReport.current = rounded;
      onPageProgress?.(rounded);
    }
  };

  useLayoutEffect(() => {
    if (!copy || !area.current) return;
    const el = area.current;
    const fit = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      const scroll = el.scrollHeight;
      const max = Math.max(0, scroll - height);
      const next = { width, height, scroll };
      const prior = geometry.current;
      if (prior.width === width && prior.height === height && prior.scroll === scroll) return;
      geometry.current = next;
      el.scrollTop = max * progress.current / 100;
    };
    geometry.current = { width: 0, height: 0, scroll: 0 };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [copy, fontSize]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey) return;
      if (event.altKey) {
        const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as const;
        const direction = directions[event.key as keyof typeof directions];
        if (direction && isTauri() && !event.ctrlKey) {
          event.preventDefault();
          nudgeDesktopOverlay(direction, event.shiftKey, () => active.current);
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onExit();
        return;
      }
      if (event.ctrlKey) {
        if (['+', '=', '-', '0'].includes(event.key)) {
          event.preventDefault();
          adjust(event.key === '-' ? -1 : event.key === '0' ? 0 : 1);
        }
        return;
      }
      if ((event.target as Element)?.closest?.('button') && !['[', ']'].includes(event.key)) return;
      if (event.key === '[' && canGoPrev) { event.preventDefault(); onPrevChapter(); }
      else if (event.key === ']' && canGoNext) { event.preventDefault(); onNextChapter(); }
      else if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        const el = area.current;
        if (!el) return;
        event.preventDefault();
        if (event.key === 'Home' || event.key === 'End') el.scrollTop = event.key === 'Home' ? 0 : el.scrollHeight;
        else el.scrollTop += (event.key.endsWith('Up') ? -1 : 1) * (event.key.startsWith('Page') ? el.clientHeight * .86 : fontSize * 1.65);
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [adjust, canGoNext, canGoPrev, fontSize, onExit, onNextChapter, onPrevChapter]);

  return <section className="desktop-overlay" data-ink={ink} aria-label="透明文字小窗">
    <header className="desktop-overlay__tools" aria-label="小窗控制" data-tauri-drag-region>
      {isTauri() && <span className="desktop-overlay__drag" data-tauri-drag-region title="拖动小窗；Alt+方向键移动，Alt+Shift+方向键调整大小"><Grip size={14} aria-hidden="true" /></span>}
      <button type="button" title="上一章（[）" aria-label="上一章" disabled={!canGoPrev} onClick={onPrevChapter}><ChevronLeft size={16} /></button>
      <button type="button" title="下一章（]）" aria-label="下一章" disabled={!canGoNext} onClick={onNextChapter}><ChevronRight size={16} /></button>
      <button type="button" title="缩小文字（Ctrl+-）" aria-label="缩小文字" disabled={fontSize <= 12} onClick={() => adjust(-1)}><Minus size={14} /></button>
      <button type="button" title="还原文字大小（Ctrl+0）" aria-label={`当前字号 ${fontSize}，还原字号`} onClick={() => adjust(0)}>{fontSize}</button>
      <button type="button" title="放大文字（Ctrl++）" aria-label="放大文字" disabled={fontSize >= 40} onClick={() => adjust(1)}><Plus size={14} /></button>
      <button type="button" title="切换深浅文字" aria-label="切换深浅文字" onClick={flip}><Palette size={15} /></button>
      <button type="button" title="返回阅读器（Esc）" aria-label="返回阅读器" onClick={onExit}><ArrowLeft size={16} /></button>
    </header>
    <main ref={area} tabIndex={0} aria-label={currentChapter?.title || '章节文字'} className="desktop-overlay__text"
      onScroll={report} style={{ fontSize }}>
      {copy ? <div>{copy}</div> : <div className="desktop-overlay__empty" role={error ? 'alert' : 'status'}>
        {isLoading ? '正在打开章节…' : error ? <><span>{error}</span> <button type="button" onClick={onRetry}><RotateCcw size={13} /> 重试</button></>
          : currentChapter?.isComic ? '漫画请返回阅读器查看。' : '返回阅读器，打开一本书后即可悬浮阅读。'}
      </div>}
    </main>
    {isTauri() && <div className="desktop-overlay__resize" title="拖动调整大小" aria-hidden="true" onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      void windowControls.startResize('SouthEast');
    }}><ArrowDownUp size={13} /></div>}
  </section>;
}
