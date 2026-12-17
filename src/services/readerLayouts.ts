import type { ChameleonModeType } from '../types/reader';

// The UI, keyboard help and last-used placement all use the same eleven modes.
type Layout = { id: Exclude<ChameleonModeType, 'none'>; label: string; description: string; color: string; shortcut?: string };
export const readerLayouts: readonly Layout[] = [
  { id: 'excel', label: '电子表格', description: '工作簿标签、单元格、公式栏和表格视图', color: '#15814a', shortcut: 'Alt+E' },
  { id: 'word', label: '文档工作区', description: '功能区、页码和纸张视图', color: '#3568b3', shortcut: 'Alt+W' },
  { id: 'email', label: '邮件客户端', description: '文件夹、列表和独立预览窗格', color: '#2673bd' },
  { id: 'chat', label: '办公会话', description: '工作区、会话目录和消息面板', color: '#11826f' },
  { id: 'ppt', label: '演示文稿', description: '缩略图、画布及放映控制', color: '#b94b32' },
  { id: 'vscode', label: '代码编辑器', description: '编辑器标签、项目目录和行号', color: '#177dbe', shortcut: 'Alt+C' },
  { id: 'idea', label: '开发工作台', description: '工程导航、编辑区和终端面板', color: '#bb3981', shortcut: 'Alt+I' },
  { id: 'pdf', label: 'PDF 阅读器', description: '页签、文档缩放和侧边导航', color: '#c14947' },
  { id: 'stickynote', label: '桌面便签', description: '便签标题栏、正文和翻页控件', color: '#a47711' },
  { id: 'ticker', label: '迷你单行条', description: '底部窄条，滚动显示正文', color: '#16816a', shortcut: 'Alt+1' },
  { id: 'overlay', label: '透明文字小窗', description: '无底色、置顶，可拖动、缩放和调字号', color: '#6854b7', shortcut: 'Alt+2' },
];

export function readerLayoutById(raw: string | null | undefined) {
  return readerLayouts.find((mode) => mode.id === raw);
}
