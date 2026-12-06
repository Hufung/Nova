(function (root) {
  'use strict';
  var TYPOS = [
    ['teh','the'],['recieve','receive'],['recieved','received'],['seperate','separate'],
    ['definately','definitely'],['alot','a lot'],['thier','their'],['wich','which'],
    ['adress','address'],['occured','occurred'],['becuase','because'],['untill','until'],
    ['wierd','weird'],['goverment','government'],['enviroment','environment'],
    ['acheive','achieve'],['dont',"don't"],['cant',"can't"],['wont',"won't"],
    ['isnt',"isn't"],['arent',"aren't"],['doesnt',"doesn't"],['didnt',"didn't"],
    ['shouldnt',"shouldn't"],['couldnt',"couldn't"],['wouldnt',"wouldn't"],
    ['havent',"haven't"],['hasnt',"hasn't"],['im',"I'm"]
  ];
  var AGREEMENT = [
    ['i is','I am'],['i are','I am'],['he are','he is'],['she are','she is'],
    ['it are','it is'],['they is','they are'],['you is','you are'],['we is','we are'],
    ['he have','he has'],['she have','she has'],['it have','it has'],['i has','I have'],
    ['you has','you have'],['we has','we have'],['they has','they have'],
    ['more better','better'],['more bigger','bigger']
  ];
  function issue(label, before, after) { return { label: label, before: before, after: after }; }

  // Token-safe replacement: never touch a word that is part of a longer identifier/code token.
  function replaceWords(text, pairs, label) {
    var issues = [];
    pairs.forEach(function (p) {
      var re = new RegExp('(^|[^A-Za-z0-9_])(' + p[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?=$|[^A-Za-z0-9_])', 'gi');
      text = text.replace(re, function (m, pre, word) {
        issues.push(issue(label, word, p[1]));
        return pre + p[1];
      });
    });
    return { text: text, issues: issues };
  }

  function checkGrammar(input) {
    var text = String(input == null ? '' : input);
    var original = text;
    var issues = [];
    var r = replaceWords(text, TYPOS, 'typo'); text = r.text; issues = issues.concat(r.issues);
    r = replaceWords(text, AGREEMENT, 'agreement'); text = r.text; issues = issues.concat(r.issues);

    var before = text;
    text = text.replace(/\b(\w+)\s+\1\b/gi, function (m, w) { issues.push(issue('repeated', m, w)); return w; });
    text = text.replace(/[ \t]{2,}/g, function (m) { issues.push(issue('spacing', m, ' ')); return ' '; });
    text = text.replace(/\s+([,.;:!?])/g, function (m, p) { issues.push(issue('spacing', m, p)); return p; });
    text = text.replace(/([(\[{])\s+/g, function (m, p) { issues.push(issue('spacing', m, p)); return p; });
    text = text.replace(/\s+([)\]}])/g, function (m, p) { issues.push(issue('spacing', m, p)); return p; });
    if (text !== before) issues.push(issue('spacing', before, text));

    before = text;
    text = text.replace(/\ba\s+([aeiou]\w*)/gi, function (m, w) { issues.push(issue('article', m, 'An ' + w)); return 'An ' + w; });
    text = text.replace(/\ban\s+([bcdfghjklmnpqrstvwxyz]\w*)/gi, function (m, w) { issues.push(issue('article', m, 'a ' + w)); return 'a ' + w; });
    text = text.replace(/\bi\b/g, 'I');
    if (text !== before) issues.push(issue('article', before, text));

    // Capitalise sentence starts; skip single-letter math variables and equations.
    // A "sentence start" is start-of-text or after .!? + space, with a word of >=2 chars
    // (or a genuine sentence word even if short, e.g. "I"/"a" handled by article rules).
    text = text.replace(/(^|[.!?]\s+)([a-z])(\w*)/g, function (m, pre, c, rest) {
      if (!rest) return m; // single-letter token — likely a math variable (x, v, u)
      var out = pre + c.toUpperCase() + rest;
      issues.push(issue('capitalisation', m, out));
      return out;
    });
    text = text.replace(/\s+$/, '');
    return { corrected: text, issues: issues, changed: text !== original };
  }

  function plain(block) {
    if (!block) return '';
    if (Array.isArray(block)) return block.map(function (r) { return r.t || ''; }).join('');
    return String(block.text || '');
  }
  function extractContext(page, blockId, maxChars) {
    maxChars = maxChars || 1200;
    var parts = ['Document: ' + (page.title || 'Untitled')];
    (page.blocks || []).forEach(function (b) {
      var t = plain(b);
      if (!t) return;
      var prefix = b.type === 'heading1' ? '# ' : b.type === 'heading2' ? '## ' : b.type === 'bullet' ? '- ' : '';
      parts.push(prefix + (b.id === blockId ? '[CURRENT] ' : '') + t);
    });
    return parts.join('\n').slice(0, maxChars);
  }
  var INSTRUCTIONS = {
    continue: 'Continue the user text in the same language and style. Return ONLY the continuation text, no preamble, no quotes.',
    summarise: 'Summarise the user text in at most 3 short sentences. Return ONLY the summary.',
    rewrite: 'Rewrite the user text to be clearer and more formal, keeping the meaning and language. Return ONLY the rewritten text.',
    grammar: 'Correct grammar and spelling in the user text, keeping the meaning and language. Return ONLY the corrected text.'
  };
  function buildPrompt(task, context, selection) {
    return [
      { role: 'system', content: INSTRUCTIONS[task] || INSTRUCTIONS.rewrite },
      { role: 'user', content: 'Document context:\n' + (context || '') + '\n\nText:\n' + (selection || '') }
    ];
  }
  function postProcess(output, original) {
    var s = String(output == null ? '' : output).trim();
    s = s.replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```$/, '').trim();
    s = s.replace(/^(here is|here's|the result is|sure[,\s!]*)[^\n:]{0,40}:\s*/i, '').trim();
    s = s.replace(/^["'“”]([\s\S]*?)["'“”]$/, '$1').trim();
    return s;
  }
  function heuristic(task, text) {
    var t = String(text || '').trim();
    if (!t) return '';
    if (task === 'grammar') return checkGrammar(t).corrected;
    if (task === 'continue') {
      var last = t.replace(/[.!?]+$/, '').split(/[.!?]\s+/).pop().trim();
      return last ? 'This matters because ' + last.charAt(0).toLowerCase() + last.slice(1) + ' is part of the same idea.' : '';
    }
    if (task === 'summarise') {
      var sentences = t.split(/[.!?]+/).map(function (x) { return x.trim(); }).filter(Boolean);
      return sentences.slice(0, 2).join('. ') + (sentences.length > 2 ? '.' : '');
    }
    if (task === 'rewrite') return checkGrammar(t).corrected;
    return '';
  }
  // Tiny deterministic fixture for tests (avoids depending on app state).
  function __testState() {
    return { pages: [{ title: 'Getting Started', blocks: [
      { id: 'b1', type: 'heading1', text: 'Welcome' },
      { id: 'b2', type: 'text', text: 'A local-first workspace.' }
    ] }] };
  }
  var api = { checkGrammar: checkGrammar, extractContext: extractContext, buildPrompt: buildPrompt,
    postProcess: postProcess, heuristic: heuristic, __testState: __testState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NovaAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
