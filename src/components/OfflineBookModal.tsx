import { useEffect, useRef, useState } from 'react';
import type { Book, BookSource } from '../types/reader';
import { BookSourceEngine } from '../services/bookSourceEngine';
import { clearOfflineBook, formatOfflineBytes, offlineBookStats, readOfflineChapter, saveOfflineChapter } from '../services/offlineChapters';

export function OfflineBookModal({ book, sources, onClose }: { book: Book; sources: BookSource[]; onClose: () => void }) {
  const [stats, setStats] = useState<{count: number; bytes: number}>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const job = useRef<AbortController | undefined>(undefined);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    let active = true;
    const previous = document.activeElement;
    panel.current?.focus({preventScroll:true});
    offlineBookStats(book.id).then(value => { if (active) setStats(value); }).catch(() => { if (active) setMessage('离线存储不可用。'); });
    return () => {
      active = false;
      job.current?.abort();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
    };
  }, [book.id]);
  const canCache = book.isOnlineSource && !book.isComic && book.chapters.some(chapter => chapter.url && !chapter.isComic);
  async function download(all: boolean) {
    if (busy || job.current || !canCache || !stats) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setConfirmClear(false);
    let downloaded = 0, existing = 0, failed = 0, consecutive = 0;
    const source = sources.find(item => item.id === book.sourceId) ?? { id: book.sourceId, name: book.sourceName, url: book.sourceUrl ?? '', enabled: true };
    const engine = new BookSourceEngine(sources);
    const start = Math.max(0, book.currentChapterIndex);
    const targets = (all ? book.chapters : book.chapters.slice(start, start + 50)).filter(chapter => chapter.url && !chapter.isComic);
    let reason = '';
    try {
      for (const chapter of targets) {
        if (controller.signal.aborted) break;
        setMessage('缓存中：' + (downloaded + existing + failed) + ' / ' + targets.length);
        if (await readOfflineChapter(book, chapter)) { existing++; consecutive = 0; continue; }
        let chapterText: string;
        try {
          chapterText = chapter.content || await engine.fetchChapterContent(chapter.url!, source);
          if (!chapterText.trim() || chapterText.split('\n').filter(line => line.trim()).every(line => /^\s*!\[.*?\]\(/.test(line))) throw new Error('没有文字正文');
        } catch {
          failed++;
          if (++consecutive >= 3) { reason = '连续 3 章无法读取，已停止。'; break; }
          continue;
        }
        if (controller.signal.aborted) break;
        await saveOfflineChapter(book, chapter, chapterText);
        downloaded++;
        consecutive = 0;
        setStats(await offlineBookStats(book.id));
      }
    } catch (error) {
      reason = error instanceof Error && error.message.includes('MiB') ? error.message + '。' : '缓存空间不足或不可写，已停止。';
    } finally {
      job.current = undefined;
      setBusy(false);
      setMessage((controller.signal.aborted ? '已停止。' : reason) + '新增 ' + downloaded + ' 章，已有 ' + existing + ' 章' + (failed ? '，失败 ' + failed + ' 章' : '') + '。');
    }
  }
  async function clear() {
    setConfirmClear(false);
    setBusy(true);
    try {
      await clearOfflineBook(book.id);
      setStats({ count: 0, bytes: 0 });
      setMessage('已清理本书离线缓存。书籍、书签和阅读进度未改动。');
    } catch { setMessage('清理失败，请重试。'); }
    finally { setBusy(false); }
  }
  return (
    <div onClick={() => { if (!busy) onClose(); }} style={{ position: 'absolute', inset: 0, zIndex: 999999, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.55)', padding: 12 }}>
      <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="offline-book-title" className="frosted-panel"
        style={{ width: 'min(390px,100%)', maxHeight: '100%', overflow: 'auto', padding: '14px', display: 'grid', gap: 9 }}
        onClick={event => event.stopPropagation()} onKeyDown={event => {
          event.stopPropagation();
          if (event.key === 'Escape' && !busy) onClose();
          if (event.key !== 'Tab') return;
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
          const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
          event.preventDefault();
          if (buttons.length) buttons[(at < 0 ? (event.shiftKey ? buttons.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length)].focus();
        }}>
        <strong id="offline-book-title">离线阅读 · {book.title}</strong>
        <span>{stats ? '已缓存 ' + stats.count + ' 章 · 正文约 ' + formatOfflineBytes(stats.bytes) : '正在读取缓存信息…'}</span>
        <small style={{color:'var(--text-secondary)'}}>{canCache ? '只缓存文字。每本书上限 24 MiB，合计上限 128 MiB。' : book.isOnlineSource ? '在线漫画暂不缓存图片。' : '本地导入的书籍和漫画已经可以离线打开。'}</small>
        {canCache && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button className="frosted-btn" disabled={busy || !stats} onClick={() => void download(false)}>从当前章缓存 50 章</button>
          <button className="frosted-btn" disabled={busy || !stats} onClick={() => void download(true)}>缓存全书</button>
        </div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {busy && job.current && <button className="frosted-btn" onClick={() => { job.current?.abort(); setMessage('当前请求结束后停止…'); }}>停止下载</button>}
          {!confirmClear ? <button className="frosted-btn" disabled={busy || !stats?.count} onClick={() => setConfirmClear(true)}>清理本书缓存</button>
            : <><button className="frosted-btn" disabled={busy} onClick={() => void clear()}>确认清理</button><button className="frosted-btn" onClick={() => setConfirmClear(false)}>取消清理</button></>}
          <button className="frosted-btn" disabled={busy} onClick={onClose}>关闭</button>
        </div>
        {message && <span role="status">{message}</span>}
      </section>
    </div>
  );
}
