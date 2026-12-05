/* Nova core — pure, DOM-free model. Notion-style block editor store. */
(function (root) {
  'use strict';

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }

  var BLOCK_TYPES = ['text', 'heading1', 'heading2', 'heading3', 'todo', 'bullet',
    'numbered', 'quote', 'code', 'divider', 'toggle', 'callout', 'image', 'table'];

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
      icon: '📄',
      parentId: parentId || null,
      blocks: [newBlock('text', '')],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      favorite: false
    };
  }

  function createInitial() {
    var p = newPage('Getting Started');
    p.icon = '👋';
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
          else if (b.type === 'callout') lines.push(pad + '> 💡 ' + t);
          else if (b.type === 'image') lines.push(pad + '![](' + t + ')');
          else lines.push(pad + t);
          if (b.children) walk(b.children, depth + 1);
        });
      }
      walk(p.blocks, 0);
      lines.push('');
      lines.push('---');
      lines.push('');
    });
    return lines.join('\n');
  }

  function fromMarkdown(md) {
    var state = createInitial();
    state.pages = [];
    var cur = null;
    (md || '').split('\n').forEach(function (line) {
      if (/^# /.test(line) && !/^## /.test(line)) {
        cur = newPage(line.slice(2).trim());
        state.pages.push(cur);
      } else if (!cur) return;
      else if (/^##### /.test(line)) cur.blocks.push(newBlock('heading3', line.slice(6)));
      else if (/^#### /.test(line)) cur.blocks.push(newBlock('heading2', line.slice(5)));
      else if (/^### /.test(line)) cur.blocks.push(newBlock('heading1', line.slice(4)));
      else if (/^- \[[ x]\] /.test(line)) {
        var checked = line.charAt(3) === 'x';
        cur.blocks.push(newBlock('todo', line.slice(6), checked));
      }
      else if (/^- /.test(line)) cur.blocks.push(newBlock('bullet', line.slice(2)));
      else if (/^\d+\. /.test(line)) cur.blocks.push(newBlock('numbered', line.replace(/^\d+\. /, '')));
      else if (/^> /.test(line)) cur.blocks.push(newBlock('quote', line.slice(2)));
      else if (/^---$/.test(line.trim())) { /* page separator */ }
      else if (line.trim()) cur.blocks.push(newBlock('text', line));
    });
    if (!state.pages.length) state.pages.push(newPage('Untitled'));
    state.activeId = state.pages[0].id;
    return state;
  }

  var api = {
    uid: uid, newBlock: newBlock, newPage: newPage, createInitial: createInitial,
    getPage: getPage, activePage: activePage, addPage: addPage, deletePage: deletePage,
    findBlock: findBlock, addBlock: addBlock, updateBlock: updateBlock,
    removeBlock: removeBlock, moveBlock: moveBlock, indentBlock: indentBlock,
    search: search, breadcrumbs: breadcrumbs, toMarkdown: toMarkdown,
    fromMarkdown: fromMarkdown, BLOCK_TYPES: BLOCK_TYPES
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NovaCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
