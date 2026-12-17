import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_BOOK_SOURCES, upgradeBookSources } from '../src/services/defaultSources.ts';
import { isPublicDomainSource, parseGutenbergBookUrl, parseWikiPage, parseWikiToc, searchPublicDomainCatalog, wikiApiUrl } from '../src/services/publicDomainCatalog.ts';
import { enabledSearchSources } from '../src/services/searchPolicy.ts';

const source = DEFAULT_BOOK_SOURCES[0];

test('default search includes official public-domain titles and aliases, with no scraper defaults', () => {
  assert.equal(DEFAULT_BOOK_SOURCES.length, 2);
  assert.ok(isPublicDomainSource(source));
  assert.deepEqual(enabledSearchSources([source]), [source]);
  assert.deepEqual(enabledSearchSources([{ ...source, enabled: false }]), []);
  assert.equal(searchPublicDomainCatalog('《紅樓夢》', source)[0].title, '红楼梦');
  assert.equal(searchPublicDomainCatalog('吴承恩', source)[0].title, '西游记');
  assert.equal(searchPublicDomainCatalog('水滸傳', source)[0].title, '水浒传');
  assert.equal(searchPublicDomainCatalog('古典名著', source).length, 9);
  assert.equal(searchPublicDomainCatalog('鏡花緣', source)[0].title, '镜花缘');
  assert.equal(searchPublicDomainCatalog('吳趼人', source)[0].title, '二十年目睹之怪现状');
  assert.equal(searchPublicDomainCatalog('刘鹗', source)[0].title, '老残游记');
  assert.deepEqual(searchPublicDomainCatalog('不存在的未知书', source), []);
});

test('Chinese chapter numerals are ordered and capped to the verified main work', () => {
  const anchor = (href, textContent) => ({ getAttribute: () => href, textContent });
  const toc = { querySelectorAll: () => [
    anchor('./兒女英雄傳/第四十一回', '越界'),
    anchor('./兒女英雄傳/第四十回', '尾回'),
    anchor('./兒女英雄傳/第一回', '首回'),
    anchor('./兒女英雄傳/第十回', '第十回'),
    anchor('./兒女英雄傳/緣起首回', '前言'),
    anchor('./兒女英雄傳/第二十一回', '第二十一回'),
  ] };
  assert.deepEqual(parseWikiToc(toc, '兒女英雄傳').map(item => item.id), [
    'wiki-ch-1', 'wiki-ch-10', 'wiki-ch-21', 'wiki-ch-40'
  ]);
});

test('TOC keeps ordered unique chapter links within the actual work and ignores navigation', () => {
  const anchor = (href, textContent) => ({ getAttribute: () => href, textContent });
  const toc = { querySelectorAll: () => [
    anchor('/wiki/紅樓夢/第002回', '第二回'),
    anchor('/wiki/西遊記/第001回', '别的书'),
    anchor('https://bad.example/wiki/紅樓夢/第001回', '外部站'),
    anchor('/wiki/紅樓夢/序', '序'),
    anchor('/wiki/紅樓夢/第999回', '越界'),
    anchor('./紅樓夢/第001回', '第一回'),
    anchor('/wiki/紅樓夢/第001回', '重复'),
  ] };
  assert.deepEqual(parseWikiToc(toc, '紅樓夢').map(item => [item.index, item.title, parseWikiPage(item.url)]), [
    [0, '第一回', '紅樓夢/第001回'], [1, '第二回', '紅樓夢/第002回']
  ]);
  assert.equal(parseWikiPage('https://zh.wikisource.org/wiki/紅樓夢?oldid=1'), null);
  assert.match(wikiApiUrl('紅樓夢/第001回'), /\/w\/rest\.php\/v1\/page\/.*%2F.*\/html$/);
});

test('migration leaves custom sources alone and never duplicates the existing built-in', () => {
  const custom = { id: 'custom-1', name: '我的书源', url: 'https://read.example', enabled: false };
  assert.deepEqual(upgradeBookSources([custom]), [...DEFAULT_BOOK_SOURCES, custom]);
  const disabled = { ...source, enabled: false };
  assert.deepEqual(upgradeBookSources([custom, disabled, DEFAULT_BOOK_SOURCES[1]]), [custom, disabled, DEFAULT_BOOK_SOURCES[1]]);
});

test('Project Gutenberg lists only official known public-domain books and chapter IDs', () => {
  const [alice, mirror] = searchPublicDomainCatalog('Alice', DEFAULT_BOOK_SOURCES[1]);
  assert.match(alice.title, /梦游/);
  assert.match(mirror.title, /镜中/);
  assert.equal(parseGutenbergBookUrl(alice.detailUrl + '#chap01')?.chapterId, 'chap01');
  assert.equal(parseGutenbergBookUrl(mirror.detailUrl + '#link2HCH0001')?.chapterId, 'link2HCH0001');
  assert.equal(parseGutenbergBookUrl(alice.detailUrl + '#pg-header'), null);
});
