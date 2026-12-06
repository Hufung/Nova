const assert = require('assert');
const AI = require('../web/ai-core.js');
let pass = 0;
function t(name, fn) { fn(); pass++; console.log('PASS ' + name); }

t('fixes common typos and capitalization', () => {
  const r = AI.checkGrammar('i recieve teh adress');
  assert.strictEqual(r.corrected, 'I receive the address');
  assert.ok(r.changed);
  assert.ok(r.issues.some(i => i.label === 'typo' && i.after === 'receive'));
});
t('fixes subject-verb agreement', () => {
  assert.strictEqual(AI.checkGrammar('he are happy').corrected, 'He is happy');
  assert.strictEqual(AI.checkGrammar('we has a result').corrected, 'We have a result');
});
t('fixes spacing, a/an and repeated words', () => {
  assert.strictEqual(AI.checkGrammar('this  is   a test').corrected, 'This is a test');
  assert.strictEqual(AI.checkGrammar('a apple').corrected, 'An apple');
  assert.strictEqual(AI.checkGrammar('an book').corrected, 'A book');
  assert.strictEqual(AI.checkGrammar('the the result').corrected, 'The result');
});
t('leaves correct text unchanged', () => {
  const r = AI.checkGrammar('Already correct sentence.');
  assert.strictEqual(r.corrected, 'Already correct sentence.');
  assert.strictEqual(r.changed, false);
});
t('keeps single-letter math variables and code-like text', () => {
  assert.strictEqual(AI.checkGrammar('x = teh square root of x').corrected, 'X = the square root of x');
  assert.ok(AI.checkGrammar('v = u + at').corrected.includes('V = u + at'));
});
t('collects context and builds a bounded prompt', () => {
  const s = AI.__testState();
  const ctx = AI.extractContext(s.pages[0], s.pages[0].blocks[1].id, 400);
  assert.ok(ctx.includes('Getting Started'));
  const messages = AI.buildPrompt('continue', ctx, 'A local-first');
  assert.strictEqual(messages[0].role, 'system');
  assert.strictEqual(messages[1].role, 'user');
  assert.ok(messages[1].content.includes('A local-first'));
});
t('postProcess strips markdown fences and preambles', () => {
  assert.strictEqual(AI.postProcess('```\nHello world\n```', 'Hi'), 'Hello world');
  assert.strictEqual(AI.postProcess('Here is the continuation: Hello world', 'Hi'), 'Hello world');
  assert.strictEqual(AI.postProcess('"Hello world"', 'Hi'), 'Hello world');
});
t('offline fallback works with no model', () => {
  assert.ok(AI.heuristic('continue', 'Gravity is a force').length > 0);
  assert.ok(AI.heuristic('summarise', 'a b c. d e f.').length > 0);
  assert.strictEqual(AI.heuristic('unknown', 'x'), '');
});
console.log('TOTAL ' + pass + ' pass / 0 fail');
