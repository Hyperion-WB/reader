import type { BookSource } from '../types/reader';
import { GUTENBERG_ID, WIKISOURCE_ID } from './publicDomainCatalog.ts';

const LEGACY_BOOK_SOURCES: BookSource[] = [
  {
    id: 'source-69shu',
    name: '69书吧 (推荐聚合)',
    url: 'https://www.69shuba.com',
    enabled: true,
    weight: 100,
    type: 'legado',
    rule: {
      searchUrl: 'https://www.69shuba.com/modules/article/search.php?searchkey={{key}}',
      ruleSearch: {
        bookList: '.newbox ul li, .mybox .rec_list li, .search-list li',
        name: 'h3 a, .bookname a, h2 a@text',
        author: '.label .author, .author@text',
        intro: 'ol, .intro@text',
        coverUrl: 'img@src',
        bookUrl: 'h3 a, .bookname a, h2 a@href',
        latestChapter: '.newchapter a, .latest@text'
      },
      ruleToc: {
        chapterList: '#tools .all li a, #chapterlist li a, .catalog ul li a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '#content, .txtnav, #chaptercontent@text'
      }
    }
  },
  {
    id: 'source-biquge-la',
    name: '新笔趣阁 (经典全本)',
    url: 'https://www.xbiquge.la',
    enabled: true,
    weight: 95,
    type: 'legado',
    rule: {
      searchUrl: 'https://www.xbiquge.la/modules/article/waps.php?searchkey={{key}}',
      ruleSearch: {
        bookList: 'table.grid tr:not(:first-child), .novelslist2 ul li',
        name: 'td:nth-child(1) a, .s2 a@text',
        author: 'td:nth-child(3), .s4@text',
        bookUrl: 'td:nth-child(1) a, .s2 a@href',
        latestChapter: 'td:nth-child(2) a, .s3 a@text'
      },
      ruleToc: {
        chapterList: '#list dd a, .listmain dl dd a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '#content, #htmlContent@text'
      }
    }
  },
  {
    id: 'source-biquge',
    name: '全网笔趣阁 (综合)',
    url: 'https://www.biquge.tv',
    enabled: true,
    weight: 90,
    type: 'legado',
    rule: {
      searchUrl: 'https://www.biquge.tv/modules/article/search.php?searchkey={{key}}',
      ruleSearch: {
        bookList: '#newscontent .l ul li, .novelslist2 ul li',
        name: '.s2 a@text',
        author: '.s4@text',
        bookUrl: '.s2 a@href',
        latestChapter: '.s3 a@text'
      },
      ruleToc: {
        chapterList: '#list dd a, .listmain dl dd a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '#content, #htmlContent@text'
      }
    }
  },
  {
    id: 'source-biqulu',
    name: '笔趣阁源2 (高速)',
    url: 'https://www.biqulu.com',
    enabled: true,
    weight: 88,
    type: 'legado',
    rule: {
      searchUrl: 'https://www.biqulu.com/search.php?keyword={{key}}',
      ruleSearch: {
        bookList: '.result-item, .search-list .item, .bookbox',
        name: 'h3 a, .title a, a.name@text',
        author: '.author, span:nth-child(2)@text',
        intro: '.intro, p.desc@text',
        coverUrl: 'img@src',
        bookUrl: 'h3 a, .title a, a.name@href',
        latestChapter: '.latest a, .update a@text'
      },
      ruleToc: {
        chapterList: '#list dd a, .catalog ul li a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '#content, #chaptercontent@text'
      }
    }
  },
  {
    id: 'source-shucheng',
    name: '飘天文学 (网文大全)',
    url: 'https://www.ptwxz.com',
    enabled: true,
    weight: 85,
    type: 'legado',
    rule: {
      searchUrl: 'https://www.ptwxz.com/modules/article/search.php?searchkey={{key}}',
      ruleSearch: {
        bookList: 'table.grid tr:not(:first-child)',
        name: 'td:nth-child(1) a@text',
        author: 'td:nth-child(3)@text',
        bookUrl: 'td:nth-child(1) a@href',
        latestChapter: 'td:nth-child(2) a@text'
      },
      ruleToc: {
        chapterList: '.centent ul li a, #list dl dd a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '#content@text'
      }
    }
  },
  {
    id: 'source-gudian',
    name: '古典文学名著库 (开放公共源)',
    url: 'https://so.gushiwen.cn',
    enabled: true,
    weight: 80,
    type: 'legado',
    rule: {
      searchUrl: 'https://so.gushiwen.cn/guwen/default.aspx?value={{key}}',
      ruleSearch: {
        bookList: '.sons .cont',
        name: 'p:first-child a b, p:first-child a@text',
        author: '.source a:last-child@text',
        intro: '.contson@text',
        bookUrl: 'p:first-child a@href'
      },
      ruleToc: {
        chapterList: '.bookcont ul li a, .sons .cont a',
        chapterName: 'text',
        chapterUrl: 'href'
      },
      ruleContent: {
        content: '.contson, .sons .cont@text'
      }
    }
  }
];


export const DEFAULT_BOOK_SOURCES: BookSource[] = [
  {
    id: WIKISOURCE_ID,
    name: '中文维基文库 · 古典名著',
    url: 'https://zh.wikisource.org',
    enabled: true,
    weight: 100,
    groupName: '公版书源',
    type: 'api'
  },
  {
    id: GUTENBERG_ID, name: '古登堡计划 · 公版英文（桌面）', url: 'https://www.gutenberg.org',
    enabled: true, weight: 90, groupName: '公版书源', type: 'api'
  }
];

// Run once when upgrading a saved shelf. Keep legacy sources available for saved books
// and explicit opt-in; don't overwrite settings the reader already edited.
export function upgradeBookSources(sources: BookSource[]): BookSource[] {
  const previousDefaults = new Map(LEGACY_BOOK_SOURCES.map(source => [source.id, source]));
  const upgraded = sources.map(source => {
    const previous = previousDefaults.get(source.id);
    const unedited = previous && source.name === previous.name && source.url === previous.url &&
      source.type === previous.type && source.weight === previous.weight &&
      !source.customHeaders && !source.charset && !source.groupName &&
      JSON.stringify(source.rule) === JSON.stringify(previous.rule);
    return unedited ? { ...source, enabled: false } : source;
  });
  return [...DEFAULT_BOOK_SOURCES.filter(source => !upgraded.some(item => item.id === source.id)), ...upgraded];
}
