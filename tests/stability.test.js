const assert = require('assert');
const C = require('../web/core.js');

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('PASS ' + name); }

t('uid generates unique ids in a tight loop', () => {
  const ids = new Set();
  for (let i = 0; i < 20000; i++) ids.add(C.uid('b'));
  assert.strictEqual(ids.size, 20000);
});

t('markdown round trip keeps todo checked state', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  C.updateBlock(s, p.id, p.blocks[3].id, { checked: true });
  const md = C.toMarkdown(s);
  assert.ok(md.includes('- [x] Type / to open the block menu'));
  const s2 = C.fromMarkdown(md);
  const todo = s2.pages[0].blocks.find(b => b.type === 'todo');
  assert.strictEqual(todo.checked, true);
});

t('markdown round trip keeps nested children', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  C.indentBlock(s, p.id, p.blocks[2].id, 1);
  C.indentBlock(s, p.id, p.blocks[3].id, 1);
  const s2 = C.fromMarkdown(C.toMarkdown(s));
  assert.ok(s2.pages[0].blocks.some(b => b.children && b.children.length));
});

t('markdown round trip keeps callout / code / image / divider', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  p.blocks = [
    C.newBlock('callout', 'remember me'),
    C.newBlock('code', 'line1\nline2'),
    C.newBlock('image', 'https://example.com/a.png'),
    C.newBlock('divider', ''),
  ];
  const s2 = C.fromMarkdown(C.toMarkdown(s));
  const types = s2.pages[0].blocks.map(b => b.type);
  assert.ok(types.includes('callout'), 'callout');
  assert.ok(types.includes('code'), 'code');
  assert.strictEqual(s2.pages[0].blocks.find(b => b.type === 'code').text, 'line1\nline2');
  assert.ok(types.includes('image'), 'image');
  assert.ok(types.includes('divider'), 'divider');
});

t('sanitizeState rejects corrupt storage and repairs missing fields', () => {
  assert.strictEqual(C.sanitizeState(null), null);
  assert.strictEqual(C.sanitizeState({ pages: 'nope' }), null);
  const fixed = C.sanitizeState({ pages: [{ id: 'p1', title: 'X', blocks: [{ id: 'b1', type: 'text', text: 'hi' }] }], activeId: 'p1', settings: {} });
  assert.ok(fixed);
  assert.strictEqual(fixed.pages[0].blocks[0].children.length, 0);
  assert.strictEqual(fixed.pages[0].icon, 'doc');
});

t('ensurePage creates a page for an empty workspace', () => {
  const s = { pages: [], activeId: null, settings: { theme: 'light' } };
  C.ensurePage(s);
  assert.strictEqual(s.pages.length, 1);
  assert.strictEqual(s.activeId, s.pages[0].id);
});

t('editPage uses structural sharing: other pages keep identity', () => {
  const s = C.createInitial();
  C.addPage(s, 'Other');
  C.addPage(s, 'Third');
  const before = s.pages.map(p => p.id);
  const next = C.editPage(s, before[0], p => { p.title = 'Renamed'; });
  assert.strictEqual(next.pages[0].title, 'Renamed');
  assert.strictEqual(next.pages[1], s.pages[1]);
  assert.strictEqual(next.pages[2], s.pages[2]);
  assert.notStrictEqual(next.pages[0], s.pages[0]);
  assert.strictEqual(s.pages[0].title, 'Getting Started', 'old state not mutated');
});

t('editPage deep-clones nested children (no stale mutation)', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  C.indentBlock(s, p.id, p.blocks[2].id, 1);
  const target = p.blocks[1].children[0];
  const next = C.editPage(s, p.id, pg => {
    const nested = pg.blocks[1].children[0];
    nested.text = 'CHANGED';
  });
  assert.strictEqual(C.findBlock(next.pages[0], target.id).block.text, 'CHANGED');
  assert.notStrictEqual(target.text, 'CHANGED', 'old state untouched');
});

t('editPage no-ops on unknown page', () => {
  const s = C.createInitial();
  assert.strictEqual(C.editPage(s, 'missing', p => { p.title = 'X'; }), s);
});

console.log('TOTAL ' + pass + ' pass / 0 fail');
