import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { archiveMemberPath, decodeSmartText, parseComicArchive, parseMarkdownFile,
  parseTxtFile, parseUniversalLocalFile } from '../src/services/localFileParser.ts';

test('short TXT keeps its actual chapter titles, preceding text, and Unicode', () => {
  const book = parseTxtFile('短篇.txt', '这是前情。\r\n第１章 江边\r\n第一段 🐟\r\n第二章 回家\r\n第二段');
  assert.deepEqual(book.chapters.map(c => [c.index,c.title,c.content]), [
    [0,'前文','这是前情。'],[1,'第１章 江边','第一段 🐟'],[2,'第二章 回家','第二段'],
  ]);
});
test('plain TXT is not split on an incidental numbered line and rejects empty text', () => {
  assert.equal(parseTxtFile('notes.txt', '正文\n12. 备注\n还有内容').chapters.length, 1);
  assert.throws(() => parseTxtFile('empty.txt','\n　'), /没有可阅读/);
  assert.equal(decodeSmartText(Buffer.from('Hello Chapter 1\n正文','utf16le')), 'Hello Chapter 1\n正文');
});
test('Markdown retains the preface and does not split inside code fences', () => {
  const source = '前置文字\n# 第一节\n```md\n# 并不是目录\n```\n## 第二节\n结尾';
  const { chapters } = parseMarkdownFile('草稿.markdown', source);
  assert.deepEqual(chapters.map(x => x.title), ['前文', '第一节', '第二节']);
  assert.match(chapters[1].content, /# 并不是目录/);
  assert.doesNotMatch(chapters[2].content, /^## 第二节/);
});
test('EPUB member references are relative to the spine and cannot leave the archive', () => {
  assert.equal(archiveMemberPath('OEBPS/pkg/', '../书%20稿/01.xhtml#start'), 'OEBPS/书 稿/01.xhtml');
  assert.equal(archiveMemberPath('OEBPS/', '../../escape.xhtml'), null);
  assert.equal(archiveMemberPath('', 'https://invalid.example/text'), null);
  assert.equal(archiveMemberPath('', '%2Froot'), null);
});
test('comic archive preserves natural order and its real MIME labels', async () => {
  const zip = new JSZip();
  zip.file('10.bmp', 'yyyy');
  zip.file('2.avif', 'xxxx');
  zip.file('__MACOSX/1.jpg', 'ignore');
  zip.file('.cache/1.jpg','ignore');
  const book = await parseComicArchive('漫本.cbz', await zip.generateAsync({type:'arraybuffer'}));
  assert.equal(book.chapters[0].comicImages.length, 2);
  assert.match(book.cover, /^data:image\/avif;base64,/);
  assert.match(book.chapters[0].comicImages[1], /^data:image\/bmp;base64,/);
});
test('unsupported and empty archives fail with a visible explanation', async () => {
  await assert.rejects(parseUniversalLocalFile(new File(['MZ-data'],'program.exe')), /不支持/);
  await assert.rejects(parseUniversalLocalFile(new File(['Rar!'],'chapter.cbr')), /RAR、CBR/);
  const packageFile = await new JSZip().file('readme.txt','not a comic').generateAsync({type:'arraybuffer'});
  await assert.rejects(parseComicArchive('nothing.zip',packageFile), /未找到/);
});
test('comic import rejects a page larger than the expansion limit', async () => {
  const zip = new JSZip().file('1.jpg', new Uint8Array(16*1024*1024+4096));
  const buffer = await zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'});
  await assert.rejects(parseComicArchive('oversize.cbz',buffer), /解压后过大/);
});
