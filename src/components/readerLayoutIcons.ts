import { Activity, AppWindow, Code2, FileBadge, FileSpreadsheet, FileText, Mail, MessageSquare, Presentation, StickyNote, Terminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ChameleonModeType } from '../types/reader';

export const layoutIcons: Record<Exclude<ChameleonModeType, 'none'>, LucideIcon> = {
  excel: FileSpreadsheet, word: FileText, email: Mail, chat: MessageSquare, ppt: Presentation,
  vscode: Code2, idea: Terminal, pdf: FileBadge, stickynote: StickyNote, ticker: Activity, overlay: AppWindow,
};
