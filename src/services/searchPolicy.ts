import type { BookSource } from '../types/reader';

export function enabledSearchSources(sources: readonly BookSource[]): BookSource[] {
  const picked = new Map<string, BookSource>();
  for (const source of sources) {
    if (!source?.enabled || typeof source.rule?.searchUrl !== 'string' || !source.rule.searchUrl.trim()) continue;
    let endpoint = '';
    if (typeof source.url === 'string') {
      try {
        const url = new URL(source.url);
        endpoint = url.origin + url.pathname.replace(/\/+$/, '') + url.search;
      } catch { endpoint = source.url.trim(); }
    }
    const key = endpoint || source.id;
    if (!picked.has(key)) picked.set(key, source);
  }
  return [...picked.values()];
}

export function searchCompletionMessage(total: number, completed: number, matchCount: number): string {
  const failed = total - completed;
  if (matchCount) return `共找到 ${matchCount} 条结果${failed ? `；${failed} 个书源未响应` : ''}`;
  return '未找到匹配的小说' + (failed ? `；${failed} 个书源未响应，可重试` : '，可以换个关键词');
}
