import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseHistory, cleanEntry, upsertEntry, removeEntry, fitToBudget, newEntryId, describeWhen, hasCaptions, HISTORY_CAP,
} from '../js/history.js';

const THUMB = 'data:image/jpeg;base64,AAAA';
const entry = (id, createdAt, extra = {}) => ({ id, createdAt, thumb: THUMB, captions: {}, look: {}, ...extra });

test('parseHistory survives bad data', () => {
  assert.deepEqual(parseHistory(null), []);
  assert.deepEqual(parseHistory('not json'), []);
  assert.deepEqual(parseHistory('{"a":1}'), []);
  assert.deepEqual(parseHistory('[1, null, "x", {}]'), []);
});

test('parseHistory keeps good entries newest first, drops duplicates and caps', () => {
  const list = [];
  for (let i = 1; i <= HISTORY_CAP + 5; i++) list.push(entry(`e${i}`, i * 1000));
  list.push(entry('e3', 99999999)); // duplicate id is dropped
  const out = parseHistory(JSON.stringify(list));
  assert.equal(out.length, HISTORY_CAP);
  assert.equal(out[0].id, `e${HISTORY_CAP + 5}`);
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].createdAt >= out[i].createdAt);
});

test('cleanEntry rejects unsafe thumbnails and odd values', () => {
  assert.equal(cleanEntry(entry('bad id!', 1)), null);
  assert.equal(cleanEntry(entry('a', -5)), null);
  const js = cleanEntry(entry('a', 1, { thumb: 'javascript:alert(1)', captions: { google: 'Hi' } }));
  assert.equal(js.thumb, '');
  assert.equal(js.captions.google, 'Hi');
  // no picture and no words: nothing worth keeping
  assert.equal(cleanEntry(entry('a', 1, { thumb: 'https://example.com/x.png' })), null);
  const look = cleanEntry(entry('a', 1, { look: { size: 'huge', arrangement: 'stack', theme: '<b>' } }));
  assert.deepEqual(look.look, { arrangement: 'stack' });
  const long = cleanEntry(entry('a', 1, { businessName: 'x'.repeat(500) }));
  assert.equal(long.businessName.length, 60);
});

test('upsertEntry adds to the front, updates in place and keeps earlier captions and picture', () => {
  let list = [entry('old', 1)];
  list = upsertEntry(list, entry('new', 2, { captions: { facebook: 'FB text' } }));
  assert.deepEqual(list.map((e) => e.id), ['new', 'old']);
  list = upsertEntry(list, { id: 'new', createdAt: 3, thumb: '', captions: { google: 'G text' }, look: {} });
  assert.equal(list.length, 2);
  assert.equal(list[0].thumb, THUMB);
  assert.equal(list[0].captions.facebook, 'FB text');
  assert.equal(list[0].captions.google, 'G text');
  assert.equal(list[0].createdAt, 3);
});

test('upsertEntry respects the cap', () => {
  let list = [];
  for (let i = 0; i < 20; i++) list = upsertEntry(list, entry(`e${i}`, i + 1), 5);
  assert.equal(list.length, 5);
  assert.equal(list[0].id, 'e19');
});

test('removeEntry and fitToBudget', () => {
  const list = [entry('a', 3), entry('b', 2), entry('c', 1)];
  assert.deepEqual(removeEntry(list, 'b').map((e) => e.id), ['a', 'c']);
  const one = JSON.stringify([list[0]]).length;
  const fitted = fitToBudget(list, one + 5);
  assert.deepEqual(fitted.map((e) => e.id), ['a']);
  assert.deepEqual(fitToBudget(list, 1), []);
});

test('newEntryId is a safe short id', () => {
  const id = newEntryId(1700000000000, () => 0.5);
  assert.match(id, /^[a-z0-9]{1,40}$/);
  assert.notEqual(newEntryId(1, () => 0.1), newEntryId(1, () => 0.9));
});

test('describeWhen says today, yesterday or a date', () => {
  const now = new Date(2026, 5, 15, 18, 0).getTime();
  assert.match(describeWhen(new Date(2026, 5, 15, 9, 5).getTime(), now, 'en-US'), /^Today /);
  assert.match(describeWhen(new Date(2026, 5, 14, 9, 5).getTime(), now, 'en-US'), /^Yesterday /);
  assert.match(describeWhen(new Date(2026, 5, 1).getTime(), now, 'en-US'), /Jun/);
  assert.match(describeWhen(new Date(2024, 0, 1).getTime(), now, 'en-US'), /2024/);
});

test('hasCaptions', () => {
  assert.equal(hasCaptions(entry('a', 1)), false);
  assert.equal(hasCaptions(entry('a', 1, { captions: { google: '  ' } })), false);
  assert.equal(hasCaptions(entry('a', 1, { captions: { instagram: 'Nice' } })), true);
});
