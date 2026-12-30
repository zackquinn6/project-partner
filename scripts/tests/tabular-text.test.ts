import assert from 'node:assert/strict';
import test from 'node:test';

const { parseCell, parseTsv, toTsv } = await import('../../src/utils/tabularText');

test('copied rows paste back unchanged, including quotes, tabs, and line breaks', () => {
  const rows = [
    ['Item', 'Notes'],
    ['Tile "A"', 'line one\nline two'],
    ['Grout\tgray', ''],
  ];
  assert.deepEqual(parseTsv(toTsv(rows)), rows);
});

test('spreadsheet text with a trailing line break has no extra row', () => {
  assert.deepEqual(parseTsv('a\t1\r\nb\t2\r\n'), [
    ['a', '1'],
    ['b', '2'],
  ]);
});

test('numbers accept currency text and respect limits', () => {
  assert.deepEqual(parseCell('$1,234.50', { type: 'number' }), { ok: true, value: 1234.5 });
  assert.deepEqual(parseCell('', { type: 'number' }), { ok: true, value: null });
  assert.equal(parseCell('-1', { type: 'number', min: 0 }).ok, false);
  assert.equal(parseCell('101', { type: 'number', max: 100 }).ok, false);
  assert.equal(parseCell('a few', { type: 'number' }).ok, false);
});

test('dates and times are stored in one format', () => {
  assert.deepEqual(parseCell('3/9/2026', { type: 'date' }), { ok: true, value: '2026-03-09' });
  assert.deepEqual(parseCell('2026-03-09', { type: 'date' }), { ok: true, value: '2026-03-09' });
  assert.equal(parseCell('2/30/2026', { type: 'date' }).ok, false);
  assert.deepEqual(parseCell('1:30 PM', { type: 'time' }), { ok: true, value: '13:30' });
});

test('select cells match a value or a label and refuse anything else', () => {
  const options = [{ value: 'mid', label: 'Solid midrange' }];
  assert.deepEqual(parseCell('solid midrange', { type: 'select', options }), { ok: true, value: 'mid' });
  assert.deepEqual(parseCell('mid', { type: 'select', options }), { ok: true, value: 'mid' });
  assert.equal(parseCell('luxury', { type: 'select', options }).ok, false);
});
