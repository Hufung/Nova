(function () {
  'use strict';
  var C = window.NovaCore;
  var KEY = 'nova-workspace-v1';
  var state = load();
  var saveTimer = null;
  var slashTarget = null, slashIndex = 0;

  var SLASH = [
    { type: 'text', ico: 'T', name: 'Text', sub: 'Plain paragraph' },
    { type: 'heading1', ico: 'H1', name: 'Heading 1', sub: 'Big section heading' },
    { type: 'heading2', ico: 'H2', name: 'Heading 2', sub: 'Medium heading' },
    { type: 'heading3', ico: 'H3', name: 'Heading 3', sub: 'Small heading' },
    { type: 'todo', ico: '☑', name: 'To-do', sub: 'Track tasks with checkbox' },
    { type: 'bullet', ico: '•', name: 'Bulleted list', sub: 'Simple bullets' },
    { type: 'numbered', ico: '1.', name: 'Numbered list', sub: 'Ordered items' },
    { type: 'quote', ico: '❞', name: 'Quote', sub: 'Capture a quotation' },
    { type: 'code', ico: '</>', name: 'Code', sub: 'Monospace code block' },
    { type: 'callout', ico: '💡', name: 'Callout', sub: 'Highlighted note' },
    { type: 'divider', ico: '—', name: 'Divider', sub: 'Visual separator' },
    { type: 'table', ico: '▦', name: 'Table', sub: 'Simple table block' }
  ];

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.pages && s.pages.length) {
          if (!s.settings) s.settings = { theme: 'light' };
          return s;
        }
      }
    } catch (e) { /* fall through */ }
    return C.createInitial();
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
        var f = document.getElementById('savedFlag');
        if (f) { f.textContent = 'Saved'; f.style.opacity = '1'; }
      } catch (e) { toast('Storage full — export your data'); }
    }, 220);
    var flag = document.getElementById('savedFlag');
    if (flag) { flag.textContent = 'Saving…'; flag.style.opacity = '.55'; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(t._timer); t._timer = setTimeout(function () { t.hidden = true; }, 2200);
  }
  function page() { return C.activePage(state); }

  /* ---------- sidebar ---------- */
  function renderSidebar() {
    var fav = $('favList'), tree = $('pageTree');
    fav.innerHTML = ''; tree.innerHTML = '';
    var favorites = state.pages.filter(function (p) { return p.favorite; });
    if (!favorites.length) fav.innerHTML = '<div class="side-label" style="padding:4px 8px">none</div>';
    favorites.forEach(function (p) { fav.appendChild(treeItem(p, 0, true)); });
    var roots = state.pages.filter(function (p) { return !p.parentId; });
    roots.forEach(function (p) { tree.appendChild(treeItem(p, 0, false)); });
  }
  function treeItem(p, depth, isFav) {
    var el = document.createElement('div');
    el.className = 'tree-item' + (state.activeId === p.id ? ' active' : '');
    el.style.paddingLeft = (8 + depth * 14) + 'px';
    var kids = state.pages.filter(function (x) { return x.parentId === p.id; });
    var tw = document.createElement('span'); tw.className = 'twist';
    tw.textContent = kids.length ? (p._collapsed ? '▸' : '▾') : '';
    tw.onclick = function (e) { e.stopPropagation(); p._collapsed = !p._collapsed; renderSidebar(); };
    var em = document.createElement('span'); em.className = 'emoji'; em.textContent = p.icon || '📄';
    var lb = document.createElement('span'); lb.className = 'label'; lb.textContent = p.title || 'Untitled';
    var add = document.createElement('span'); add.className = 'tiny'; add.textContent = '＋';
    add.title = 'Add sub-page';
    add.onclick = function (e) {
      e.stopPropagation();
      var child = C.addPage(state, 'Untitled', p.id);
      p._collapsed = false; save(); renderAll(); openPage(child.id);
      setTimeout(function () { var t = $('pageTitle'); t.focus(); selectAll(t); }, 30);
    };
    el.appendChild(tw); el.appendChild(em); el.appendChild(lb);
    if (!isFav) el.appendChild(add);
    el.onclick = function () { openPage(p.id); closeMobileSidebar(); };
    el.oncontextmenu = function (e) {
      e.preventDefault();
      if (confirm('Delete "' + (p.title || 'Untitled') + '" and all sub-pages?')) {
        C.deletePage(state, p.id); save(); renderAll();
      }
    };
    el.appendChild(document.createElement('span'));
    // children
    if (!isFav && kids.length && !p._collapsed) {
      // returned separately by renderSidebar via recursive flatten
    }
    return el;
  }
  function renderTreeRecursive() {
    var tree = $('pageTree'); tree.innerHTML = '';
    function add(list, depth) {
      list.forEach(function (p) {
        var row = treeItem(p, depth, false);
        tree.appendChild(row);
        var kids = state.pages.filter(function (x) { return x.parentId === p.id; });
        if (kids.length && !p._collapsed) add(kids, depth + 1);
      });
    }
    add(state.pages.filter(function (p) { return !p.parentId; }), 0);
  }

  /* ---------- views ---------- */
  function showView(name) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
    var v = $('view-' + name); if (v) v.classList.add('active');
    document.querySelectorAll('.side-nav .nav-item').forEach(function (b) {
      b.classList.toggle('active', b.dataset.nav === name);
    });
    if (name === 'home') renderHome();
    if (name === 'search') { $('searchInput').focus(); renderSearch(''); }
  }
  function renderHome() {
    var grid = $('homeGrid'); grid.innerHTML = '';
    state.pages.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; }).forEach(function (p) {
      var c = document.createElement('div'); c.className = 'pcard';
      c.innerHTML = '<div class="pc-ico">' + esc(p.icon || '📄') + '</div>' +
        '<div class="pc-title">' + esc(p.title || 'Untitled') + '</div>' +
        '<div class="pc-meta">Edited ' + new Date(p.updatedAt).toLocaleDateString() + '</div>';
      c.onclick = function () { openPage(p.id); };
      grid.appendChild(c);
    });
  }
  function renderSearch(q) {
    var box = $('searchResults'); box.innerHTML = '';
    var results = C.search(state, q);
    if (!q.trim()) {
      box.innerHTML = '<p class="sub">Type to search across every page and block.</p>';
      return;
    }
    if (!results.length) { box.innerHTML = '<p class="sub">No results for “' + esc(q) + '”.</p>'; return; }
    results.forEach(function (r) {
      var g = document.createElement('div'); g.className = 'res-group';
      var h = document.createElement('h3'); h.textContent = r.page.title; g.appendChild(h);
      if (r.titleHit) {
        var it = document.createElement('div'); it.className = 'res-item';
        it.innerHTML = '<span class="r-ico">' + esc(r.page.icon || '📄') + '</span><span class="r-t">Page title</span>';
        it.onclick = function () { openPage(r.page.id); }; g.appendChild(it);
      }
      r.blocks.forEach(function (b) {
        var it = document.createElement('div'); it.className = 'res-item';
        it.innerHTML = '<span class="r-ico">≡</span><span class="r-s">' + esc(b.text || '') + '</span>';
        it.onclick = function () { openPage(r.page.id); setTimeout(function () {
          var nodes = document.querySelectorAll('#blocks [data-id]');
          for (var i = 0; i < nodes.length; i++) if (nodes[i].dataset.id === b.id) {
            nodes[i].scrollIntoView({ block: 'center' }); break;
          }
        }, 60); };
        g.appendChild(it);
      });
      box.appendChild(g);
    });
  }

  function openPage(id) {
    var p = C.getPage(state, id);
    if (!p) return;
    state.activeId = id; save(); renderAll(); showView('editor');
    $('mobileTitle').textContent = p.title || 'Untitled';
  }

  function renderCrumbs() {
    var p = page(); if (!p) return;
    var box = $('crumbs'); box.innerHTML = '';
    C.breadcrumbs(state, p).forEach(function (anc, i, arr) {
      if (i) { var s = document.createElement('span'); s.className = 'sep'; s.textContent = '/'; box.appendChild(s); }
      var c = document.createElement('span'); c.className = 'crumb';
      c.textContent = (anc.icon || '📄') + ' ' + (anc.title || 'Untitled');
      c.onclick = function () { openPage(anc.id); };
      box.appendChild(c);
    });
    $('favBtn').textContent = p.favorite ? '★' : '☆';
  }

  /* ---------- editor ---------- */
  function renderEditor() {
    var p = page(); if (!p) return;
    $('pageTitle').textContent = p.title || '';
    $('pageIcon').textContent = p.icon || '📄';
    var box = $('blocks'); box.innerHTML = '';
    p.blocks.forEach(function (b) { box.appendChild(renderBlock(b, p.id)); });
  }
  function renderBlock(b, pageId, depth) {
    var wrap = document.createElement('div');
    wrap.className = 'block';
    wrap.dataset.id = b.id; wrap.dataset.type = b.type;
    if (b.checked) wrap.dataset.checked = 'true';
    var handle = document.createElement('div'); handle.className = 'handle';
    [['＋', 'add'], ['⋮⋮', 'drag'], ['⌄', 'indent'], ['⌃', 'outdent'], ['⌫', 'delete']].forEach(function (pair) {
      var hb = document.createElement('button'); hb.textContent = pair[0]; hb.title = pair[1];
      hb.onclick = function (e) { e.stopPropagation(); blockAction(pair[1], b.id, pageId, wrap); };
      handle.appendChild(hb);
    });
    wrap.appendChild(handle);

    if (b.type === 'divider') {
      var hr = document.createElement('hr'); wrap.appendChild(hr); return wrap;
    }
    if (b.type === 'todo') {
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!b.checked;
      cb.onchange = function () { C.updateBlock(state, pageId, b.id, { checked: cb.checked }); save(); renderEditor(); };
      wrap.appendChild(cb);
    } else if (b.type === 'bullet' || b.type === 'numbered') {
      var m = document.createElement('span'); m.className = 'bullet-mark';
      m.textContent = b.type === 'bullet' ? '•' : '1.'; wrap.appendChild(m);
    }
    var content = document.createElement('div');
    content.className = 'content'; content.contentEditable = 'true'; content.spellcheck = false;
    content.setAttribute('data-placeholder', b.type === 'text' ? "Type '/' for commands" : '');
    content.textContent = b.text || '';
    content.oninput = function () {
      C.updateBlock(state, pageId, b.id, { text: content.innerText.replace(/\n$/, '') });
      save();
      if (content.textContent.indexOf('/') === 0) showSlash(content, b.id, pageId);
      else hideSlash();
    };
    content.onkeydown = function (e) { onBlockKey(e, b.id, pageId, content); };
    wrap.appendChild(content);

    if (b.children && b.children.length) {
      var kids = document.createElement('div'); kids.className = 'children';
      b.children.forEach(function (c) { kids.appendChild(renderBlock(c, pageId, (depth || 0) + 1)); });
      wrap.appendChild(kids);
    }
    return wrap;
  }

  function onBlockKey(e, id, pageId, el) {
    if (!$('slashMenu').hidden) {
      if (e.key === 'ArrowDown') { e.preventDefault(); slashIndex = Math.min(SLASH.length - 1, slashIndex + 1); paintSlash(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); slashIndex = Math.max(0, slashIndex - 1); paintSlash(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); applySlash(id, pageId, SLASH[slashIndex].type); return; }
      if (e.key === 'Escape') { e.preventDefault(); hideSlash(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      var text = el.innerText.replace(/\n$/, '');
      C.updateBlock(state, pageId, id, { text: text });
      var nb = C.addBlock(state, pageId, 'text', '', id);
      save(); renderEditor();
      setTimeout(function () { focusBlock(nb.id); }, 20);
    } else if (e.key === 'Backspace' && !el.innerText) {
      var p = C.getPage(state, pageId);
      if (p && p.blocks.length > 1) {
        e.preventDefault(); C.removeBlock(state, pageId, id); save(); renderEditor();
        setTimeout(function () { var list = document.querySelectorAll('#blocks [data-id]'); if (list.length) focusBlock(list[Math.max(0, list.length - 1)].dataset.id); }, 20);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      var d = e.shiftKey ? -1 : 1;
      if (C.indentBlock(state, pageId, id, d)) { save(); renderEditor(); setTimeout(function () { focusBlock(id); }, 20); }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      var sel = window.getSelection();
      if (!sel || !sel.isCollapsed) return;
      var range = sel.getRangeAt(0).cloneRange();
      range.setStart(range.startContainer, 0);
      if (range.toString().length === 0) {
        e.preventDefault();
        if (C.moveBlock(state, pageId, id, e.key === 'ArrowUp' ? -1 : 1)) {
          save(); renderEditor(); setTimeout(function () { focusBlock(id); }, 20);
        }
      }
    }
  }
  function focusBlock(id) {
    var nodes = document.querySelectorAll('#blocks [data-id]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.id === id) {
        var c = nodes[i].querySelector('.content'); if (c) c.focus(); return;
      }
    }
  }
  function blockAction(action, id, pageId, wrap) {
    if (action === 'delete') { C.removeBlock(state, pageId, id); save(); renderEditor(); }
    else if (action === 'add') {
      var nb = C.addBlock(state, pageId, 'text', '', id); save(); renderEditor();
      setTimeout(function () { focusBlock(nb.id); }, 20);
    } else if (action === 'indent') { C.indentBlock(state, pageId, id, 1); save(); renderEditor(); }
    else if (action === 'outdent') { C.indentBlock(state, pageId, id, -1); save(); renderEditor(); }
    else if (action === 'drag') {
      if (C.moveBlock(state, pageId, id, 1)) { save(); renderEditor(); }
    }
  }

  /* ---------- slash menu ---------- */
  function showSlash(el, id, pageId) {
    slashTarget = { id: id, pageId: pageId, el: el };
    slashIndex = 0;
    var r = el.getBoundingClientRect();
    var m = $('slashMenu');
    m.style.left = Math.min(r.left, window.innerWidth - 276) + 'px';
    m.style.top = Math.min(r.bottom + 6, window.innerHeight - 340) + 'px';
    paintSlash(); m.hidden = false;
  }
  function paintSlash() {
    var m = $('slashMenu'); m.innerHTML = '';
    SLASH.forEach(function (s, i) {
      var it = document.createElement('div');
      it.className = 'slash-item' + (i === slashIndex ? ' sel' : '');
      it.innerHTML = '<span class="si-ico">' + esc(s.ico) + '</span><span><strong>' + esc(s.name) + '</strong><span class="si-sub">' + esc(s.sub) + '</span></span>';
      it.onmousedown = function (e) { e.preventDefault(); applySlash(slashTarget.id, slashTarget.pageId, s.type); };
      m.appendChild(it);
    });
  }
  function hideSlash() { $('slashMenu').hidden = true; slashTarget = null; }
  function applySlash(id, pageId, type) {
    if (!slashTarget) return;
    C.updateBlock(state, pageId, id, { text: '', type: type });
    hideSlash(); save(); renderEditor();
    setTimeout(function () { focusBlock(id); }, 20);
  }

  /* ---------- global ---------- */
  function renderAll() { renderSidebar(); renderTreeRecursive(); renderCrumbs(); renderEditor(); applyTheme(); }
  function applyTheme() {
    document.body.classList.toggle('dark', state.settings && state.settings.theme === 'dark');
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.theme === (state.settings.theme || 'light'));
    });
  }
  function closeMobileSidebar() {
    if (window.innerWidth <= 760) {
      $('sidebar').classList.add('collapsed'); $('overlay').hidden = true;
    }
  }
  function selectAll(el) {
    var r = document.createRange(); r.selectNodeContents(el);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  /* ---------- events ---------- */
  $('addPageBtn').onclick = function () {
    var p = C.addPage(state, 'Untitled', null); save(); renderAll(); showView('editor');
    setTimeout(function () { $('pageTitle').focus(); selectAll($('pageTitle')); }, 30);
  };
  $('mobileAdd').onclick = $('addPageBtn').onclick;
  $('collapseBtn').onclick = function () { $('sidebar').classList.add('collapsed'); };
  $('expandBtn').onclick = function () { $('sidebar').classList.remove('collapsed'); };
  $('menuBtn').onclick = function () { $('sidebar').classList.remove('collapsed'); $('overlay').hidden = false; };
  $('overlay').onclick = function () { closeMobileSidebar(); };
  document.querySelectorAll('.side-nav .nav-item').forEach(function (b) {
    b.onclick = function () { showView(b.dataset.nav); closeMobileSidebar(); };
  });
  $('pageTitle').oninput = function () {
    var p = page(); if (!p) return;
    p.title = $('pageTitle').innerText.replace(/\n$/, '');
    p.updatedAt = Date.now(); save(); renderSidebar(); renderTreeRecursive(); renderCrumbs();
    $('mobileTitle').textContent = p.title || 'Untitled';
  };
  $('pageTitle').onkeydown = function (e) {
    if (e.key === 'Enter') { e.preventDefault(); var b = document.querySelector('#blocks .content'); if (b) b.focus(); }
  };
  $('pageIcon').onclick = function () {
    var icons = ['📄','📝','📚','🧪','🎯','💡','🔥','⭐','🧠','📊','🎨','🚀','🏠','📌'];
    var p = page(); if (!p) return;
    var i = icons.indexOf(p.icon || '📄');
    p.icon = icons[(i + 1) % icons.length]; save(); renderEditor(); renderSidebar(); renderTreeRecursive(); renderCrumbs();
  };
  $('favBtn').onclick = function () {
    var p = page(); if (!p) return; p.favorite = !p.favorite; save(); renderAll();
    toast(p.favorite ? 'Added to favorites' : 'Removed from favorites');
  };
  $('moreBtn').onclick = function () {
    var p = page(); if (!p) return;
    if (confirm('Delete this page and all sub-pages?')) { C.deletePage(state, p.id); save(); renderAll(); }
  };
  $('addBlockBtn').onclick = function () {
    var p = page(); if (!p) return;
    var b = C.addBlock(state, p.id, 'text', ''); save(); renderEditor();
    setTimeout(function () { focusBlock(b.id); }, 20);
  };
  $('searchInput').oninput = function () { renderSearch($('searchInput').value); };
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); showView('search'); }
    if (e.key === 'Escape') { hideSlash(); closeMobileSidebar(); }
  });
  document.addEventListener('click', function (e) {
    if (!$('slashMenu').hidden && !$('slashMenu').contains(e.target)) hideSlash();
  });

  function doExport() {
    var blob = new Blob([C.toMarkdown(state)], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'nova-workspace.md'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Exported Markdown');
  }
  $('exportBtn').onclick = doExport;
  $('exportBtn2').onclick = doExport;
  $('importBtn').onclick = function () { $('importFile').click(); };
  $('importFile').onchange = function () {
    var f = $('importFile').files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        state = C.fromMarkdown(String(r.result)); save(); renderAll(); showView('editor');
        toast('Imported ' + state.pages.length + ' pages');
      } catch (e) { toast('Import failed'); }
    };
    r.readAsText(f);
  };
  $('resetBtn').onclick = function () {
    if (confirm('Reset the whole workspace? This cannot be undone.')) {
      state = C.createInitial(); save(); renderAll(); showView('editor'); toast('Workspace reset');
    }
  };
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.onclick = function () { state.settings.theme = b.dataset.theme; save(); applyTheme(); };
  });

  /* debug handle for browser E2E */
  window.__nova = {
    get state() { return state; },
    core: C, openPage: openPage, showView: showView, save: save,
    renderAll: renderAll, reset: function () { state = C.createInitial(); save(); renderAll(); }
  };

  renderAll(); showView('editor');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }
})();
