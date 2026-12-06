/* Nova core — pure, DOM-free model. Notion-style block editor store. */
(function (root) {
  'use strict';

  var _seq = 0;
  function uid(prefix) {
    _seq = (_seq + 1) % 0xffffff;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      _seq.toString(36) + Math.random().toString(36).slice(2, 7);
  }

  var BLOCK_TYPES = ['text', 'heading1', 'heading2', 'heading3', 'todo', 'bullet',
    'numbered', 'quote', 'code', 'divider', 'toggle', 'callout', 'image', 'table', 'url', 'link'];

  function newBlock(type, text) {
    return {
      id: uid('b'),
      type: type || 'text',
      text: text || '',
      checked: false,
      children: [],
      collapsed: false,
      meta: {}
    };
  }

  function newPage(title, parentId) {
    return {
      id: uid('p'),
      title: title || 'Untitled',
      icon: 'doc',
      parentId: parentId || null,
      blocks: [newBlock('text', '')],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      favorite: false
    };
  }

  function createInitial() {
    var p = newPage('Getting Started');
    p.icon = 'sparkles';
    p.blocks = [
      newBlock('heading1', 'Welcome to Nova'),
      newBlock('text', 'A local-first workspace. Everything you write stays on this device.'),
      newBlock('heading2', 'Try the basics'),
      newBlock('todo', 'Type / to open the block menu'),
      newBlock('todo', 'Create a nested page'),
      newBlock('quote', 'Your data is yours.'),
      newBlock('divider', ''),
      newBlock('text', '')
    ];
    p.favorite = true;
    return { version: 1, pages: [p], activeId: p.id, settings: { theme: 'light' } };
  }

  function getPage(state, id) {
    for (var i = 0; i < state.pages.length; i++) {
      if (state.pages[i].id === id) return state.pages[i];
    }
    return null;
  }

  function activePage(state) {
    return getPage(state, state.activeId) || state.pages[0] || null;
  }

  function cloneBlock(b) {
    var c = {
      id: b.id, type: b.type || 'text', text: b.text || '',
      checked: !!b.checked, collapsed: !!b.collapsed,
      children: [], meta: b.meta ? JSON.parse(JSON.stringify(b.meta)) : {}
    };
    if (b.children && b.children.length) {
      c.children = b.children.map(cloneBlock);
    }
    return c;
  }

  function clonePage(p) {
    return {
      id: p.id, title: p.title || 'Untitled', icon: p.icon || 'doc',
      parentId: p.parentId || null, blocks: (p.blocks || []).map(cloneBlock),
      createdAt: p.createdAt || Date.now(), updatedAt: p.updatedAt || Date.now(),
      favorite: !!p.favorite, _collapsed: !!p._collapsed
    };
  }

  /** Immutable update of ONE page: all other pages keep object identity (React can skip re-render). */
  function editPage(state, pageId, mutator) {
    var idx = -1;
    for (var i = 0; i < state.pages.length; i++) {
      if (state.pages[i].id === pageId) { idx = i; break; }
    }
    if (idx < 0) return state;
    var next = state.pages.slice();
    var copy = clonePage(state.pages[idx]);
    mutator(copy);
    next[idx] = copy;
    var out = { version: state.version || 1, pages: next,
      activeId: state.activeId, settings: state.settings };
    return out;
  }

  /** Validate/upgrade a persisted state. Returns null when unusable. */
  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pages)) return null;
    var pages = [];
    var seen = {};
    for (var i = 0; i < raw.pages.length; i++) {
      var p = raw.pages[i];
      if (!p || typeof p !== 'object' || !p.id || seen[p.id]) continue;
      seen[p.id] = 1;
      var blocks = Array.isArray(p.blocks) ? p.blocks.filter(function (b) {
        return b && typeof b === 'object' && b.id;
      }).map(cloneBlock) : [];
      if (!blocks.length) blocks = [newBlock('text', '')];
      pages.push({
        id: p.id, title: typeof p.title === 'string' ? p.title : 'Untitled',
        icon: p.icon || 'doc', parentId: p.parentId || null,
        blocks: blocks, createdAt: p.createdAt || Date.now(),
        updatedAt: p.updatedAt || Date.now(), favorite: !!p.favorite,
        _collapsed: !!p._collapsed
      });
    }
    if (!pages.length) return null;
    var ids = {}; pages.forEach(function (p) { ids[p.id] = 1; });
    return {
      version: raw.version || 1, pages: pages,
      activeId: ids[raw.activeId] ? raw.activeId : pages[0].id,
      settings: { theme: (raw.settings && raw.settings.theme === 'dark') ? 'dark' : 'light' }
    };
  }

  /** Guarantee at least one page exists and activeId points at a real page. */
  function ensurePage(state) {
    if (!state.pages || !state.pages.length) {
      var p = newPage('Untitled');
      state.pages = [p]; state.activeId = p.id; return p;
    }
    if (!getPage(state, state.activeId)) state.activeId = state.pages[0].id;
    return getPage(state, state.activeId);
  }

  function addPage(state, title, parentId) {
    var p = newPage(title, parentId);
    state.pages.push(p);
    state.activeId = p.id;
    return p;
  }

  function deletePage(state, id) {
    var ids = [id];
    // include descendants
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < state.pages.length; i++) {
        if (ids.indexOf(state.pages[i].parentId) >= 0 && ids.indexOf(state.pages[i].id) < 0) {
          ids.push(state.pages[i].id); changed = true;
        }
      }
    }
    state.pages = state.pages.filter(function (p) { return ids.indexOf(p.id) < 0; });
    if (ids.indexOf(state.activeId) >= 0) {
      state.activeId = state.pages.length ? state.pages[0].id : null;
    }
    return ids.length;
  }

  function findBlock(page, id) {
    function walk(list, parent) {
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (b.id === id) return { block: b, siblings: list, index: i, parent: parent || null };
        if (b.children && b.children.length) {
          var r = walk(b.children, b);
          if (r) return r;
        }
      }
      return null;
    }
    return walk(page.blocks, null);
  }

  function addBlock(state, pageId, type, text, afterId) {
    var page = getPage(state, pageId);
    if (!page) return null;
    var b = newBlock(type, text);
    var found = afterId ? findBlock(page, afterId) : null;
    if (found) found.siblings.splice(found.index + 1, 0, b);
    else page.blocks.push(b);
    page.updatedAt = Date.now();
    return b;
  }

  function updateBlock(state, pageId, blockId, patch) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var found = findBlock(page, blockId);
    if (!found) return false;
    Object.keys(patch).forEach(function (k) { found.block[k] = patch[k]; });
    page.updatedAt = Date.now();
    return true;
  }

  function removeBlock(state, pageId, blockId) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var found = findBlock(page, blockId);
    if (!found) return false;
    found.siblings.splice(found.index, 1);
    page.updatedAt = Date.now();
    return true;
  }

  function moveBlock(state, pageId, blockId, dir) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var found = findBlock(page, blockId);
    if (!found) return false;
    var j = found.index + dir;
    if (j < 0 || j >= found.siblings.length) return false;
    var tmp = found.siblings[found.index];
    found.siblings[found.index] = found.siblings[j];
    found.siblings[j] = tmp;
    page.updatedAt = Date.now();
    return true;
  }

  function indentBlock(state, pageId, blockId, delta) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var found = findBlock(page, blockId, null);
    if (!found) return false;
    if (delta > 0) {
      if (found.index === 0) return false;
      var prev = found.siblings[found.index - 1];
      found.siblings.splice(found.index, 1);
      prev.children = prev.children || [];
      prev.children.push(found.block);
    } else {
      if (!found.parent) return false;
      var host = findBlock(page, found.parent.id);
      if (!host) return false;
      var k = host.siblings.indexOf(found.parent);
      host.siblings.splice(k + 1, 0, found.block);
      found.siblings.splice(found.index, 1);
    }
    page.updatedAt = Date.now();
    return true;
  }

  function search(state, query) {
    var q = (query || '').trim().toLowerCase();
    if (!q) return [];
    var out = [];
    state.pages.forEach(function (p) {
      var inTitle = p.title.toLowerCase().indexOf(q) >= 0;
      var hits = [];
      function walk(blocks) {
        blocks.forEach(function (b) {
          if (b.text && b.text.toLowerCase().indexOf(q) >= 0) hits.push(b);
          if (b.children) walk(b.children);
        });
      }
      walk(p.blocks);
      if (inTitle || hits.length) out.push({ page: p, titleHit: inTitle, blocks: hits });
    });
    return out;
  }

  function breadcrumbs(state, page) {
    var out = [], seen = {}, p = page;
    while (p && !seen[p.id]) {
      seen[p.id] = 1;
      out.unshift(p);
      p = p.parentId ? getPage(state, p.parentId) : null;
    }
    return out;
  }

  function toMarkdown(state) {
    var lines = [];
    state.pages.forEach(function (p) {
      lines.push('# ' + p.title);
      lines.push('');
      function walk(blocks, depth) {
        blocks.forEach(function (b) {
          var pad = '  '.repeat(depth);
          var t = b.text || '';
          if (b.type === 'heading1') lines.push(pad + '### ' + t);
          else if (b.type === 'heading2') lines.push(pad + '#### ' + t);
          else if (b.type === 'heading3') lines.push(pad + '##### ' + t);
          else if (b.type === 'todo') lines.push(pad + '- [' + (b.checked ? 'x' : ' ') + '] ' + t);
          else if (b.type === 'bullet') lines.push(pad + '- ' + t);
          else if (b.type === 'numbered') lines.push(pad + '1. ' + t);
          else if (b.type === 'quote') lines.push(pad + '> ' + t);
          else if (b.type === 'code') lines.push(pad + '```\n' + t + '\n```');
          else if (b.type === 'divider') lines.push(pad + '---');
          else if (b.type === 'callout') lines.push(pad + '> [!] ' + t);
          else if (b.type === 'image') lines.push(pad + '![](' + t + ')');
          else if (b.type === 'url') lines.push(pad + '[@ ' + (b.meta && b.meta.title ? b.meta.title : t) + '](' + t + ')');
          else if (b.type === 'link') lines.push(pad + '[' + t + '](' + ((b.meta && b.meta.url) || '') + ')');
          else if (b.type === 'table') {
            var rows = (b.meta && b.meta.rows) || [['', ''], ['', '']];
            rows.forEach(function (row, ri) {
              lines.push(pad + '| ' + row.join(' | ') + ' |');
              if (ri === 0) lines.push(pad + '| ' + row.map(function(){ return '---'; }).join(' | ') + ' |');
            });
          }
          else lines.push(pad + t);
          if (b.children) walk(b.children, depth + 1);
        });
      }
      walk(p.blocks, 0);
      lines.push('');
      lines.push('===');
      lines.push('');
    });
    return lines.join('\n');
  }

  function fromMarkdown(md) {
    var state = createInitial();
    state.pages = [];
    var cur = null;
    var codeBuf = null;
    var tableBuf = null; // { block, headerDone }
    function addTableRowTo(buf, line) {
      var cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (s) { return s.trim(); });
      if (cells.length === 1 && /^[\s:-]+$/.test(cells[0])) return; // separator row
      // separator row like | --- | --- |
      if (cells.every(function (c) { return /^:?-+:?$/.test(c) && c.length > 0; })) { buf.headerDone = true; return; }
      buf.block.meta = buf.block.meta || {};
      if (!buf.block.meta.rows) buf.block.meta.rows = [];
      buf.block.meta.rows.push(cells);
    }
    function flushTable() {
      if (tableBuf && tableBuf.block.meta.rows.length) addBlock(tableBuf.block, tableBuf.depth);
      tableBuf = null;
    }
    var indentStack = []; // depth -> block whose children receive deeper lines
    function addBlock(b, depth) {
      if (depth <= 0 || !indentStack.length) { cur.blocks.push(b); return; }
      var parent = indentStack[Math.min(depth - 1, indentStack.length - 1)];
      parent.children = parent.children || [];
      parent.children.push(b);
    }
    function depthOf(line) {
      var m = /^( +)/.exec(line);
      return m ? Math.floor(m[1].length / 2) : 0;
    }
    (md || '').split('\n').forEach(function (rawLine) {
      var depth = depthOf(rawLine);
      var line = rawLine.replace(/^ +/, '');
      if (codeBuf !== null) {
        if (/^```/.test(line.trim())) {
          var cb = newBlock('code', codeBuf.join('\n')); addBlock(cb, depth); codeBuf = null;
        } else codeBuf.push(rawLine.replace(/^ {2}/, ''));
        return;
      }
      if (/^# /.test(line)) {
        flushTable();
        cur = newPage(line.slice(2).trim()); state.pages.push(cur); indentStack = []; return;
      }
      if (!cur) return;
      if (/^\|/.test(line.trim())) {
        if (!tableBuf) tableBuf = { block: newBlock('table',''), depth: depth, headerDone: false };
        addTableRowTo(tableBuf, line.trim());
        return;
      }
      flushTable();
      if (/^```/.test(line.trim())) { codeBuf = []; return; }
      if (/^===/.test(line.trim())) return; // page separator
      var b = null;
      if (/^##### /.test(line)) b = newBlock('heading3', line.slice(6));
      else if (/^#### /.test(line)) b = newBlock('heading2', line.slice(5));
      else if (/^### /.test(line)) b = newBlock('heading1', line.slice(4));
      else if (/^- \[[ xX]\] /.test(line)) {
        var checked = line.charAt(3).toLowerCase() === 'x';
        b = newBlock('todo', line.slice(6)); b.checked = checked;
      }
      else if (/^- /.test(line)) b = newBlock('bullet', line.slice(2));
      else if (/^\d+\. /.test(line)) b = newBlock('numbered', line.replace(/^\d+\. /, ''));
      else if (/^> \[!\] /.test(line)) b = newBlock('callout', line.slice(6));
      else if (/^> /.test(line)) b = newBlock('quote', line.slice(2));
      else if (/^!\[\]\(.*\)$/.test(line)) b = newBlock('image', line.slice(4, -1));
      else if (/^\[@ ([^\]]*)\]\((.*)\)$/.test(line)) {
        var mu = /^\[@ ([^\]]*)\]\((.*)\)$/.exec(line);
        b = newBlock('url', mu[2]); b.meta = { title: mu[1] };
      }
      else if (/^\[([^\]]*)\]\((.*)\)$/.test(line)) {
        var ml = /^\[([^\]]*)\]\((.*)\)$/.exec(line);
        b = newBlock('link', ml[1]); b.meta = { url: ml[2] };
      }
      else if (/^---\s*$/.test(line)) b = newBlock('divider', '');
      else if (line.trim()) b = newBlock('text', line);
      if (b) {
        addBlock(b, depth);
        indentStack[depth] = b;
        indentStack.length = depth + 1;
      }
    });
    flushTable();
    if (codeBuf !== null && cur) addBlock(newBlock('code', codeBuf.join('\n')), 0);
    if (!state.pages.length) state.pages.push(newPage('Untitled'));
    state.activeId = state.pages[0].id;
    return state;
  }

  /* Markdown input shortcuts: "# " -> heading, "- " -> bullet, "[] " -> todo, "> " -> quote, "```" -> code. */
  var MD_SHORTCUTS = [
    ['# ', 'heading1'], ['## ', 'heading2'], ['### ', 'heading3'],
    ['- ', 'bullet'], ['* ', 'bullet'], ['[] ', 'todo'], ['[ ] ', 'todo'],
    ['1. ', 'numbered'], ['> ', 'quote'], ['```', 'code'], ['---', 'divider']
  ];
  function markdownShortcut(text) {
    if (!text) return null;
    for (var i = 0; i < MD_SHORTCUTS.length; i++) {
      if (text.indexOf(MD_SHORTCUTS[i][0]) === 0) {
        return { type: MD_SHORTCUTS[i][1], text: text.slice(MD_SHORTCUTS[i][0].length) };
      }
    }
    return null;
  }

  function newTable(rows, cols) {
    rows = rows || 2; cols = cols || 2;
    var grid = [];
    for (var r = 0; r < rows; r++) {
      var row = [];
      for (var c = 0; c < cols; c++) row.push('');
      grid.push(row);
    }
    var b = newBlock('table', '');
    b.meta = { rows: grid };
    return b;
  }

  function setCell(block, r, c, value) {
    if (!block.meta) block.meta = {};
    if (!block.meta.rows) block.meta.rows = [['', ''], ['', '']];
    while (block.meta.rows.length <= r) block.meta.rows.push(block.meta.rows[0].map(function(){return '';}));
    while (block.meta.rows[r].length <= c) block.meta.rows[r].push('');
    block.meta.rows[r][c] = value;
  }

  function addTableRow(block) {
    if (!block.meta || !block.meta.rows) return;
    block.meta.rows.push(block.meta.rows[0].map(function(){ return ''; }));
  }

  function addTableColumn(block) {
    if (!block.meta || !block.meta.rows) return;
    block.meta.rows.forEach(function (row) { row.push(''); });
  }

  /* Inline rich text: array of runs, e.g. [{t:'hello',b:true},{t:' world'}]. */
  function plainText(runs) {
    if (!runs) return '';
    if (typeof runs === 'string') return runs;
    return runs.map(function (r) { return r.t || ''; }).join('');
  }
  function runFromBlock(block) {
    var txt = block.text || '';
    var inline = block.meta && block.meta.inline;
    if (inline && inline.length) return inline;
    return [{ t: txt }];
  }
  function setRunFormat(runs, start, end, key, value) {
    // Split runs at [start,end) and toggle/set a format flag. Indexes are in plain text coordinates.
    runs = runs && runs.length ? runs.map(function (r) { return Object.assign({}, r); }) : [{ t: '' }];
    var pieces = [], pos = 0;
    runs.forEach(function (r) {
      var len = (r.t || '').length, a = pos, b = pos + len;
      var cuts = [a, b];
      if (start > a && start < b) cuts.push(start);
      if (end > a && end < b) cuts.push(end);
      cuts = cuts.filter(function (v, i) { return cuts.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
      for (var i = 0; i < cuts.length - 1; i++) {
        var s = cuts[i], e = cuts[i + 1];
        var seg = Object.assign({}, r, { t: r.t.slice(s - a, e - a) });
        if (s >= start && e <= end && (e > start || s < end)) {
          if (key === 'color' || key === 'highlight') seg[key] = value;
          else {
            var next = value !== undefined ? value : !seg[key];
            if (next) seg[key] = next; else delete seg[key];
          }
        }
        pieces.push(seg);
      }
      pos = b;
    });
    return mergeRuns(pieces);
  }
  function mergeRuns(runs) {
    var out = [];
    runs.forEach(function (r) {
      var prev = out[out.length - 1];
      var same = prev && ['b','i','u','s'].every(function (k) { return !!prev[k] === !!r[k]; }) &&
        ['h','color','highlight','url'].every(function (k) { return (prev[k]||'') === (r[k]||''); });
      if (same) {
        prev.t += r.t;
      } else out.push(Object.assign({}, r));
    });
    return out.filter(function (r) { return (r.t || '').length > 0; });
  }

  var api = {
    uid: uid, newBlock: newBlock, newPage: newPage, createInitial: createInitial,
    getPage: getPage, activePage: activePage, addPage: addPage, deletePage: deletePage,
    findBlock: findBlock, addBlock: addBlock, updateBlock: updateBlock,
    removeBlock: removeBlock, moveBlock: moveBlock, indentBlock: indentBlock,
    search: search, breadcrumbs: breadcrumbs, toMarkdown: toMarkdown,
    fromMarkdown: fromMarkdown, BLOCK_TYPES: BLOCK_TYPES,
    editPage: editPage, cloneBlock: cloneBlock, clonePage: clonePage,
    sanitizeState: sanitizeState, ensurePage: ensurePage,
    markdownShortcut: markdownShortcut, newTable: newTable,
    setCell: setCell, addTableRow: addTableRow, addTableColumn: addTableColumn,
    plainText: plainText, runFromBlock: runFromBlock,
    setRunFormat: setRunFormat, mergeRuns: mergeRuns
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NovaCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
