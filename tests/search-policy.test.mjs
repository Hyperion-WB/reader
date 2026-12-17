import assert from 'node:assert/strict';
import test from 'node:test';
import { enabledSearchSources, searchCompletionMessage } from '../src/services/searchPolicy.ts';

test('only enabled usable sources are selected without adding defaults back', () => {
  const source = (id, url, enabled, searchUrl) => ({ id, url, enabled, rule: { searchUrl } });
  const items = [source('disabled', 'https://disabled.example', false, '/find'),
    source('empty', 'https://empty.example', true, ' '),
    source('wanted', 'https://read.example/', true, '/find'),
    source('duplicate', 'https://READ.example', true, '/find')];
  assert.deepEqual(enabledSearchSources(items).map(x => x.id), ['wanted']);
  assert.deepEqual(enabledSearchSources([]), []);
});
test('partial book source failure is distinct from a clean empty search', () => {
  assert.match(searchCompletionMessage(4, 3, 0), /1 个书源未响应/);
  assert.doesNotMatch(searchCompletionMessage(4, 4, 0), /未响应/);
  assert.match(searchCompletionMessage(4, 3, 2), /2 条结果.*1 个书源未响应/);
});
