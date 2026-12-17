import type JSZip from 'jszip';
import type { Book, Chapter } from '../types/reader';

/**
 * Smart Character Encoding Detection & Auto-Decoding Engine
 * Solves mojibake for Chinese web novels (GBK, GB2312, GB18030, UTF-8, UTF-16, Big5)
 */
export const decodeSmartText = (buffer: ArrayBuffer | Uint8Array): string => {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // 1. Check BOM Header
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // A substantial number of Chinese TXT exports are UTF-16 without a BOM.
  const evenSize = Math.min(bytes.length & ~1, 4096);
  if (evenSize >= 8) {
    let evenZero = 0, oddZero = 0;
    for (let i = 0; i < evenSize; i += 2) {
      if (!bytes[i]) evenZero++;
      if (!bytes[i + 1]) oddZero++;
    }
    if (oddZero > evenSize * .21 && evenZero < evenSize * .07) return new TextDecoder('utf-16le').decode(bytes);
    if (evenZero > evenSize * .21 && oddZero < evenSize * .07) return new TextDecoder('utf-16be').decode(bytes);
  }

  for (const encoding of ['utf-8', 'gb18030', 'big5']) {
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { /* try the next plausible encoding */ }
  }
  return new TextDecoder('gb18030').decode(bytes);
};

const TextLimit = 24 * 1024 * 1024;
const ArchiveLimit = 96 * 1024 * 1024;
const ExpandedLimit = 144 * 1024 * 1024;
const PageLimit = 16 * 1024 * 1024;

const chapterTitle = /^(?:第[0-9０-９一二三四五六七八九十百千万零〇两]+[章回卷节集篇部]|Chapter\s+[0-9]+|引子|楔子|前言|序言|尾声|后记|番外)[^\r\n]{0,45}$/iu;
const numberedTitle = /^\d{1,4}[.、]\s*\S[^\r\n]{0,35}$/u;
type Heading = { line: number; title: string };

function textChapters(lines: string[], headings: Heading[], prefix: string): Chapter[] {
  const sections: { title: string; body: string }[] = [];
  const preface = lines.slice(0, headings[0].line).join('\n').trim();
  if (preface) sections.push({ title: '前文', body: preface });
  headings.forEach((heading, i) => sections.push({
    title: heading.title,
    body: lines.slice(heading.line + 1, headings[i + 1]?.line).join('\n').trim(),
  }));
  return sections.map(({ title, body }, index) => ({
    id: `${prefix}-${index + 1}`, title, index, content: body || '(本章暂无正文)', wordCount: body.length,
  }));
}

export const parseTxtFile = (filename: string, input: string | ArrayBuffer | Uint8Array): Book => {
  if (typeof input !== 'string' && input.byteLength > TextLimit) throw new Error('文本文件超过 24 MiB');
  const content = (typeof input === 'string' ? input : decodeSmartText(input)).replace(/\r\n?/g, '\n');
  if (!content.trim()) throw new Error('这个文本没有可阅读的内容');
  const bookTitle = filename.replace(/\.(txt|text)$/i, '');
  const lines = content.split('\n');
  const strong: Heading[] = [];
  const weak: Heading[] = [];
  lines.forEach((line, index) => {
    const title = line.trim();
    if (chapterTitle.test(title)) strong.push({ line: index, title });
    else if (numberedTitle.test(title)) weak.push({ line: index, title });
  });
  const headings = strong.length ? strong : (weak.length >= 3 ? weak : []);
  let chapters: Chapter[];
  if (headings.length) {
    chapters = textChapters(lines, headings, 'ch');
  } else {
    chapters = [];
    for (let start = 0; start < content.length;) {
      let end = Math.min(content.length, start + 2500);
      if (end < content.length) {
        const newline = content.indexOf('\n', end);
        if (newline !== -1 && newline - end < 500) end = newline + 1;
        else if (/^[\uDC00-\uDFFF]$/.test(content[end])) end++;
      }
      const piece = content.slice(start, end).trim();
      if (piece) {
        const index = chapters.length;
        chapters.push({ id: `ch-${index + 1}`, title: `第 ${index + 1} 部分`, content: piece, index, wordCount: piece.length });
      }
      start = end;
    }
  }
  return {
    id: `book-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: bookTitle, author: '本地文件',
    intro: `本地 TXT 导入，共 ${chapters.length} 节。`,
    sourceId: 'local-txt', sourceName: '本地 TXT', chapters,
    currentChapterIndex: 0, currentProgressPercent: 0, lastReadTime: Date.now(),
    totalWordCount: content.length, isOnlineSource: false
  };
};

/** Resolve only a member of the archive, without handing URLs to the browser. */
export function archiveMemberPath(directory: string, href: string): string | null {
  let path = href.split(/[?#]/u, 1)[0];
  try { path = decodeURIComponent(path); } catch { /* keep a literal percent sign */ }
  if (!path || /^([a-z][a-z0-9+.-]*:|[\/])/i.test(path) || path.includes('\\')) return null;
  const stack: string[] = [];
  for (const piece of (directory + path).split('/')) {
    if (!piece || piece === '.') continue;
    if (piece === '..') {
      if (!stack.length) return null;
      stack.pop();
    } else {
      stack.push(piece);
    }
  }
  return stack.join('/') || null;
}

const toBuffer = (file: JSZip.JSZipObject, limit: number): Promise<Uint8Array> => new Promise((resolve, reject) => {
  // JSZip 3 exposes internalStream in its runtime and docs, but omits it from JSZipObject's declaration.
  type ByteStream = {
    on(name: 'data', callback: (part: Uint8Array) => void): ByteStream;
    on(name: 'error', callback: (error: Error) => void): ByteStream;
    on(name: 'end', callback: () => void): ByteStream;
    resume(): void;
    pause(): void;
  };
  const stream = (file as JSZip.JSZipObject & { internalStream(format: 'uint8array'): ByteStream })
    .internalStream('uint8array');
  const chunks: Uint8Array[] = [];
  let total = 0;
  stream.on('data', (part: Uint8Array) => {
    total += part.length;
    if (total > limit) { stream.pause(); reject(new Error('文件解压后过大，请拆分后重新导入')); }
    else chunks.push(part);
  }).on('error', reject).on('end', () => {
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    resolve(result);
  }).resume();
});

// EPUB content is read as inert text; preserve chapter/spine order and repetitions.
export const parseEpubFile = async (filename: string, arrayBuffer: ArrayBuffer): Promise<Book> => {
  if (arrayBuffer.byteLength > ArchiveLimit) throw new Error('EPUB 超过 96 MiB，请拆分后导入');
  const zip = await (await import('jszip')).default.loadAsync(arrayBuffer);
  const parser = new DOMParser();
  const xml = async (path: string) => {
    const file = zip.file(path);
    if (!file) throw new Error('EPUB 缺少必要的目录文件');
    const doc = parser.parseFromString(decodeSmartText(await toBuffer(file, 2 * 1024 * 1024)), 'application/xml');
    if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('EPUB 目录文件格式无效');
    return doc;
  };
  const container = await xml('META-INF/container.xml');
  const rootfile = container.getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
  const opfPath = rootfile ? archiveMemberPath('', rootfile) : null;
  if (!opfPath) throw new Error('EPUB 找不到书籍目录');
  const opfDir = opfPath.slice(0, opfPath.lastIndexOf('/') + 1);
  const opf = await xml(opfPath);
  const text = (name: string) => opf.getElementsByTagNameNS('*', name)[0]?.textContent?.trim();
  const manifest = new Map<string, string>();
  Array.from(opf.getElementsByTagNameNS('*', 'item')).forEach(item => {
    const id = item.getAttribute('id'), href = item.getAttribute('href');
    const located = href && archiveMemberPath(opfDir, href);
    if (id && located) manifest.set(id, located);
  });
  const spines = Array.from(opf.getElementsByTagNameNS('*', 'itemref'));
  if (spines.length > 3000) throw new Error('EPUB 章节超过 3000 节，请拆分后导入');
  const chapters: Chapter[] = [];
  let totalWordCount = 0, bytes = 0;
  for (const item of spines) {
    const path = manifest.get(item.getAttribute('idref') ?? '');
    const file = path ? zip.file(path) : null;
    if (!file) continue;
    const data = await toBuffer(file, Math.min(4 * 1024 * 1024, ExpandedLimit - bytes));
    bytes += data.byteLength;
    // Templates never fetch the images/styles contained in this chapter.
    const template = document.createElement('template');
    template.innerHTML = decodeSmartText(data);
    const fragment = template.content;
    fragment.querySelectorAll('script,style,link,meta,iframe,object,svg,math,nav,template').forEach(el => el.remove());
    const header = fragment.querySelector('h1,h2,h3,h4');
    const title = header?.textContent?.trim() || fragment.querySelector('title')?.textContent?.trim() || `第 ${chapters.length + 1} 节`;
    header?.remove();
    fragment.querySelectorAll('title').forEach(el => el.remove());
    fragment.querySelectorAll('br').forEach(el => el.replaceWith('\n'));
    fragment.querySelectorAll('p,h1,h2,h3,h4,li,section,article,div,blockquote,pre').forEach(el => {
      el.prepend('\n'); el.append('\n');
    });
    const body = (fragment.textContent || '').replace(/[ \t]+(?=\n)/g, '').replace(/\n{3,}/g, '\n\n').trim();
    if (!body) continue;
    totalWordCount += body.length;
    chapters.push({ id: `epub-ch-${chapters.length + 1}`, title, content: body, index: chapters.length, wordCount: body.length });
  }
  if (!chapters.length) throw new Error('这个 EPUB 没有可读文本（扫描版或纯图片请使用漫画压缩包）');
  return {
    id: `book-epub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: text('title') || filename.replace(/\.epub$/i, ''),
    author: text('creator') || '未知作者', intro: text('description') || 'EPUB 电子书',
    sourceId: 'local-epub', sourceName: '本地 EPUB', chapters,
    currentChapterIndex: 0, currentProgressPercent: 0, lastReadTime: Date.now(), totalWordCount,
    isOnlineSource: false, bookFormat: 'epub'
  };
};

// Comic CBZ / ZIP Archive Parser (支持漫画包、图集、绘本)
export const parseComicArchive = async (filename: string, arrayBuffer: ArrayBuffer): Promise<Book> => {
  if (arrayBuffer.byteLength > ArchiveLimit) throw new Error('漫画包超过 96 MiB，请拆分后导入');
  const magic = new Uint8Array(arrayBuffer, 0, Math.min(arrayBuffer.byteLength, 7));
  if (magic[0] !== 0x50 || magic[1] !== 0x4b) {
    throw new Error('仅支持 ZIP 格式的 CBZ/ZIP 漫画包。RAR、CBR 或 7z 请先解压后重新打包为 ZIP。');
  }
  const zip = await (await import('jszip')).default.loadAsync(arrayBuffer);
  const imageRegex = /\.(jpe?g|png|webp|avif|gif|bmp)$/i;

  const imageFiles: { path: string; file: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, file) => {
    if (!file.dir && imageRegex.test(relativePath) && !relativePath.startsWith('__MACOSX/') && !relativePath.split('/').some(part => part.startsWith('.'))) {
      imageFiles.push({ path: relativePath, file });
    }
  });

  if (imageFiles.length === 0) {
    throw new Error('无效的漫画压缩包：压缩包内未找到任何 JPG/PNG/WebP 漫画图片');
  }

  // Natural alphanumeric sort for comic page sequences (e.g. 1.jpg, 2.jpg, 10.jpg)
  imageFiles.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));

  if (imageFiles.length > 1200) throw new Error('漫画包超过 1200 页，请拆分后导入');
  const comicImages: string[] = [];
  const mimeTypes: Record<string, string> = { png: 'image/png', webp: 'image/webp', avif: 'image/avif',
    gif: 'image/gif', bmp: 'image/bmp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
  let bytes = 0;
  for (const image of imageFiles) {
    const data = await toBuffer(image.file, Math.min(PageLimit, ExpandedLimit - bytes));
    bytes += data.byteLength;
    let raw = '';
    for (let i = 0; i < data.length; i += 16384) raw += String.fromCharCode(...data.subarray(i, i + 16384));
    const type = mimeTypes[image.path.split('.').pop()?.toLowerCase() ?? ''];
    comicImages.push(`data:${type};base64,${btoa(raw)}`);
  }

  const bookTitle = filename.replace(/\.(cbz|zip|cbr|rar|7z)$/i, '');

  const chapters: Chapter[] = [
    {
      id: 'comic-ch-1',
      title: '全本图集 / 连载画卷',
      index: 0,
      isComic: true,
      comicImages,
      wordCount: comicImages.length
    }
  ];

  return {
    id: `book-comic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: bookTitle,
    author: '漫画图集',
    cover: comicImages[0], // First page as cover
    intro: `本地漫画图集，共包含 ${comicImages.length} 页高清画幅。`,
    sourceId: 'local-comic',
    sourceName: '本地漫画',
    chapters,
    currentChapterIndex: 0,
    currentProgressPercent: 0,
    lastReadTime: Date.now(),
    totalWordCount: comicImages.length,
    isOnlineSource: false,
    isComic: true,
    bookFormat: 'comic-cbz'
  };
};

// Preserve introductory text and ignore heading-looking text inside code fences.
export const parseMarkdownFile = (filename: string, content: string): Book => {
  const bookTitle = filename.replace(/\.(md|markdown)$/i, '');
  if (!content.trim()) throw new Error('这个文档没有可阅读的内容');
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const headings: Heading[] = [];
  let fence: { kind: string; length: number } | null = null;
  lines.forEach((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (marker) {
      if (!fence) fence = { kind: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.kind && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      return;
    }
    if (fence) return;
    const heading = /^ {0,3}#{1,2} +(.+)$/u.exec(line);
    if (heading) headings.push({ line: index, title: heading[1].replace(/\s+#+\s*$/u, '').trim() });
  });
  const chapters = headings.length
    ? textChapters(lines, headings, 'md-ch')
    : [{ id: 'md-ch-1', title: bookTitle, content, index: 0, wordCount: content.length }];

  return {
    id: `book-md-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: bookTitle,
    author: 'Markdown 笔记',
    intro: `本地 Markdown 导入文档，共 ${chapters.length} 章节。`,
    sourceId: 'local-md',
    sourceName: '本地 Markdown',
    chapters,
    currentChapterIndex: 0,
    currentProgressPercent: 0,
    lastReadTime: Date.now(),
    totalWordCount: content.length,
    isOnlineSource: false,
    bookFormat: 'markdown'
  };
};

// Universal Local File Parser Dispatcher
export const parseUniversalLocalFile = async (file: File): Promise<Book> => {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() || '';

  if (ext === 'txt' || ext === 'text' || ext === 'md' || ext === 'markdown') {
    if (file.size > TextLimit) throw new Error('文本文件超过 24 MiB');
    const buffer = await file.arrayBuffer();
    return ext === 'txt' || ext === 'text'
      ? parseTxtFile(name, buffer)
      : parseMarkdownFile(name, decodeSmartText(buffer));
  }
  if (ext === 'epub' || ext === 'cbz' || ext === 'zip' || ext === 'cbr') {
    if (file.size > ArchiveLimit) throw new Error('压缩文件超过 96 MiB，请拆分后导入');
    const buffer = await file.arrayBuffer();
    return ext === 'epub' ? parseEpubFile(name, buffer) : parseComicArchive(name, buffer);
  }
  throw new Error('不支持该文件。请选择 TXT、Markdown、EPUB 或 CBZ/ZIP 漫画包。');
};
