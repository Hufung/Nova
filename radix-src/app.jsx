import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Theme, Button, IconButton, TextField, TextArea, Switch, Tabs, Dialog, DropdownMenu,
  Tooltip, Card, Badge, ScrollArea, Separator, Select, Kbd, Flex, Box, Heading, Text,
  Callout, Strong, Em, Link, IconButton as IB, Section, Spinner, AlertDialog
} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import './nova.css';
import { Core } from './core-bridge';
import { createAiAdapter } from './ai-bridge.js';
import { AI } from './ai-core-bridge.js';

/* ---------- helpers ---------- */
const SLASH = [
  ['text','Text','T','Plain paragraph'], ['heading1','Heading 1','H1','Big section heading'],
  ['heading2','Heading 2','H2','Medium heading'], ['heading3','Heading 3','H3','Small heading'],
  ['todo','To-do','checkbox','Track tasks with checkbox'], ['bullet','Bulleted list','bullet','Simple bullets'],
  ['numbered','Numbered list','1.','Ordered items'], ['quote','Quote','quote','Capture a quotation'],
  ['code','Code','code','Monospace code block'], ['callout','Callout','bulb','Highlighted note'],
  ['divider','Divider','divider','Visual separator'], ['table','Table','table','Editable table'],
  ['image','Image','image','Embed an image by URL'],
  ['url','Web bookmark','link','Link card with title'],
  ['link','Inline link','external','Link text with URL']
];
const KEY = 'nova-workspace-v1';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const clean = Core.sanitizeState(JSON.parse(raw));
      if (clean) return clean;
    }
  } catch (e) { console.warn('Nova: corrupt storage ignored', e); }
  return Core.createInitial();
}
function escHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function download(name, text, type='text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type}));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* icon catalogue — every glyph is SVG, no emoji anywhere */
const ICO = {
  doc:      '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  note:     '<path d="M5 3h14v18H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  book:     '<path d="M4 4h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4z"/><path d="M20 4h-3a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h3z"/>',
  flask:    '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7 15h10"/>',
  target:   '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  bulb:     '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 13v3h8v-3a7 7 0 0 0-4-13z"/>',
  fire:     '<path d="M12 22c4 0 7-3 7-7 0-3-2-5-3-7-1 3-3 3-3 1 0-3-1-6-3-8-1 5-5 7-5 13 0 5 3 8 7 8z"/>',
  star:     '<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.6 6.5 20.3l1-6.2L3 9.7l6.2-.9z"/>',
  brain:    '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 1 5 3 3 0 0 0 4 3V4z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-1 5 3 3 0 0 1-4 3V4z"/>',
  chart:    '<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V7M16 16v-8"/>',
  palette:  '<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h2a4 4 0 0 0 4-4 6 6 0 0 0-6-6z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="8" r="1"/>',
  rocket:   '<path d="M5 15c-1 2-1 4-1 4s2 0 4-1"/><path d="M9 15l-4-4c3-6 8-8 12-8 0 4-2 9-8 12z"/><circle cx="15" cy="9" r="1.5"/>',
  home:     '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  pin:      '<path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
  compass:  '<circle cx="12" cy="12" r="9"/><path d="m15 9-2 4-4 2 2-4z"/>',
  tools:    '<path d="M14 6a4 4 0 0 0 5 5l-8 8-4-4z"/><path d="M5 19l3-3"/>',
  music:    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  puzzle:   '<path d="M10 3h4v2a2 2 0 1 0 4 0h3v4h-2a2 2 0 1 0 0 4h2v4h-4a2 2 0 1 1-4 0V3z"/>',
  sparkles: '<path d="m12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="m19 15 .8 1.8L21.5 18l-1.7.8L19 21l-.8-2.2L16.5 18l1.7-1.2z"/>',
  checkbox: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  bullet:   '<circle cx="12" cy="12" r="2"/><path d="M5 12h2M17 12h2"/>',
  numbered: '<path d="M5 8h2V4M4 16h3l-3 4h3"/><path d="M11 7h9M11 17h9"/>',
  quote:    '<path d="M8 6H5a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v2a3 3 0 0 1-3 3"/><path d="M19 6h-3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v2a3 3 0 0 1-3 3"/>',
  code:     '<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>',
  divider:  '<path d="M4 12h16"/>',
  table:    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/>',
  image:    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  link:     '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  pdf:      '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><text x="8" y="17" font-size="6" fill="currentColor" stroke="none">PDF</text>',
  chevronDown:'<path d="m6 9 6 6 6-6"/>',
  chevronRight:'<path d="m9 6 6 6-6 6"/>',
  chevronUp:'<path d="m6 15 6-6 6 6"/>',
  arrowDown:'<path d="M12 4v16m0 0-5-5m5 5 5-5"/>',
  arrowRight:'<path d="M4 12h16m0 0-5-5m5 5-5 5"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  search:   '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  inbox:    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h5l2 3h4l2-3h5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19 13a2 2 0 0 0 .4 2.2l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a2 2 0 0 0-2.2-.4 2 2 0 0 0-1.2 1.8V21a2 2 0 1 1-4 0v-.1A2 2 0 0 0 8 19a2 2 0 0 0-2.2.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A2 2 0 0 0 3.4 14 2 2 0 0 0 1.6 13H1a2 2 0 1 1 0-4h.6A2 2 0 0 0 3.4 7a2 2 0 0 0-.4-2.2l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A2 2 0 0 0 8 2.6 2 2 0 0 0 9.2.8V0a2 2 0 1 1 4 0v.8A2 2 0 0 0 14.4 3a2 2 0 0 0 2.2-.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A2 2 0 0 0 19.4 8 2 2 0 0 0 21.2 9H22a2 2 0 1 1 0 4h-.8A2 2 0 0 0 19.4 13z" transform="translate(1 1) scale(0.92)"/>',
  trash:    '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  menu:     '<path d="M4 7h16M4 12h16M4 17h16"/>',
  drag:     '<circle cx="9" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.6" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
  sun:      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:     '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  more:     '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>'
};
function Ico({ name, size = 16, className = '', style }) {
  const key = ICON[name] || name || 'doc';
  const d = ICO[key] || ICO.doc;
  return <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}
// legacy emoji -> SVG icon key, so old saved workspaces still render
const ICON = {
  '📄':'doc','📝':'note','📚':'book','🧪':'flask','🎯':'target','💡':'bulb','🔥':'fire',
  '⭐':'star','🧠':'brain','📊':'chart','🎨':'palette','🚀':'rocket','🏠':'home','📌':'pin',
  '🧭':'compass','🛠️':'tools','🛠':'tools','🎵':'music','🧩':'puzzle','👋':'sparkles'
};
const ICON_KEYS = Object.keys(ICO).filter(k => !k.includes('chevron') && k !== 'arrowDown' && k !== 'arrowRight' && k !== 'plus' && k !== 'star');
const ICONS = ['doc','note','book','flask','target','bulb','fire','star','brain','chart','palette','rocket','home','pin','compass','tools','music','puzzle','sparkles'];

/* ---------- sidebar ---------- */
function Sidebar({ state, activeId, onOpen, onNew, onDelete, onFav, onExportPdf, collapsed, onCollapse, onNav, nav, mobileOpen, onCloseMobile, toast }) {
  const [expanded, setExpanded] = useState({});
  const roots = state.pages.filter(p => !p.parentId);
  const favs = state.pages.filter(p => p.favorite);
  const navBtn = (key, label, icon, kbd) => (
    <button key={key} title={label} aria-current={nav===key?'page':undefined} className={`nv-navitem ${nav===key?'active':''}`} onClick={() => { onNav(key); onCloseMobile(); }}>
      <span className="nv-navico">{icon}</span><span>{label}</span>{kbd && <Kbd size="1" className="nv-kbd">{kbd}</Kbd>}
    </button>
  );
  function row(p, depth) {
    const kids = state.pages.filter(x => x.parentId === p.id);
    const open = expanded[p.id] !== false;
    return <React.Fragment key={p.id}>
      <div className={`nv-treeitem ${activeId===p.id?'active':''}`} style={{paddingLeft: 10 + depth*14}}
           role="button" tabIndex={0} aria-current={activeId===p.id?'page':undefined}
           onClick={() => { onOpen(p.id); onCloseMobile(); }}
           onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(p.id); onCloseMobile(); } }}
           onContextMenu={e => { e.preventDefault(); if (confirm(`Delete "${p.title||'Untitled'}" and sub-pages?`)) onDelete(p.id); }}>
        <button className="nv-twist" aria-label={kids.length ? (open ? 'Collapse sub-pages' : 'Expand sub-pages') : 'No sub-pages'} aria-expanded={kids.length ? open : undefined}
          onClick={e => { e.stopPropagation(); setExpanded(x => ({...x,[p.id]:!open})); }}>{kids.length ? <Ico name={open?'chevronDown':'chevronRight'} size={12}/> : null}</button>
        <span className="nv-emoji"><Ico name={p.icon||'doc'} size={18}/></span>
        <span className="nv-tlabel">{p.title||'Untitled'}</span>
        <Tooltip content="Add sub-page"><button className="nv-tiny" aria-label={'Add sub-page to ' + (p.title||'Untitled')} onClick={e => { e.stopPropagation(); onNew(p.id); }}><Ico name="plus" size={14}/></button></Tooltip>
        <Tooltip content="Favorite"><button className="nv-tiny" aria-label={(p.favorite?'Unfavorite ':'Favorite ') + (p.title||'Untitled')} aria-pressed={!!p.favorite} onClick={e => { e.stopPropagation(); onFav(p.id); }}><Ico name="star" size={14} style={{fill:p.favorite?'currentColor':'none'}}/></button></Tooltip>
      </div>
      {kids.length > 0 && open && kids.map(c => row(c, depth+1))}
    </React.Fragment>;
  }
  return <>
    {(mobileOpen) && <div className="nv-overlay" onClick={onCloseMobile}/>}
    <aside className={`nv-sidebar ${collapsed?'collapsed':''} ${mobileOpen?'mobile-open':''}`}>
      <Flex align="center" gap="2" className="nv-sidehead">
        <div className="nv-wsavatar" aria-hidden="true">N</div>
        <Box flex="1"><Text weight="bold" size="2">Nova Workspace</Text><Text size="1" color="gray" as="p" style={{margin:0}}>local-first</Text></Box>
        <Tooltip content="Collapse sidebar"><IconButton variant="ghost" size="1" aria-label="Collapse sidebar" onClick={onCollapse}>«</IconButton></Tooltip>
      </Flex>
      <nav className="nv-nav" aria-label="Workspace">
        {navBtn('search','Search',<Ico name="search"/>,'⌘K')}
        {navBtn('ai','AI Studio',<Ico name="brain"/>)}
        {navBtn('home','Home',<Ico name="home"/>)}
        {navBtn('inbox','Quick Capture',<Ico name="inbox"/>)}
      </nav>
      <ScrollArea className="nv-sidelists">
        <div className="nv-seclabel">FAVORITES</div>
        {favs.length ? favs.map(p => row(p,0)) : <Text size="1" color="gray" className="nv-empty">Star a page to pin it here</Text>}
        <Separator size="4" my="3"/>
        <Flex align="center" justify="between"><div className="nv-seclabel">PAGES</div>
          <Tooltip content="New page"><IconButton size="1" variant="ghost" aria-label="New page" onClick={() => onNew(null)}>{<Ico name="plus"/>}</IconButton></Tooltip>
        </Flex>
        {roots.map(p => row(p,0))}
      </ScrollArea>
      <div className="nv-sidefoot">
        {navBtn('guide','Markdown guide',<Kbd size="1">M↓</Kbd>)}
        {navBtn('settings','Settings',<Ico name="settings"/>)}
        <button className="nv-navitem" onClick={onExportPdf}>
          <span className="nv-navico"><Ico name="pdf" size={16}/></span><span>Export · PDF</span>
        </button>
        <button className="nv-navitem" onClick={() => { download('nova-workspace.md', Core.toMarkdown(state),'text/markdown'); toast('Markdown exported'); }}>
          <span className="nv-navico">{<Ico name="download"/>}</span><span>Export · Markdown</span>
        </button>
      </div>
    </aside>
  </>;
}

/* Floating format bar: appears when text inside a block is selected. */
function FormatBar({ block, onChange, onClose, pos }) {
  const apply = (key, value) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const el = document.querySelector(`#root [data-id="${block.id}"] .nv-blockcontent`);
    if (!el) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;
    // Character offsets within the block (plain-text coordinates).
    const pre = range.cloneRange(); pre.selectNodeContents(el); pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    const len = range.toString().length;
    const runs = Core.runFromBlock(block);
    const next = Core.setRunFormat(runs, start, start + len, key, value);
    onChange(block.id, { text: Core.plainText(next), meta: { ...(block.meta||{}), inline: next } });
    sel.removeAllRanges();
  };
  const color = (value, key) => apply(key, value);
  return <div className="nv-formatbar" style={{left:(pos&&pos.x)||0,top:(pos&&pos.y)||0}} onMouseDown={e => e.preventDefault()}>
    <button title="Bold" onMouseDown={e=>{e.preventDefault();apply('b',true);}}><b>B</b></button>
    <button title="Italic" onMouseDown={e=>{e.preventDefault();apply('i',true);}}><i>I</i></button>
    <button title="Underline" onMouseDown={e=>{e.preventDefault();apply('u',true);}}><u>U</u></button>
    <button title="Strikethrough" onMouseDown={e=>{e.preventDefault();apply('s',true);}}><s>S</s></button>
    <span className="nv-formatsep"/>
    {['#e5484d','#2383e2','#30a46c','#e2a336'].map(c =>
      <button key={c} title={'Text colour ' + c} onMouseDown={e=>{e.preventDefault();color(c,'color');}}
        style={{color:c}}><b>A</b></button>)}
    <span className="nv-formatsep"/>
    {['#fff1a8','#b9f0c4','#ffd6d6'].map(c =>
      <button key={c} title={'Highlight ' + c} onMouseDown={e=>{e.preventDefault();color(c,'highlight');}}
        style={{background:c}}><Ico name="palette" size={14}/></button>)}
    <span className="nv-formatsep"/>
    <button title="Make link" onMouseDown={e => {
      e.preventDefault();
      const url = window.prompt('Link URL (https://…)');
      if (url) apply('url', url);
    }}><Ico name="link" size={15}/></button>
    <button title="Close" onMouseDown={e=>{e.preventDefault();onClose();}}>×</button>
  </div>;
}

/* Convert contentEditable HTML back into runs (best-effort, text-preserving). */
function parseInlineHtml(html) {
  const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
  const out = [];
  function walk(node, style) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.nodeValue) out.push(Object.assign({ t: node.nodeValue }, style));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();
    const s = Object.assign({}, style);
    if (tag === 'b' || tag === 'strong') s.b = true;
    if (tag === 'i' || tag === 'em') s.i = true;
    if (tag === 'u') s.u = true;
    if (tag === 's' || tag === 'strike') s.s = true;
    if (tag === 'a') s.url = node.getAttribute('href') || '';
    if (node.style && node.style.color) s.color = node.style.color;
    if (node.style && node.style.backgroundColor) s.highlight = node.style.backgroundColor;
    for (const child of node.childNodes) walk(child, s);
    if (tag === 'br') out.push({ t: '\n' });
  }
  const root = doc.body.firstChild;
  if (root) for (const child of root.childNodes) walk(child, {});
  return Core.mergeRuns(out);
}
function runsToHtml(runs) {
  return (runs || []).map(r => {
    let html = (r.t || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
    if (r.b) html = '<b>' + html + '</b>';
    if (r.i) html = '<i>' + html + '</i>';
    if (r.u) html = '<u>' + html + '</u>';
    if (r.s) html = '<s>' + html + '</s>';
    if (r.color) html = '<span style="color:' + r.color + '">' + html + '</span>';
    if (r.highlight) html = '<span style="background-color:' + r.highlight + '">' + html + '</span>';
    if (r.url) html = '<a href="' + r.url + '" target="_blank" rel="noopener">' + html + '</a>';
    return html;
  }).join('');
}

/* ---------- block ---------- */
function BlockView({ block, pageId, state, onChange, onEnter, onKey, onAction, children }) {
  const ref = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formatBar, setFormatBar] = useState(null);
  const inline = (block.meta && block.meta.inline) || null;
  useEffect(() => { if (block._focus && ref.current) { ref.current.focus(); onChange(block.id,{_focus:false},true); } }, [block._focus]);
  // Uncontrolled contentEditable: write HTML ONLY while the element is not focused.
  // Writing during focus resets the caret and duplicates lines in mobile browsers.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement === el) return;
    const html = inline ? runsToHtml(inline) : (block.text || '');
    if (el.innerHTML !== html) el.innerHTML = html;
  }, [block.text, block.id, inline]);
  const type = block.type;
  const handleStyle = {
    text:{minHeight:'1.5em'}, heading1:{fontSize:30,fontWeight:700,lineHeight:1.25,marginTop:16},
    heading2:{fontSize:24,fontWeight:650,lineHeight:1.3,marginTop:12}, heading3:{fontSize:19,fontWeight:650,marginTop:8},
    quote:{borderLeft:'3px solid var(--gray-8)',paddingLeft:14,color:'var(--gray-11)',fontStyle:'italic'},
    code:{fontFamily:'ui-monospace,Menlo,monospace',fontSize:14,background:'var(--gray-2)',padding:12,borderRadius:6,whiteSpace:'pre-wrap'},
    callout:{background:'var(--accent-2)',padding:12,borderRadius:6}, divider:{display:'none'}
  }[type] || {};
  const structured = ['table','image','url','link'].indexOf(type) >= 0;
  if (type === 'divider') return <div className="nv-block" data-id={block.id}><Separator size="4" my="4"/></div>;
  return <div className={`nv-block ${block.checked?'checked':''}`} data-id={block.id}>
    <div className="nv-handle">
      {/* touch: one button opens the action menu; no cramped 5-icon row */}
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenu.Trigger>
          <button className="nv-handle-mobile" aria-label="Block actions">{<Ico name="drag"/>}</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" sideOffset="4">
          <DropdownMenu.Item onSelect={() => onAction('add',block.id)}><Ico name="plus" size={13}/> Add block below</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => onAction('drag',block.id)}><Ico name="arrowDown" size={13}/> Move down</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => onAction('indent',block.id)}><Ico name="chevronDown" size={13}/> Indent</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => onAction('outdent',block.id)}><Ico name="chevronUp" size={13}/> Outdent</DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => onAction('ai-continue',block.id)}><Ico name="sparkles" size={13}/> AI · Continue</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => onAction('ai-grammar',block.id)}><Ico name="sparkles" size={13}/> AI · Fix grammar</DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item color="red" onSelect={() => onAction('delete',block.id)}>{<Ico name="trash"/>} Delete</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      {/* desktop: full handle row in the left gutter, only on hover/focus */}
      <div className="nv-handle-desktop">
        <Tooltip content="Add block below"><button aria-label="Add block below" onClick={() => onAction('add',block.id)}><Ico name="plus" size={14}/></button></Tooltip>
        <Tooltip content="Move down"><button aria-label="Move block down" onClick={() => onAction('drag',block.id)}>{<Ico name="drag"/>}</button></Tooltip>
        <Tooltip content="Indent (Tab)"><button aria-label="Indent block" onClick={() => onAction('indent',block.id)}>⌄</button></Tooltip>
        <Tooltip content="Outdent (Shift+Tab)"><button aria-label="Outdent block" onClick={() => onAction('outdent',block.id)}>⌃</button></Tooltip>
        <Tooltip content="AI · Continue"><button aria-label="AI continue writing" onClick={() => onAction('ai-continue',block.id)}><Ico name="sparkles" size={14}/></button></Tooltip>
        <Tooltip content="AI · Fix grammar"><button aria-label="AI fix grammar" onClick={() => onAction('ai-grammar',block.id)}><Ico name="sparkles" size={14}/></button></Tooltip>
        <Tooltip content="Delete"><button aria-label="Delete block" onClick={() => onAction('delete',block.id)}>{<Ico name="trash"/>}</button></Tooltip>
      </div>
    </div>
    {type==='todo' && <input type="checkbox" checked={!!block.checked} onChange={e => onChange(block.id,{checked:e.target.checked})}/>}
    {(type==='bullet'||type==='numbered') && <span className="nv-bullet">{type==='bullet'?'•':'1.'}</span>}
    {type==='callout' && <span style={{marginRight:6}}><Ico name="bulb" size={16}/></span>}
    {structured ? <RichBlock block={block} onChange={onChange}/> :
    <div ref={ref} contentEditable suppressContentEditableWarning spellCheck={false}
      className="nv-blockcontent" style={handleStyle}
      data-placeholder={type==='text'?"Type '/' for commands":''}
      onInput={e => {
        const raw = e.currentTarget.innerText.replace(/\n$/, '');
        const md = Core.markdownShortcut(raw);
        if (md && type === 'text') { onChange(block.id, { type: md.type, text: md.text, meta: { ...(block.meta||{}), inline: null } }); e.currentTarget.textContent = md.text; }
        else if (raw !== block.text) onChange(block.id,{text:raw, meta: { ...(block.meta||{}), inline: null }});
      }}
      onMouseUp={e => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) {
          const r = e.currentTarget.getBoundingClientRect();
          setFormatBar({ x: Math.max(8, Math.min(r.left, window.innerWidth - 460)), y: Math.max(60, r.top - 46) });
        } else setFormatBar(null);
      }}
      onBlur={() => setTimeout(() => setFormatBar(null), 200)}
      onKeyDown={e => onKey(e,block.id,ref.current)} />}
    {formatBar && <FormatBar block={block} onChange={onChange} onClose={()=>setFormatBar(null)} pos={formatBar}/>}
    {children}
  </div>;
}

/* structured blocks: editable table, image, bookmark, link */
function RichBlock({ block, onChange }) {
  const meta = block.meta || {};
  if (block.type === 'table') {
    const rows = meta.rows || [['',''],['','']];
    return <div className="nv-tablewrap">
      <table className="nv-table"><tbody>
        {rows.map((row, r) => <tr key={r}>{row.map((cell, c) =>
          <td key={c} contentEditable suppressContentEditableWarning
            onBlur={e => onChange(block.id, { meta: { ...meta, rows: rows.map((rr, ri) => rr.map((cc, ci) => (ri===r&&ci===c) ? e.currentTarget.innerText : cc)) } })}>
            {cell}
          </td>)}</tr>)}
      </tbody></table>
      <div className="nv-table-actions">
        <button onClick={() => onChange(block.id, { meta: { ...meta, rows: [...rows, rows[0].map(()=>'')] } })}><Ico name="plus" size={12}/> row</button>
        <button onClick={() => onChange(block.id, { meta: { ...meta, rows: rows.map(r => [...r, '']) } })}><Ico name="plus" size={12}/> column</button>
      </div>
    </div>;
  }
  if (block.type === 'image') {
    const url = block.text || '';
    return <div className="nv-media">
      {url ? <img src={url} alt={meta.alt || 'embedded image'} onError={e => { e.currentTarget.style.display='none'; }} /> : null}
      <input className="nv-urlinput" placeholder="Paste image URL (https://…)"
        value={url} onChange={e => onChange(block.id, { text: e.target.value })} />
    </div>;
  }
  if (block.type === 'url') {
    return <div className="nv-bookmark">
      <div className="nv-bookmark-icon"><Ico name="link" size={22}/></div>
      <div className="nv-bookmark-body">
        <input placeholder="Title" value={meta.title || ''} onChange={e => onChange(block.id, { meta: { ...meta, title: e.target.value } })} />
        <input placeholder="https://example.com" value={block.text || ''} onChange={e => onChange(block.id, { text: e.target.value })} />
      </div>
      {(meta.title || block.text) && <a href={block.text} target="_blank" rel="noopener noreferrer" className="nv-bookmark-open"><Ico name="external" size={16}/></a>}
    </div>;
  }
  if (block.type === 'link') {
    return <div className="nv-inline-link">
      <input placeholder="Link text" value={block.text || ''} onChange={e => onChange(block.id, { text: e.target.value })} />
      <Ico name="chevronRight" size={12}/>
      <input placeholder="https://…" value={meta.url || ''} onChange={e => onChange(block.id, { meta: { ...meta, url: e.target.value } })} />
      {(meta.url || block.text) && <a href={meta.url} target="_blank" rel="noopener noreferrer"><Ico name="external" size={13}/> Open</a>}
    </div>;
  }
  return null;
}

/* ---------- editor ---------- */
function Editor({ state, page, onPatchPage, onBlockChange, onBlockKey, onBlockAction, onInsertBlock, onSlash, slashPos, onSlashPick, onTitleKey, toast }) {
  const titleRef = useRef(null);
  useEffect(() => { if (titleRef.current && titleRef.current.innerText !== (page.title||'')) titleRef.current.innerText = page.title||''; }, [page.id, page.title]);
  const [iconDialog, setIconDialog] = useState(false);
  function renderBlocks(list) {
    return list.map(b => <React.Fragment key={b.id}>
      <BlockView block={b} pageId={page.id} state={state} onChange={onBlockChange} onKey={onBlockKey}
        onAction={onBlockAction}>{b.children?.length ? <div className="nv-children">{renderBlocks(b.children)}</div> : null}</BlockView>
    </React.Fragment>);
  }
  return <div className="nv-pagewrap">
    <Dialog.Root open={iconDialog} onOpenChange={setIconDialog}>
      <Dialog.Trigger><button className="nv-pageicon" aria-label="Change page icon"><Ico name={page.icon||'doc'} size={22}/></button></Dialog.Trigger>
      <Dialog.Content className="nv-dialog"><Dialog.Title>Change page icon</Dialog.Title>
        <div className="nv-icon-grid">{ICONS.map(i => <button key={i} title={i} onClick={() => { onPatchPage({icon:i}); setIconDialog(false); }}><Ico name={i} size={20}/></button>)}</div>
        <Dialog.Close><Button variant="soft">Close</Button></Dialog.Close>
      </Dialog.Content>
    </Dialog.Root>
    <h1 ref={titleRef} className="nv-title" contentEditable suppressContentEditableWarning spellCheck={false}
      data-placeholder="Untitled" onInput={e => onPatchPage({title:e.currentTarget.innerText.replace(/\n$/,'')})}
      onKeyDown={onTitleKey}/>
    <div className="nv-insertbar" aria-label="Insert blocks without Markdown">
      <span className="nv-insertlabel">Insert</span>
      {[['text','text','Text'],['heading1','doc','Heading'],['todo','checkbox','To-do'],['bullet','bullet','Bullet'],
        ['quote','quote','Quote'],['code','code','Code'],['table','table','Table'],['image','image','Image'],
        ['url','link','Web link'],['link','external','Link text'],['divider','divider','Divider']].map(([type,ico,label]) =>
        <Tooltip content={label} key={type}>
          <button className="nv-insertbtn" title={label} onClick={() => onInsertBlock(type)}><Ico name={ico} size={15}/><span>{label}</span></button>
        </Tooltip>)}
    </div>
    <div className="nv-blocks">{renderBlocks(page.blocks)}</div>
    <button className="nv-addblock" onClick={() => onBlockAction('addEnd',null)}><Ico name="plus" size={14}/> Click to add a block</button>
    {slashPos && <SlashMenu pos={slashPos} onPick={onSlashPick}/>}
  </div>;
}
/* ---------- read-only, beautified document view ---------- */
function ReaderView({ page, state, onEdit }) {
  const [font, setFont] = useState('sans');
  const [size, setSize] = useState('medium');
  const inlineHtml = b => {
    const runs = (b.meta && b.meta.inline) || [{ t: b.text || '' }];
    return runsToHtml(runs);
  };
  const render = (list, depth = 0) => <div className={'nv-read-children depth-' + Math.min(depth, 3)}>
    {list.map(b => <React.Fragment key={b.id}>
      {b.type === 'heading1' && <h1 className="nv-rh1">{Core.plainText(b.text)}</h1>}
      {b.type === 'heading2' && <h2 className="nv-rh2">{Core.plainText(b.text)}</h2>}
      {b.type === 'heading3' && <h3 className="nv-rh3">{Core.plainText(b.text)}</h3>}
      {(b.type === 'text' || b.type === 'heading1' && false) && <p className="nv-rp" dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/>}
      {b.type === 'todo' && <div className="nv-rtodo"><span className={'nv-rcheck'+(b.checked?' checked':'')}>{b.checked ? <Ico name="checkbox" size={15}/> : <Ico name="bullet" size={15}/>}</span><span className={b.checked?'done':''} dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/></div>}
      {b.type === 'bullet' && <div className="nv-rbullet"><span className="nv-rdot"/><span dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/></div>}
      {b.type === 'numbered' && <div className="nv-rnum"><span className="nv-rnummark"/><span dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/></div>}
      {b.type === 'quote' && <blockquote className="nv-rquote" dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/>}
      {b.type === 'callout' && <aside className="nv-rcallout"><span className="nv-rcalloutico"><Ico name="bulb" size={18}/></span><div dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/></aside>}
      {b.type === 'code' && <pre className="nv-rcode"><code>{b.text}</code></pre>}
      {b.type === 'divider' && <hr className="nv-rhr"/>}
      {b.type === 'image' && <figure className="nv-rfigure"><img src={b.text} alt="" loading="lazy"/><figcaption>Image</figcaption></figure>}
      {b.type === 'url' && <a className="nv-rbookmark" href={b.text} target="_blank" rel="noopener">
        <span className="nv-rbookicon"><Ico name="link" size={20}/></span>
        <span><strong>{(b.meta && b.meta.title) || b.text}</strong><small>{b.text}</small></span>
        <Ico name="external" size={16}/></a>}
      {b.type === 'link' && <p className="nv-rp"><a href={(b.meta && b.meta.url) || '#'} target="_blank" rel="noopener" dangerouslySetInnerHTML={{__html: inlineHtml(b)}}/></p>}
      {b.type === 'table' && b.meta && b.meta.rows && <div className="nv-rtablewrap"><table className="nv-rtable"><tbody>
        {b.meta.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}
      </tbody></table></div>}
      {b.children && b.children.length ? render(b.children, depth + 1) : null}
    </React.Fragment>)}
  </div>;
  const words = (Core.toMarkdown(state) || '').trim().split(/\s+/).filter(Boolean).length;
  return <div className={'nv-reader font-' + font + ' size-' + size}>
    <div className="nv-readerbar">
      <div className="nv-reader-tools">
        <Tooltip content="Read-only"><span className="nv-readbadge"><Ico name="doc" size={13}/> Read mode</span></Tooltip>
        <span className="nv-readmeta">{words.toLocaleString()} words</span>
      </div>
      <div className="nv-reader-tools">
        <button className="nv-rtool" onClick={() => setFont(f => f === 'sans' ? 'serif' : 'sans')} title="Toggle serif / sans">{font === 'sans' ? 'Serif' : 'Sans'}</button>
        <button className="nv-rtool" onClick={() => setSize(s => s === 'small' ? 'medium' : s === 'medium' ? 'large' : 'small')} title="Text size">{size}</button>
        <button className="nv-rtool primary" onClick={onEdit}><Ico name="code" size={13}/> Edit</button>
      </div>
    </div>
    <article className="nv-readpage">
      <div className="nv-readicon"><Ico name={page.icon || 'doc'} size={26}/></div>
      <h1 className="nv-readtitle">{page.title || 'Untitled'}</h1>
      <div className="nv-readsub">Nova · {new Date(page.updatedAt || Date.now()).toLocaleDateString()}</div>
      <div className="nv-readrule"/>
      {render(page.blocks)}
      <div className="nv-readend">End of document</div>
    </article>
  </div>;
}

function SlashMenu({ pos, onPick }) {
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0);
  const list = SLASH.filter(s => (s[1]+s[2]).toLowerCase().includes(q.toLowerCase()));
  return <div className="nv-slash" style={{left:pos.x, top:pos.y}}>
    <input autoFocus value={q} onChange={e => { setQ(e.target.value); setSel(0); }}
      placeholder="Type a command…" onKeyDown={e => {
        if(e.key==='ArrowDown'){e.preventDefault();setSel(s=>Math.min(list.length-1,s+1));}
        else if(e.key==='ArrowUp'){e.preventDefault();setSel(s=>Math.max(0,s-1));}
        else if(e.key==='Enter'){e.preventDefault();if(list[sel])onPick(list[sel][0]);}
        else if(e.key==='Escape'){e.preventDefault();onPick(null);}
      }}/>
    <ScrollArea className="nv-slashlist">
      {list.map((s,i) => <button key={s[0]} className={i===sel?'sel':''} onMouseDown={e => {e.preventDefault();onPick(s[0]);}} onMouseEnter={()=>setSel(i)}>
        <span className="nv-slasico">{s[2]}</span><span><Strong>{s[1]}</Strong><Text as="div" size="1" color="gray">{s[3]}</Text></span>
      </button>)}
      {!list.length && <Text size="2" color="gray" as="p" style={{padding:10}}>No block found</Text>}
    </ScrollArea>
  </div>;
}

/* ---------- views ---------- */
function HomeView({ state, onOpen, onNew }) {
  const pages = [...state.pages].sort((a,b)=>b.updatedAt-a.updatedAt);
  return <div className="nv-pagewrap"><Flex align="center" justify="between" wrap="wrap" gap="2"><Box>
      <Heading size="7" mb="1">Home</Heading><Text color="gray">All your pages, on this device — {pages.length} page{pages.length === 1 ? '' : 's'}.</Text></Box>
      {onNew && <Button variant="soft" onClick={()=>onNew(null)}><Ico name="plus" size={14}/> New page</Button>}</Flex>
    <div className="nv-cards">{pages.map(p => <Card key={p.id} variant="outline" className="nv-card" role="button" tabIndex={0}
        onClick={()=>onOpen(p.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(p.id); } }}>
      <div className="nv-cardico"><Ico name={p.icon||'doc'} size={18}/></div><Heading size="4" truncate>{p.title||'Untitled'}</Heading>
      <Text size="1" color="gray">{formatEdited(p.updatedAt)}</Text>
    </Card>)}</div>
  </div>;
}
function hl(text, q) {
  const src = String(text || ''), needle = String(q || '').trim();
  if (!needle) return src;
  const at = src.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return src;
  return <>{src.slice(0, at)}<mark className="nv-mark">{src.slice(at, at + needle.length)}</mark>{src.slice(at + needle.length)}</>;
}

function SearchView({ state, onOpen, onOpenBlock }) {
  const [q,setQ] = useState(''); const [sel,setSel] = useState(0);
  const results = useMemo(()=>Core.search(state,q),[state,q]);
  const recent = useMemo(()=>[...state.pages].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5),[state]);
  useEffect(()=>{ setSel(0); }, [q]);
  const rows = useMemo(() => {
    const out = [];
    for (const r of results) {
      if (r.titleHit) out.push({ id: 'title:'+r.page.id, page: r.page, blockId: null, label: r.page.title || 'Untitled' });
      for (const b of r.blocks) out.push({ id: r.page.id+':'+b.id, page: r.page, blockId: b.id, label: b.text });
    }
    return out;
  }, [results]);
  const openRow = (row) => { if (!row) return; if (row.blockId) onOpenBlock(row.page.id, row.blockId); else onOpen(row.page.id); };
  useEffect(() => { const a = document.querySelector('.nv-res.active'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' }); }, [sel, rows]);
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(Math.max(rows.length - 1, 0), s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); openRow(rows[sel]); }
  };
  return <div className="nv-pagewrap"><Heading size="7" mb="4">Search</Heading>
    <TextField.Root size="3" autoFocus placeholder="Search pages and blocks…" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={onKey}>
      <TextField.Slot>{<Ico name="search"/>}</TextField.Slot></TextField.Root>
    {!q && <Box mt="5"><Heading size="3" color="gray" mb="2">Recent pages</Heading>
      {recent.map(p => <button key={p.id} className="nv-res" onClick={()=>onOpen(p.id)}><span><Ico name={p.icon||'doc'} size={18}/></span> {p.title||'Untitled'}</button>)}
      <Text size="1" color="gray" as="p" mt="3">Tip: press ⌘K / Ctrl+K from anywhere to search, ↑↓ to move, Enter to open.</Text>
    </Box>}
    {q && !results.length && <Callout.Root color="gray" mt="4"><Callout.Text>No results for “{q}”</Callout.Text></Callout.Root>}
    {q && results.length > 0 && <Text size="1" color="gray" as="p" mt="3">{rows.length} result{rows.length === 1 ? '' : 's'}</Text>}
    {q && <Box mt="3">
      {rows.map((row, i) => <button key={row.id} className={'nv-res' + (i === sel ? ' active' : '')}
        onMouseEnter={()=>setSel(i)} onClick={()=>openRow(row)}>
        <span className="nv-resico"><Ico name={row.blockId ? 'doc' : (row.page.icon||'doc')} size={15}/></span>
        <span className="nv-resbody">
          <Text size="1" color="gray">{row.page.title || 'Untitled'}{row.blockId ? '' : ' · page title'}</Text>
          <Text size="2">{hl(row.label, q)}</Text>
        </span>
      </button>)}
    </Box>}
  </div>;
}
function SettingsView({ state, onTheme, onImport, onExport, onReset }) {
  const [confirmReset,setConfirmReset]=useState(false);
  return <div className="nv-pagewrap"><Heading size="7" mb="5">Settings</Heading>
    <Flex align="center" gap="5" mb="5"><Text weight="bold" style={{width:100}}>Theme</Text>
      <SegmentedControl value={state.settings.theme||'light'} onChange={onTheme}/></Flex>
    <Flex align="center" gap="5" mb="5"><Text weight="bold" style={{width:100}}>Data</Text>
      <Flex gap="2" wrap="wrap"><Button variant="soft" onClick={onImport}>Import Markdown</Button>
        <Button variant="soft" onClick={onExport}>Export Markdown</Button>
        <Button color="red" variant="soft" onClick={()=>setConfirmReset(true)}>Reset workspace</Button></Flex></Flex>
    <Callout.Root color="blue"><Callout.Icon>{<Ico name="home"/>}</Callout.Icon><Callout.Text>
      <Strong>Nova</Strong> keeps data in this browser's localStorage. No account, no server, no telemetry.
    </Callout.Text></Callout.Root>
    <AlertDialog.Root open={confirmReset} onOpenChange={setConfirmReset}>
      <AlertDialog.Content className="nv-dialog"><AlertDialog.Title>Reset workspace?</AlertDialog.Title>
        <AlertDialog.Description size="2">All pages will be deleted. This cannot be undone.</AlertDialog.Description>
        <Flex gap="3" mt="4" justify="end"><AlertDialog.Cancel><Button variant="soft">Cancel</Button></AlertDialog.Cancel>
          <AlertDialog.Action><Button color="red" onClick={onReset}>Reset</Button></AlertDialog.Action></Flex>
      </AlertDialog.Content>
    </AlertDialog.Root>
  </div>;
}
function SegmentedControl({value,onChange}) {
  return <div className="nv-seg">
    <button className={value==='light'?'active':''} onClick={()=>onChange('light')}>{<Ico name="sun"/>} Light</button>
    <button className={value==='dark'?'active':''} onClick={()=>onChange('dark')}>{<Ico name="moon"/>} Dark</button>
  </div>;
}
function formatEdited(ts) {
  const d = new Date(ts), now = new Date();
  const same = (a,b) => a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
  if (same(d,now)) return 'Edited today';
  const yest = new Date(now); yest.setDate(now.getDate()-1);
  if (same(d,yest)) return 'Edited yesterday';
  return 'Edited ' + d.toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'});
}

function QuickCaptureView({ onCapture, recent, onOpen }) {
  const [text, setText] = useState('');
  const submit = () => { if (text.trim()) { onCapture(text.trim()); setText(''); } };
  return <div className="nv-pagewrap">
    <Heading size="7" mb="1">Quick Capture</Heading>
    <Text color="gray">Get it out of your head and into Nova. Each note becomes a page you can organise later.</Text>
    <Box mt="5">
      <TextArea value={text} onChange={e=>setText(e.target.value)} placeholder="What's on your mind?" rows={4}
        onKeyDown={e => { if ((e.metaKey||e.ctrlKey) && e.key==='Enter') { e.preventDefault(); submit(); } }} />
      <Flex gap="2" mt="3" justify="end"><Text size="1" color="gray">⌘/Ctrl + Enter</Text><Button onClick={submit}>Capture note</Button></Flex>
    </Box>
    <Box mt="6"><Heading size="4" mb="2">Recently edited</Heading>
      {recent.length ? recent.map(p => <button key={p.id} className="nv-res" onClick={()=>onOpen(p.id)}><span><Ico name={p.icon||'doc'} size={18}/></span> {p.title||'Untitled'}</button>)
        : <Text color="gray" size="2">No pages yet.</Text>}
    </Box>
  </div>;
}

/* ---------- AI Studio ---------- */
function vramLabel(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : mb + ' MB'; }

/* Model load / download progress shared by AI Studio and the result dialog. */
function AiProgress({ adapter }) {
  const [status, setStatus] = useState(adapter.status);
  useEffect(() => adapter.subscribe(s => setStatus(s)), [adapter]);
  if (status.phase !== 'loading') return null;
  const pct = Math.round((status.progress || 0) * 100);
  return <Box className="nv-aiprog">
    <Flex justify="between" align="center" mb="1">
      <Text size="1" weight="bold">Loading model…</Text>
      <Text size="1" color="gray">{pct}%</Text>
    </Flex>
    <div className="nv-progress" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100">
      <div className="nv-progress-fill" style={{ width: pct + '%' }}/>
    </div>
    <Text size="1" color="gray" className="nv-progresstext">{status.text || 'Downloading weights (first run only)…'}</Text>
  </Box>;
}

function AiStudioView({ adapter, onRun, onDictate, busy, capabilities }) {
  const [text, setText] = useState('');
  const [model, setModel] = useState(adapter.model);
  const [status, setStatus] = useState(adapter.status);
  useEffect(() => adapter.subscribe(s => setStatus(s)), [adapter]);
  const active = adapter.models.find(m => m.id === model) || adapter.models[0];
  const phase = status.phase;
  const taskBtn = (task, label, ico) => (
    <button className="nv-aibar-btn" disabled={busy || !text.trim()} onClick={() => onRun(task, null, text)}>
      <Ico name={ico} size={14}/> {label}
    </button>
  );
  const pick = m => {
    if (m.id === model) return;
    setModel(m.id);
    adapter.setModel(m.id);
  };
  return <div className="nv-pagewrap">
    <Heading size="7" mb="1">AI Studio</Heading>
    <Text color="gray">Local writing help that runs on your own GPU. Qwen3 models download once and stay cached; Whisper handles dictation. Nothing is sent to a server.</Text>

    <Box className="nv-aicard" mt="5">
      <Flex align="center" justify="between" gap="2" mb="2" wrap="wrap">
        <Text size="1" weight="bold" color="gray">MODEL</Text>
        {capabilities.hasWebGPU && phase === 'idle' && <button className="nv-aibtn-link" onClick={() => adapter.warmup()}>Load now</button>}
      </Flex>
      <div className="nv-modelgrid">
        {adapter.models.map(m => <button key={m.id}
          className={'nv-modelchip' + (model === m.id ? ' active' : '')}
          title={m.id + ' — ' + m.hint}
          disabled={phase === 'loading' && model === m.id}
          onClick={() => pick(m)}>
          <span className="nv-modellabel">{m.label}</span>
          <span className="nv-modelname">{m.name}</span>
          <span className="nv-modelvram">{vramLabel(m.vram)} VRAM</span>
        </button>)}
      </div>

      {!capabilities.hasWebGPU ? (
        <Callout.Root color="amber" mt="3"><Callout.Icon><Ico name="brain" size={16}/></Callout.Icon><Callout.Text>
          <Strong>Offline rules only</Strong> — this browser has no WebGPU, so AI actions use the built-in instant rules (grammar, summary, continue) instead of a model.
        </Callout.Text></Callout.Root>
      ) : phase === 'loading' ? (
        <AiProgress adapter={adapter}/>
      ) : phase === 'ready' ? (
        <Callout.Root color="green" mt="3"><Callout.Text>
          <Strong>{active.name} is ready</Strong> — running locally on your GPU. {capabilities.hasAudio ? 'Microphone detected: dictation is available.' : 'No microphone detected: dictation is unavailable.'}
        </Callout.Text></Callout.Root>
      ) : phase === 'error' ? (
        <Callout.Root color="red" mt="3"><Callout.Text>
          <Strong>Could not load {active.name}</Strong> — {status.error || 'model failed'}. AI actions fall back to offline rules. <button className="nv-aibtn-link" onClick={() => { adapter.setModel(model); adapter.warmup(); }}>Try again</button>
        </Callout.Text></Callout.Root>
      ) : (
        <Callout.Root color="green" mt="3"><Callout.Text>
          <Strong>GPU ready</Strong> — {active.name} ({vramLabel(active.vram)} VRAM) loads on your first action, or <button className="nv-aibtn-link" onClick={() => adapter.warmup()}>load it now</button>. {capabilities.hasAudio ? 'Microphone detected: dictation is available.' : 'No microphone detected.'}
        </Callout.Text></Callout.Root>
      )}
    </Box>

    <Text size="2" weight="bold" mb="2" mt="4" as="p">Text to work with</Text>
    <TextArea value={text} onChange={e => setText(e.target.value)} rows={7} placeholder="Paste or type text, then choose an action…" />
    <div className="nv-aibar">
      {taskBtn('continue', 'Continue', 'arrowRight')}
      {taskBtn('summarise', 'Summarise', 'doc')}
      {taskBtn('rewrite', 'Rewrite', 'palette')}
      {taskBtn('grammar', 'Fix grammar', 'checkbox')}
      <button className="nv-aibar-btn" disabled={busy || !capabilities.hasAudio} onClick={() => onDictate(setText)} title="Dictate with Whisper (stops on silence)">
        <Ico name="music" size={14}/> {busy ? 'Working…' : 'Dictate'}
      </button>
    </div>
    <Text size="1" color="gray" className="nv-aistatus">
      {active.name} · {!capabilities.hasWebGPU ? 'offline rules (no WebGPU)' : phase === 'ready' ? 'loaded on GPU' : phase === 'loading' ? 'loading…' : phase === 'error' ? 'failed to load' : 'loads on first action'}
    </Text>
  </div>;
}

function MarkdownGuideView({ onClose }) {
  const rows = [
    ['# Heading', 'Heading 1'], ['## Heading', 'Heading 2'], ['### Heading', 'Heading 3'],
    ['- item', 'Bulleted list'], ['1. item', 'Numbered list'], ['[] task', 'To-do checkbox'],
    ['[ ] task', 'To-do checkbox'], ['> quote', 'Block quote'], ['```', 'Code block'],
    ['---', 'Divider'], ['/table', 'Editable table'], ['/image', 'Image by URL'],
    ['/url', 'Web bookmark'], ['/link', 'Inline link'],
    ['[text](url)', 'Markdown link (on import)'], ['![](url)', 'Markdown image (on import)']
  ];
  return <div className="nv-pagewrap"><Heading size="7" mb="1">Markdown guide</Heading>
    <Text color="gray">You don't need to know Markdown: use the <Strong>Insert</Strong> bar above your page to add any block with a button, and select text to get the formatting toolbar (bold, italic, colour, highlight, link). The shortcuts below are optional power-user conveniences.</Text>
    <Card variant="outline" mt="5" className="nv-guide-card">
      <table className="nv-guide-table"><thead><tr><th>Type</th><th>Becomes</th></tr></thead><tbody>
        {rows.map(r => <tr key={r[0]}><td><code>{r[0]}</code></td><td>{r[1]}</td></tr>)}
      </tbody></table>
    </Card>
    <Callout.Root color="blue" mt="5"><Callout.Text>
      <Strong>Tables</Strong> — add with <code>/table</code>, click any cell to edit, use <code><Ico name="plus" size={12}/> row</code> / <code><Ico name="plus" size={12}/> column</code> to grow it. Exports to standard Markdown table syntax.
    </Callout.Text></Callout.Root>
    <Callout.Root color="green" mt="3"><Callout.Text>
      <Strong>Images & links</Strong> — <code>/image</code> embeds by URL; <code>/url</code> makes a clickable bookmark card; <code>/link</code> makes labelled link text. All round-trip through Markdown export/import.
    </Callout.Text></Callout.Root>
  </div>;
}

/* ---------- app ---------- */
function App() {
  const [state,setState] = useState(load);
  Core.ensurePage(state); // repair empty/corrupt activeId on boot
  const [nav,setNav] = useState('editor');
  const [viewMode,setViewMode] = useState('edit');
  const [collapsed,setCollapsed] = useState(false);
  const [mobileOpen,setMobileOpen] = useState(false);
  const [slashPos,setSlashPos] = useState(null);
  const [helpOpen,setHelpOpen] = useState(false);
  const [toastState,setToastState] = useState(null); // { msg, action?: { label, fn } }
  const toastTimer = useRef(null);
  const aiRef = useRef(null);
  if (!aiRef.current) aiRef.current = createAiAdapter({});
  const [aiBusy,setAiBusy] = useState(false);
  const [aiPreview,setAiPreview] = useState(null); // { task, blockId, text, original, engine }
  const saveTimer = useRef(null), slashRef = useRef(null), fileRef = useRef(null);
  const page = state.pages.find(p=>p.id===state.activeId) || state.pages[0];

  // Edit ONE page with structural sharing: untouched pages keep identity -> less render work.
  const editActive = useCallback(mutator => setState(prev => Core.editPage(prev, prev.activeId, mutator)), []);
  // Whole-state ops (add/delete page, navigation, settings).
  const commit = useCallback(updater => setState(prev => {
    const copy = { ...prev, pages: prev.pages.slice() };
    updater(copy);
    Core.ensurePage(copy);
    return copy;
  }), []);
  const [saveState,setSaveState] = useState('saved'); // 'saving' | 'saved' | 'error'
  useEffect(() => {
    clearTimeout(saveTimer.current);
    setSaveState('saving');
    saveTimer.current = setTimeout(()=>{ try{ localStorage.setItem(KEY,JSON.stringify(state)); setSaveState('saved'); }catch{ setSaveState('error'); toast('Storage full'); } },200);
    return ()=>clearTimeout(saveTimer.current);
  },[state]);
  const toast = useCallback((m, action) => {
    setToastState({ msg: m, action: action || null });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), action ? 6000 : 2200);
  }, []);
  const openPage = useCallback(id => { commit(s=>{s.activeId=id;}); setNav('editor'); },[commit]);
  const newPage = useCallback(parentId => {
    const p = Core.newPage('Untitled',parentId);
    commit(s=>{ s.pages.push(p); s.activeId=p.id; });
    setNav('editor'); toast('New page created');
  },[commit,toast]);
  const delPage = useCallback(id => {
    const snapshot = state;
    commit(s=>{ Core.deletePage(s,id); });
    toast('Page deleted', { label: 'Undo', fn: () => setState(snapshot) });
  },[state,commit,toast]);
  const favPage = useCallback(id => setState(prev => Core.editPage(prev, id, p => { p.favorite = !p.favorite; })),[]);
  const patchPage = useCallback(patch => editActive(p => { Object.assign(p,patch); p.updatedAt=Date.now(); }),[editActive]);
  const changeBlock = useCallback((id,patch) => editActive(p => { if(Core.updateBlock({pages:[p]},p.id,id,patch)) p.updatedAt=Date.now(); }),[editActive]);
  const focusBlock = useCallback(id => setTimeout(()=>{ const el=document.querySelector(`#root [data-id="${id}"] [contenteditable]`); if(el)el.focus(); },40),[]);
  const openBlock = useCallback((pageId, blockId) => {
    commit(s => { s.activeId = pageId; });
    setNav('editor'); setViewMode('edit');
    if (!blockId) return;
    setTimeout(() => {
      const el = document.querySelector(`#root [data-id="${blockId}"]`);
      if (!el) return;
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
      el.classList.add('nv-flash');
      setTimeout(() => el.classList.remove('nv-flash'), 1400);
    }, 90);
  }, [commit]);
  const insertBlock = useCallback(type => {
    let b;
    if (type === 'table') b = Core.newTable(2, 2);
    else if (type === 'url') { b = Core.newBlock('url',''); b.meta = { title:'' }; }
    else if (type === 'link') { b = Core.newBlock('link',''); b.meta = { url:'' }; }
    else b = Core.newBlock(type, '');
    editActive(p => { p.blocks.push(b); p.updatedAt = Date.now(); });
    if (type !== 'divider') focusBlock(b.id);
    toast('Inserted ' + type);
  }, [editActive, focusBlock, toast]);
  const runAi = useCallback(async (task, blockId, selection) => {
    if (aiBusy) return;
    const pg = Core.activePage(state);
    const found = blockId && pg ? Core.findBlock(pg, blockId) : null;
    const block = found ? found.block : null;
    const source = selection || (block ? (block.meta && block.meta.inline ? Core.plainText(block.meta.inline) : Core.plainText(block.text)) : '');
    if (!source.trim()) { toast('Select some text first'); return; }
    setAiBusy(true); setAiPreview({ task, blockId, text: 'Generating…', original: source });
    try {
      const ctx = pg ? AI.extractContext(pg, blockId, 1200) : '';
      const r = await aiRef.current.run(task, source, ctx);
      setAiPreview({ task, blockId, text: r.text, original: source, engine: r.engine, error: r.error || null, model: r.model || null });
    } catch (e) { toast('AI failed: ' + e.message); setAiPreview(null); }
    finally { setAiBusy(false); }
  }, [state, aiBusy, toast]);
  const aiInsertBlock = useCallback(() => {
    if (!aiPreview || !aiPreview.text || !aiPreview.text.trim()) return;
    const b = Core.newBlock('text', aiPreview.text);
    editActive(p => { p.blocks.push(b); p.updatedAt = Date.now(); });
    setAiPreview(null);
    toast('Inserted as a new block');
  }, [aiPreview, editActive, toast]);
  const dictateAi = useCallback(async (setTarget) => {
    try {
      toast('Listening… tap the mic again to stop');
      const text = await aiRef.current.dictate();
      if (text) setTarget(t => t ? t + ' ' + text : text);
      toast('Dictation added');
    } catch (e) { toast('Dictation failed: ' + e.message); }
  }, [toast]);
  const blockAction = useCallback((action,id) => {
    if(!page)return;
    if(action.indexOf('ai-')===0){ runAi(action.slice(3), id); return; }
    if(action==='addEnd'){ const b=Core.newBlock('text',''); editActive(p=>{ p.blocks.push(b); }); focusBlock(b.id); }
    else if(action==='add'){ const b=Core.newBlock('text',''); editActive(p=>{ const f=Core.findBlock(p,id); if(f)f.siblings.splice(f.index+1,0,b); else p.blocks.push(b); }); focusBlock(b.id); }
    else if(action==='delete'){ const snapshot = state; editActive(p=>{Core.removeBlock({pages:[p]},p.id,id);}); toast('Block deleted', { label: 'Undo', fn: () => setState(snapshot) }); }
    else if(action==='indent'||action==='outdent'){ editActive(p=>{Core.indentBlock({pages:[p]},p.id,id,action==='indent'?1:-1);}); focusBlock(id); }
    else if(action==='drag'){ editActive(p=>{Core.moveBlock({pages:[p]},p.id,id,1);}); focusBlock(id); }
  },[page,state,editActive,focusBlock,runAi,toast]);
  const onBlockKey = useCallback((e,id,el) => {
    if(slashPos && ['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key)) return; // slash handles
    if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); const b=Core.newBlock('text',''); editActive(p=>{ const f=Core.findBlock(p,id); if(f)f.siblings.splice(f.index+1,0,b); else p.blocks.push(b); }); focusBlock(b.id); }
    else if(e.key==='Backspace'&&!el.innerText){ e.preventDefault(); editActive(p=>{Core.removeBlock({pages:[p]},p.id,id);}); }
    else if(e.key==='Tab'){ e.preventDefault(); editActive(p=>{Core.indentBlock({pages:[p]},p.id,id,e.shiftKey?-1:1);}); focusBlock(id); }
    else if(e.key==='/'){
      const r=el.getBoundingClientRect(); setSlashPos({x:Math.min(r.left,window.innerWidth-320),y:Math.min(r.bottom+8,window.innerHeight-390),blockId:id});
      slashRef.current=id;
    }
  },[slashPos,commit,changeBlock,focusBlock]);
  const onSlashPick = useCallback(type => {
    if(type && slashRef.current){
      if (type === 'table') changeBlock(slashRef.current, { type, text: '', meta: { rows: [['',''],['','']] } });
      else if (type === 'url') changeBlock(slashRef.current, { type, text: '', meta: { title: '' } });
      else if (type === 'link') changeBlock(slashRef.current, { type, text: '', meta: { url: '' } });
      else changeBlock(slashRef.current, { type, text: '' });
      focusBlock(slashRef.current);
    }
    else if(slashRef.current){ changeBlock(slashRef.current,{text:''}); }
    setSlashPos(null); slashRef.current=null;
  },[changeBlock,focusBlock]);
  useEffect(()=>{ const h=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setNav('search');}
    if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='r'){e.preventDefault();setNav('editor');setViewMode(m=>m==='edit'?'read':'edit');}
    if(e.key==='Escape'){setSlashPos(null);setMobileOpen(false);setHelpOpen(false);}
    if(e.key==='?' && !e.metaKey && !e.ctrlKey && !(e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]'))){ e.preventDefault(); setHelpOpen(true); }
  }; document.addEventListener('keydown',h); return ()=>document.removeEventListener('keydown',h); },[]);

  const doExport=()=>{ download('nova-workspace.md',Core.toMarkdown(state),'text/markdown;charset=utf-8'); toast('Markdown exported'); };
  const onImport=e=>{ const f=e.target.files?.[0]; if(!f)return; const r=new FileReader(); r.onload=()=>{ try{const s=Core.fromMarkdown(String(r.result)); setState(s); setNav('editor'); toast(`Imported ${s.pages.length} pages`);}catch{toast('Import failed');} }; r.readAsText(f); };
  const doExportPdf = () => {
    try {
      const api = window.jspdf;
      if (!api || !api.jsPDF) { toast('PDF library not loaded'); return; }
      const doc = new api.jsPDF({ unit: 'mm', format: 'a4' });
      const W = 210, M = 18, CW = W - M * 2;
      let y = M;
      const ensure = (h) => { if (y + h > 285) { doc.addPage(); y = M; } };
      const clean = (s) => String(s || '').replace(/[^\x20-\x7E\n]/g, m => m === '\n' ? m : '').replace(/\t/g,'  ');
      doc.setFont('helvetica','bold'); doc.setFontSize(22);
      doc.text(clean(page ? page.title : 'Nova'), M, y); y += 12;
      doc.setFont('helvetica','normal'); doc.setFontSize(10); doc.setTextColor(120);
      doc.text('Exported from Nova — ' + new Date().toLocaleString(), M, y); y += 9;
      doc.setTextColor(40);
      const writeLines = (blocks, depth) => {
        blocks.forEach(b => {
          const text = clean(Core.plainText(b.text) || (b.meta && b.meta.inline ? Core.plainText(b.meta.inline) : ''));
          const size = b.type === 'heading1' ? 16 : b.type === 'heading2' ? 13 : b.type === 'heading3' ? 11 : 10;
          ensure(size + 6);
          doc.setFont('helvetica', b.type.indexOf('heading')===0 ? 'bold' : 'normal');
          doc.setFontSize(size);
          const prefix = b.type === 'todo' ? (b.checked ? '[x] ' : '[ ] ')
            : b.type === 'bullet' ? '• ' : b.type === 'numbered' ? '1. '
            : b.type === 'quote' ? '  “' : b.type === 'callout' ? '> ' : '';
          const suffix = b.type === 'quote' ? '”' : '';
          const wrapped = doc.splitTextToSize(prefix + text + suffix, CW - depth * 6);
          wrapped.forEach(line => { ensure(6); doc.text(line, M + depth * 6, y); y += size * 0.5 + 2; });
          if (b.type === 'table' && b.meta && b.meta.rows) {
            const body = b.meta.rows.map(row => row.map(cell => clean(cell)));
            try { api.autoTable ? doc.autoTable({ head: [body[0]], body: body.slice(1), startY: y, margin: { left: M }, theme: 'grid' }) : null; } catch (e) {}
            y = (doc.lastAutoTable && doc.lastAutoTable.finalY) ? doc.lastAutoTable.finalY + 8 : y + 12;
          }
          if (b.children && b.children.length) writeLines(b.children, depth + 1);
        });
      };
      if (page) writeLines(page.blocks, 0);
      doc.save((page ? page.title : 'nova') + '.pdf');
      toast('PDF exported');
    } catch (e) { toast('PDF export failed: ' + e.message); }
  };
  const doReset=()=>{ setState(Core.createInitial()); setNav('editor'); toast('Workspace reset'); };
  const capture = useCallback(text => {
    const p = Core.newPage(text.slice(0, 60) || 'Quick note');
    p.blocks = [Core.newBlock('text', text)];
    commit(s => { s.pages.push(p); s.activeId = p.id; });
    setNav('editor'); toast('Note captured');
  }, [commit, toast]);

  // Default to system theme on first run.
  useEffect(() => {
    const stored = localStorage.getItem(KEY);
    if (stored) return;
    const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (sysDark) setState(prev => ({ ...prev, settings: { ...prev.settings, theme: 'dark' } }));
  }, []);

  const theme=state.settings.theme||'light';
  useEffect(()=>{ document.documentElement.classList.toggle('dark-theme',theme==='dark'); },[theme]);
  useEffect(() => {
    document.title = nav === 'editor' && page ? (page.title || 'Untitled') + ' — Nova' : 'Nova — Workspace';
  }, [nav, page && page.title]);

  // debug handle for E2E: live state + actions
  useEffect(() => {
    window.__nova = {
      get state(){ return state; }, core: Core, openPage, newPage, delPage,
      showView: setNav, get nav(){ return nav; }, get viewMode(){ return viewMode; }, setViewMode,
      toast, reset: doReset, export: doExport, exportPdf: doExportPdf,
      runAi, get aiPreview(){ return aiPreview; }, get aiBusy(){ return aiBusy; }, aiAdapter: aiRef.current
    };
    return () => { delete window.__nova; };
  }, [state, nav, openPage, newPage, delPage, toast, doReset, doExport, runAi, aiPreview, aiBusy]);

  return <Theme appearance={theme} accentColor="blue" grayColor="slate" radius="medium" scaling="100%" className="nv-root">
    <div className="nv-shell">
      <Sidebar state={state} activeId={state.activeId} nav={nav} collapsed={collapsed} mobileOpen={mobileOpen}
        onOpen={openPage} onNew={newPage} onDelete={delPage} onFav={favPage}
        onExportPdf={doExportPdf}
        onCollapse={()=>setCollapsed(c=>!c)} onNav={setNav} onCloseMobile={()=>setMobileOpen(false)} toast={toast}/>
      <main className="nv-main">
        <div className="nv-mobilebar"><IconButton variant="ghost" aria-label="Open navigation" onClick={()=>setMobileOpen(true)}>{<Ico name="menu"/>}</IconButton>
          <Text weight="bold" size="2">{{editor:page?.title||'Nova',home:'Home',search:'Search',ai:'AI Studio',inbox:'Quick Capture',settings:'Settings',guide:'Markdown guide'}[nav]||'Nova'}</Text>
          <IconButton variant="ghost" aria-label="New page" onClick={()=>newPage(null)}>{<Ico name="plus"/>}</IconButton></div>
        <header className="nv-topbar">
          {collapsed && <Tooltip content="Expand sidebar"><IconButton variant="ghost" size="1" aria-label="Expand sidebar" onClick={()=>setCollapsed(false)}>»</IconButton></Tooltip>}
          {nav === 'editor' ? <>
            <Flex align="center" gap="1" className="nv-crumbs" wrap="nowrap">
              {page && Core.breadcrumbs(state,page).map((anc,i)=><React.Fragment key={anc.id}>
                {i>0 && <span className="nv-crumbsep">/</span>}
                <button className="nv-crumb" onClick={()=>openPage(anc.id)}><Ico name={anc.icon||'doc'} size={13}/> {anc.title}</button>
              </React.Fragment>)}
            </Flex>
            <Flex gap="1" align="center">
              <button className={'nv-modebtn' + (viewMode === 'read' ? ' active' : '')}
                title="Toggle read / edit (Ctrl+Shift+R)" aria-pressed={viewMode === 'read'}
                onClick={()=>setViewMode(m => m === 'edit' ? 'read' : 'edit')}>
                <Ico name={viewMode === 'edit' ? 'doc' : 'code'} size={14}/>
                {viewMode === 'edit' ? 'Read' : 'Edit'}
              </button>
              <Text size="1" color={saveState==='error'?'red':'gray'} aria-live="polite">{saveState==='saving'?'Saving…':saveState==='error'?'Not saved':'Saved'}</Text>
              <Tooltip content="Favorite"><IconButton variant="ghost" size="1" aria-label={page?.favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={!!page?.favorite} onClick={()=>page&&favPage(page.id)} style={{color:page?.favorite?'var(--amber-9)':undefined}}>{<Ico name="star"/>}</IconButton></Tooltip>
              <DropdownMenu.Root><DropdownMenu.Trigger><IconButton variant="ghost" size="1" aria-label="Page actions">{<Ico name="more"/>}</IconButton></DropdownMenu.Trigger>
                <DropdownMenu.Content>
                  <DropdownMenu.Item onSelect={doExport}><Ico name="download" size={14}/> Export Markdown</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={doExportPdf}><Ico name="pdf" size={14}/> Export PDF</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={()=>setNav('settings')}>{<Ico name="settings"/>} Settings</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={()=>setHelpOpen(true)}><Ico name="code" size={14}/> Keyboard shortcuts <Kbd size="1">?</Kbd></DropdownMenu.Item>
                  <DropdownMenu.Separator/>
                  <DropdownMenu.Item color="red" onSelect={()=>page&&delPage(page.id)}>{<Ico name="trash"/>} Delete page</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </Flex>
          </> : <>
            <Heading size="3" className="nv-viewtitle">{{home:'Home',search:'Search',ai:'AI Studio',inbox:'Quick Capture',settings:'Settings',guide:'Markdown guide'}[nav]||'Nova'}</Heading>
          </>}
        </header>
        <ScrollArea className="nv-content">
          {nav==='editor' && page && (viewMode === 'read'
            ? <ReaderView key={page.id} page={page} state={state} onEdit={()=>setViewMode('edit')}/>
            : <Editor state={state} page={page} onPatchPage={patchPage} onBlockChange={changeBlock}
                onBlockKey={onBlockKey} onBlockAction={blockAction} onInsertBlock={insertBlock} slashPos={slashPos} onSlashPick={onSlashPick} toast={toast}/>)}
          {nav==='home' && <HomeView state={state} onOpen={openPage} onNew={newPage}/>}
          {nav==='search' && <SearchView state={state} onOpen={openPage} onOpenBlock={openBlock}/>}
          {nav==='ai' && <AiStudioView adapter={aiRef.current} onRun={runAi} onDictate={dictateAi} busy={aiBusy} capabilities={aiRef.current.capabilities}/>}
          {nav==='inbox' && <QuickCaptureView onCapture={capture} recent={[...state.pages].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5)} onOpen={openPage}/>}
          {nav==='settings' && <SettingsView state={state} onTheme={t=>{ commit(s=>{s.settings.theme=t;}); }} onImport={()=>fileRef.current?.click()} onExport={doExport} onReset={doReset}/>}
          {nav==='guide' && <MarkdownGuideView/>}
        </ScrollArea>
      </main>
    </div>
    <input ref={fileRef} type="file" accept=".md,.txt" hidden onChange={onImport}/>
    {aiPreview && <Dialog.Root open onOpenChange={o => { if (!o) setAiPreview(null); }}>
      <Dialog.Content className="nv-dialog nv-aidialog">
        <Dialog.Title>{({continue:'Continue writing',summarise:'Summarise',rewrite:'Rewrite',grammar:'Fix grammar'})[aiPreview.task] || 'AI assist'}{aiPreview.engine ? ' · ' + (aiPreview.engine === 'webllm' ? (aiPreview.model || 'Qwen3') + ' · GPU' : 'offline rules') : ''}</Dialog.Title>
        <Text size="1" color="gray" mb="2" as="p">{aiBusy ? 'Generating locally…' : 'Review the result before applying it to your page.'}</Text>
        {aiBusy && <AiProgress adapter={aiRef.current}/>}
        {!aiBusy && aiPreview.error && <Callout.Root color="amber" mb="2"><Callout.Text>
          <Strong>GPU generation failed</Strong> — used offline rules instead. ({aiPreview.error})
        </Callout.Text></Callout.Root>}
        <TextArea className="nv-aiout" value={aiPreview.text} readOnly rows={8}/>
        <Flex gap="2" mt="3" wrap="wrap">
          {aiPreview.blockId ? (
            <Button disabled={aiBusy} onClick={() => {
              changeBlock(aiPreview.blockId, {
                text: aiPreview.task === 'continue' ? aiPreview.original + ' ' + aiPreview.text : aiPreview.text,
                meta: { inline: null } });
              toast('Applied to block');
              setAiPreview(null);
            }}>{aiPreview.task === 'continue' ? 'Insert into block' : 'Replace block'}</Button>
          ) : (
            <Button disabled={aiBusy} onClick={aiInsertBlock}>Insert as new block</Button>
          )}
          <Button variant="soft" disabled={aiBusy} onClick={() => { if (navigator.clipboard) navigator.clipboard.writeText(aiPreview.text); toast('Copied'); }}>Copy</Button>
          <Button variant="soft" disabled={aiBusy} onClick={() => runAi(aiPreview.task, aiPreview.blockId, aiPreview.original)}>Retry</Button>
          <Button variant="soft" color="gray" onClick={() => setAiPreview(null)}>Close</Button>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>}
    <Dialog.Root open={helpOpen} onOpenChange={setHelpOpen}>
      <Dialog.Content className="nv-dialog nv-helpdialog">
        <Dialog.Title>Keyboard shortcuts</Dialog.Title>
        <table className="nv-helptable"><tbody>
          {[[['Ctrl','K'],'Open search'], [['Ctrl','Shift','R'],'Toggle read / edit'], [['Enter'],'New block below (in a block)'], [['Tab'],'Indent block'], [['Shift','Tab'],'Outdent block'], [['/'],'Open block menu (in a block)'], [['?'],'This list'], [['Esc'],'Close menu / dialog']].map(([keys, label]) => (
            <tr key={label}><td>{keys.map(k => <Kbd key={k} size="1">{k}</Kbd>)}</td><td>{label}</td></tr>
          ))}
        </tbody></table>
        <Flex mt="4" justify="end"><Dialog.Close><Button variant="soft">Close</Button></Dialog.Close></Flex>
      </Dialog.Content>
    </Dialog.Root>
    {toastState && <div className="nv-toast" role="status" aria-live="polite">
      <span>{toastState.msg}</span>
      {toastState.action && <button className="nv-toast-action" onClick={() => { const a = toastState.action; setToastState(null); a.fn(); }}>{toastState.action.label}</button>}
    </div>}
  </Theme>;
}

/* bridge theme change through settings without page patch */
const OrigApp = App;
function AppWithTheme() {
  const [state,setState]=useState(load);
  return <OrigApp/>;
}

/* The model core is Rust compiled to WebAssembly (rust-core/src/lib.rs →
   nova_core.wasm, embedded as base64 in core-wasm.js). Browsers compile wasm
   modules above 4 KB asynchronously, so wait for NovaCoreReady before the
   first render. In Node tests the core loads synchronously and there is no
   NovaCoreReady promise. */
const coreReady = (typeof globalThis !== 'undefined' && globalThis.NovaCoreReady) || Promise.resolve();
coreReady.then(() => {
  createRoot(document.getElementById('root')).render(<App/>);
}).catch(err => {
  const el = document.getElementById('root');
  if (el) el.textContent = 'Nova could not load its Rust/WASM core: ' + ((err && err.message) || err);
});

// Offline PWA: register from /app so the service-worker scope stays inside the app.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/app/sw.js').catch(() => {});
}
