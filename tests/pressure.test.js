/* Nova pressure suite — model layer. Real measurements, hard thresholds. */
const assert = require('assert');
const C = require('../web/core.js');

const results = [];
function measure(name, fn, limitMs) {
  const t0 = process.hrtime.bigint();
  const r = fn();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const ok = ms <= limitMs;
  results.push({ name, ms, limitMs, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(42)} ${ms.toFixed(1)}ms / limit ${limitMs}ms`);
  return r;
}

console.log('=== Nova model pressure test ===');
console.log('Node', process.version, '| host', process.platform, process.arch);

// 1. Build a big workspace: 500 pages x 100 blocks = 50k blocks
let state = C.createInitial();
const BUILD_PAGES = 500, BLOCKS_PER_PAGE = 100;
state = measure('build 500 pages x 100 blocks', () => {
  for (let i = 1; i < BUILD_PAGES; i++) {
    const p = C.newPage('Page ' + i, i % 7 === 0 ? state.pages[0].id : null);
    for (let j = 0; j < BLOCKS_PER_PAGE; j++) {
      const type = ['text','todo','heading2','quote','code','bullet'][j % 6];
      const b = C.newBlock(type, `page${i} block${j} alpha beta gamma delta`);
      if (j % 3 === 0) b.checked = j % 6 === 0;
      p.blocks.push(b);
    }
    state.pages.push(p);
  }
  return state;
}, 5000);
let totalBlocks = state.pages.reduce((n,p) => n + countBlocks(p.blocks), 0);
function countBlocks(list) { return list.reduce((n,b) => n + 1 + countBlocks(b.children || []), 0); }
console.log(`  state: ${state.pages.length} pages, ${totalBlocks} blocks, JSON ${(JSON.stringify(state).length/1048576).toFixed(1)} MB`);

// 2. uid uniqueness at scale
measure('uid 100k unique', () => {
  const set = new Set();
  for (let i = 0; i < 100000; i++) set.add(C.uid('b'));
  assert.strictEqual(set.size, 100000);
}, 3000);

// 3. search across 50k blocks
let hits;
measure('search "gamma" across 50k blocks', () => {
  hits = C.search(state, 'gamma');
  assert.strictEqual(hits.length, BUILD_PAGES - 1); // page 0 is the seed page without "gamma"
}, 3000);
console.log(`  hits: ${hits.length} pages`);

// 4. rapid edits (editPage = only active page cloned)
const target = state.pages[250].id;
measure('5,000 single-page edits', () => {
  for (let i = 0; i < 5000; i++) {
    state = C.editPage(state, target, p => { p.blocks[0].text = 'edit-' + i; });
  }
  assert.strictEqual(state.pages[250].blocks[0].text, 'edit-4999');
}, 5000);

// 5. deep nesting: 300 levels
measure('build 300-level nested chain', () => {
  const p = C.createInitial();
  const root = C.activePage(p);
  let parent = root.blocks[0];
  for (let i = 0; i < 300; i++) {
    const child = C.newBlock('text', 'depth ' + i);
    parent.children = parent.children || [];
    parent.children.push(child);
    parent = child;
  }
  const found = C.findBlock(root, parent.id);
  assert.ok(found && found.parent, 'deepest block found with parent');
}, 2000);

// 6. Markdown export + import of the full 50k-block workspace
let md;
measure('toMarkdown 50k blocks', () => { md = C.toMarkdown(state); assert.ok(md.length > 1000000); }, 5000);
console.log(`  markdown ${(md.length/1048576).toFixed(1)} MB`);
measure('fromMarkdown 50k blocks', () => {
  const s2 = C.fromMarkdown(md);
  assert.strictEqual(s2.pages.length, state.pages.length);
}, 8000);

// 7. sanitizeState on a big serialized payload
measure('sanitizeState 50k blocks', () => {
  const clean = C.sanitizeState(JSON.parse(JSON.stringify(state)));
  assert.strictEqual(clean.pages.length, state.pages.length);
}, 6000);

// 8. breadcrumbs on deep chain (cycle safety)
measure('breadcrumbs with cyclic parentId', () => {
  const s = C.createInitial();
  const a = C.addPage(s, 'A');
  const b = C.addPage(s, 'B', a.id);
  a.parentId = b.id; // introduce cycle
  const crumbs = C.breadcrumbs(s, b);
  assert.ok(crumbs.length <= s.pages.length);
}, 1000);

// 9. deletePage with 1000 descendants
measure('deletePage cascading 1000 descendants', () => {
  const s = C.createInitial();
  const root = C.activePage(s);
  let parent = root.id;
  for (let i = 0; i < 1000; i++) parent = C.addPage(s, 'child ' + i, parent).id;
  const n = C.deletePage(s, root.id);
  assert.strictEqual(n, 1001);
  assert.strictEqual(s.pages.length, 0);
}, 3000);

const failed = results.filter(r => !r.ok);
console.log(`\nTOTAL ${results.length - failed.length} pass / ${failed.length} fail`);
if (failed.length) process.exit(1);
