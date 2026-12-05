const assert = require('assert');
const C = require('../web/core.js');

// Build a workspace with 40 pages, each 30 blocks, to simulate a heavy store.
const s = C.createInitial();
for (let i = 1; i < 40; i++) C.addPage(s, 'Page ' + i);
s.pages.forEach(p => { for (let j = 0; j < 30; j++) p.blocks.push(C.newBlock('text', 'block ' + j)); });

const target = s.pages[7].id;
const N = 2000;

// Old pattern: deep-clone every page + every block on each edit.
let t0 = Date.now();
let cur = s;
for (let i = 0; i < N; i++) {
  const copy = { ...cur, pages: cur.pages.map(p => ({ ...p, blocks: p.blocks.map(b => ({ ...b })) })) };
  const pg = copy.pages.find(p => p.id === target);
  pg.blocks[0].text = 'x' + i;
  cur = copy;
}
const oldMs = Date.now() - t0;

// New pattern: editPage clones ONLY the edited page.
t0 = Date.now();
cur = s;
for (let i = 0; i < N; i++) {
  cur = C.editPage(cur, target, pg => { pg.blocks[0].text = 'x' + i; });
}
const newMs = Date.now() - t0;

const untouchedIdentity = cur.pages[0] === s.pages[0] && cur.pages[39] === s.pages[39];
assert.ok(untouchedIdentity, 'untouched pages share identity');

console.log('old (deep clone all): ' + oldMs + 'ms');
console.log('new (editPage):       ' + newMs + 'ms');
console.log('speedup: ' + (oldMs / Math.max(newMs, 1)).toFixed(1) + 'x');
assert.ok(newMs <= oldMs, 'editPage must not be slower');
console.log('PASS editPage is faster and preserves identity');
