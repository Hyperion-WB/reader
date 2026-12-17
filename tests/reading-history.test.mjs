import assert from 'node:assert/strict';
import test from 'node:test';
import { addHistory, currentPlace, readHistory, resolvePlace } from '../src/services/readingHistory.ts';

const book = { id:'book', chapters:[{id:'first'}, {id:'second'}], currentChapterIndex:0, currentProgressPercent:65.25 };
test('remembers departure as chapter identity and exact stored percentage, not title', () => {
  const place = currentPlace(book,42);
  assert.deepEqual(place,{bookId:'book',chapterId:'first',percent:65.25,time:42});
  const reordered = {...book,chapters:[...book.chapters].reverse()};
  assert.equal(resolvePlace([reordered],place).index,1);
  assert.equal(resolvePlace([{...book,chapters:[{id:'replacement'}]}],place),null);
});
test('filters damaged history and caps the log, without merging separate books', () => {
  const place=currentPlace(book,42);
  assert.deepEqual(readHistory(JSON.stringify([null, {...place,percent:999},place])),[place]);
  assert.deepEqual(readHistory('bad json'),[]);
  const log=Array.from({length:70}, (_,i)=>({...place,chapterId:'c'+i}));
  assert.equal(addHistory(log,place).length,40);
  const other = {...place,bookId:'other'};
  assert.deepEqual(addHistory([other,place],{...place,time:43}),[{...place,time:43},other]);
});
test('a changed source cannot silently restore a different chapter with the same generated ID', () => {
  const oldBook = { ...book, sourceId:'a', chapters:[{id:'first',url:'https://a.invalid/1'}] };
  const place = currentPlace(oldBook);
  assert.equal(resolvePlace([{...oldBook,sourceId:'b'}],place),null);
  assert.equal(resolvePlace([{...oldBook,chapters:[{id:'renamed',url:'https://a.invalid/1'}]}],place).index,0);
});
