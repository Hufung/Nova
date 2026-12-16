// Nova core model, rebuilt in Rust and compiled to WebAssembly.
//
// Pure, DOM-free state model for the Nova block editor: pages, nested blocks,
// Markdown codec, rich-text runs, search, breadcrumbs and storage sanitising.
// The JS layer (web/core.js) only marshals JSON and keeps JS object identity.
//
// ABI: nova_call(ptr, len) with a JSON envelope {"m": "<method>", "a": [args]}
// returns {"ok": true, "v": ...} or {"ok": false, "e": "..."}.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[link(wasm_import_module = "env")]
extern "C" {
    fn host_now() -> f64;
    fn host_rand() -> f64;
}

static mut RESULT: Vec<u8> = Vec::new();
static mut SEQ: u32 = 0;

fn now_ms() -> f64 {
    unsafe { host_now() }
}

fn base36(mut n: u64) -> String {
    const DIGITS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    if n == 0 {
        return "0".into();
    }
    let mut s = Vec::new();
    while n > 0 {
        s.push(DIGITS[(n % 36) as usize]);
        n /= 36;
    }
    s.reverse();
    String::from_utf8(s).unwrap_or_default()
}

fn uid(prefix: &str) -> String {
    let seq = unsafe {
        SEQ = (SEQ + 1) % 0xffffff;
        SEQ
    };
    let r = (unsafe { host_rand() } * 60466176.0) as u64; // 36^5
    let mut rs = base36(r);
    while rs.len() < 5 {
        rs.insert(0, '0');
    }
    format!(
        "{}_{}_{}{}",
        prefix,
        base36(now_ms() as u64),
        base36(seq as u64),
        rs
    )
}

/* ---------- model ---------- */

fn d_type() -> String {
    "text".into()
}
fn d_untitled() -> String {
    "Untitled".into()
}
fn d_doc() -> String {
    "doc".into()
}
fn d_light() -> String {
    "light".into()
}
fn empty_obj() -> Value {
    Value::Object(Map::new())
}

#[derive(Serialize, Deserialize, Clone)]
struct Block {
    #[serde(default)]
    id: String,
    #[serde(rename = "type", default = "d_type")]
    btype: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    checked: bool,
    #[serde(default)]
    children: Vec<Block>,
    #[serde(default)]
    collapsed: bool,
    #[serde(default = "empty_obj")]
    meta: Value,
}

#[derive(Serialize, Deserialize, Clone)]
struct Page {
    #[serde(default)]
    id: String,
    #[serde(default = "d_untitled")]
    title: String,
    #[serde(default = "d_doc")]
    icon: String,
    #[serde(rename = "parentId", default)]
    parent_id: Option<String>,
    #[serde(default)]
    blocks: Vec<Block>,
    #[serde(rename = "createdAt", default)]
    created_at: f64,
    #[serde(rename = "updatedAt", default)]
    updated_at: f64,
    #[serde(default)]
    favorite: bool,
    #[serde(rename = "_collapsed", default)]
    collapsed: bool,
}

#[derive(Serialize, Deserialize, Clone)]
struct Settings {
    #[serde(default = "d_light")]
    theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { theme: d_light() }
    }
}

#[derive(Serialize, Deserialize, Clone)]
struct State {
    #[serde(default = "d_version")]
    version: u32,
    #[serde(default)]
    pages: Vec<Page>,
    #[serde(rename = "activeId", default)]
    active_id: Option<String>,
    #[serde(default)]
    settings: Settings,
}

fn d_version() -> u32 {
    1
}

fn new_block(kind: &str, text: &str) -> Block {
    Block {
        id: uid("b"),
        btype: if kind.is_empty() {
            "text".into()
        } else {
            kind.into()
        },
        text: text.into(),
        checked: false,
        children: Vec::new(),
        collapsed: false,
        meta: empty_obj(),
    }
}

fn new_page(title: &str, parent: Option<String>) -> Page {
    Page {
        id: uid("p"),
        title: if title.is_empty() {
            "Untitled".into()
        } else {
            title.into()
        },
        icon: "doc".into(),
        parent_id: parent,
        blocks: vec![new_block("text", "")],
        created_at: now_ms(),
        updated_at: now_ms(),
        favorite: false,
        collapsed: false,
    }
}

fn clone_block(b: &Block) -> Block {
    Block {
        id: b.id.clone(),
        btype: if b.btype.is_empty() {
            "text".into()
        } else {
            b.btype.clone()
        },
        text: b.text.clone(),
        checked: b.checked,
        children: b.children.iter().map(clone_block).collect(),
        collapsed: b.collapsed,
        meta: if b.meta.is_object() {
            b.meta.clone()
        } else {
            empty_obj()
        },
    }
}

fn clone_page(p: &Page) -> Page {
    Page {
        id: p.id.clone(),
        title: if p.title.is_empty() {
            "Untitled".into()
        } else {
            p.title.clone()
        },
        icon: if p.icon.is_empty() {
            "doc".into()
        } else {
            p.icon.clone()
        },
        parent_id: p.parent_id.clone().filter(|s| !s.is_empty()),
        blocks: p.blocks.iter().map(clone_block).collect(),
        created_at: if p.created_at != 0.0 {
            p.created_at
        } else {
            now_ms()
        },
        updated_at: if p.updated_at != 0.0 {
            p.updated_at
        } else {
            now_ms()
        },
        favorite: p.favorite,
        collapsed: p.collapsed,
    }
}

fn create_initial() -> State {
    let mut p = new_page("Getting Started", None);
    p.icon = "sparkles".into();
    p.favorite = true;
    p.blocks = vec![
        new_block("heading1", "Welcome to Nova"),
        new_block(
            "text",
            "A local-first workspace. Everything you write stays on this device.",
        ),
        new_block("heading2", "Try the basics"),
        new_block("todo", "Type / to open the block menu"),
        new_block("todo", "Create a nested page"),
        new_block("quote", "Your data is yours."),
        new_block("divider", ""),
        new_block("text", ""),
    ];
    let active = p.id.clone();
    State {
        version: 1,
        pages: vec![p],
        active_id: Some(active),
        settings: Settings::default(),
    }
}

/* ---------- tree helpers ---------- */

/// Path of child indexes from page.blocks to the block with `id`.
fn find_path(blocks: &[Block], id: &str) -> Option<Vec<usize>> {
    for (i, b) in blocks.iter().enumerate() {
        if b.id == id {
            return Some(vec![i]);
        }
        if let Some(mut sub) = find_path(&b.children, id) {
            sub.insert(0, i);
            return Some(sub);
        }
    }
    None
}

fn block_at<'a>(blocks: &'a [Block], path: &[usize]) -> Option<&'a Block> {
    let mut cur = blocks;
    let mut out: Option<&Block> = None;
    for (n, &i) in path.iter().enumerate() {
        let b = cur.get(i)?;
        if n + 1 == path.len() {
            out = Some(b);
        } else {
            cur = &b.children;
        }
    }
    out
}

fn siblings_mut<'a>(blocks: &'a mut Vec<Block>, parent_path: &[usize]) -> &'a mut Vec<Block> {
    let mut cur = blocks;
    for &i in parent_path {
        cur = &mut cur[i].children;
    }
    cur
}

fn block_at_mut<'a>(blocks: &'a mut Vec<Block>, path: &[usize]) -> Option<&'a mut Block> {
    if path.is_empty() {
        return None;
    }
    let mut cur: &mut Vec<Block> = blocks;
    for &i in &path[..path.len() - 1] {
        cur = &mut cur.get_mut(i)?.children;
    }
    cur.get_mut(*path.last().unwrap())
}

fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().map(|x| x != 0.0 && !x.is_nan()).unwrap_or(false),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn val_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn apply_patch(b: &mut Block, key: &str, v: &Value) {
    match key {
        "text" => b.text = val_str(v),
        "checked" => b.checked = truthy(v),
        "collapsed" => b.collapsed = truthy(v),
        "type" => b.btype = val_str(v),
        "meta" => b.meta = v.clone(),
        "children" => {
            b.children = serde_json::from_value::<Vec<Block>>(v.clone()).unwrap_or_default()
        }
        _ => {}
    }
}

/* ---------- page-level operations ---------- */

fn update_block(page: &mut Page, block_id: &str, patch: &Map<String, Value>) -> bool {
    let path = match find_path(&page.blocks, block_id) {
        Some(p) => p,
        None => return false,
    };
    if let Some(b) = block_at_mut(&mut page.blocks, &path) {
        for (k, v) in patch {
            apply_patch(b, k, v);
        }
        page.updated_at = now_ms();
        true
    } else {
        false
    }
}

fn remove_block(page: &mut Page, block_id: &str) -> bool {
    let path = match find_path(&page.blocks, block_id) {
        Some(p) => p,
        None => return false,
    };
    let idx = *path.last().unwrap();
    let sibs = siblings_mut(&mut page.blocks, &path[..path.len() - 1]);
    if idx < sibs.len() {
        sibs.remove(idx);
        page.updated_at = now_ms();
        true
    } else {
        false
    }
}

fn move_block(page: &mut Page, block_id: &str, dir: i32) -> bool {
    let path = match find_path(&page.blocks, block_id) {
        Some(p) => p,
        None => return false,
    };
    let idx = *path.last().unwrap() as i32;
    let j = idx + dir;
    let sibs = siblings_mut(&mut page.blocks, &path[..path.len() - 1]);
    if j < 0 || j as usize >= sibs.len() {
        return false;
    }
    sibs.swap(idx as usize, j as usize);
    page.updated_at = now_ms();
    true
}

fn indent_block(page: &mut Page, block_id: &str, delta: i32) -> bool {
    let path = match find_path(&page.blocks, block_id) {
        Some(p) => p,
        None => return false,
    };
    let idx = *path.last().unwrap();
    if delta > 0 {
        if idx == 0 {
            return false;
        }
        // previous sibling becomes the parent
        let mut prev_path = path[..path.len() - 1].to_vec();
        prev_path.push(idx - 1);
        let b = {
            let sibs = siblings_mut(&mut page.blocks, &path[..path.len() - 1]);
            sibs.remove(idx)
        };
        if let Some(prev) = block_at_mut(&mut page.blocks, &prev_path) {
            prev.children.push(b);
            page.updated_at = now_ms();
            return true;
        }
        return false;
    } else {
        if path.len() < 2 {
            return false;
        }
        let parent_path = path[..path.len() - 1].to_vec();
        let parent_idx = *parent_path.last().unwrap();
        let b = {
            let parent = match block_at_mut(&mut page.blocks, &parent_path) {
                Some(p) => p,
                None => return false,
            };
            if idx >= parent.children.len() {
                return false;
            }
            parent.children.remove(idx)
        };
        let sibs = siblings_mut(&mut page.blocks, &parent_path[..parent_path.len() - 1]);
        let at = (parent_idx + 1).min(sibs.len());
        sibs.insert(at, b);
        page.updated_at = now_ms();
        true
    }
}

/* ---------- global operations ---------- */

fn delete_page(state: &mut State, id: &str) -> (Vec<String>, Option<String>) {
    let mut ids: Vec<String> = vec![id.to_string()];
    let mut changed = true;
    while changed {
        changed = false;
        for p in &state.pages {
            if let Some(pid) = &p.parent_id {
                if ids.contains(pid) && !ids.contains(&p.id) {
                    ids.push(p.id.clone());
                    changed = true;
                }
            }
        }
    }
    state.pages.retain(|p| !ids.contains(&p.id));
    let mut active = state.active_id.clone();
    if let Some(a) = &state.active_id {
        if ids.contains(a) {
            active = state.pages.first().map(|p| p.id.clone());
        }
    }
    (ids, active)
}

fn ensure_page(state: &mut State) {
    if state.pages.is_empty() {
        let p = new_page("Untitled", None);
        let id = p.id.clone();
        state.pages.push(p);
        state.active_id = Some(id);
        return;
    }
    let ok = match &state.active_id {
        Some(a) => state.pages.iter().any(|p| &p.id == a),
        None => false,
    };
    if !ok {
        state.active_id = Some(state.pages[0].id.clone());
    }
}

fn search(state: &State, query: &str) -> Value {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return json!([]);
    }
    let mut out = Vec::new();
    for p in &state.pages {
        let title_hit = p.title.to_lowercase().contains(&q);
        let mut hits: Vec<String> = Vec::new();
        fn walk(blocks: &[Block], q: &str, hits: &mut Vec<String>) {
            for b in blocks {
                if !b.text.is_empty() && b.text.to_lowercase().contains(q) {
                    hits.push(b.id.clone());
                }
                walk(&b.children, q, hits);
            }
        }
        walk(&p.blocks, &q, &mut hits);
        if title_hit || !hits.is_empty() {
            out.push(json!({"pageId": p.id, "titleHit": title_hit, "blockIds": hits}));
        }
    }
    Value::Array(out)
}

fn breadcrumbs(state: &State, page_id: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    let mut cur: Option<String> = Some(page_id.to_string());
    while let Some(id) = cur {
        if seen.contains(&id) {
            break;
        }
        seen.push(id.clone());
        let page = state.pages.iter().find(|p| p.id == id);
        match page {
            Some(p) => {
                out.insert(0, p.id.clone());
                cur = p.parent_id.clone().filter(|s| !s.is_empty());
            }
            None => break,
        }
    }
    out
}

/* ---------- sanitize ---------- */

fn str_field(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.to_string())
}

fn num_field(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(|x| x.as_f64())
}

fn sanitize_blocks(list: &[Value]) -> Vec<Block> {
    let mut out = Vec::new();
    for b in list {
        if !b.is_object() {
            continue;
        }
        let id = match b.get("id").and_then(|x| x.as_str()) {
            Some(s) if !s.is_empty() => s.to_string(),
            _ => continue,
        };
        let mut blk = Block {
            id,
            btype: str_field(b, "type").filter(|s| !s.is_empty()).unwrap_or_else(d_type),
            text: str_field(b, "text").unwrap_or_default(),
            checked: b.get("checked").map(truthy).unwrap_or(false),
            children: match b.get("children") {
                Some(Value::Array(a)) => sanitize_blocks(a),
                _ => Vec::new(),
            },
            collapsed: b.get("collapsed").map(truthy).unwrap_or(false),
            meta: match b.get("meta") {
                Some(m) if m.is_object() => m.clone(),
                _ => empty_obj(),
            },
        };
        if blk.btype.is_empty() {
            blk.btype = d_type();
        }
        out.push(blk);
    }
    out
}

fn sanitize_state(raw: &Value) -> Option<State> {
    if !raw.is_object() {
        return None;
    }
    let pages_v = raw.get("pages")?.as_array()?;
    let mut pages: Vec<Page> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for p in pages_v {
        if !p.is_object() {
            continue;
        }
        let id = match p.get("id").and_then(|x| x.as_str()) {
            Some(s) if !s.is_empty() => s.to_string(),
            _ => continue,
        };
        if seen.contains(&id) {
            continue;
        }
        seen.push(id.clone());
        let mut blocks = match p.get("blocks") {
            Some(Value::Array(a)) => sanitize_blocks(a),
            _ => Vec::new(),
        };
        if blocks.is_empty() {
            blocks = vec![new_block("text", "")];
        }
        pages.push(Page {
            id,
            title: str_field(p, "title").unwrap_or_else(d_untitled),
            icon: str_field(p, "icon").filter(|s| !s.is_empty()).unwrap_or_else(d_doc),
            parent_id: str_field(p, "parentId").filter(|s| !s.is_empty()),
            blocks,
            created_at: num_field(p, "createdAt").unwrap_or(0.0),
            updated_at: num_field(p, "updatedAt").unwrap_or(0.0),
            favorite: p.get("favorite").map(truthy).unwrap_or(false),
            collapsed: p.get("_collapsed").map(truthy).unwrap_or(false),
        });
    }
    if pages.is_empty() {
        return None;
    }
    let active = match raw.get("activeId").and_then(|x| x.as_str()) {
        Some(a) if seen.contains(&a.to_string()) => Some(a.to_string()),
        _ => Some(pages[0].id.clone()),
    };
    let theme = raw
        .get("settings")
        .and_then(|s| s.get("theme"))
        .and_then(|t| t.as_str())
        .map(|t| {
            if t == "dark" {
                "dark".to_string()
            } else {
                "light".to_string()
            }
        })
        .unwrap_or_else(d_light);
    Some(State {
        version: raw.get("version").and_then(|x| x.as_u64()).unwrap_or(1) as u32,
        pages,
        active_id: active,
        settings: Settings { theme },
    })
}

/* ---------- markdown codec ---------- */

fn meta_str(b: &Block, key: &str) -> String {
    b.meta
        .get(key)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn md_walk(blocks: &[Block], depth: usize, lines: &mut Vec<String>) {
    let pad = "  ".repeat(depth);
    for b in blocks {
        let t = b.text.as_str();
        match b.btype.as_str() {
            "heading1" => lines.push(format!("{}### {}", pad, t)),
            "heading2" => lines.push(format!("{}#### {}", pad, t)),
            "heading3" => lines.push(format!("{}##### {}", pad, t)),
            "todo" => lines.push(format!(
                "{}- [{}] {}",
                pad,
                if b.checked { "x" } else { " " },
                t
            )),
            "bullet" => lines.push(format!("{}- {}", pad, t)),
            "numbered" => lines.push(format!("{}1. {}", pad, t)),
            "quote" => lines.push(format!("{}> {}", pad, t)),
            "code" => lines.push(format!("{}```\n{}\n```", pad, t)),
            "divider" => lines.push(format!("{}---", pad)),
            "callout" => lines.push(format!("{}> [!] {}", pad, t)),
            "image" => lines.push(format!("{}![]({})", pad, t)),
            "url" => {
                let title = meta_str(b, "title");
                let title = if title.is_empty() { t } else { title.as_str() };
                lines.push(format!("{}[@ {}]({})", pad, title, t));
            }
            "link" => {
                let url = meta_str(b, "url");
                lines.push(format!("{}[{}]({})", pad, t, url));
            }
            "table" => {
                let rows = table_rows(b);
                for (ri, row) in rows.iter().enumerate() {
                    let cells: Vec<String> = row.iter().map(|c| val_str(c)).collect();
                    lines.push(format!("{}| {} |", pad, cells.join(" | ")));
                    if ri == 0 {
                        let sep = vec!["---"; cells.len()].join(" | ");
                        lines.push(format!("{}| {} |", pad, sep));
                    }
                }
            }
            _ => lines.push(format!("{}{}", pad, t)),
        }
        md_walk(&b.children, depth + 1, lines);
    }
}

fn table_rows(b: &Block) -> Vec<Vec<Value>> {
    if let Some(rows) = b.meta.get("rows").and_then(|v| v.as_array()) {
        return rows
            .iter()
            .map(|r| match r {
                Value::Array(cells) => cells.clone(),
                _ => Vec::new(),
            })
            .collect();
    }
    vec![
        vec![json!(""), json!("")],
        vec![json!(""), json!("")],
    ]
}

fn to_markdown(state: &State) -> String {
    let mut lines: Vec<String> = Vec::new();
    for p in &state.pages {
        lines.push(format!("# {}", p.title));
        lines.push(String::new());
        md_walk(&p.blocks, 0, &mut lines);
        lines.push(String::new());
        lines.push("===".into());
        lines.push(String::new());
    }
    lines.join("\n")
}

fn is_digits(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_digit())
}

fn is_sep_cell(c: &str) -> bool {
    if c.is_empty() {
        return false;
    }
    let mut s = c;
    if let Some(r) = s.strip_prefix(':') {
        s = r;
    }
    if let Some(r) = s.strip_suffix(':') {
        s = r;
    }
    !s.is_empty() && s.chars().all(|ch| ch == '-')
}

fn is_ws_colon_dash(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c == ' ' || c == '\t' || c == ':' || c == '-')
}

fn md_add_to(
    pages: &mut Vec<Page>,
    cur: Option<usize>,
    stack: &[Vec<usize>],
    b: Block,
    depth: usize,
) -> Vec<usize> {
    let ci = match cur {
        Some(c) => c,
        None => return Vec::new(),
    };
    if depth == 0 || stack.is_empty() {
        pages[ci].blocks.push(b);
        return vec![pages[ci].blocks.len() - 1];
    }
    let pd = std::cmp::min(depth - 1, stack.len() - 1);
    let parent_path = stack[pd].clone();
    if let Some(parent) = block_at_mut(&mut pages[ci].blocks, &parent_path) {
        parent.children.push(b);
        let mut path = parent_path;
        path.push(parent.children.len() - 1);
        return path;
    }
    pages[ci].blocks.push(b);
    vec![pages[ci].blocks.len() - 1]
}

fn md_flush_table(
    pages: &mut Vec<Page>,
    cur: Option<usize>,
    stack: &[Vec<usize>],
    table: &mut Option<(Block, usize)>,
) {
    if let Some((blk, depth)) = table.take() {
        let has_rows = blk
            .meta
            .get("rows")
            .and_then(|r| r.as_array())
            .map(|a| !a.is_empty())
            .unwrap_or(false);
        if has_rows {
            md_add_to(pages, cur, stack, blk, depth);
        }
    }
}

fn md_table_row_into(blk: &mut Block, line: &str) {
    let s = line.trim();
    let s = s.strip_prefix('|').unwrap_or(s);
    let s = s.strip_suffix('|').unwrap_or(s);
    let cells: Vec<String> = s.split('|').map(|c| c.trim().to_string()).collect();
    if cells.len() == 1 && is_ws_colon_dash(&cells[0]) {
        return;
    }
    if cells.iter().all(|c| is_sep_cell(c)) && !cells.is_empty() {
        return;
    }
    if !blk.meta.is_object() {
        blk.meta = empty_obj();
    }
    let obj = blk.meta.as_object_mut().unwrap();
    let rows = obj
        .entry("rows".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if let Value::Array(arr) = rows {
        arr.push(Value::Array(
            cells.into_iter().map(Value::String).collect(),
        ));
    }
}

fn from_markdown(md: &str) -> State {
    let mut pages: Vec<Page> = Vec::new();
    let mut cur: Option<usize> = None;
    let mut code_buf: Option<Vec<String>> = None;
    let mut table_buf: Option<(Block, usize)> = None;
    let mut stack: Vec<Vec<usize>> = Vec::new();

    for raw_line in md.split('\n') {
        let leading = raw_line.len() - raw_line.trim_start_matches(' ').len();
        let depth = leading / 2;
        let line = raw_line.trim_start_matches(' ');

        if let Some(buf) = code_buf.as_mut() {
            if line.trim().starts_with("```") {
                let cb = new_block("code", &buf.join("\n"));
                md_add_to(&mut pages, cur, &stack, cb, depth);
                code_buf = None;
            } else {
                buf.push(raw_line.strip_prefix("  ").unwrap_or(raw_line).to_string());
            }
            continue;
        }

        if line.starts_with("# ") {
            md_flush_table(&mut pages, cur, &stack, &mut table_buf);
            let p = new_page(line[2..].trim(), None);
            cur = Some(pages.len());
            pages.push(p);
            stack.clear();
            continue;
        }
        if cur.is_none() {
            continue;
        }
        if line.trim().starts_with('|') {
            if table_buf.is_none() {
                table_buf = Some((new_block("table", ""), depth));
            }
            if let Some((blk, _)) = table_buf.as_mut() {
                md_table_row_into(blk, line);
            }
            continue;
        }
        md_flush_table(&mut pages, cur, &stack, &mut table_buf);
        if line.trim().starts_with("```") {
            code_buf = Some(Vec::new());
            continue;
        }
        if line.trim().starts_with("===") {
            continue;
        }

        let mut b: Option<Block> = None;
        if let Some(rest) = line.strip_prefix("##### ") {
            b = Some(new_block("heading3", rest));
        } else if let Some(rest) = line.strip_prefix("#### ") {
            b = Some(new_block("heading2", rest));
        } else if let Some(rest) = line.strip_prefix("### ") {
            b = Some(new_block("heading1", rest));
        } else if line.starts_with("- [") && line.len() >= 6 {
            let c3 = line.as_bytes()[3] as char;
            let tail_ok = line[4..].starts_with("] ");
            if (c3 == ' ' || c3 == 'x' || c3 == 'X') && tail_ok {
                let mut tb = new_block("todo", &line[6..]);
                tb.checked = c3 == 'x' || c3 == 'X';
                b = Some(tb);
            }
        }
        if b.is_none() {
            if let Some(rest) = line.strip_prefix("- ") {
                b = Some(new_block("bullet", rest));
            }
        }
        if b.is_none() {
            let digits: String = line.chars().take_while(|c| c.is_ascii_digit()).collect();
            if is_digits(&digits) && line[digits.len()..].starts_with(". ") {
                b = Some(new_block("numbered", &line[digits.len() + 2..]));
            }
        }
        if b.is_none() {
            if let Some(rest) = line.strip_prefix("> [!] ") {
                b = Some(new_block("callout", rest));
            } else if let Some(rest) = line.strip_prefix("> ") {
                b = Some(new_block("quote", rest));
            }
        }
        if b.is_none() && line.starts_with("![](") && line.ends_with(')') && line.len() >= 5 {
            b = Some(new_block("image", &line[4..line.len() - 1]));
        }
        if b.is_none() && line.starts_with("[@ ") {
            if let Some(rest) = line.strip_prefix("[@ ") {
                if let Some(pos) = rest.find("](") {
                    let title = &rest[..pos];
                    let tail = &rest[pos + 2..];
                    if tail.ends_with(')') {
                        let url = &tail[..tail.len() - 1];
                        let mut ub = new_block("url", url);
                        ub.meta = json!({"title": title});
                        b = Some(ub);
                    }
                }
            }
        }
        if b.is_none() && line.starts_with('[') {
            if let Some(pos) = line.find("](") {
                let label = &line[1..pos];
                let tail = &line[pos + 2..];
                if !label.contains(']') && tail.ends_with(')') {
                    let url = &tail[..tail.len() - 1];
                    let mut lb = new_block("link", label);
                    lb.meta = json!({"url": url});
                    b = Some(lb);
                }
            }
        }
        if b.is_none() {
            let t = line.trim();
            if t == "---" {
                b = Some(new_block("divider", ""));
            }
        }
        if b.is_none() && !line.trim().is_empty() {
            b = Some(new_block("text", line));
        }
        if let Some(blk) = b {
            let path = md_add_to(&mut pages, cur, &stack, blk, depth);
            if !path.is_empty() {
                stack.truncate(depth);
                stack.push(path);
            }
        }
    }
    md_flush_table(&mut pages, cur, &stack, &mut table_buf);
    if let Some(buf) = code_buf {
        if cur.is_some() {
            let cb = new_block("code", &buf.join("\n"));
            md_add_to(&mut pages, cur, &stack, cb, 0);
        }
    }
    if pages.is_empty() {
        pages.push(new_page("Untitled", None));
    }
    let active = pages[0].id.clone();
    State {
        version: 1,
        pages,
        active_id: Some(active),
        settings: Settings::default(),
    }
}

/* ---------- markdown shortcuts ---------- */

const SHORTCUTS: [(&str, &str); 11] = [
    ("# ", "heading1"),
    ("## ", "heading2"),
    ("### ", "heading3"),
    ("- ", "bullet"),
    ("* ", "bullet"),
    ("[] ", "todo"),
    ("[ ] ", "todo"),
    ("1. ", "numbered"),
    ("> ", "quote"),
    ("```", "code"),
    ("---", "divider"),
];

fn markdown_shortcut(text: &str) -> Option<(String, String)> {
    for (pre, ty) in SHORTCUTS.iter() {
        if text.starts_with(pre) {
            return Some((ty.to_string(), text[pre.len()..].to_string()));
        }
    }
    None
}

/* ---------- tables ---------- */

fn new_table(rows: usize, cols: usize) -> Block {
    let rows = if rows == 0 { 2 } else { rows };
    let cols = if cols == 0 { 2 } else { cols };
    let grid: Vec<Value> = (0..rows)
        .map(|_| Value::Array(vec![Value::String(String::new()); cols]))
        .collect();
    let mut b = new_block("table", "");
    b.meta = json!({ "rows": grid });
    b
}

fn set_cell(b: &mut Block, r: usize, c: usize, value: Value) {
    if !b.meta.is_object() {
        b.meta = json!({"rows": [["",""],["",""]]});
    }
    let obj = b.meta.as_object_mut().unwrap();
    let rows_v = obj
        .entry("rows".to_string())
        .or_insert_with(|| json!([["",""],["",""]]));
    if !rows_v.is_array() {
        *rows_v = json!([["",""],["",""]]);
    }
    let rows = rows_v.as_array_mut().unwrap();
    while rows.len() <= r {
        let w = rows
            .first()
            .and_then(|x| x.as_array())
            .map(|a| a.len())
            .unwrap_or(0);
        rows.push(Value::Array(vec![Value::String(String::new()); w]));
    }
    if !rows[r].is_array() {
        rows[r] = Value::Array(Vec::new());
    }
    let row = rows[r].as_array_mut().unwrap();
    while row.len() <= c {
        row.push(Value::String(String::new()));
    }
    row[c] = value;
}

fn add_table_row(b: &mut Block) {
    let meta = match b.meta.as_object_mut() {
        Some(m) => m,
        None => return,
    };
    if let Some(rows) = meta.get_mut("rows").and_then(|v| v.as_array_mut()) {
        let w = rows
            .first()
            .and_then(|x| x.as_array())
            .map(|a| a.len())
            .unwrap_or(0);
        rows.push(Value::Array(vec![Value::String(String::new()); w]));
    }
}

fn add_table_column(b: &mut Block) {
    let meta = match b.meta.as_object_mut() {
        Some(m) => m,
        None => return,
    };
    if let Some(rows) = meta.get_mut("rows").and_then(|v| v.as_array_mut()) {
        for row in rows.iter_mut() {
            if let Some(cells) = row.as_array_mut() {
                cells.push(Value::String(String::new()));
            }
        }
    }
}

/* ---------- inline rich text (UTF-16 offsets, JS string semantics) ---------- */

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

fn utf16_slice(s: &str, start: usize, end: usize) -> String {
    let u: Vec<u16> = s.encode_utf16().collect();
    let a = start.min(u.len());
    let b = end.min(u.len());
    if a >= b {
        return String::new();
    }
    String::from_utf16_lossy(&u[a..b])
}

fn run_t(r: &Value) -> String {
    r.get("t").map(val_str).unwrap_or_default()
}

fn plain_text(runs: &Value) -> String {
    match runs {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Array(arr) => arr
            .iter()
            .map(|r| {
                if r.is_object() {
                    run_t(r)
                } else {
                    val_str(r)
                }
            })
            .collect::<Vec<_>>()
            .join(""),
        other => val_str(other),
    }
}

fn run_from_block(b: &Value) -> Value {
    let txt = b.get("text").map(val_str).unwrap_or_default();
    if let Some(inline) = b
        .get("meta")
        .and_then(|m| m.get("inline"))
        .and_then(|i| i.as_array())
    {
        if !inline.is_empty() {
            return Value::Array(inline.clone());
        }
    }
    json!([{"t": txt}])
}

fn js_str_or_empty(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::Bool(b)) => {
            if *b {
                "true".into()
            } else {
                String::new()
            }
        }
        Some(Value::Number(n)) => {
            if n.as_f64() == Some(0.0) {
                String::new()
            } else {
                n.to_string()
            }
        }
        Some(Value::String(s)) => s.clone(),
        Some(other) => other.to_string(),
    }
}

fn merge_runs(runs: &[Value]) -> Vec<Value> {
    let mut out: Vec<Map<String, Value>> = Vec::new();
    for r in runs {
        let rm: Map<String, Value> = match r.as_object() {
            Some(m) => m.clone(),
            None => continue,
        };
        let mut merged = false;
        if let Some(prev) = out.last_mut() {
            let same = ["b", "i", "u", "s"].iter().all(|k| {
                truthy(prev.get(*k).unwrap_or(&Value::Null))
                    == truthy(rm.get(*k).unwrap_or(&Value::Null))
            }) && ["h", "color", "highlight", "url"].iter().all(|k| {
                js_str_or_empty(prev.get(*k)) == js_str_or_empty(rm.get(*k))
            });
            if same {
                let pt = prev.get("t").map(val_str).unwrap_or_default();
                let rt = rm.get("t").map(val_str).unwrap_or_default();
                prev.insert("t".into(), Value::String(format!("{}{}", pt, rt)));
                merged = true;
            }
        }
        if !merged {
            out.push(rm);
        }
    }
    out.into_iter()
        .filter(|m| {
            let t = m.get("t").map(val_str).unwrap_or_default();
            !t.is_empty()
        })
        .map(Value::Object)
        .collect()
}

fn set_run_format(
    runs: &Value,
    start: usize,
    end: usize,
    key: &str,
    value_set: bool,
    value: &Value,
) -> Value {
    let src: Vec<Value> = match runs.as_array() {
        Some(a) if !a.is_empty() => a.clone(),
        _ => vec![json!({"t": ""})],
    };
    let mut pieces: Vec<Value> = Vec::new();
    let mut pos: usize = 0;
    for r in &src {
        let t = run_t(r);
        let len = utf16_len(&t);
        let a = pos;
        let b = pos + len;
        let mut cuts: Vec<usize> = vec![a, b];
        if start > a && start < b {
            cuts.push(start);
        }
        if end > a && end < b {
            cuts.push(end);
        }
        cuts.sort_unstable();
        cuts.dedup();
        for w in cuts.windows(2) {
            let s = w[0];
            let e = w[1];
            let mut seg: Map<String, Value> = r.as_object().cloned().unwrap_or_default();
            seg.insert("t".into(), Value::String(utf16_slice(&t, s - a, e - a)));
            if s >= start && e <= end && (e > start || s < end) {
                if key == "color" || key == "highlight" {
                    seg.insert(key.to_string(), value.clone());
                } else {
                    let cur = seg.get(key).cloned().unwrap_or(Value::Null);
                    let next_val = if value_set {
                        value.clone()
                    } else {
                        Value::Bool(!truthy(&cur))
                    };
                    if truthy(&next_val) {
                        seg.insert(key.to_string(), next_val);
                    } else {
                        seg.remove(key);
                    }
                }
            }
            pieces.push(Value::Object(seg));
        }
        pos = b;
    }
    Value::Array(merge_runs(&pieces))
}

/* ---------- dispatcher ---------- */

/// Parse without serde_json's 128-level recursion limit: Nova blocks nest
/// arbitrarily deep (the pressure suite builds a 300-level chain).
fn parse_val(input: &[u8]) -> Result<Value, String> {
    let mut de = serde_json::Deserializer::from_slice(input);
    de.disable_recursion_limit();
    let v = Value::deserialize(&mut de).map_err(|e| e.to_string())?;
    de.end().map_err(|e| e.to_string())?;
    Ok(v)
}

fn parse_typed<T: DeserializeOwned>(s: &str) -> Result<T, String> {
    let mut de = serde_json::Deserializer::from_str(s);
    de.disable_recursion_limit();
    let v = T::deserialize(&mut de).map_err(|e| e.to_string())?;
    de.end().map_err(|e| e.to_string())?;
    Ok(v)
}

fn to_state(v: Value) -> Result<State, String> {
    serde_json::from_value::<State>(v).map_err(|e| e.to_string())
}

fn to_page(v: Value) -> Result<Page, String> {
    serde_json::from_value::<Page>(v).map_err(|e| e.to_string())
}

fn to_block(v: Value) -> Result<Block, String> {
    serde_json::from_value::<Block>(v).map_err(|e| e.to_string())
}

fn arg<'a>(args: &'a [Value], i: usize) -> &'a Value {
    args.get(i).unwrap_or(&Value::Null)
}

/// Take ownership of args[i] without cloning the Value tree.
fn take(args: &mut Vec<Value>, i: usize) -> Value {
    if i < args.len() {
        std::mem::take(&mut args[i])
    } else {
        Value::Null
    }
}

fn arg_str(args: &[Value], i: usize) -> String {
    match args.get(i) {
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    }
}

fn opt_str(args: &[Value], i: usize) -> Option<String> {
    match args.get(i) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        _ => None,
    }
}

fn dispatch(method: &str, mut args: Vec<Value>) -> Result<Value, String> {
    match method {
        "initial" => serde_json::to_value(create_initial()).map_err(|e| e.to_string()),
        "new_block" => {
            let b = new_block(&arg_str(&args, 0), &arg_str(&args, 1));
            serde_json::to_value(b).map_err(|e| e.to_string())
        }
        "new_page" => {
            let p = new_page(&arg_str(&args, 0), opt_str(&args, 1));
            serde_json::to_value(p).map_err(|e| e.to_string())
        }
        "clone_block" => {
            let b = to_block(take(&mut args, 0))?;
            serde_json::to_value(clone_block(&b)).map_err(|e| e.to_string())
        }
        "clone_page" => {
            let p = to_page(take(&mut args, 0))?;
            serde_json::to_value(clone_page(&p)).map_err(|e| e.to_string())
        }
        // Hot path: the page arrives pre-serialized so the envelope parse does
        // not build a Value tree for it; the cloned page leaves as JSON text.
        "clone_page_s" => {
            let s = arg_str(&args, 0);
            let p: Page = parse_typed(&s)?;
            let out = serde_json::to_string(&clone_page(&p)).map_err(|e| e.to_string())?;
            Ok(Value::String(out))
        }
        "sanitize" => match sanitize_state(arg(&args, 0)) {
            Some(s) => serde_json::to_value(s).map_err(|e| e.to_string()),
            None => Ok(Value::Null),
        },
        "to_markdown" => {
            let s = to_state(take(&mut args, 0))?;
            Ok(Value::String(to_markdown(&s)))
        }
        "from_markdown" => {
            let s = from_markdown(&arg_str(&args, 0));
            serde_json::to_value(s).map_err(|e| e.to_string())
        }
        "search" => {
            let s = to_state(take(&mut args, 0))?;
            Ok(search(&s, &arg_str(&args, 1)))
        }
        "breadcrumbs" => {
            let s = to_state(take(&mut args, 0))?;
            let page_id = match arg(&args, 1) {
                Value::String(id) => id.clone(),
                Value::Object(o) => o
                    .get("id")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string(),
                _ => String::new(),
            };
            Ok(json!(breadcrumbs(&s, &page_id)))
        }
        "find_block" => {
            let p = to_page(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            match find_path(&p.blocks, &id) {
                Some(path) => {
                    let idx = *path.last().unwrap();
                    let parent_id = if path.len() > 1 {
                        block_at(&p.blocks, &path[..path.len() - 1]).map(|b| b.id.clone())
                    } else {
                        None
                    };
                    Ok(json!({
                        "found": true,
                        "path": path,
                        "index": idx,
                        "parentId": parent_id
                    }))
                }
                None => Ok(json!({"found": false})),
            }
        }
        "add_block" => {
            let mut p = to_page(take(&mut args, 0))?;
            let mut b = new_block(&arg_str(&args, 1), &arg_str(&args, 2));
            let after = opt_str(&args, 3);
            let id;
            if let Some(aid) = after.as_deref() {
                if let Some(path) = find_path(&p.blocks, aid) {
                    id = b.id.clone();
                    let idx = *path.last().unwrap();
                    let sibs = siblings_mut(&mut p.blocks, &path[..path.len() - 1]);
                    sibs.insert(idx + 1, b);
                    p.updated_at = now_ms();
                } else {
                    p.blocks.push(b);
                    id = p.blocks.last().unwrap().id.clone();
                    p.updated_at = now_ms();
                }
            } else {
                p.blocks.push(b);
                id = p.blocks.last().unwrap().id.clone();
                p.updated_at = now_ms();
            }
            let pv = serde_json::to_value(p).map_err(|e| e.to_string())?;
            Ok(json!({"page": pv, "blockId": id}))
        }
        "update_block" => {
            let mut p = to_page(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            let patch = arg(&args, 2).as_object().cloned().unwrap_or_default();
            let changed = update_block(&mut p, &id, &patch);
            let pv = serde_json::to_value(p).map_err(|e| e.to_string())?;
            Ok(json!({"changed": changed, "page": pv}))
        }
        "remove_block" => {
            let mut p = to_page(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            let changed = remove_block(&mut p, &id);
            let pv = serde_json::to_value(p).map_err(|e| e.to_string())?;
            Ok(json!({"changed": changed, "page": pv}))
        }
        "move_block" => {
            let mut p = to_page(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            let dir = arg(&args, 2).as_i64().unwrap_or(0) as i32;
            let changed = move_block(&mut p, &id, dir);
            let pv = serde_json::to_value(p).map_err(|e| e.to_string())?;
            Ok(json!({"changed": changed, "page": pv}))
        }
        "indent_block" => {
            let mut p = to_page(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            let delta = arg(&args, 2).as_i64().unwrap_or(0) as i32;
            let changed = indent_block(&mut p, &id, delta);
            let pv = serde_json::to_value(p).map_err(|e| e.to_string())?;
            Ok(json!({"changed": changed, "page": pv}))
        }
        "delete_page" => {
            let mut s = to_state(take(&mut args, 0))?;
            let id = arg_str(&args, 1);
            let (ids, active) = delete_page(&mut s, &id);
            Ok(json!({"ids": ids, "activeId": active}))
        }
        "ensure_page" => {
            let mut s = to_state(take(&mut args, 0))?;
            ensure_page(&mut s);
            serde_json::to_value(s).map_err(|e| e.to_string())
        }
        "markdown_shortcut" => {
            let t = arg_str(&args, 0);
            match markdown_shortcut(&t) {
                Some((ty, text)) => Ok(json!({"type": ty, "text": text})),
                None => Ok(Value::Null),
            }
        }
        "new_table" => {
            let rows = arg(&args, 0).as_u64().unwrap_or(0) as usize;
            let cols = arg(&args, 1).as_u64().unwrap_or(0) as usize;
            serde_json::to_value(new_table(rows, cols)).map_err(|e| e.to_string())
        }
        "set_cell" => {
            let mut b = to_block(take(&mut args, 0))?;
            let r = arg(&args, 1).as_u64().unwrap_or(0) as usize;
            let c = arg(&args, 2).as_u64().unwrap_or(0) as usize;
            let v = take(&mut args, 3);
            set_cell(&mut b, r, c, v);
            serde_json::to_value(b).map_err(|e| e.to_string())
        }
        "add_table_row" => {
            let mut b = to_block(take(&mut args, 0))?;
            add_table_row(&mut b);
            serde_json::to_value(b).map_err(|e| e.to_string())
        }
        "add_table_column" => {
            let mut b = to_block(take(&mut args, 0))?;
            add_table_column(&mut b);
            serde_json::to_value(b).map_err(|e| e.to_string())
        }
        "plain_text" => Ok(Value::String(plain_text(arg(&args, 0)))),
        "run_from_block" => Ok(run_from_block(arg(&args, 0))),
        "set_run_format" => {
            let runs = arg(&args, 0);
            let start = arg(&args, 1).as_u64().unwrap_or(0) as usize;
            let end = arg(&args, 2).as_u64().unwrap_or(0) as usize;
            let key = arg_str(&args, 3);
            let vset = arg(&args, 4).get("set").map(truthy).unwrap_or(false);
            let value = arg(&args, 4).get("v").cloned().unwrap_or(Value::Null);
            Ok(set_run_format(runs, start, end, &key, vset, &value))
        }
        "merge_runs" => {
            let arr = match take(&mut args, 0) {
                Value::Array(a) => a,
                _ => Vec::new(),
            };
            let out = merge_runs(&arr);
            Ok(Value::Array(out))
        }
        other => Err(format!("unknown method {}", other)),
    }
}

/* ---------- wasm ABI ---------- */

#[no_mangle]
pub extern "C" fn nova_alloc(len: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

#[no_mangle]
pub extern "C" fn nova_free(ptr: *mut u8, len: usize) {
    unsafe {
        let _ = Vec::from_raw_parts(ptr, 0, len.max(1));
    }
}

#[no_mangle]
pub extern "C" fn nova_call(ptr: *const u8, len: usize) -> *const u8 {
    let input = unsafe { std::slice::from_raw_parts(ptr, len) };
    let out = handle(input);
    unsafe {
        RESULT.clear();
        RESULT.extend_from_slice(&out);
        RESULT.as_ptr()
    }
}

#[no_mangle]
pub extern "C" fn nova_result_len() -> usize {
    unsafe { RESULT.len() }
}

fn handle(input: &[u8]) -> Vec<u8> {
    let env = match parse_val(input) {
        Ok(v) => v,
        Err(e) => {
            return json!({"ok": false, "e": format!("bad envelope: {}", e)})
                .to_string()
                .into_bytes()
        }
    };
    let method = env.get("m").and_then(|v| v.as_str()).unwrap_or("");
    let args: Vec<Value> = env
        .get("a")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    match dispatch(method, args) {
        Ok(v) => json!({"ok": true, "v": v}).to_string().into_bytes(),
        Err(e) => json!({"ok": false, "e": e}).to_string().into_bytes(),
    }
}
