import type { BookSource, Chapter, SearchResultItem } from '../types/reader';

const WIKI = 'https://zh.wikisource.org';
const GUTENBERG = 'https://www.gutenberg.org';
export const GUTENBERG_ID = 'builtin-project-gutenberg';
export const WIKISOURCE_ID = 'builtin-wikisource-zh';
const works = [
  { title: '红楼梦', page: '紅樓夢', author: '曹雪芹', aliases: ['石头记', '石頭記', '红学'], length: 120 },
  { title: '西游记', page: '西遊記', author: '吴承恩', aliases: ['吳承恩', '孙悟空', '孫悟空'], length: 100 },
  { title: '三国演义', page: '三國演義', author: '罗贯中', aliases: ['羅貫中', '三国', '三國'], length: 120 },
  { title: '水浒传', page: '水滸傳_(100回本)', author: '施耐庵', aliases: ['水滸傳', '水浒', '水滸'], length: 100 },
  { title: '儒林外史', page: '儒林外史', author: '吴敬梓', aliases: ['吳敬梓'], length: 56 },
  { title: '镜花缘', page: '鏡花緣', author: '李汝珍', aliases: ['镜花', '鏡花'], length: 100 },
  { title: '儿女英雄传', page: '兒女英雄傳', author: '文康', aliases: ['儿女英雄', '兒女英雄'], length: 40 },
  { title: '二十年目睹之怪现状', page: '二十年目睹之怪現狀', author: '吴趼人', aliases: ['吳趼人', '怪现状', '怪現狀'], length: 108 },
  { title: '老残游记', page: '老殘遊記', author: '刘鹗', aliases: ['劉鶚', '老残', '老殘'], length: 20 },
] as const;

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s《》「」]+/g, '');
const wikiUrl = (title: string) => WIKI + '/wiki/' + title.split('/').map(encodeURIComponent).join('/');
export const isWikisourceSource = (source: BookSource) => source.id === WIKISOURCE_ID && source.url === WIKI;

export const isGutenbergSource = (source: BookSource) => source.id === GUTENBERG_ID && source.url === GUTENBERG;
export const isPublicDomainSource = (source: BookSource) => isWikisourceSource(source) || isGutenbergSource(source);
const gutenbergWorks = [
  { id: 11, title: '爱丽丝梦游仙境', original: "Alice's Adventures in Wonderland", aliases: ['爱丽丝漫游奇境', '愛麗絲夢遊仙境', 'Alice'] },
  { id: 12, title: '爱丽丝镜中奇遇', original: 'Through the Looking-Glass', aliases: ['爱丽丝镜中世界', '愛麗絲鏡中奇遇', 'Looking Glass', 'Alice'] },
] as const;
const gutenbergUrl = (id: number) => `${GUTENBERG}/cache/epub/${id}/pg${id}-images.html`;

export function parseGutenbergBookUrl(url: string): { base: string; chapterId?: string } | null {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== GUTENBERG || parsed.username || parsed.password || parsed.search) return null;
    const base = gutenbergWorks.map(work => gutenbergUrl(work.id)).find(url => url === parsed.origin + parsed.pathname);
    const chapterId = parsed.hash.slice(1);
    if (!base || (chapterId && !/^(?:chap\d{2}|link2HCH\d{4})$/.test(chapterId))) return null;
    return { base, chapterId: chapterId || undefined };
  } catch { return null; }
}

export function parseGutenbergToc(root: ParentNode, base: string): Chapter[] {
  return [...root.querySelectorAll('div.chapter h2 [id]')].flatMap((anchor, index) => {
    const url = base + '#' + anchor.id;
    if (!parseGutenbergBookUrl(url)) return [];
    const title = anchor.parentElement?.textContent?.replace(/\s+/g, ' ').trim();
    return title ? [{ id: anchor.id, title, url, index, wordCount: 0 }] : [];
  }).map((chapter, index) => ({ ...chapter, index }));
}

export function searchPublicDomainCatalog(keyword: string, source: BookSource): SearchResultItem[] {
  const key = normalize(keyword);
  if (!key) return [];
  if (isGutenbergSource(source)) {
    return gutenbergWorks.filter(work => [work.title, work.original, ...work.aliases, 'Lewis Carroll', '刘易斯·卡罗尔', '英语', '经典'].some(item => normalize(item).includes(key)))
      .map(work => ({
        title: work.title + '（英文）', author: 'Lewis Carroll', category: '公版名著',
        intro: work.original + '。古登堡计划公版英文原文；此书源仅支持桌面客户端。',
        detailUrl: gutenbergUrl(work.id), sourceId: source.id, sourceName: source.name, sourceUrl: source.url
      }));
  }
  return works.filter(work => ['古典名著', '经典', work.title, work.page, work.author, ...work.aliases].some(item => normalize(item).includes(key)))
    .map(work => ({
      title: work.title, author: work.author, category: '公版名著',
      intro: '维基文库公版正文。目录和原文由中文维基文库提供。',
      detailUrl: wikiUrl(work.page), sourceId: source.id, sourceName: source.name, sourceUrl: source.url
    }));
}

export function parseWikiPage(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== WIKI || parsed.username || parsed.password || !parsed.pathname.startsWith('/wiki/') || parsed.search || parsed.hash) return null;
    return decodeURIComponent(parsed.pathname.slice(6));
  } catch { return null; }
}

export function wikiApiUrl(page: string): string {
  return WIKI + '/w/rest.php/v1/page/' + encodeURIComponent(page) + '/html';
}

function wikiChapterNumber(path: string): number {
  const numeric = /^第(\d{1,3})回$/.exec(path);
  if (numeric) return Number(numeric[1]);
  const digits = '一二三四五六七八九';
  const single = /^第([一二三四五六七八九])回$/.exec(path);
  if (single) return digits.indexOf(single[1]) + 1;
  const tens = /^第([二三四五六七八九]?)十([一二三四五六七八九]?)回$/.exec(path);
  return tens ? ((digits.indexOf(tens[1] || '一') + 1) * 10 + (tens[2] ? digits.indexOf(tens[2]) + 1 : 0)) : 0;
}

export function parseWikiToc(root: ParentNode, page: string): Chapter[] {
  const work = works.find(entry => entry.page === page);
  if (!work) return [];
  const entries = new Map<number, { title: string; url: string }>();
  for (const el of root.querySelectorAll('a[href]')) {
    const href = el.getAttribute('href') || '';
    let path: string | null = null;
    try { path = parseWikiPage(new URL(href, WIKI + '/wiki/').href); } catch {}
    if (!path?.startsWith(page + '/')) continue;
    const number = wikiChapterNumber(path.slice(page.length + 1));
    if (number < 1 || number > work.length || entries.has(number)) continue;
    const title = el.textContent?.replace(/\s+/g, ' ').trim() || `第${number}回`;
    entries.set(number, { title, url: wikiUrl(path) });
  }
  return [...entries.entries()].sort(([a], [b]) => a - b).map(([num, entry], index) => ({
    ...entry, index, id: `wiki-ch-${num}`, wordCount: 0
  }));
}
