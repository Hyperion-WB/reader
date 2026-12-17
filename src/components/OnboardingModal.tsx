import { useEffect, useRef } from 'react';
import { BookOpen, FolderOpen, Keyboard, PanelLeft, X } from 'lucide-react';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function OnboardingModal({ isOpen, onClose }: OnboardingModalProps) {
  const dismissRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement;
    dismissRef.current?.focus({ preventScroll: true });
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  }, [isOpen]);

  if (!isOpen) return null;
  return (
    <div className="reading-guide-overlay" onClick={onClose}>
      <section className="reading-guide" role="dialog" aria-modal="true" aria-labelledby="reading-guide-title"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
          if (event.key === 'Tab') {
            event.preventDefault();
            const buttons = event.currentTarget.querySelectorAll('button');
            (document.activeElement === buttons[0] ? buttons[1] : buttons[0])?.focus();
          }
        }}>
        <header>
          <span className="reading-brand-mark"><BookOpen size={18} /></span>
          <button ref={dismissRef} className="reading-soft-button" aria-label="关闭指南" onClick={onClose}><X size={17} /></button>
        </header>
        <h2 id="reading-guide-title">欢迎来到摸鱼阅读</h2>
        <p>书架从空白开始。导入自己的书，或者在线找一本想读的。</p>
        <ul>
          <li><FolderOpen size={17} /><div><strong>导入自己的书</strong><span>支持 TXT、EPUB、Markdown 和漫画压缩包。</span></div></li>
          <li><PanelLeft size={17} /><div><strong>打开控制中心</strong><span>管理书架、跳到章节、打开搜书和调整排版。</span></div></li>
          <li><Keyboard size={17} /><div><strong>按 Alt + M 快速打开菜单</strong><span>阅读外观可从顶栏选择，按 Esc 返回。</span></div></li>
        </ul>
        <button className="reading-soft-button" onClick={onClose}>开始使用</button>
      </section>
    </div>
  );
}
