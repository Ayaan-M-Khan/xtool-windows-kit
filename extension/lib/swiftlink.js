'use strict';
// Links preview elements to SwiftUI code and back.
//
// This is not a Swift parser. It understands strings (with \( ) interpolation), comments and
// brackets, which is enough to find view calls such as Text("Hi"), VStack { … } and Button { … } label: { … },
// their modifier chains (.font(.title).bold()), and the string literals inside them.

const VIEW_TYPES = new Set([
  'Text', 'Button', 'Label', 'Toggle', 'TextField', 'SecureField', 'TextEditor', 'Picker', 'Stepper', 'Slider',
  'DatePicker', 'ColorPicker', 'Link', 'NavigationLink', 'Menu', 'Section', 'GroupBox', 'DisclosureGroup',
  'ProgressView', 'Gauge', 'ShareLink', 'LabeledContent', 'ContentUnavailableView', 'Tab'
]);
// Calls whose closure is their content, so a text element links to the header only: Section("Title") { … }.
const HEADER_CALLS = new Set(['Section', 'GroupBox', 'DisclosureGroup', 'Menu', 'Picker', 'LabeledContent']);
// Calls with a closure that still read as one control: Button { … } label: { … }.
const LEAF_CALLS = new Set(['Button', 'Label', 'Toggle', 'NavigationLink', 'Link', 'ShareLink', 'Stepper', 'Text']);
const STACKS = new Set(['VStack', 'HStack', 'ZStack', 'LazyVStack', 'LazyHStack', 'List', 'ScrollView', 'Form', 'Grid', 'GridRow']);
const TEXT_MODIFIERS = new Set([
  'navigationTitle', 'navigationSubtitle', 'badge', 'help', 'accessibilityLabel', 'alert', 'confirmationDialog',
  'searchable', 'tabItem', 'toolbar', 'contextMenu', 'swipeActions', 'sheet'
]);
const DECL_WORDS = new Set(['struct', 'class', 'enum', 'extension', 'protocol', 'func', 'var', 'let', 'some', 'any', 'typealias', 'case', 'actor', 'import']);

const isIdStart = (c) => /[A-Za-z_]/.test(c);
const isId = (c) => /[A-Za-z0-9_]/.test(c);

/**
 * Scans Swift source once: bracket pairs, string literals and which characters are code.
 * @param {string} text
 */
function scan(text) {
  const n = text.length;
  const code = new Uint8Array(n);           // 1 where the character is code, not a string or comment
  const close = new Map();                  // open bracket index -> close index
  const parent = new Map();                 // open bracket index -> enclosing open bracket index (or -1)
  const literals = [];                      // { start, end, parts: [string | null], encl }
  const stack = [];                         // open brackets: { at, interp }

  const top = () => (stack.length ? stack[stack.length - 1].at : -1);

  function readString(start, multi, raw) {
    // start: index of the opening quote. Returns index after the closing quote, recording the literal.
    const lit = { start, end: -1, parts: [], encl: top() };
    let j = start + (multi ? 3 : 1);
    let buf = '';
    const hashes = raw;
    while (j < n) {
      const c = text[j];
      if (multi ? text.startsWith('"""' + '#'.repeat(hashes), j) : text.startsWith('"' + '#'.repeat(hashes), j)) {
        lit.parts.push(buf);
        lit.end = j + (multi ? 3 : 1) + hashes;
        literals.push(lit);
        return lit.end;
      }
      if (!multi && c === '\n') break; // unterminated single-line string
      if (c === '\\' && text.startsWith('#'.repeat(hashes), j + 1)) {
        const k = j + 1 + hashes;
        const e = text[k];
        if (e === '(') {
          // interpolation: scan nested code until the matching ')'
          lit.parts.push(buf); buf = '';
          lit.parts.push(null);
          j = readCode(k + 1, true);
          continue;
        }
        const map = { n: '\n', t: '\t', r: '\r', '0': '\0', '"': '"', "'": "'", '\\': '\\' };
        if (e === 'u' && text[k + 1] === '{') {
          const endBrace = text.indexOf('}', k + 2);
          if (endBrace > 0) { buf += String.fromCodePoint(parseInt(text.slice(k + 2, endBrace), 16) || 63); j = endBrace + 1; continue; }
        }
        if (e in map) { buf += map[e]; j = k + 1; continue; }
        if (multi && e === '\n') { j = k + 1; continue; } // line continuation
        buf += e || ''; j = k + 1; continue;
      }
      buf += c; j++;
    }
    lit.parts.push(buf);
    lit.end = j;
    literals.push(lit);
    return j;
  }

  // Scans code from position p. In interpolation mode, stops after the ')' closing the interpolation.
  function readCode(p, interp) {
    let depth = 0;
    let j = p;
    while (j < n) {
      const c = text[j];
      if (c === '/' && text[j + 1] === '/') { while (j < n && text[j] !== '\n') j++; continue; }
      if (c === '/' && text[j + 1] === '*') {
        let nest = 1; j += 2;
        while (j < n && nest) {
          if (text[j] === '/' && text[j + 1] === '*') { nest++; j += 2; }
          else if (text[j] === '*' && text[j + 1] === '/') { nest--; j += 2; }
          else j++;
        }
        continue;
      }
      if (c === '#' && /^#+"/.test(text.slice(j, j + 8))) {
        const h = /^#+/.exec(text.slice(j, j + 8))[0].length;
        const q = j + h;
        j = readString(q, text.startsWith('"""', q), h);
        continue;
      }
      if (c === '"') { j = readString(j, text.startsWith('"""', j), 0); continue; }
      code[j] = 1;
      if (c === '(' || c === '[' || c === '{') {
        parent.set(j, top());
        stack.push({ at: j, interp: false });
        if (interp && c === '(') depth++;
        j++; continue;
      }
      if (c === ')' || c === ']' || c === '}') {
        if (interp && c === ')') {
          if (depth === 0) return j + 1; // end of \( … )
          depth--;
        }
        const o = stack.pop();
        if (o) close.set(o.at, j);
        j++; continue;
      }
      j++;
    }
    return j;
  }

  readCode(0, false);
  return { text, code, close, parent, literals };
}

function skipSpace(text, j, newlines) {
  while (j < text.length) {
    const c = text[j];
    if (c === ' ' || c === '\t' || (newlines && (c === '\n' || c === '\r'))) { j++; continue; }
    if (newlines && c === '/' && text[j + 1] === '/') { while (j < text.length && text[j] !== '\n') j++; continue; }
    break;
  }
  return j;
}
function skipSpaceBack(text, j) {
  while (j >= 0 && /\s/.test(text[j])) j--;
  return j;
}
function wordBefore(text, j) {
  j = skipSpaceBack(text, j);
  let s = j;
  while (s >= 0 && isId(text[s])) s--;
  return { word: text.slice(s + 1, j + 1), start: s + 1, end: j };
}

/**
 * Finds view calls (capitalized names followed by ( or {) and their modifier chains.
 * @returns {{ calls: object[], modifiers: object[], byOpen: Map<number, object> }}
 */
function analyze(scanned) {
  const { text, code, close } = scanned;
  const n = text.length;
  const calls = [], modifiers = [];
  const byOpen = new Map(); // bracket open index -> call or modifier that owns it

  for (let i = 0; i < n; i++) {
    if (!code[i] || !/[A-Z]/.test(text[i]) || (i > 0 && (isId(text[i - 1]) || text[i - 1] === '.'))) continue;
    let e = i;
    while (e < n && isId(text[e])) e++;
    const name = text.slice(i, e);
    const prev = wordBefore(text, i - 1);
    const prevChar = text[skipSpaceBack(text, i - 1)];
    if (DECL_WORDS.has(prev.word) || prevChar === ':' || prevChar === '>' && text[skipSpaceBack(text, i - 1) - 1] === '-') { i = e - 1; continue; }
    let j = e;
    if (text[j] === '<') { // generic arguments: Foo<Bar>( … )
      let d = 0, k = j;
      for (; k < n; k++) { if (text[k] === '<') d++; else if (text[k] === '>') { d--; if (!d) break; } else if (text[k] === '\n') break; }
      if (d === 0 && k < n) j = k + 1;
    }
    j = skipSpace(text, j, false);
    if (text[j] !== '(' && text[j] !== '{') { i = e - 1; continue; }
    const call = { kind: 'call', name, nameStart: i, start: i, parenOpen: -1, parenClose: -1, closures: [], end: -1, headerEnd: e, modifiers: [] };
    if (text[j] === '(') {
      const c = close.get(j);
      if (c === undefined) { i = e - 1; continue; }
      call.parenOpen = j; call.parenClose = c; call.headerEnd = c + 1;
      byOpen.set(j, call);
      j = c + 1;
    }
    j = readClosures(text, close, j, call, byOpen);
    call.end = j;
    // modifier chain
    let k = skipSpace(text, j, true);
    while (text[k] === '.' && isIdStart(text[k + 1] || '')) {
      let m = k + 1;
      while (m < n && isId(text[m])) m++;
      const mod = { kind: 'modifier', name: text.slice(k + 1, m), start: k, parenOpen: -1, parenClose: -1, closures: [], end: m, base: call };
      let p = skipSpace(text, m, false);
      if (text[p] === '(' && close.has(p)) {
        mod.parenOpen = p; mod.parenClose = close.get(p);
        byOpen.set(p, mod);
        p = mod.parenClose + 1;
      } else p = m;
      p = readClosures(text, close, p, mod, byOpen);
      mod.end = p;
      call.modifiers.push(mod);
      modifiers.push(mod);
      call.end = p;
      k = skipSpace(text, p, true);
    }
    calls.push(call);
  }
  return { calls, modifiers, byOpen };
}

// Reads trailing closures after position j: `{ … }` and labeled ones: `label: { … }`.
function readClosures(text, close, j, owner, byOpen) {
  let p = skipSpace(text, j, false);
  if (text[p] !== '{' || !close.has(p)) return j;
  for (;;) {
    const c = close.get(p);
    owner.closures.push([p, c]);
    byOpen.set(p, owner);
    j = c + 1;
    // labeled trailing closure: } label: { … }
    let q = skipSpace(text, j, true);
    let r = q;
    while (r < text.length && isId(text[r])) r++;
    if (r === q || text[r] !== ':') break;
    let s = skipSpace(text, r + 1, false);
    if (text[s] !== '{' || !close.has(s)) break;
    p = s;
  }
  return j;
}

// ---------- index of one file ----------

function indexFile(text) {
  const scanned = scan(text);
  const a = analyze(scanned);
  const literals = scanned.literals.map((l) => {
    const interp = l.parts.some((p) => p === null);
    const value = interp ? null : l.parts.join('');
    let regex = null;
    if (interp) {
      const fixed = l.parts.filter((p) => p !== null).join('');
      if (fixed.replace(/\s/g, '').length >= 2) {
        regex = '^' + l.parts.map((p) => (p === null ? '[\\s\\S]*?' : escapeRegex(p))).join('') + '$';
      }
    }
    return { start: l.start, end: l.end, encl: l.encl, value, regex };
  });
  return { text, scanned, calls: a.calls, modifiers: a.modifiers, byOpen: a.byOpen, literals };
}

function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// The call or modifier that a literal (or offset) belongs to: walk out through enclosing brackets.
function ownerOf(index, open) {
  let o = open;
  while (o !== undefined && o >= 0) {
    const owner = index.byOpen.get(o);
    if (owner) return { owner, open: o };
    o = index.scanned.parent.get(o);
  }
  return null;
}

function literalScore(index, lit) {
  const own = ownerOf(index, lit.encl);
  if (!own) return { score: 0, own };
  const { owner } = own;
  if (owner.kind === 'call') return { score: VIEW_TYPES.has(owner.name) ? 3 : 2, own };
  return { score: TEXT_MODIFIERS.has(owner.name) ? 2 : 1, own };
}

// The code range a text element links to, for a literal owned by `own`. `node` is the view call it belongs to.
function rangeForLiteral(index, lit, own) {
  if (!own) return { start: lit.start, end: lit.end, node: smallestCallContaining(index, [lit.start]) };
  const { owner, open } = own;
  if (owner.kind === 'modifier') return { start: owner.start, end: owner.end, node: owner.base };
  const inArgs = open === owner.parenOpen;
  if (inArgs && owner.closures.length && HEADER_CALLS.has(owner.name)) return { start: owner.start, end: owner.headerEnd, node: owner };
  return { start: owner.start, end: owner.end, node: owner };
}

/**
 * Text as shown in the preview -> matching literals in one file, best first.
 * @returns {{ lit: object, score: number, own: object|null, how: string }[]}
 */
function matchText(index, shown, role) {
  const t = normalize(shown);
  if (!t) return [];
  const out = [];
  for (const lit of index.literals) {
    let how = null;
    if (lit.value !== null) {
      const v = normalize(lit.value);
      if (!v) continue;
      if (v === t) how = 'exact';
      else if (v.toLowerCase() === t.toLowerCase()) how = 'case';
    } else if (lit.regex) {
      try {
        if (new RegExp(lit.regex).test(t)) how = 'pattern';
        else if (new RegExp(lit.regex, 'i').test(t)) how = 'case';
      } catch (_) { /* ignore bad patterns */ }
    }
    if (!how) continue;
    const s = literalScore(index, lit);
    let rank = { exact: 30, pattern: 20, case: 10 }[how] + s.score;
    if (role === 'title' && s.own && s.own.owner.kind === 'modifier' && s.own.owner.name === 'navigationTitle') rank += 5;
    out.push({ lit, score: rank, own: s.own, how });
  }
  return out.sort((a, b) => b.score - a.score || a.lit.start - b.lit.start);
}

function normalize(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

// Smallest view call (not a modifier) whose code range contains every offset.
function smallestCallContaining(index, offsets, opts) {
  let best = null;
  for (const c of index.calls) {
    if (opts && opts.needsClosure && !c.closures.length) continue;
    if (opts && opts.name && c.name !== opts.name) continue;
    if (offsets.every((o) => o >= c.start && o < c.end)) {
      if (!best || c.end - c.start < best.end - best.start) best = c;
    }
  }
  return best;
}

/**
 * Resolves a preview element description to a code range.
 * @param {{ text?: string, swift?: string, texts?: string[], kind?: string, leaf?: boolean }} desc
 * @param {{ key: string, index: object }[]} files
 * @param {string} [preferKey] file to prefer when results tie (the active editor)
 * @returns {{ key: string, start: number, end: number, how: string } | null}
 */
function resolve(desc, files, preferKey) {
  if (!desc) return null;
  if (desc.swift) {
    const fileFirst = desc.file ? files.filter((f) => f.key.endsWith('/' + desc.file) || f.key === desc.file) : [];
    for (const f of fileFirst.concat(order(files, preferKey))) {
      const at = f.index.text.indexOf(desc.swift);
      if (at < 0) continue;
      const call = smallestCallContaining(f.index, [at]);
      // A data-swift that starts a call links to that call; otherwise to the smallest call around it.
      const starts = f.index.calls.find((c) => c.start === at);
      const c = starts || call;
      return c ? { key: f.key, start: c.start, end: c.end, how: 'data-swift', node: c } : { key: f.key, start: at, end: at + desc.swift.length, how: 'data-swift', node: null };
    }
  }
  const candidates = [];
  if (desc.text) candidates.push(desc.text);
  for (const p of desc.parts || []) if (candidates.indexOf(p) < 0) candidates.push(p);
  // "🔥 This week" or "★New Label": also try without leading symbols.
  for (const c of candidates.slice()) {
    const bare = c.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (bare && bare !== c && candidates.indexOf(bare) < 0) candidates.push(bare);
  }
  // Texts around the element on screen: when two files both have the text, the one that also has its neighbours wins.
  const context = (desc.context || []).filter((t) => candidates.indexOf(t) < 0).slice(0, 12);
  const ctxCache = new Map();
  const ctxScore = (f) => {
    if (!context.length) return 0;
    if (!ctxCache.has(f.key)) ctxCache.set(f.key, context.filter((t) => matchText(f.index, t).length).length);
    return ctxCache.get(f.key);
  };
  for (const text of candidates) {
    let best = null;
    for (const f of order(files, preferKey)) {
      const m = matchText(f.index, text, desc.role)[0];
      if (!m) continue;
      const total = m.score * 100 + ctxScore(f);
      if (!best || total > best.total) best = { f, m, total };
    }
    if (best) {
      const r = rangeForLiteral(best.f.index, best.m.lit, best.m.own);
      return { key: best.f.key, start: r.start, end: r.end, how: best.m.how, node: r.node };
    }
  }
  if (desc.texts && desc.texts.length) {
    // A container: find the file with the most of its texts, then the smallest view call around them.
    let best = null;
    for (const f of order(files, preferKey)) {
      const offsets = [];
      for (const t of desc.texts) {
        const m = matchText(f.index, t)[0];
        if (m) offsets.push(m.lit.start);
      }
      if (offsets.length && (!best || offsets.length > best.offsets.length)) best = { f, offsets };
    }
    if (best) {
      const idx = best.f.index;
      let c = null;
      if (desc.kind && STACKS.has(desc.kind)) c = smallestCallContaining(idx, best.offsets, { name: desc.kind, needsClosure: true });
      if (!c) c = smallestCallContaining(idx, best.offsets, { needsClosure: true });
      if (c) return { key: best.f.key, start: c.start, end: c.end, how: 'container', node: c };
    }
  }
  return null;
}

function order(files, preferKey) {
  if (!preferKey) return files;
  return files.slice().sort((a, b) => (a.key === preferKey ? -1 : b.key === preferKey ? 1 : 0));
}

/**
 * Code offset -> what the preview should highlight: the smallest view call there and its texts.
 * @returns {{ start: number, end: number, name: string, leaf: boolean, texts: string[], patterns: string[] } | null}
 */
function focusAt(index, offset) {
  let best = null;
  for (const c of index.calls) {
    if (offset >= c.start && offset < c.end && (!best || c.end - c.start < best.end - best.start)) best = c;
  }
  if (!best) return null;
  const texts = [], patterns = [];
  for (const lit of index.literals) {
    if (lit.start < best.start || lit.end > best.end) continue;
    if (lit.value !== null) { const v = normalize(lit.value); if (v && texts.indexOf(v) < 0) texts.push(v); }
    else if (lit.regex && patterns.indexOf(lit.regex) < 0) patterns.push(lit.regex);
  }
  const leaf = !best.closures.length || LEAF_CALLS.has(best.name);
  return { start: best.start, end: best.end, name: best.name, leaf, texts: texts.slice(0, 60), patterns: patterns.slice(0, 30) };
}

// ---------- inserting a snippet ----------

function lineStart(text, i) { return text.lastIndexOf('\n', i - 1) + 1; }
function lineEnd(text, i) { const e = text.indexOf('\n', i); return e < 0 ? text.length : e; }
function indentAt(text, i) { const s = lineStart(text, i); return /^[ \t]*/.exec(text.slice(s))[0]; }
function indentUnit(text) {
  const counts = {};
  for (const m of text.matchAll(/^( +)\S/gm)) counts[m[1].length] = (counts[m[1].length] || 0) + 1;
  const sizes = Object.keys(counts).map(Number).filter((s) => s >= 2).sort((a, b) => a - b);
  if (/^\t/m.test(text) && !sizes.length) return '\t';
  return ' '.repeat(sizes.length ? Math.min(sizes[0], 8) : 4);
}
function indentLines(snippet, indent) {
  return snippet.split('\n').map((l) => (l ? indent + l : l)).join('\n');
}

/**
 * Where and what to insert for a snippet placed before/after/inside a linked code range.
 * @param {string} text file contents
 * @param {{ start: number, end: number }} range linked range (a view call, possibly with modifiers)
 * @param {'before'|'after'|'inside'} placement
 * @returns {{ offset: number, insert: string, snippetStart: number, snippetEnd: number } | null}
 */
function planInsert(text, index, range, placement, snippet) {
  if (placement === 'inside') {
    const call = index.calls.find((c) => c.start === range.start && c.closures.length);
    if (!call) return planInsert(text, index, range, 'after', snippet);
    // The first trailing closure holds the content: VStack { … }, Section { … } header: { … }.
    const closeAt = call.closures[0][1];
    const base = indentAt(text, call.start);
    const inner = base + indentUnit(text);
    const body = indentLines(snippet, inner);
    const ls = lineStart(text, closeAt);
    if (/^[ \t]*$/.test(text.slice(ls, closeAt))) {
      // closing brace on its own line: put the snippet on the lines above it
      return { offset: ls, insert: body + '\n', snippetStart: ls + inner.length, snippetEnd: ls + body.length };
    }
    const ins = '\n' + body + '\n' + base;
    return { offset: closeAt, insert: ins, snippetStart: closeAt + 1 + inner.length, snippetEnd: closeAt + 1 + body.length };
  }
  const indent = indentAt(text, range.start);
  const body = indentLines(snippet, indent);
  if (placement === 'before') {
    const ls = lineStart(text, range.start);
    if (/^[ \t]*$/.test(text.slice(ls, range.start))) {
      return { offset: ls, insert: body + '\n', snippetStart: ls + indent.length, snippetEnd: ls + body.length };
    }
    return { offset: range.start, insert: snippet.split('\n').join(' ') + ' ', snippetStart: range.start, snippetEnd: range.start + snippet.length };
  }
  const le = lineEnd(text, Math.max(range.start, range.end - 1));
  return { offset: le, insert: '\n' + body, snippetStart: le + 1 + indent.length, snippetEnd: le + 1 + body.length };
}

// The call whose bracket directly encloses `node` (or null at the top of a declaration).
function enclosingCall(index, node) {
  const open = enclosingOpen(index, node);
  if (open < 0) return null;
  const own = ownerOf(index, open);
  if (!own) return null;
  return own.owner.kind === 'modifier' ? own.owner.base : own.owner;
}
function enclosingOpen(index, node) {
  const first = node.parenOpen >= 0 ? node.parenOpen : node.closures.length ? node.closures[0][0] : -1;
  if (first >= 0) { const p = index.scanned.parent.get(first); return p === undefined ? -1 : p; }
  // A call with no brackets of its own cannot happen (calls need ( or {), but stay safe.
  let best = -1;
  for (const [o, c] of index.scanned.close) if (o < node.start && c >= node.end && o > best) best = o;
  return best;
}

// Can a sibling view go right before/after `node`? Only inside a view builder closure, as a statement
// of its own: not as an argument, not after `return` or `=`, not glued to an operator such as `+`.
function siblingSafe(index, node) {
  const text = index.text;
  const open = enclosingOpen(index, node);
  if (open < 0 || text[open] !== '{') return false;
  const own = index.byOpen.get(open);
  if (own) {
    if (own.kind === 'modifier') return false;                 // .overlay { … } and friends: one view only
    if (LEAF_CALLS.has(own.name)) return false;                // Button { } label: { … }
  } else {
    // A brace that no view call owns: `var body: some View {`, an `if`, a `ForEach … in`, a func…
    const head = text.slice(lineStart(text, open), open);
    if (/\b(var|func)\b/.test(head) && !/\bvar\s+body\b/.test(head) && !/@ViewBuilder/.test(text.slice(Math.max(0, lineStart(text, open) - 80), open))) return false;
  }
  const before = text.slice(Math.max(0, node.start - 12), node.start);
  if (/(\breturn|=|\+|\?|:|&&|\|\|)\s*$/.test(before)) return false;
  let j = skipSpace(text, node.end, true);
  if (/^(\+|\?|:|&&|\|\||==|!=|\.\.)/.test(text.slice(j, j + 2)) || /^as\b/.test(text.slice(j, j + 3))) return false;
  return true;
}

// Insert at the start of a call's content closure: VStack { <here> … }.
function planFirst(index, call, snippet) {
  const text = index.text;
  const [open] = call.closures[0];
  let after = open + 1;
  // skip closure parameters: { item in
  const m = /^[ \t]*[\w, ]+\bin\b/.exec(text.slice(after, lineEnd(text, after)));
  if (m) after += m[0].length;
  const le = lineEnd(text, after);
  if (text.slice(after, le).trim()) return null;
  const inner = indentAt(text, call.start) + indentUnit(text);
  const body = indentLines(snippet, inner);
  return { offset: le, insert: '\n' + body, snippetStart: le + 1 + inner.length, snippetEnd: le + 1 + body.length };
}

// For a view at the top of `var name: some View { … }`, the place `name` is used on a line of its own.
function propertyUse(index, node) {
  const text = index.text;
  const open = enclosingOpen(index, node);
  if (open < 0) return null;
  const head = text.slice(lineStart(text, open), open);
  const m = /\bvar\s+([A-Za-z_]\w*)\s*:\s*some\s+View\s*$/.exec(head);
  if (!m || m[1] === 'body') return null;
  const re = new RegExp('^[ \\t]*(' + m[1] + ')[ \\t]*(?://.*)?$', 'gm');
  for (let r; (r = re.exec(text));) {
    const at = r.index + r[0].indexOf(m[1]);
    if (!index.scanned.code[at]) continue;
    return { kind: 'ref', name: m[1], start: at, end: at + m[1].length, parenOpen: -1, closures: [] };
  }
  return null;
}

/**
 * Plans a Library drop: where the snippet goes relative to a linked view, moving outwards when
 * that spot would not compile.
 * @param {object} node the view call the drop target links to
 * @param {'before'|'after'|'inside'} placement
 * @returns {{ offset: number, insert: string, snippetStart: number, snippetEnd: number, node: object, placement: string } | null}
 */
function planDrop(index, node, placement, snippet) {
  let n = node, p = placement;
  for (let guard = 0; n && guard < 12; guard++) {
    if (p === 'inside') {
      if (n.closures.length && !LEAF_CALLS.has(n.name) && index.text[n.closures[0][0]] === '{') {
        const plan = planInsert(index.text, index, n, 'inside', snippet);
        if (plan) return Object.assign(plan, { node: n, placement: 'inside' });
      }
      p = 'after';
    }
    // The outermost view of a body (VStack { … } right inside `var body: some View {`): a drop before/after it
    // means the top or bottom of the screen, so put it inside, rather than make a second top-level view.
    if (n.closures.length && !LEAF_CALLS.has(n.name) && index.text[n.closures[0][0]] === '{' && !ownerOf(index, enclosingOpen(index, n))) {
      const plan = p === 'before' ? planFirst(index, n, snippet) : planInsert(index.text, index, n, 'inside', snippet);
      if (plan) return Object.assign(plan, { node: n, placement: p === 'before' ? 'inside-start' : 'inside' });
    }
    if (siblingSafe(index, n)) {
      const plan = planInsert(index.text, index, n, p, snippet);
      if (plan) return Object.assign(plan, { node: n, placement: p });
    }
    // Not safe here: put it after the view that contains this one, or inside it when that is the outermost.
    const up = enclosingCall(index, n);
    if (!up) {
      if (n.closures.length && !LEAF_CALLS.has(n.name) && guard === 0) { p = 'inside'; continue; }
      // The top of `private var timerRing: some View { … }`: go to where `timerRing` is used.
      const use = propertyUse(index, n);
      if (use) { n = use; p = placement === 'before' ? 'before' : 'after'; continue; }
      return null;
    }
    n = up; p = 'after';
  }
  return null;
}

/**
 * Fallback location when nothing links: the end of the outermost view in `var body: some View { … }`.
 * @returns {{ start: number, end: number, placement: 'inside'|'after' } | null}
 */
function bodyTarget(index) {
  const m = /var\s+body\s*:\s*some\s+View\s*\{/.exec(index.text);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  const closeAt = index.scanned.close.get(open);
  if (closeAt === undefined) return null;
  // first view call directly inside body
  const inner = index.calls.filter((c) => c.start > open && c.end <= closeAt && index.scanned.parent.get(c.parenOpen >= 0 ? c.parenOpen : (c.closures[0] || [])[0]) === open);
  const outer = index.calls.filter((c) => c.start > open && c.end <= closeAt).sort((a, b) => a.start - b.start)[0];
  const top = inner[0] || outer;
  if (!top) return null;
  return { node: top, placement: top.closures.length ? 'inside' : 'after' };
}

module.exports = { scan, analyze, indexFile, matchText, resolve, focusAt, planInsert, planDrop, siblingSafe, bodyTarget, lineStart, indentAt };
