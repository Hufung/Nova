const assert = require('assert');
const C = require('../web/core.js');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('PASS ' + name); }

t('markdown shortcuts map all prefixes', () => {
  const cases = [['# X','heading1','X'], ['## X','heading2','X'], ['### X','heading3','X'],
    ['- X','bullet','X'], ['[] X','todo','X'], ['[ ] X','todo','X'],
    ['1. X','numbered','X'], ['> X','quote','X'], ['```','code',''], ['---','divider','']];
  for (const [input, type, text] of cases) {
    const r = C.markdownShortcut(input);
    assert.deepStrictEqual(r, { type, text }, input);
  }
  assert.strictEqual(C.markdownShortcut('plain text'), null);
});

t('newTable creates rows x cols grid', () => {
  const b = C.newTable(3, 4);
  assert.strictEqual(b.type, 'table');
  assert.strictEqual(b.meta.rows.length, 3);
  assert.strictEqual(b.meta.rows[0].length, 4);
});

t('setCell / addTableRow / addTableColumn grow the grid', () => {
  const b = C.newTable(2, 2);
  C.setCell(b, 0, 0, 'Name'); C.setCell(b, 0, 1, 'Value');
  C.setCell(b, 1, 0, 'x'); C.setCell(b, 1, 1, '42');
  assert.strictEqual(b.meta.rows[1][1], '42');
  C.addTableRow(b); assert.strictEqual(b.meta.rows.length, 3);
  C.addTableColumn(b); assert.strictEqual(b.meta.rows[0].length, 3);
  C.setCell(b, 5, 5, 'far'); assert.strictEqual(b.meta.rows[5][5], 'far');
});

t('table / url / link survive markdown round trip', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  const tbl = C.newTable(2, 2);
  C.setCell(tbl, 0, 0, 'A'); C.setCell(tbl, 0, 1, 'B');
  C.setCell(tbl, 1, 0, '1'); C.setCell(tbl, 1, 1, '2');
  const url = C.newBlock('url', 'https://example.com/page'); url.meta = { title: 'Example' };
  const link = C.newBlock('link', 'read more'); link.meta = { url: 'https://example.com/read' };
  p.blocks = [tbl, url, link];
  const md = C.toMarkdown(s);
  assert.ok(md.includes('| A | B |'), 'table markdown');
  assert.ok(md.includes('[@ Example](https://example.com/page)'), 'url markdown');
  assert.ok(md.includes('[read more](https://example.com/read)'), 'link markdown');
  const s2 = C.fromMarkdown(md);
  const types = s2.pages[0].blocks.map(b => b.type);
  assert.ok(types.includes('table'), 'table restored');
  assert.ok(types.includes('url'), 'url restored');
  assert.ok(types.includes('link'), 'link restored');
  const t2 = s2.pages[0].blocks.find(b => b.type === 'table');
  assert.strictEqual(t2.meta.rows[0][0], 'A', 'table cell preserved');
  const l2 = s2.pages[0].blocks.find(b => b.type === 'link');
  assert.strictEqual(l2.meta.url, 'https://example.com/read', 'link URL preserved');
});

t('cloneBlock deep-clones table meta (immutability)', () => {
  const b = C.newTable(2, 2);
  C.setCell(b, 0, 0, 'orig');
  const clone = C.cloneBlock(b);
  C.setCell(clone, 0, 0, 'changed');
  assert.strictEqual(b.meta.rows[0][0], 'orig', 'original untouched');
});

console.log('TOTAL ' + pass + ' pass / 0 fail');
