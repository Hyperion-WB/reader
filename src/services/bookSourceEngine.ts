import { BookSource, Chapter, SearchResultItem } from '../types/reader';
import { universalFetch, decodeResponseText, isTauri } from './tauriBridge';
import { isGutenbergSource, isPublicDomainSource, isWikisourceSource, parseGutenbergBookUrl, parseGutenbergToc, parseWikiPage, parseWikiToc, searchPublicDomainCatalog, wikiApiUrl } from './publicDomainCatalog';
import { enabledSearchSources } from './searchPolicy';

export type SourceCheckKind = 'ok' | 'empty' | 'network' | 'search-rule' | 'toc-rule' | 'uncertain' | 'cooldown' | 'unsupported';
export interface SourceCheck { kind: SourceCheckKind; ms: number; detail?: string }
const sourceFailures = new Map<string, number>();
const COOLDOWN_MS = 30_000;

export class BookSourceEngine {
  private sources: BookSource[] = [];
  private gutenbergCache = new Map<string, Document>();
  private contentCache = new Map<string, string>(); // url -> text

  constructor(initialSources: BookSource[] = []) {
    this.sources = initialSources;
  }

  public setSources(sources: BookSource[]) {
    this.sources = sources;
  }

  public getSources(): BookSource[] {
    return this.sources;
  }

  // Resolve relative URLs accurately
  public static resolveUrl(relativeUrl: string, baseUrl: string): string {
    if (!relativeUrl) return baseUrl;
    const cleanRel = relativeUrl.trim();
    if (cleanRel.startsWith('//')) {
      return `https:${cleanRel}`;
    }
    if (cleanRel.startsWith('http://') || cleanRel.startsWith('https://')) {
      return cleanRel;
    }
    try {
      return new URL(cleanRel, baseUrl).href;
    } catch {
      if (cleanRel.startsWith('/')) {
        const match = baseUrl.match(/^(https?:\/\/[^\/]+)/i);
        return match ? `${match[1]}${cleanRel}` : cleanRel;
      }
      return `${baseUrl.replace(/\/+$/, '')}/${cleanRel.replace(/^\/+/, '')}`;
    }
  }

  // Extract text or attribute using rule format e.g. "h3 a@text", "a@href", "img@src", "$.name"
  public static extractByRule(container: Element | Document, ruleStr?: string): string {
    if (!ruleStr) return '';
    try {
      const parts = ruleStr.split('@');
      const selector = parts[0].trim();
      const attr = parts[1]?.trim()?.toLowerCase() || 'text';

      let targetEl: Element | null = null;
      if (selector === '' || selector === 'text' || selector === 'href' || selector === 'src') {
        targetEl = container as Element;
      } else {
        const selectors = selector.split(',');
        for (const s of selectors) {
          try {
            targetEl = container.querySelector(s.trim());
            if (targetEl) break;
          } catch {}
        }
      }

      if (!targetEl) return '';

      if (attr === 'href') {
        return targetEl.getAttribute('href') || (targetEl as HTMLAnchorElement).href || '';
      } else if (attr === 'src') {
        return (
          targetEl.getAttribute('src') ||
          targetEl.getAttribute('data-src') ||
          targetEl.getAttribute('data-original') ||
          targetEl.getAttribute('data-echo') ||
          targetEl.getAttribute('data-lazy-src') ||
          targetEl.getAttribute('data-cfsrc') ||
          (targetEl as HTMLImageElement).src ||
          ''
        );
      } else if (attr === 'html') {
        return targetEl.innerHTML || '';
      } else {
        return targetEl.textContent?.trim() || '';
      }
    } catch {
      return '';
    }
  }

  // Helper to extract value from nested JSON object using dot or JSONPath notation
  private static extractFromJson(item: any, keyNames: string[]): string {
    if (!item || typeof item !== 'object') return '';
    for (const k of keyNames) {
      if (!k) continue;
      const cleanKey = k.replace(/^\$\.?/, '').trim();
      if (cleanKey.includes('.')) {
        const parts = cleanKey.split('.');
        let cur = item;
        for (const p of parts) {
          if (cur && typeof cur === 'object' && p in cur) {
            cur = cur[p];
          } else {
            cur = undefined;
            break;
          }
        }
        if (cur !== undefined && cur !== null && typeof cur !== 'object') {
          return String(cur).trim();
        }
      } else if (cleanKey in item && item[cleanKey] !== undefined && item[cleanKey] !== null) {
        if (typeof item[cleanKey] !== 'object') {
          return String(item[cleanKey]).trim();
        }
      }
    }
    return '';
  }

  // Convert Legado 3.0 Book Source JSON to unified BookSource model
  public static parseLegadoSource(rawJson: any, defaultGroupName?: string): BookSource[] {
    const list = Array.isArray(rawJson) ? rawJson : [rawJson];
    const results: BookSource[] = [];

    for (const item of list) {
      if (!item) continue;
      const name = item.bookSourceName || item.name || '未命名书源';
      const url = item.bookSourceUrl || item.url || '';
      if (!url) continue;

      const groupName = defaultGroupName?.trim() || item.bookSourceGroup || item.groupName || '默认导入组';
      const ruleSearch = item.ruleSearch || {};
      const ruleToc = item.ruleToc || {};
      const ruleContent = item.ruleBookContent || item.ruleContent || {};

      results.push({
        id: `source-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        url,
        enabled: item.enabled !== false,
        groupName,
        weight: item.weight || item.customOrder || 50,
        type: 'legado',
        rule: {
          searchUrl: item.searchUrl || '',
          ruleSearch: {
            bookList: ruleSearch.bookList || ruleSearch.authorList || '',
            name: ruleSearch.name || ruleSearch.bookName || '',
            author: ruleSearch.author || '',
            intro: ruleSearch.intro || '',
            coverUrl: ruleSearch.coverUrl || '',
            bookUrl: ruleSearch.bookUrl || '',
            latestChapter: ruleSearch.latestChapter || ''
          },
          ruleToc: {
            chapterList: ruleToc.chapterList || '',
            chapterName: ruleToc.chapterName || '',
            chapterUrl: ruleToc.chapterUrl || ''
          },
          ruleContent: {
            content: ruleContent.content || ''
          }
        },
        customHeaders: typeof item.header === 'string' ? undefined : item.header
      });
    }
    return results;
  }

  // Multi-source Parallel Search Aggregator with streaming callback & per-source timeout
  public async searchAcrossSources(
    keyword: string,
    onProgress?: (results: SearchResultItem[]) => void,
    onFinish?: (total: number, completed: number) => void,
    signal?: AbortSignal,
    onCheck?: (source: BookSource, check: SourceCheck) => void,
    forceCheck = false
  ): Promise<SearchResultItem[]> {
    const cleanKeyword = keyword.trim();
    if (!cleanKeyword) return [];

    const candidateSources = enabledSearchSources(this.sources).sort((a, b) => Number(isPublicDomainSource(b)) - Number(isPublicDomainSource(a)));
    if (!candidateSources.length) throw new Error('未启用可搜索的书源。请先在书源管理中启用或导入书源。');
    signal?.throwIfAborted();
    const aggregatedResults: SearchResultItem[] = [];
    const seenTitles = new Set<string>();
    let completed = 0;
    const deadline = Date.now() + 9000;
    const searchSource = async (source: BookSource) => {
      if (signal?.aborted) return;
      const started = Date.now();
      const key = JSON.stringify([source.id, source.url, source.rule?.searchUrl, source.rule?.ruleSearch]);
      let reachedBody = false;
      function report(kind: SourceCheckKind, detail?: string) {
        if (signal?.aborted) return;
        if (kind === 'ok' || kind === 'empty') { completed++; sourceFailures.delete(key); }
        if (kind === 'network' || kind === 'search-rule') {
          if (sourceFailures.size >= 512) sourceFailures.delete(sourceFailures.keys().next().value!);
          sourceFailures.set(key, Date.now() + COOLDOWN_MS);
        }
        onCheck?.(source, {kind, detail, ms: Date.now() - started});
      }
      if (!forceCheck && (sourceFailures.get(key) ?? 0) > started) { report('cooldown'); return; }
      if (!forceCheck && deadline - started < 200 && !isPublicDomainSource(source)) { report('uncertain','已到本轮搜索时限'); return; }
      try {
        if (isPublicDomainSource(source)) {
          if (isGutenbergSource(source) && !isTauri()) { report('unsupported','仅支持桌面客户端'); return; }
          const hits = isGutenbergSource(source) && !isTauri() ? [] : searchPublicDomainCatalog(cleanKeyword, source);
          for (const hit of hits) {
            const uniqueKey = `${hit.title.toLowerCase()}-${hit.author.toLowerCase()}`;
            if (!seenTitles.has(uniqueKey)) {
              seenTitles.add(uniqueKey);
              aggregatedResults.push(hit);
            }
          }
          report(hits.length ? 'ok' : 'empty');
          if (hits.length) onProgress?.([...aggregatedResults]);
          return;
        }
        let rawSearchRule = source.rule?.searchUrl || '';
        if (!rawSearchRule) { report('search-rule','缺少搜索地址'); return; }

        let method = 'GET';
        let requestBody: any = undefined;
        let requestHeaders: Record<string, string> = {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'application/json, text/html, application/xhtml+xml, */*',
          ...source.customHeaders
        };

        let targetUrl = rawSearchRule;

        // Helper to replace keyword placeholders
        const replaceKeyword = (str: string, kw: string, encode = true) => {
          const val = encode ? encodeURIComponent(kw) : kw;
          return str
            .replace(/\{\{\s*(?:key|keyword|searchKey|searchkey|search_key|name|title|kw|wd|q)\s*\}\}/gi, val)
            .replace(/\{\s*(?:key|keyword|searchKey|searchkey|search_key|name|title|kw|wd|q)\s*\}/gi, val)
            .replace(/%s/g, val);
        };

        // Parse Legado POST / JSON options format: url,{"method":"POST","body":...}
        if (targetUrl.includes(',{')) {
          const splitIdx = targetUrl.indexOf(',{');
          const urlPart = targetUrl.slice(0, splitIdx).trim();
          const optPart = targetUrl.slice(splitIdx + 1).trim();
          targetUrl = urlPart;
          try {
            const opts = JSON.parse(optPart);
            if (opts.method) method = String(opts.method).toUpperCase();
            if (opts.headers) Object.assign(requestHeaders, opts.headers);
            if (opts.body) {
              if (typeof opts.body === 'string') {
                requestBody = replaceKeyword(opts.body, cleanKeyword, true);
              } else {
                requestBody = replaceKeyword(JSON.stringify(opts.body), cleanKeyword, false);
              }
            }
          } catch {}
        } else if (targetUrl.includes('@post->')) {
          const parts = targetUrl.split('@post->');
          targetUrl = parts[0].trim();
          method = 'POST';
          requestBody = replaceKeyword(parts[1]?.trim() || '', cleanKeyword, true);
          requestHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
        }

        // Replace keyword placeholders in URL
        targetUrl = replaceKeyword(targetUrl, cleanKeyword, true);

        // Resolve relative URL
        targetUrl = BookSourceEngine.resolveUrl(targetUrl, source.url);

        // Apply the timeout to the headers AND the body; aborting is forwarded to each source.
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal?.addEventListener('abort', cancel, { once: true });
        if (signal?.aborted) cancel();
        const timeoutId = setTimeout(cancel, forceCheck ? 5000 : Math.max(200, Math.min(6500, deadline - Date.now())));
        let responseText: string;
        try {
          const response = await universalFetch(targetUrl, {
            method, headers: requestHeaders, body: requestBody, signal: controller.signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          responseText = await decodeResponseText(response);
          controller.signal.throwIfAborted();
          reachedBody = true;
        } finally {
          clearTimeout(timeoutId);
          signal?.removeEventListener('abort', cancel);
        }
        if (!responseText.trim()) { report('uncertain','站点返回空白页面'); return; }
        let explicitEmpty = false;
        let foundRecord = false;
        let selectorFailed = false;

        const sourceResults: SearchResultItem[] = [];

        // Check if response is JSON
        let isJson = false;
        let jsonData: any = null;
        if (responseText.trim().startsWith('{') || responseText.trim().startsWith('[')) {
          try {
            jsonData = JSON.parse(responseText);
            isJson = true;
          } catch {}
        }

        if (isJson && jsonData) {
          // Parse JSON Books List
          let rawList: any[] | undefined;
          if (Array.isArray(jsonData)) {
            rawList = jsonData;
          } else if (Array.isArray(jsonData.data)) {
            rawList = jsonData.data;
          } else if (Array.isArray(jsonData.list)) {
            rawList = jsonData.list;
          } else if (Array.isArray(jsonData.books)) {
            rawList = jsonData.books;
          } else if (Array.isArray(jsonData.result)) {
            rawList = jsonData.result;
          } else if (Array.isArray(jsonData.results)) {
            rawList = jsonData.results;
          } else if (jsonData.data && Array.isArray(jsonData.data.list)) {
            rawList = jsonData.data.list;
          } else if (jsonData.data && Array.isArray(jsonData.data.books)) {
            rawList = jsonData.data.books;
          }

          explicitEmpty = rawList?.length === 0;
          selectorFailed = !rawList;
          for (const item of rawList ?? []) {
            if (!item || typeof item !== 'object') continue;

            const title = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.name || '',
              'name',
              'book_name',
              'bookName',
              'title',
              'articlename',
              'Name'
            ]);
            const author = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.author || '',
              'author',
              'author_name',
              'authorName',
              'writer',
              'Author'
            ]);
            const bookUrl = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.bookUrl || '',
              'url',
              'book_url',
              'bookUrl',
              'detail_url',
              'link',
              'id',
              'bookId'
            ]);
            const cover = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.coverUrl || '',
              'cover',
              'cover_url',
              'coverUrl',
              'img',
              'image',
              'pic'
            ]);
            const intro = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.intro || '',
              'intro',
              'desc',
              'description',
              'summary',
              'abstract'
            ]);
            const latestChapter = BookSourceEngine.extractFromJson(item, [
              source.rule?.ruleSearch?.latestChapter || '',
              'latest_chapter',
              'latestChapter',
              'lastChapter',
              'last_chapter'
            ]);

            if (title) {
              let fullBookUrl = bookUrl;
              if (fullBookUrl && !fullBookUrl.startsWith('http://') && !fullBookUrl.startsWith('https://')) {
                if (fullBookUrl.startsWith('/')) {
                  fullBookUrl = BookSourceEngine.resolveUrl(fullBookUrl, source.url);
                } else if (/^\d+$/.test(fullBookUrl)) {
                  fullBookUrl = `${source.url}/book/${fullBookUrl}`;
                } else {
                  fullBookUrl = BookSourceEngine.resolveUrl(fullBookUrl, source.url);
                }
              }
              if (!fullBookUrl) fullBookUrl = source.url;

              const fullCoverUrl = cover ? BookSourceEngine.resolveUrl(cover, source.url) : undefined;
              const uniqueKey = `${title.toLowerCase()}-${(author || '').toLowerCase()}`;

              foundRecord = true;
              if (!seenTitles.has(uniqueKey)) {
                seenTitles.add(uniqueKey);
                const searchItem: SearchResultItem = {
                  title,
                  author: author || '未知作者',
                  cover: fullCoverUrl,
                  intro: intro || '暂无简介',
                  latestChapter: latestChapter || undefined,
                  detailUrl: fullBookUrl,
                  sourceId: source.id,
                  sourceName: source.name,
                  sourceUrl: source.url
                };
                sourceResults.push(searchItem);
                aggregatedResults.push(searchItem);
              }
            }
          }
        } else {
          // Parse HTML DOM
          const parser = new DOMParser();
          const doc = parser.parseFromString(responseText, 'text/html');
          explicitEmpty = [...doc.querySelectorAll('.search-empty, .no-result, .no-results, .empty-result')].some(el => /无结果|未找到|没有找到|暂无|no results|not found/i.test(el.textContent ?? ''));

          // 1. Check if page is directly a redirected Book Detail Page (Common on Biquge/69shu for exact book matches)
          const ogTitle =
            doc.querySelector('meta[property="og:novel:book_name"], meta[property="og:title"], meta[name="og:title"]')?.getAttribute('content') ||
            doc.querySelector('.info h1, h1.title, h1')?.textContent?.trim();
          const ogAuthor =
            doc.querySelector('meta[property="og:novel:author"], meta[property="og:author"], meta[name="og:author"]')?.getAttribute('content') ||
            doc.querySelector('.info .author, .author')?.textContent?.trim();
          const ogCover =
            doc.querySelector('meta[property="og:image"], meta[name="og:image"]')?.getAttribute('content') ||
            doc.querySelector('.cover img, .pic img, img#cover')?.getAttribute('src');
          const ogIntro =
            doc.querySelector('meta[property="og:description"], meta[name="description"]')?.getAttribute('content') ||
            doc.querySelector('.intro, #intro, .content_desc')?.textContent?.trim();
          const ogLatest =
            doc.querySelector('meta[property="og:novel:latest_chapter_name"]')?.getAttribute('content') ||
            doc.querySelector('.latest a, .new a, .update a')?.textContent?.trim();

          if (ogTitle && (ogTitle.toLowerCase().includes(cleanKeyword.toLowerCase()) || cleanKeyword.toLowerCase().includes(ogTitle.toLowerCase()))) {
            const fullCoverUrl = ogCover ? BookSourceEngine.resolveUrl(ogCover, targetUrl) : undefined;
            const uniqueKey = `${ogTitle.toLowerCase()}-${(ogAuthor || '').toLowerCase()}`;
            foundRecord = true;
              if (!seenTitles.has(uniqueKey)) {
              seenTitles.add(uniqueKey);
              const searchItem: SearchResultItem = {
                title: ogTitle,
                author: ogAuthor ? ogAuthor.replace(/^作\s*者[：:]\s*/, '') : '未知作者',
                cover: fullCoverUrl,
                intro: ogIntro ? ogIntro.replace(/\s+/g, ' ').slice(0, 160) : '暂无简介',
                latestChapter: ogLatest || undefined,
                detailUrl: targetUrl,
                sourceId: source.id,
                sourceName: source.name,
                sourceUrl: source.url
              };
              sourceResults.push(searchItem);
              aggregatedResults.push(searchItem);
            }
          }

          const bookListSelector =
            source.rule?.ruleSearch?.bookList ||
            '.bookbox, .search-list li, .novelslist2 li, .grid tr, .item, .book-item, table tr:not(:first-child), dl dd, .list-item, div.mybox';

          let items: NodeListOf<Element> | Element[] = [];
          try {
            items = doc.querySelectorAll(bookListSelector);
          } catch { selectorFailed = true; }

          if (items.length === 0) {
            items = Array.from(doc.querySelectorAll('a')).filter(
              (a) => a.textContent && a.textContent.toLowerCase().includes(cleanKeyword.toLowerCase())
            );
          }

          items.forEach((el) => {
            let title = BookSourceEngine.extractByRule(
              el,
              source.rule?.ruleSearch?.name || 'h3 a, h2 a, a.name, .bookname a, td:nth-child(1) a@text'
            );
            let bookUrl = BookSourceEngine.extractByRule(
              el,
              source.rule?.ruleSearch?.bookUrl || 'h3 a, h2 a, a.name, .bookname a, td:nth-child(1) a, a@href'
            );
            let author = BookSourceEngine.extractByRule(
              el,
              source.rule?.ruleSearch?.author || '.author, span:nth-child(2), td:nth-child(3)@text'
            );
            let intro = BookSourceEngine.extractByRule(el, source.rule?.ruleSearch?.intro || '.intro, p, ol@text');
            let latestChapter = BookSourceEngine.extractByRule(
              el,
              source.rule?.ruleSearch?.latestChapter || '.latest, .update, td:nth-child(2)@text'
            );
            let cover = BookSourceEngine.extractByRule(el, source.rule?.ruleSearch?.coverUrl || 'img@src');

            if (!title) {
              const firstA = el.tagName === 'A' ? (el as HTMLAnchorElement) : el.querySelector('a');
              if (firstA) {
                title = firstA.textContent?.trim() || '';
                bookUrl = firstA.getAttribute('href') || '';
              }
            }

            if (title && bookUrl) {
              const fullBookUrl = BookSourceEngine.resolveUrl(bookUrl, source.url);
              const fullCoverUrl = cover ? BookSourceEngine.resolveUrl(cover, source.url) : undefined;
              const cleanAuthor = author ? author.replace(/^作\s*者[：:]\s*/, '').trim() : '未知作者';
              const uniqueKey = `${title.toLowerCase()}-${cleanAuthor.toLowerCase()}`;

              foundRecord = true;
              if (!seenTitles.has(uniqueKey)) {
                seenTitles.add(uniqueKey);
                const searchItem: SearchResultItem = {
                  title,
                  author: cleanAuthor,
                  cover: fullCoverUrl,
                  intro: intro ? intro.replace(/\s+/g, ' ').slice(0, 160) : '暂无简介',
                  latestChapter: latestChapter || undefined,
                  detailUrl: fullBookUrl,
                  sourceId: source.id,
                  sourceName: source.name,
                  sourceUrl: source.url
                };
                sourceResults.push(searchItem);
                aggregatedResults.push(searchItem);
              }
            }
          });
        }

        report(foundRecord ? 'ok' : explicitEmpty ? 'empty' : selectorFailed ? 'search-rule' : 'uncertain', foundRecord || explicitEmpty ? undefined : '网站有响应，但无法确认搜索结果结构');
        if (sourceResults.length > 0 && onProgress && !signal?.aborted) {
          onProgress([...aggregatedResults]);
        }
      } catch (error) {
        report(reachedBody ? 'search-rule' : 'network', error instanceof Error && /^HTTP \d{3}$/.test(error.message) ? error.message : undefined);
      }
    };
    const pool = Math.min(6, candidateSources.length);
    let next = 0;
    await Promise.all(Array.from({ length: pool }, async () => {
      while (!signal?.aborted && next < candidateSources.length) await searchSource(candidateSources[next++]);
    }));
    signal?.throwIfAborted();
    if (!completed && !onCheck) throw new Error('未能确认书源搜索结果，请检查书源或网络。');
    onFinish?.(candidateSources.length, completed);
    return aggregatedResults;
  }

  public async checkSource(source: BookSource, keyword: string): Promise<SourceCheck> {
    if (!source.rule?.searchUrl && !isPublicDomainSource(source)) return {kind: 'search-rule', ms: 0, detail: '缺少搜索地址'};
    const started = Date.now();
    const checker = new BookSourceEngine([{...source, enabled: true}]);
    let check: SourceCheck = {kind: 'uncertain', ms: 0};
    const results = await checker.searchAcrossSources(keyword, undefined, undefined, undefined, (_src, result) => {check = result;}, true);
    if (!results[0]) return check;
    try {
      const chapters = await checker.fetchToc(results[0].detailUrl, source, 5500, true);
      return { kind: chapters.length ? 'ok' : 'toc-rule', ms: Date.now() - started, detail: chapters.length ? '首个结果目录：' + chapters.length + ' 章' : '首个结果未解析出目录' };
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const network = /HTTP|响应超时|fetch|network|connect/i.test(message);
      return {kind: network ? 'network' : 'toc-rule', ms: Date.now() - started, detail: '首个结果目录：' + (network ? '连接失败' : '未解析出章节')};
    }
  }

  private async fetchBookText(url: string, source: BookSource, timeoutMs = 16000): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await universalFetch(url, {
        headers: { Accept: 'application/json, text/html, application/xhtml+xml, */*', ...source.customHeaders },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`书源请求失败（HTTP ${response.status}）`);
      const body = await decodeResponseText(response);
      controller.signal.throwIfAborted();
      if (!body.trim()) throw new Error('书源返回空内容');
      return body;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('书源响应超时，请稍后重试');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  private async fetchWikiDocument(url: string, source: BookSource, timeoutMs?: number): Promise<Element> {
    const page = parseWikiPage(url);
    if (!page) throw new Error('无效的维基文库页面地址');
    const html = await this.fetchBookText(wikiApiUrl(page), source, timeoutMs);
    const output = new DOMParser().parseFromString(html, 'text/html').querySelector('.mw-parser-output');
    if (!output) throw new Error('维基文库页面暂无可读取内容');
    return output;
  }

  private async fetchGutenbergDocument(base: string, source: BookSource, timeoutMs?: number): Promise<Document> {
    const cached = this.gutenbergCache.get(base);
    if (cached) return cached;
    if (!isTauri()) throw new Error('古登堡计划书源仅支持桌面客户端');
    const html = await this.fetchBookText(base, source, timeoutMs);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc.querySelector('div.chapter h2 [id]')) throw new Error('古登堡计划未返回有效目录');
    this.gutenbergCache.set(base, doc);
    return doc;
  }

  // Fetch TOC (Table of Contents) from Online Source (Supports both HTML and JSON APIs)
  public async fetchToc(bookUrl: string, source: BookSource, timeoutMs?: number, strictSelectors = false): Promise<Chapter[]> {
    const resolvedUrl = BookSourceEngine.resolveUrl(bookUrl, source.url);
    if (isGutenbergSource(source)) {
      const target = parseGutenbergBookUrl(resolvedUrl);
      if (!target) throw new Error('无效的公版目录地址');
      return parseGutenbergToc(await this.fetchGutenbergDocument(target.base, source, timeoutMs), target.base);
    }
    if (isWikisourceSource(source)) {
      const page = parseWikiPage(resolvedUrl);
      if (!page) throw new Error('无效的维基文库目录地址');
      const chapters = parseWikiToc(await this.fetchWikiDocument(resolvedUrl, source, timeoutMs), page);
      if (!chapters.length) throw new Error('未找到此作品的有效目录，请稍后重试');
      return chapters;
    }
    const responseText = await this.fetchBookText(resolvedUrl, source, timeoutMs);
    const chapters: Chapter[] = [];

    // Check if JSON TOC
    let isJson = false;
    let jsonData: any = null;
    if (responseText.trim().startsWith('{') || responseText.trim().startsWith('[')) {
      try {
        jsonData = JSON.parse(responseText);
        isJson = true;
      } catch {}
    }

    if (isJson && jsonData) {
      let rawChapters: any[] = [];
      if (Array.isArray(jsonData)) rawChapters = jsonData;
      else if (Array.isArray(jsonData.data)) rawChapters = jsonData.data;
      else if (Array.isArray(jsonData.chapters)) rawChapters = jsonData.chapters;
      else if (Array.isArray(jsonData.list)) rawChapters = jsonData.list;
      else if (jsonData.data && Array.isArray(jsonData.data.chapters)) rawChapters = jsonData.data.chapters;
      else if (jsonData.data && Array.isArray(jsonData.data.list)) rawChapters = jsonData.data.list;

      rawChapters.forEach((ch, index) => {
        const title = BookSourceEngine.extractFromJson(ch, [
          source.rule?.ruleToc?.chapterName || '',
          'title',
          'name',
          'chapter_name',
          'chapterName'
        ]);
        const chUrl = BookSourceEngine.extractFromJson(ch, [
          source.rule?.ruleToc?.chapterUrl || '',
          'url',
          'chapter_url',
          'chapterUrl',
          'link',
          'id'
        ]);
        if (title) {
          const fullUrl = chUrl ? BookSourceEngine.resolveUrl(chUrl, resolvedUrl) : `${resolvedUrl}#${index}`;
          chapters.push({
            id: `online-ch-${index + 1}`,
            title,
            url: fullUrl,
            index,
            wordCount: 0
          });
        }
      });
    } else {
      // HTML TOC
      const parser = new DOMParser();
      const doc = parser.parseFromString(responseText, 'text/html');

      const chapterListSelector =
        source.rule?.ruleToc?.chapterList?.split('@')[0].trim() ||
        '#list dd a, #chapterlist li a, .catalog ul li a, .centent ul li a, dl dd a, .chapter-list a, .listmain dl dd a';

      let items: NodeListOf<Element> | Element[] = [];
      try {
        items = doc.querySelectorAll(chapterListSelector);
      } catch {}

      if (!strictSelectors && items.length === 0) {
        items = doc.querySelectorAll('a[href*="read"], a[href*="chapter"], a[href*="html"]');
      }

      items.forEach((el, index) => {
        const chapterTitle = BookSourceEngine.extractByRule(el, source.rule?.ruleToc?.chapterName || 'text') || el.textContent?.trim();
        const href = BookSourceEngine.extractByRule(el, source.rule?.ruleToc?.chapterUrl || 'href') || el.getAttribute('href');
        if (chapterTitle && href) {
          const fullUrl = BookSourceEngine.resolveUrl(href, resolvedUrl);
          if (!/^https?:\/\//i.test(fullUrl) || chapters.some(ch => ch.url === fullUrl)) return;
          chapters.push({
            id: `online-ch-${index + 1}`,
            title: chapterTitle,
            url: fullUrl,
            index,
            wordCount: 0
          });
        }
      });
    }

    return chapters;
  }

  // Fetch Single Chapter Content (Supports Text Novel and Comic Manga Image extraction)
  public async fetchChapterContent(chapterUrl: string, source: BookSource): Promise<string> {
    if (this.contentCache.has(chapterUrl)) {
      return this.contentCache.get(chapterUrl)!;
    }

    const resolvedUrl = BookSourceEngine.resolveUrl(chapterUrl, source.url);
    if (isGutenbergSource(source)) {
      const target = parseGutenbergBookUrl(resolvedUrl);
      if (!target?.chapterId) throw new Error('无效的公版章节地址');
      const doc = await this.fetchGutenbergDocument(target.base, source);
      const chapter = doc.getElementById(target.chapterId)?.closest('div.chapter');
      const text = [...(chapter?.querySelectorAll('p, pre') || [])].map(el => el.textContent?.trim() || '').filter(Boolean).join('\n\n');
      if (!text) throw new Error('古登堡计划未返回有效正文');
      this.contentCache.set(chapterUrl, text);
      return text;
    }
    if (isWikisourceSource(source)) {
      const output = await this.fetchWikiDocument(resolvedUrl, source);
      output.querySelectorAll('.ws-noexport, .noprint, .reference, .reflist, .mw-references-wrap, .chapter-nav, table').forEach(el => el.remove());
      const paragraphs = Array.from(output.querySelectorAll('p'))
        .map(el => el.textContent?.trim() || '')
        .filter(text => text && !/^(回目錄|回目录|上一回|下一回|\s*\[編輯\])/.test(text));
      const text = paragraphs.join('\n\n');
      if (text.length < 40) throw new Error('维基文库未返回完整章节，请稍后重试');
      this.contentCache.set(chapterUrl, text);
      return text;
    }
    const responseText = await this.fetchBookText(resolvedUrl, source);

    // Check if JSON Content
    let isJson = false;
    let jsonData: any = null;
    if (responseText.trim().startsWith('{') || responseText.trim().startsWith('[')) {
      try {
        jsonData = JSON.parse(responseText);
        isJson = true;
      } catch {}
    }

    if (isJson && jsonData) {
      const content = BookSourceEngine.extractFromJson(jsonData, [
        source.rule?.ruleContent?.content || '',
        'content',
        'text',
        'chapter_content',
        'chapterContent',
        'data'
      ]);
      if (content) {
        this.contentCache.set(chapterUrl, content);
        return content;
      }
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(responseText, 'text/html');

    // Remove noise elements
    doc
      .querySelectorAll('script, style, iframe, .ads, .ad, header, footer, nav, .bottem, .button, .read-nav')
      .forEach((el) => el.remove());

    const contentSelector =
      source.rule?.ruleContent?.content?.split('@')[0].trim() || '#content, #htmlContent, .txtnav, #chaptercontent, .content, .read-content';
    let contentEl: Element | null = null;
    try {
      contentEl = doc.querySelector(contentSelector);
    } catch {}

    if (!contentEl) {
      contentEl = doc.querySelector('article, .article-content, #BookText, .entry-content');
    }

    // Check for Comic Manga Images inside Chapter
    const imgElements = (contentEl || doc.body).querySelectorAll('img');
    const comicImages: string[] = [];
    imgElements.forEach((img) => {
      const src =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        (img as HTMLImageElement).src;
      if (src && !src.includes('logo') && !src.includes('icon') && !src.includes('banner')) {
        comicImages.push(BookSourceEngine.resolveUrl(src, resolvedUrl));
      }
    });

    let rawText = '';
    if (comicImages.length > 1) {
      // Return formatted comic markdown images
      rawText = comicImages.map((src, i) => `![第 ${i + 1} 页](${src})`).join('\n\n');
    } else if (contentEl) {
      const cloned = contentEl.cloneNode(true) as HTMLElement;
      cloned.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      cloned.querySelectorAll('p').forEach((p) => p.append('\n'));
      rawText = cloned.textContent || '';
    } else {
      rawText = doc.body.textContent || '';
    }

    // Clean common web scraper garbage watermarks
    const cleaned = rawText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        if (/请记住本站域名|一秒记住|笔趣阁|最新章节列表|加入书签|手机版阅读|投推荐票|返回顶部/i.test(line)) {
          return false;
        }
        return true;
      })
      .join('\n\n');

    if (!cleaned) throw new Error('书源没有返回可读取的正文');
    this.contentCache.set(chapterUrl, cleaned);
    return cleaned;
  }
}
