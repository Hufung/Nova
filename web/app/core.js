/* Nova core — Rust/WASM bridge.
 *
 * The block-editor model (pages, blocks, Markdown codec, rich-text runs,
 * search, breadcrumbs, storage sanitising) is implemented in
 * rust-core/src/lib.rs and compiled to nova_core.wasm. This file only
 * marshals JSON across the wasm boundary and keeps the JS object graph
 * (and its object identity) stable so React and callers can hold references
 * while the Rust core does the work.
 */
(function (root) {
  'use strict';

  var enc = new TextEncoder();
  var dec = new TextDecoder();
  var ex = null;

  function imports() {
    return {
      env: {
        host_now: function () { return Date.now(); },
        host_rand: function () { return Math.random(); }
      }
    };
  }
  function activate(instance) { ex = instance.exports; }

  function b64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') {
      var b = Buffer.from(b64, 'base64');
      return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    }
    var bin = root.atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* Node: load the .wasm file next to this module synchronously. */
  var nodeRequire = (typeof module !== 'undefined' && module && typeof module.require === 'function')
    ? module.require.bind(module) : null;
  if (nodeRequire) {
    var fs = nodeRequire('fs'), path = nodeRequire('path');
    var wasmPath = path.join(__dirname, 'nova_core.wasm');
    var buf = fs.readFileSync(wasmPath);
    activate(new WebAssembly.Instance(new WebAssembly.Module(buf), imports()));
  }

  /* Browser / WebView: nova_core.wasm is embedded as base64 in core-wasm.js
     (classic script, works over file:// in Electron and Android WebView).
     Compilation on the main thread is async for modules above 4 KB, so the
     app awaits globalThis.NovaCoreReady before rendering. */
  var api = {};
  if (!ex && typeof WebAssembly !== 'undefined' && root.__NOVA_WASM_B64) {
    root.NovaCoreReady = WebAssembly.instantiate(b64ToBytes(root.__NOVA_WASM_B64), imports())
      .then(function (res) { activate(res.instance || res); return api; });
  } else if (!ex && typeof WebAssembly !== 'undefined') {
    root.NovaCoreReady = Promise.reject(new Error('nova_core.wasm bytes not loaded'));
  }

  function call(method, args) {
    if (!ex) throw new Error('NovaCore (Rust/WASM) is still loading');
    var payload = JSON.stringify({ m: method, a: args });
    var bytes = enc.encode(payload);
    var ptr = ex.nova_alloc(bytes.length);
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    var resPtr = ex.nova_call(ptr, bytes.length);
    var len = ex.nova_result_len();
    var text = dec.decode(new Uint8Array(ex.memory.buffer, resPtr, len).slice());
    ex.nova_free(ptr, bytes.length);
    var r = JSON.parse(text);
    if (!r.ok) throw new Error('NovaCore.' + method + ': ' + (r.e || 'error'));
    return r.v;
  }

  /* ---------- JS mirror reconciliation (keeps object identity) ---------- */

  function indexBlocks(list, map) {
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b) continue;
      if (b.id) map[b.id] = b;
      if (Array.isArray(b.children)) indexBlocks(b.children, map);
    }
  }

  function applyBlocks(dst, jarr, map) {
    dst.length = 0;
    for (var i = 0; i < jarr.length; i++) {
      var jb = jarr[i];
      var b = map[jb.id];
      if (b) {
        b.type = jb.type;
        b.text = jb.text;
        b.checked = !!jb.checked;
        b.collapsed = !!jb.collapsed;
        var jm = jb.meta || {};
        if (JSON.stringify(b.meta || {}) !== JSON.stringify(jm)) b.meta = jm;
        if (!Array.isArray(b.children)) b.children = [];
        applyBlocks(b.children, jb.children || [], map);
      } else {
        map[jb.id] = jb;
        b = jb;
      }
      dst.push(b);
    }
  }

  function reconcilePage(jsPage, jPage) {
    jsPage.title = jPage.title;
    jsPage.icon = jPage.icon;
    jsPage.parentId = jPage.parentId == null ? null : jPage.parentId;
    jsPage.createdAt = jPage.createdAt;
    jsPage.updatedAt = jPage.updatedAt;
    jsPage.favorite = !!jPage.favorite;
    jsPage._collapsed = !!jPage._collapsed;
    if (!Array.isArray(jsPage.blocks)) jsPage.blocks = [];
    var map = {};
    indexBlocks(jsPage.blocks, map);
    applyBlocks(jsPage.blocks, jPage.blocks || [], map);
  }

  function reconcileState(state, jState) {
    state.version = jState.version || 1;
    state.activeId = jState.activeId == null ? null : jState.activeId;
    if (!state.settings || typeof state.settings !== 'object') state.settings = { theme: 'light' };
    state.settings.theme = jState.settings && jState.settings.theme === 'dark' ? 'dark' : 'light';
    var byId = {};
    for (var i = 0; i < state.pages.length; i++) byId[state.pages[i].id] = state.pages[i];
    var out = [];
    for (var j = 0; j < jState.pages.length; j++) {
      var jp = jState.pages[j];
      var p = byId[jp.id];
      if (p) { reconcilePage(p, jp); out.push(p); } else out.push(jp);
    }
    state.pages.length = 0;
    for (var k = 0; k < out.length; k++) state.pages.push(out[k]);
  }

  /* ---------- ids (JS side: cheap, available before wasm for callers) ---------- */

  var _seq = 0;
  function uid(prefix) {
    _seq = (_seq + 1) % 0xffffff;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      _seq.toString(36) + Math.random().toString(36).slice(2, 7);
  }

  var BLOCK_TYPES = ['text', 'heading1', 'heading2', 'heading3', 'todo', 'bullet',
    'numbered', 'quote', 'code', 'divider', 'toggle', 'callout', 'image', 'table', 'url', 'link'];

  /* ---------- read helpers ---------- */

  function getPage(state, id) {
    for (var i = 0; i < state.pages.length; i++) {
      if (state.pages[i].id === id) return state.pages[i];
    }
    return null;
  }
  function activePage(state) {
    return getPage(state, state.activeId) || state.pages[0] || null;
  }

  function findBlock(page, id) {
    var r = call('find_block', [page, id]);
    if (!r || !r.found) return null;
    var path = r.path;
    var siblings = page.blocks, parent = null, idx = 0, cur = null;
    for (var i = 0; i < path.length; i++) {
      idx = path[i];
      cur = siblings[idx];
      if (!cur) return null;
      if (i < path.length - 1) { parent = cur; siblings = cur.children; }
    }
    return { block: cur, siblings: siblings, index: idx, parent: parent };
  }

  /* ---------- write operations (Rust computes, JS applies in place) ---------- */

  function newBlock(type, text) {
    return call('new_block', [type == null ? '' : String(type), text == null ? '' : String(text)]);
  }
  function newPage(title, parentId) {
    return call('new_page', [title == null ? '' : String(title), parentId == null ? null : parentId]);
  }
  function createInitial() { return call('initial', []); }

  function addPage(state, title, parentId) {
    var p = newPage(title, parentId);
    state.pages.push(p);
    state.activeId = p.id;
    return p;
  }

  function deletePage(state, id) {
    var r = call('delete_page', [state, id]);
    var ids = r.ids || [];
    var keep = [];
    for (var i = 0; i < state.pages.length; i++) {
      if (ids.indexOf(state.pages[i].id) < 0) keep.push(state.pages[i]);
    }
    state.pages.length = 0;
    for (var k = 0; k < keep.length; k++) state.pages.push(keep[k]);
    state.activeId = r.activeId == null ? null : r.activeId;
    return ids.length;
  }

  function addBlock(state, pageId, type, text, afterId) {
    var page = getPage(state, pageId);
    if (!page) return null;
    var r = call('add_block', [page, type == null ? '' : String(type), text == null ? '' : String(text),
      afterId == null ? null : afterId]);
    reconcilePage(page, r.page);
    var f = findBlock(page, r.blockId);
    return f ? f.block : null;
  }

  function updateBlock(state, pageId, blockId, patch) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var r = call('update_block', [page, blockId, patch || {}]);
    if (!r.changed) return false;
    reconcilePage(page, r.page);
    return true;
  }

  function removeBlock(state, pageId, blockId) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var r = call('remove_block', [page, blockId]);
    if (!r.changed) return false;
    reconcilePage(page, r.page);
    return true;
  }

  function moveBlock(state, pageId, blockId, dir) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var r = call('move_block', [page, blockId, dir]);
    if (!r.changed) return false;
    reconcilePage(page, r.page);
    return true;
  }

  function indentBlock(state, pageId, blockId, delta) {
    var page = getPage(state, pageId);
    if (!page) return false;
    var r = call('indent_block', [page, blockId, delta]);
    if (!r.changed) return false;
    reconcilePage(page, r.page);
    return true;
  }

  function search(state, query) {
    var r = call('search', [state, query == null ? '' : String(query)]);
    if (!r || !r.length) return [];
    var maps = {};
    function blockMap(page) {
      if (maps[page.id]) return maps[page.id];
      var m = {};
      indexBlocks(page.blocks, m);
      maps[page.id] = m;
      return m;
    }
    return r.map(function (h) {
      var page = getPage(state, h.pageId);
      var blocks = [];
      if (page) {
        var m = blockMap(page);
        for (var i = 0; i < h.blockIds.length; i++) {
          if (m[h.blockIds[i]]) blocks.push(m[h.blockIds[i]]);
        }
      }
      return { page: page, titleHit: !!h.titleHit, blocks: blocks };
    });
  }

  function breadcrumbs(state, page) {
    var ids = call('breadcrumbs', [state, page && page.id ? page.id : page]);
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var p = getPage(state, ids[i]);
      if (p) out.push(p);
    }
    return out;
  }

  /* Deep clone of a page for editPage. This runs on every keystroke, so it
     stays in JS: crossing the wasm boundary needs a JSON round-trip (~0.4 ms
     per edit in Node) whereas this copy is ~0.014 ms. The Rust core still owns
     clonePage/cloneBlock and every model transformation. */
  function cloneBlockJs(b) {
    var c = {
      id: b.id, type: b.type || 'text', text: b.text || '',
      checked: !!b.checked, collapsed: !!b.collapsed,
      children: [], meta: b.meta ? JSON.parse(JSON.stringify(b.meta)) : {}
    };
    if (b.children && b.children.length) c.children = b.children.map(cloneBlockJs);
    return c;
  }
  function clonePageJs(p) {
    return {
      id: p.id, title: p.title || 'Untitled', icon: p.icon || 'doc',
      parentId: p.parentId || null, blocks: (p.blocks || []).map(cloneBlockJs),
      createdAt: p.createdAt || Date.now(), updatedAt: p.updatedAt || Date.now(),
      favorite: !!p.favorite, _collapsed: !!p._collapsed
    };
  }

  function editPage(state, pageId, mutator) {
    var idx = -1;
    for (var i = 0; i < state.pages.length; i++) {
      if (state.pages[i].id === pageId) { idx = i; break; }
    }
    if (idx < 0) return state;
    var copy = clonePageJs(state.pages[idx]);
    if (typeof mutator === 'function') mutator(copy);
    var next = {
      version: state.version || 1,
      pages: state.pages.slice(),
      activeId: state.activeId,
      settings: state.settings
    };
    next.pages[idx] = copy;
    return next;
  }

  function sanitizeState(raw) {
    if (raw === null || typeof raw !== 'object') return null;
    return call('sanitize', [raw]);
  }

  function ensurePage(state) {
    var j = call('ensure_page', [state]);
    reconcileState(state, j);
    return getPage(state, state.activeId);
  }

  function cloneBlock(b) { return call('clone_block', [b]); }
  function clonePage(p) { return call('clone_page', [p]); }

  function toMarkdown(state) { return call('to_markdown', [state]); }
  function fromMarkdown(md) { return call('from_markdown', [md == null ? '' : String(md)]); }

  function markdownShortcut(text) {
    if (!text) return null;
    return call('markdown_shortcut', [String(text)]);
  }

  function newTable(rows, cols) {
    return call('new_table', [rows || 0, cols || 0]);
  }
  function setCell(block, r, c, value) {
    var j = call('set_cell', [block, r, c, value === undefined ? null : value]);
    block.meta = j.meta;
    return block;
  }
  function addTableRow(block) {
    var j = call('add_table_row', [block]);
    block.meta = j.meta;
    return block;
  }
  function addTableColumn(block) {
    var j = call('add_table_column', [block]);
    block.meta = j.meta;
    return block;
  }

  function plainText(runs) {
    return call('plain_text', [runs === undefined ? null : runs]);
  }
  function runFromBlock(block) {
    return call('run_from_block', [block]);
  }
  function setRunFormat(runs, start, end, key, value) {
    var hasValue = arguments.length >= 5 && value !== undefined;
    var v = { set: hasValue, v: hasValue ? value : null };
    return call('set_run_format', [runs === undefined ? null : runs, start, end, key, v]);
  }
  function mergeRuns(runs) {
    return call('merge_runs', [Array.isArray(runs) ? runs : []]);
  }

  api.uid = uid; api.newBlock = newBlock; api.newPage = newPage; api.createInitial = createInitial;
  api.getPage = getPage; api.activePage = activePage; api.addPage = addPage; api.deletePage = deletePage;
  api.findBlock = findBlock; api.addBlock = addBlock; api.updateBlock = updateBlock;
  api.removeBlock = removeBlock; api.moveBlock = moveBlock; api.indentBlock = indentBlock;
  api.search = search; api.breadcrumbs = breadcrumbs; api.toMarkdown = toMarkdown;
  api.fromMarkdown = fromMarkdown; api.BLOCK_TYPES = BLOCK_TYPES;
  api.editPage = editPage; api.cloneBlock = cloneBlock; api.clonePage = clonePage;
  api.sanitizeState = sanitizeState; api.ensurePage = ensurePage;
  api.markdownShortcut = markdownShortcut; api.newTable = newTable;
  api.setCell = setCell; api.addTableRow = addTableRow; api.addTableColumn = addTableColumn;
  api.plainText = plainText; api.runFromBlock = runFromBlock;
  api.setRunFormat = setRunFormat; api.mergeRuns = mergeRuns;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NovaCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
