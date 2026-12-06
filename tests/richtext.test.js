const assert = require('assert');
const C = require('../web/core.js');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('PASS ' + name); }

t('plainText handles string and runs', () => {
  assert.strictEqual(C.plainText('hello'), 'hello');
  assert.strictEqual(C.plainText([{t:'a'},{t:'b'},{t:'c'}]), 'abc');
  assert.strictEqual(C.plainText(null), '');
});

t('runFromBlock defaults to a single run', () => {
  assert.deepStrictEqual(C.runFromBlock({ text:'hi', meta:{} }), [{t:'hi'}]);
  assert.deepStrictEqual(C.runFromBlock({ text:'hi', meta:{ inline:[{t:'x',b:true}] } }), [{t:'x',b:true}]);
});

t('setRunFormat bolds a selected range', () => {
  const runs = [{t:'hello world'}];
  const out = C.setRunFormat(runs, 6, 11, 'b', true);
  assert.strictEqual(C.plainText(out), 'hello world');
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].t, 'hello ');
  assert.strictEqual(out[1].t, 'world');
  assert.strictEqual(out[1].b, true);
  assert.deepStrictEqual(runs, [{t:'hello world'}], 'input unchanged');
});

t('setRunFormat toggles and merges adjacent identical runs', () => {
  let runs = [{t:'abcdef'}];
  runs = C.setRunFormat(runs, 1, 3, 'i', true); // a[bc]def
  runs = C.setRunFormat(runs, 1, 3, 'i', false); // toggle off
  assert.strictEqual(runs.length, 1, 'merged back');
  assert.ok(!runs[0].i, 'italic removed');
});

t('setRunFormat sets colour and highlight', () => {
  let runs = [{t:'colour me'}];
  runs = C.setRunFormat(runs, 0, 6, 'color', '#e00');
  runs = C.setRunFormat(runs, 7, 9, 'highlight', '#ff0');
  assert.strictEqual(runs.find(r=>r.color).t, 'colour');
  assert.strictEqual(runs.find(r=>r.highlight).t, 'me');
});

t('rich inline survives cloneBlock and sanitizeState', () => {
  const s = C.createInitial();
  const p = C.activePage(s);
  const b = p.blocks[0];
  b.meta.inline = [{t:'bold',b:true},{t:' normal'}];
  const clone = C.cloneBlock(b);
  assert.deepStrictEqual(clone.meta.inline, b.meta.inline);
  const clean = C.sanitizeState(s);
  assert.deepStrictEqual(clean.pages[0].blocks[0].meta.inline, b.meta.inline);
});

console.log('TOTAL ' + pass + ' pass / 0 fail');
