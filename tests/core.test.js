const assert = require('assert');
const C = require('../web/core.js');

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('PASS ' + name); }

t('initial state has one page with blocks', () => {
  const s = C.createInitial();
  assert.strictEqual(s.pages.length, 1);
  assert.ok(s.pages[0].blocks.length >= 5);
  assert.strictEqual(C.activePage(s).id, s.pages[0].id);
});

t('add / delete page with descendants', () => {
  const s = C.createInitial();
  const root = s.pages[0];
  const child = C.addPage(s, 'Child', root.id);
  const grand = C.addPage(s, 'Grand', child.id);
  assert.strictEqual(s.pages.length, 3);
  assert.deepStrictEqual(C.breadcrumbs(s, grand).map(p => p.title), ['Getting Started', 'Child', 'Grand']);
  C.deletePage(s, child.id);
  assert.strictEqual(s.pages.length, 1, 'descendants removed');
});

t('add / update / remove / move block', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  const first = p.blocks[0].id;
  const b = C.addBlock(s, p.id, 'todo', 'new task', first);
  assert.strictEqual(p.blocks[1].id, b.id);
  assert.strictEqual(C.updateBlock(s, p.id, b.id, { text: 'changed', checked: true }), true);
  assert.strictEqual(p.blocks[1].text, 'changed');
  assert.strictEqual(p.blocks[1].checked, true);
  assert.strictEqual(C.moveBlock(s, p.id, b.id, -1), true);
  assert.strictEqual(p.blocks[0].id, b.id);
  assert.strictEqual(C.removeBlock(s, p.id, b.id), true);
  assert.strictEqual(p.blocks.some(x => x.id === b.id), false);
});

t('indent / outdent nesting', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  const target = p.blocks[2].id;
  assert.strictEqual(C.indentBlock(s, p.id, target, 1), true);
  const found = C.findBlock(p, target);
  assert.ok(found.parent, 'now nested under previous block');
  assert.strictEqual(C.indentBlock(s, p.id, target, -1), true);
  assert.strictEqual(C.findBlock(p, target).parent, null, 'back to top level');
});

t('search by title and block text', () => {
  const s = C.createInitial();
  C.addPage(s, 'Physics Notes');
  C.addBlock(s, s.activeId, 'text', 'square root of x');
  assert.ok(C.search(s, 'physics').length >= 1);
  assert.ok(C.search(s, 'square root').length >= 1);
  assert.strictEqual(C.search(s, 'zzzznotthere').length, 0);
});

t('markdown round trip preserves titles and block types', () => {
  const s = C.createInitial();
  const md = C.toMarkdown(s);
  assert.ok(md.includes('### Welcome to Nova'), 'heading1 block becomes ### heading');
  assert.ok(md.includes('# Getting Started'));
  assert.ok(md.includes('- [ ] Type / to open the block menu'));
  const s2 = C.fromMarkdown(md);
  assert.ok(s2.pages.length >= 1);
  assert.ok(s2.pages[0].blocks.some(b => b.type === 'todo'));
});

console.log('TOTAL ' + pass + ' pass / 0 fail');
