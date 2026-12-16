'use strict';
const vscode = require('vscode');
const swiftlink = require('./lib/swiftlink');
const { LIBRARY } = require('./lib/library');

const TASK_LABEL = 'xtool dev: run on iPhone';
const SCREEN_GLOB = '**/.preview/screen.html';
const SWIFT_GLOB = '**/*.swift';
const SWIFT_EXCLUDE = '**/{.build,.swiftpm,node_modules,Packages,DerivedData}/**';

/** @type {vscode.WebviewPanel | undefined} */
let panel;
let runState = 'idle'; // idle | running | done | failed

// ---------- Swift index: every .swift file in the workspace, parsed on demand and cached ----------
let swiftUrisPromise = null;
const indexCache = new Map(); // uri string -> { key, uri, stamp, index }

function swiftUris() {
  if (!swiftUrisPromise) swiftUrisPromise = vscode.workspace.findFiles(SWIFT_GLOB, SWIFT_EXCLUDE, 400);
  return swiftUrisPromise;
}
function openDoc(uri) {
  const k = uri.toString();
  return vscode.workspace.textDocuments.find((d) => d.uri.toString() === k);
}
async function loadIndex(uri) {
  const key = uri.toString();
  const doc = openDoc(uri);
  const stamp = doc ? 'doc' + doc.version : 'disk';
  const hit = indexCache.get(key);
  if (hit && hit.stamp === stamp) return hit;
  let text;
  try { text = doc ? doc.getText() : Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8'); }
  catch (_) { return null; }
  const entry = { key, uri, stamp, index: swiftlink.indexFile(text) };
  indexCache.set(key, entry);
  return entry;
}
async function allIndexes() {
  const uris = await swiftUris();
  return (await Promise.all(uris.map(loadIndex))).filter(Boolean);
}
function activeSwiftKey() {
  const ed = vscode.window.activeTextEditor;
  if (ed && ed.document.fileName.endsWith('.swift')) return ed.document.uri.toString();
  const vis = vscode.window.visibleTextEditors.find((e) => e.document.fileName.endsWith('.swift'));
  return vis ? vis.document.uri.toString() : undefined;
}
function posAt(text, offset) {
  let line = 0, ls = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < offset; i = text.indexOf('\n', i + 1)) { line++; ls = i + 1; }
  return new vscode.Position(line, offset - ls);
}
function rangeIn(text, start, end) { return new vscode.Range(posAt(text, start), posAt(text, end)); }
function shortName(uri) { return vscode.workspace.asRelativePath(uri, false).split('/').pop(); }

// ---------- blue link highlights in the editor ----------
let decoHover, decoSelect, decoCode;
const links = { hover: null, select: null, code: null }; // { key, range }

function makeDecorations() {
  const ruler = { overviewRulerColor: 'rgba(10,132,255,0.9)', overviewRulerLane: vscode.OverviewRulerLane.Full, rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed };
  decoHover = vscode.window.createTextEditorDecorationType(Object.assign({ backgroundColor: 'rgba(10,132,255,0.16)', borderRadius: '2px' }, ruler));
  decoSelect = vscode.window.createTextEditorDecorationType(Object.assign({
    backgroundColor: 'rgba(10,132,255,0.26)', borderRadius: '2px',
    gutterIconPath: vscode.Uri.parse('data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect x="6" y="1" width="4" height="14" rx="2" fill="#0a84ff"/></svg>')),
    gutterIconSize: 'contain'
  }, ruler));
  decoCode = vscode.window.createTextEditorDecorationType(Object.assign({ backgroundColor: 'rgba(10,132,255,0.12)', borderRadius: '2px' }, ruler));
}
function decoFor(kind) { return kind === 'hover' ? decoHover : kind === 'select' ? decoSelect : decoCode; }
function paintLinks() {
  for (const ed of vscode.window.visibleTextEditors) {
    const k = ed.document.uri.toString();
    for (const kind of Object.keys(links)) {
      const l = links[kind];
      ed.setDecorations(decoFor(kind), l && l.key === k ? [l.range] : []);
    }
  }
}
function setLink(kind, link) { links[kind] = link; paintLinks(); }

let ignoreSelectionUntil = 0;
async function revealLink(link, { open, focus }) {
  let ed = vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === link.key);
  if (!ed && open) {
    ed = await vscode.window.showTextDocument(vscode.Uri.parse(link.key), { viewColumn: vscode.ViewColumn.One, preserveFocus: !focus, preview: true });
  }
  if (!ed) return;
  if (focus) {
    ignoreSelectionUntil = Date.now() + 400;
    ed.selection = new vscode.Selection(link.range.start, link.range.start);
  }
  ed.revealRange(link.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  paintLinks();
}

// Preview element description -> { key, range, file, line, code, node, entry }
async function resolveDesc(desc) {
  if (!desc) return null;
  const files = await allIndexes();
  const r = swiftlink.resolve(desc, files, activeSwiftKey());
  if (!r) return null;
  const entry = files.find((f) => f.key === r.key);
  const text = entry.index.text;
  const range = rangeIn(text, r.start, r.end);
  const lines = text.slice(swiftlink.lineStart(text, r.start), r.end).split(/\r?\n/).slice(0, 5);
  const pad = Math.min.apply(null, lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
  const code = lines.map((l) => l.slice(pad)).join('\n') + (text.slice(r.start, r.end).split('\n').length > 5 ? '\n…' : '');
  return { key: r.key, range, file: shortName(entry.uri), line: range.start.line + 1, code, node: r.node, entry, how: r.how };
}

// ---------- webview messages ----------
async function onMessage(m) {
  if (!m || !panel) return;
  try {
    switch (m.type) {
      case 'run': return runOnIphone();
      case 'edit': return editScreen();
      case 'link': {
        const kind = m.mode === 'select' ? 'select' : 'hover';
        if (!m.desc) { setLink(kind, null); return; }
        const r = await resolveDesc(m.desc);
        setLink(kind, r && { key: r.key, range: r.range });
        if (r) await revealLink(r, { open: kind === 'select' && m.open !== false, focus: false });
        post({ type: 'linkResult', id: m.id, mode: kind, found: !!r, file: r && r.file, line: r && r.line, code: r && r.code });
        return;
      }
      case 'reveal': {
        const r = await resolveDesc(m.desc);
        if (!r) { vscode.window.setStatusBarMessage('iPhone Preview: no matching SwiftUI code for that element', 3000); return; }
        setLink('select', { key: r.key, range: r.range });
        await revealLink(r, { open: true, focus: true });
        return;
      }
      case 'drop': return handleDrop(m);
      case 'undoDrop': return undoDrop();
    }
  } catch (err) {
    console.error('[iPhone Preview]', err);
    if (m.type === 'drop') post({ type: 'dropResult', reqId: m.reqId, ok: false, message: String(err && err.message || err) });
  }
}
function post(msg) { if (panel) panel.webview.postMessage(msg); }

// ---------- Library drops: insert the snippet into Swift (and the HTML lookalike) ----------
let lastDrop = null;

async function handleDrop(m) {
  const item = LIBRARY.find((i) => i.id === m.itemId);
  if (!item) return;
  const files = await allIndexes();
  if (!files.length) {
    post({ type: 'dropResult', reqId: m.reqId, ok: false, message: 'No .swift files in this workspace.' });
    return;
  }
  const prefer = activeSwiftKey();
  let plan = null, entry = null;
  const targets = Array.isArray(m.targets) ? m.targets : [];
  for (let i = 0; i < targets.length && !plan; i++) {
    const r = swiftlink.resolve(targets[i], files, prefer);
    if (!r || !r.node) continue;
    entry = files.find((f) => f.key === r.key);
    // The element itself: before/after/inside as dropped. An outer element: add the snippet at the end of it.
    plan = swiftlink.planDrop(entry.index, r.node, i === 0 ? m.placement : 'inside', item.swift);
  }
  if (!plan) {
    // Nothing on screen links to code: add it to the end of the main view in the Swift file you have open, else ContentView.
    const order = files.slice().sort((a, b) => rank(b) - rank(a));
    function rank(f) { return (f.key === prefer ? 4 : 0) + (/ContentView\.swift$/.test(f.key) ? 2 : 0) + (/var\s+body\s*:\s*some\s+View/.test(f.index.text) ? 1 : 0); }
    for (const f of order) {
      const t = swiftlink.bodyTarget(f.index);
      if (!t) continue;
      plan = swiftlink.planDrop(f.index, t.node, t.placement, item.swift);
      if (plan) { entry = f; break; }
    }
  }
  if (!plan) {
    post({ type: 'dropResult', reqId: m.reqId, ok: false, message: 'Could not find a SwiftUI view to add it to.' });
    return;
  }

  const uri = entry.uri;
  const doc = await vscode.workspace.openTextDocument(uri);
  if (doc.getText() !== entry.index.text) {
    post({ type: 'dropResult', reqId: m.reqId, ok: false, message: shortName(uri) + ' changed while dropping. Try again.' });
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.insert(uri, doc.positionAt(plan.offset), plan.insert);
  if (!(await vscode.workspace.applyEdit(edit))) {
    post({ type: 'dropResult', reqId: m.reqId, ok: false, message: 'VS Code refused the edit to ' + shortName(uri) + '.' });
    return;
  }
  const snippetRange = new vscode.Range(doc.positionAt(plan.snippetStart), doc.positionAt(plan.snippetEnd));
  const inserted = { uri, start: plan.offset, text: plan.insert };

  // The HTML lookalike: add the item's HTML next to the element it was dropped on, when that element can be found in screen.html.
  let html = null;
  if (m.htmlAnchor && (m.placement === 'before' || m.placement === 'after')) html = await insertHtml(m.htmlAnchor, m.placement, item, shortName(uri));

  lastDrop = { swift: inserted, html, name: item.name };
  setLink('select', { key: uri.toString(), range: snippetRange });
  const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: true, preview: false });
  ignoreSelectionUntil = Date.now() + 400;
  ed.selection = new vscode.Selection(snippetRange.start, snippetRange.end);
  ed.revealRange(snippetRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  paintLinks();
  post({
    type: 'dropResult', reqId: m.reqId, ok: true, name: item.name, file: shortName(uri), line: snippetRange.start.line + 1,
    htmlWritten: !!html, html: item.html, swift: item.swift, swiftFile: shortName(uri), placement: plan.placement
  });
}

async function insertHtml(anchor, placement, item, swiftFile) {
  const uri = await findScreen();
  if (!uri) return null;
  const doc = openDoc(uri);
  if (doc && doc.isDirty) return null; // don't touch a screen.html with unsaved edits
  const before = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
  const at = findHtmlElement(before, anchor.text);
  if (!at) return null;
  const firstLine = item.swift.split('\n')[0];
  const tagged = item.html.replace(/^<(\w+)/, (s) => s + ' data-swift="' + escapeHtml(firstLine) + '" data-swift-file="' + escapeHtml(swiftFile) + '"');
  const offset = placement === 'before' ? at.start : at.end;
  const next = before.slice(0, offset) + tagged + before.slice(offset);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(next, 'utf8'));
  return { uri, before, after: next };
}

// The element in screen.html whose whole text is `text`, outside <script>/<style>: { start, end } or null when not exactly one.
function findHtmlElement(src, text) {
  const t = String(text || '').trim();
  if (!t || t.length > 200) return null;
  const skip = [];
  for (const m of src.matchAll(/<(script|style)\b[\s\S]*?<\/\1>/gi)) skip.push([m.index, m.index + m[0].length]);
  const variants = [t, escapeHtml(t), t.replace(/&/g, '&amp;')];
  const hits = [];
  for (const v of new Set(variants)) {
    const re = new RegExp('>\\s*' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*<', 'g');
    for (const m of src.matchAll(re)) {
      const gt = m.index;
      if (skip.some(([a, b]) => gt >= a && gt < b)) continue;
      const open = src.lastIndexOf('<', gt);
      const tm = /^<([a-zA-Z][\w-]*)/.exec(src.slice(open));
      const lt = m.index + m[0].length - 1;
      if (!tm || !src.startsWith('</' + tm[1], lt)) continue;
      const end = src.indexOf('>', lt) + 1;
      if (!hits.some((h) => h.start === open)) hits.push({ start: open, end });
    }
  }
  return hits.length === 1 ? hits[0] : null;
}

async function undoDrop() {
  const d = lastDrop;
  lastDrop = null;
  if (!d) return;
  const doc = await vscode.workspace.openTextDocument(d.swift.uri);
  const start = doc.positionAt(d.swift.start), end = doc.positionAt(d.swift.start + d.swift.text.length);
  let ok = doc.getText(new vscode.Range(start, end)) === d.swift.text;
  if (ok) {
    const edit = new vscode.WorkspaceEdit();
    edit.delete(d.swift.uri, new vscode.Range(start, end));
    ok = await vscode.workspace.applyEdit(edit);
  }
  if (d.html) {
    const now = Buffer.from(await vscode.workspace.fs.readFile(d.html.uri)).toString('utf8');
    if (now === d.html.after) await vscode.workspace.fs.writeFile(d.html.uri, Buffer.from(d.html.before, 'utf8'));
  }
  setLink('select', null);
  post({ type: 'undoResult', ok, name: d.name });
  if (!ok) vscode.window.showWarningMessage(`Couldn't undo the ${d.name}: the code around it has changed. Use Edit > Undo in the editor instead.`);
}

// ---------- code -> preview: the cursor or mouse in Swift code highlights the matching elements ----------
async function codeFocus(doc, position, source) {
  if (!panel || !doc.fileName.endsWith('.swift')) return;
  const entry = await loadIndex(doc.uri);
  if (!entry) return;
  const f = swiftlink.focusAt(entry.index, doc.offsetAt(position));
  if (!f || (!f.texts.length && !f.patterns.length)) {
    if (source === 'cursor') { setLink('code', null); post({ type: 'codeFocus', source, clear: true }); }
    return;
  }
  const range = new vscode.Range(doc.positionAt(f.start), doc.positionAt(f.end));
  setLink('code', { key: doc.uri.toString(), range });
  post({ type: 'codeFocus', source, name: f.name, leaf: f.leaf, texts: f.texts, patterns: f.patterns, file: shortName(doc.uri), line: range.start.line + 1 });
}

function activate(context) {
  makeDecorations();
  const swiftWatcher = vscode.workspace.createFileSystemWatcher(SWIFT_GLOB);
  const forget = (uri) => { indexCache.delete(uri.toString()); };
  swiftWatcher.onDidChange(forget);
  swiftWatcher.onDidCreate(() => { swiftUrisPromise = null; });
  swiftWatcher.onDidDelete((uri) => { forget(uri); swiftUrisPromise = null; });
  context.subscriptions.push(
    swiftWatcher, decoHover, decoSelect, decoCode,
    vscode.window.onDidChangeVisibleTextEditors(paintLinks),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (!e.document.fileName.endsWith('.swift') || !e.contentChanges.length) return;
      // Ranges move when you type: drop the highlights in that file rather than show them in the wrong place.
      const k = e.document.uri.toString();
      let changed = false;
      for (const kind of Object.keys(links)) if (links[kind] && links[kind].key === k && !(kind === 'select' && Date.now() < ignoreSelectionUntil)) { links[kind] = null; changed = true; }
      if (changed) paintLinks();
    }),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (!panel || Date.now() < ignoreSelectionUntil) return;
      if (e.kind === vscode.TextEditorSelectionChangeKind.Command) return;
      codeFocus(e.textEditor.document, e.selections[0].active, 'cursor');
    }),
    vscode.languages.registerHoverProvider([{ language: 'swift' }, { pattern: '**/*.swift' }], {
      provideHover(doc, position) { codeFocus(doc, position, 'hover'); return undefined; }
    }),
    vscode.commands.registerCommand('iphonePreview.showLibrary', async () => { openPanel(); post({ type: 'showLibrary' }); }),
    vscode.commands.registerCommand('iphonePreview.revealInPreview', () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      openPanel();
      codeFocus(ed.document, ed.selection.active, 'reveal');
    })
  );

  const previewItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  previewItem.text = '$(device-mobile) iPhone Preview';
  previewItem.tooltip = 'Show the phone preview beside the editor';
  previewItem.command = 'iphonePreview.open';
  previewItem.show();

  const runItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  runItem.text = '$(play) Run on iPhone';
  runItem.tooltip = 'Build, sign and install the app on your iPhone (xtool dev)';
  runItem.command = 'iphonePreview.run';
  runItem.show();

  const watcher = vscode.workspace.createFileSystemWatcher(SCREEN_GLOB);
  watcher.onDidChange(refresh);
  watcher.onDidCreate(refresh);
  watcher.onDidDelete(refresh);

  context.subscriptions.push(
    previewItem,
    runItem,
    watcher,
    vscode.commands.registerCommand('iphonePreview.open', openPanel),
    vscode.commands.registerCommand('iphonePreview.run', runOnIphone),
    vscode.commands.registerCommand('iphonePreview.editScreen', editScreen),
    vscode.tasks.onDidEndTaskProcess((e) => {
      if (e.execution.task.name !== TASK_LABEL) return;
      setRunState(e.exitCode === 0 ? 'done' : 'failed');
      runItem.text = '$(play) Run on iPhone';
    }),
    vscode.tasks.onDidStartTaskProcess((e) => {
      if (e.execution.task.name !== TASK_LABEL) return;
      setRunState('running');
      runItem.text = '$(sync~spin) Installing on iPhone…';
    })
  );

  if (vscode.workspace.getConfiguration('iphonePreview').get('openOnStartup', true)) {
    openPanel();
  }
}

function openPanel() {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Beside, true);
    return;
  }
  panel = vscode.window.createWebviewPanel(
    'iphonePreview',
    'iPhone Preview',
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    { enableScripts: true, retainContextWhenHidden: true }
  );
  panel.iconPath = new vscode.ThemeIcon('device-mobile');
  panel.onDidDispose(() => { panel = undefined; links.hover = links.select = links.code = null; paintLinks(); });
  panel.webview.onDidReceiveMessage(onMessage);
  refresh();
}

async function findScreen() {
  const found = await vscode.workspace.findFiles(SCREEN_GLOB, '**/{.build,node_modules}/**', 1);
  return found[0];
}

async function refresh() {
  if (!panel) return;
  const uri = await findScreen();
  let body;
  if (uri) {
    body = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
  } else {
    body = '<div class="missing">No <b>.preview/screen.html</b> in this project yet.<br><br>Projects made with <b>xtool-kit new</b> include one. Otherwise, add an HTML lookalike of your screen there.</div>';
  }
  if (!panel) return; // closed while reading
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  const project = folder ? folder.name : 'App';
  panel.title = `iPhone Preview: ${project}`;
  panel.webview.html = frameHtml(body, runState, project);
}

async function editScreen() {
  const uri = await findScreen();
  if (!uri) {
    vscode.window.showInformationMessage('This project has no .preview/screen.html yet. Projects made with xtool-kit new include one.');
    return;
  }
  await vscode.window.showTextDocument(uri, { viewColumn: vscode.ViewColumn.One });
}

async function runOnIphone() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) {
    vscode.window.showErrorMessage('Open an xtool project folder first.');
    return;
  }
  const all = await vscode.tasks.fetchTasks();
  let task = all.find((t) => t.name === TASK_LABEL);
  if (!task) {
    task = new vscode.Task(
      { type: 'process' },
      folder,
      TASK_LABEL,
      'iPhone Preview',
      new vscode.ProcessExecution('bash', ['-lc', 'xtool dev'], { cwd: folder.uri.fsPath })
    );
  }
  setRunState('running');
  await vscode.tasks.executeTask(task);
}

function setRunState(state) {
  runState = state;
  if (panel) panel.webview.postMessage({ type: 'runStatus', state });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Inline SF Symbols-style icons (stroke = currentColor).
const ICON = {
  sidebarLeft: '<svg width="17" height="14" viewBox="0 0 17 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x=".65" y=".65" width="15.7" height="12.7" rx="2.5"/><path d="M5.5 1v12"/><path d="M2.4 3.6h1.6M2.4 5.6h1.6M2.4 7.6h1.6" stroke-linecap="round"/></svg>',
  sidebarRight: '<svg width="17" height="14" viewBox="0 0 17 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x=".65" y=".65" width="15.7" height="12.7" rx="2.5"/><path d="M11.5 1v12"/><path d="M13 3.6h1.6M13 5.6h1.6M13 7.6h1.6" stroke-linecap="round"/></svg>',
  play: '<svg width="13" height="15" viewBox="0 0 13 15"><path d="M1.5 1.2v12.6a.7.7 0 0 0 1.05.6l10-6.3a.7.7 0 0 0 0-1.2l-10-6.3a.7.7 0 0 0-1.05.6z" fill="currentColor"/></svg>',
  chevron: '<svg width="6" height="10" viewBox="0 0 6 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l4 4-4 4"/></svg>',
  phone: '<svg width="9" height="14" viewBox="0 0 9 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x=".6" y=".6" width="7.8" height="12.8" rx="1.8"/><path d="M3.3 2.3h2.4" stroke-linecap="round"/></svg>',
  liveMode: '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="7.5" cy="7.5" r="6.6"/><path d="M6 4.8v5.4l4.3-2.7z" fill="currentColor" stroke="none"/></svg>',
  selectMode: '<svg width="13" height="15" viewBox="0 0 13 15"><path d="M1.6 1.2l9.6 7.1-4.3.4 2.4 4.6-1.6.8-2.4-4.6L2 12.6z" fill="currentColor"/></svg>',
  appearance: '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="7.5" cy="7.5" r="6.4"/><path d="M7.5 1.1a6.4 6.4 0 0 1 0 12.8z" fill="currentColor"/></svg>',
  zoomOut: '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="5.6" cy="5.6" r="4.6"/><path d="M3.6 5.6h4M9 9l3.2 3.2"/></svg>',
  zoomIn: '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="5.6" cy="5.6" r="4.6"/><path d="M3.6 5.6h4M5.6 3.6v4M9 9l3.2 3.2"/></svg>',
  fit: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1 4.5V1h3.5M13 4.5V1H9.5M1 9.5V13h3.5M13 9.5V13H9.5"/></svg>',
  filter: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="6" cy="6" r="5.2"/><path d="M3.3 4.6h5.4M4.2 6.4h3.6M5.1 8.2h1.8" stroke-linecap="round"/></svg>',
  check: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 5.2l2.3 2.3 4.7-5"/></svg>',
  warning: '<svg width="13" height="12" viewBox="0 0 13 12"><path d="M6.5.8l5.9 10.4H.6z" fill="#ffcc00"/><path d="M6.5 4.3v3.2M6.5 9.1v.1" stroke="#000" stroke-width="1.3" stroke-linecap="round"/></svg>',
  plus: '<svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6.5 1.2v10.6M1.2 6.5h10.6"/></svg>',
  link: '<svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M6.6 9.4l2.8-4.8"/><path d="M5.3 6.3L3.9 8.7a2.4 2.4 0 0 0 4.2 2.4l1.4-2.4"/><path d="M10.7 7.7l1.4-2.4a2.4 2.4 0 0 0-4.2-2.4L6.5 5.3"/></svg>',
  search: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="5" cy="5" r="3.9"/><path d="M8 8l3.2 3.2"/></svg>',
  code: '<svg width="14" height="12" viewBox="0 0 14 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.3 2.5L1 6l3.3 3.5M9.7 2.5L13 6l-3.3 3.5"/></svg>',
  entry: '<svg width="66" height="16" viewBox="0 0 66 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8h60M55 2l7 6-7 6"/></svg>'
};

function frameHtml(body, state, project) {
  const p = escapeHtml(project);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  /* ---- Xcode-like chrome, following VS Code's light/dark theme ---- */
  body { --tb:#2b2b2d; --line:#141415; --side:#252527; --canvas:#38383a; --dots:rgba(255,255,255,.045); --text:#e8e8ea; --text2:#98989e; --sel:#0a5fd0; --hover:rgba(255,255,255,.07); --field:#1c1c1e; --fieldline:#3d3d40; --pill:#1d1d1f; --accent:#0a84ff; --dock:#262628; --menu:#2c2c2e; --shadow:rgba(0,0,0,.45); }
  body.vscode-light { --tb:#ececec; --line:#cfcfd1; --side:#f6f6f6; --canvas:#e2e2e4; --dots:rgba(0,0,0,.06); --text:#1d1d1f; --text2:#6e6e73; --sel:#0a62d6; --hover:rgba(0,0,0,.055); --field:#ffffff; --fieldline:#d0d0d3; --pill:#f9f9f9; --accent:#007aff; --dock:#d4d4d7; --menu:#f6f6f6; --shadow:rgba(0,0,0,.18); }
  html, body { margin:0; height:100%; overflow:hidden; }
  body { font:12px/1.35 system-ui, "Segoe UI Variable Text", "Segoe UI", -apple-system, sans-serif; color:var(--text); background:var(--canvas); -webkit-font-smoothing:antialiased; }
  button { font:inherit; color:inherit; }
  #ib { display:grid; grid-template-rows:46px 26px minmax(0,1fr); height:100%; }

  .toolbar { display:flex; align-items:center; gap:6px; padding:0 8px; background:var(--tb); border-bottom:1px solid var(--line); min-width:0; }
  .ibtn { flex:none; height:28px; min-width:30px; padding:0 6px; border:0; border-radius:6px; background:transparent; color:var(--text2); display:inline-flex; align-items:center; justify-content:center; gap:5px; cursor:pointer; }
  .ibtn:hover { background:var(--hover); color:var(--text); }
  .ibtn.on { color:var(--accent); }
  .ibtn:disabled { opacity:.35; cursor:default; background:transparent; }
  .run { color:var(--text); }
  .proj { flex:none; margin:0 6px 0 2px; line-height:1.15; }
  .proj .n { font-weight:700; font-size:13px; }
  .proj .s { color:var(--text2); font-size:11px; }
  .activity { flex:1; min-width:0; height:28px; display:flex; align-items:center; gap:10px; padding:0 12px; border-radius:7px; background:var(--pill); border:1px solid var(--line); }
  .scheme { display:flex; align-items:center; gap:6px; white-space:nowrap; flex:none; }
  .scheme .chev { color:var(--text2); }
  .appicon { width:14px; height:14px; border-radius:4px; background:linear-gradient(160deg,#5ac8fa,#007aff 55%,#5856d6); box-shadow:inset 0 0 0 .5px rgba(255,255,255,.3); }
  .act { margin-left:auto; min-width:0; color:var(--text2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center; gap:6px; }
  .act span { overflow:hidden; text-overflow:ellipsis; }
  .spinner { flex:none; width:10px; height:10px; border:1.6px solid var(--text2); border-right-color:transparent; border-radius:50%; animation:spin .7s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }

  .jump { display:flex; align-items:center; gap:6px; padding:0 10px; background:var(--side); border-bottom:1px solid var(--line); color:var(--text2); white-space:nowrap; overflow:hidden; font-size:11.5px; }
  .jump .crumb { display:inline-flex; align-items:center; gap:5px; }
  .jump .crumb:last-child { color:var(--text); }

  .main { display:flex; min-height:0; min-width:0; }
  .outline, .inspector { flex:none; box-sizing:border-box; background:var(--side); display:flex; flex-direction:column; min-height:0; }
  .outline { width:208px; border-right:1px solid var(--line); }
  .inspector { width:236px; border-left:1px solid var(--line); overflow:auto; }
  .hidden { display:none !important; }

  /* Dividers between the side panels and the canvas: drag to resize, double-click to reset */
  .sash { flex:none; position:relative; z-index:70; width:6px; margin:0 -3px; cursor:col-resize; touch-action:none; outline:none; }
  .sash::after { content:''; position:absolute; top:0; bottom:0; left:2px; width:2px; background:var(--accent); opacity:0; transition:opacity .12s ease-out; pointer-events:none; }
  .sash.hot::after, .sash.drag::after, .sash:focus-visible::after { opacity:1; }
  body.resizing, body.resizing * { cursor:col-resize !important; user-select:none !important; }

  .tree { flex:1; overflow:auto; padding:6px; }
  .row { display:flex; align-items:center; gap:5px; height:22px; padding-right:6px; border-radius:5px; white-space:nowrap; cursor:default; }
  .row:hover { background:var(--hover); }
  .row.sel { background:var(--sel); color:#fff; }
  .row .tw { flex:none; width:12px; height:12px; display:grid; place-items:center; color:var(--text2); }
  .row .tw svg { transition:transform .12s; }
  .row.open .tw svg { transform:rotate(90deg); }
  .row.sel .tw { color:#fff; }
  .row .lbl { overflow:hidden; text-overflow:ellipsis; }
  .glyph { flex:none; width:15px; height:15px; border-radius:4px; display:grid; place-items:center; font:700 9px/1 system-ui, sans-serif; color:#fff; }
  .g-screen { background:#ffcc00; border-radius:50%; width:13px; height:13px; box-shadow:inset 0 0 0 3px #ffcc00, inset 0 0 0 4.5px #fff; }
  .g-stack { background:#8e8e93; } .g-text { background:#0a84ff; } .g-button { background:#34c759; }
  .g-image { background:#ff9500; } .g-list { background:#5e5ce6; } .g-view { background:transparent; border:1.4px solid var(--text2); width:11px; height:11px; border-radius:2px; }
  .filterbar { padding:6px; border-top:1px solid var(--line); position:relative; }
  .filterbar svg { position:absolute; left:13px; top:12px; color:var(--text2); }
  .filterbar input { width:100%; box-sizing:border-box; height:22px; border-radius:11px; border:1px solid var(--fieldline); background:var(--field); color:var(--text); padding:0 8px 0 24px; font:inherit; outline:none; }
  .filterbar input:focus { border-color:var(--accent); }

  .canvaswrap { flex:1; min-width:0; display:flex; flex-direction:column; position:relative; }
  .canvas { flex:1; overflow:auto; position:relative; background-color:var(--canvas); background-image:radial-gradient(var(--dots) 1px, transparent 1.2px); background-size:18px 18px; }
  .stage { min-width:100%; min-height:100%; box-sizing:border-box; padding:36px 40px; display:flex; align-items:center; justify-content:center; width:max-content; }
  .scene { display:flex; align-items:center; flex:none; }
  .entry { flex:none; color:var(--text2); opacity:.7; margin:22px 12px 0 0; }
  .scenecol { display:flex; flex-direction:column; align-items:center; }
  .dock { align-self:stretch; height:24px; margin-bottom:12px; border-radius:6px; background:var(--dock); display:flex; align-items:center; justify-content:center; gap:8px; font-size:11px; color:var(--text); box-shadow:0 1px 0 rgba(0,0,0,.15); }
  .dock .chip { font-size:10px; color:var(--text2); border:1px solid var(--fieldline); border-radius:4px; padding:0 5px; }

  .canvasbar { flex:none; height:30px; display:flex; align-items:center; gap:2px; padding:0 6px; background:var(--side); border-top:1px solid var(--line); }
  .canvasbar .sp { flex:1; }
  .seg { display:flex; background:var(--hover); border-radius:7px; padding:2px; gap:2px; }
  .seg .ibtn { height:22px; min-width:28px; }
  .seg .ibtn.on { background:var(--field); color:var(--accent); box-shadow:0 1px 2px rgba(0,0,0,.25); }
  .devbtn { color:var(--text); }
  .zoomval { min-width:42px; height:22px; color:var(--text2); }

  .menu { position:fixed; z-index:100; min-width:190px; padding:5px; background:var(--menu); border:1px solid var(--line); border-radius:8px; box-shadow:0 12px 32px var(--shadow); }
  .menu .mh { padding:4px 10px 3px 26px; font-size:11px; color:var(--text2); font-weight:600; }
  .menu button { display:flex; width:100%; align-items:center; gap:8px; height:24px; padding:0 10px 0 8px; border:0; border-radius:5px; background:transparent; cursor:pointer; text-align:left; }
  .menu button:hover { background:var(--sel); color:#fff; }
  .menu .ck { width:10px; display:inline-grid; }
  .menu hr { border:0; border-top:1px solid var(--line); margin:5px 4px; }

  .insp-title { padding:12px 12px 6px; font-weight:700; font-size:13px; }
  .sec { padding:4px 12px 10px; border-bottom:1px solid var(--line); }
  .sec h4 { margin:6px 0 6px; font-size:11px; font-weight:700; color:var(--text); }
  .prop { display:grid; grid-template-columns:78px minmax(0,1fr); align-items:center; gap:8px; min-height:25px; }
  .prop > label { text-align:right; color:var(--text); font-size:11.5px; }
  .val { height:20px; border-radius:5px; background:var(--field); border:1px solid var(--fieldline); padding:0 7px; display:flex; align-items:center; gap:6px; min-width:0; color:var(--text); font-size:11.5px; }
  .val span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .swatch { flex:none; width:24px; height:11px; border-radius:3px; border:1px solid rgba(128,128,128,.55); }
  .pair { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
  .pair small { display:block; text-align:center; color:var(--text2); font-size:10px; margin-top:2px; }
  .pair .val { justify-content:flex-end; }
  .note { padding:10px 12px 14px; color:var(--text2); font-size:11px; line-height:1.45; }
  .empty { flex:1; display:grid; place-items:center; color:var(--text2); font-size:14px; min-height:160px; }

  .selbox, .hoverbox { position:absolute; pointer-events:none; z-index:60; box-sizing:border-box; }
  .selbox { border:1px solid var(--accent); }
  .selbox i { position:absolute; width:6px; height:6px; background:#fff; border:1px solid #8e8e93; box-sizing:border-box; }
  .hoverbox { border:1px solid rgba(10,132,255,.75); background:rgba(10,132,255,.08); }

  /* ---- Device ---- */
  .device { --w:402px; --h:874px; --r:55px; position:relative; flex:none; padding:3px; border-radius:calc(var(--r) + 14px); background:linear-gradient(140deg,#d1d1d6 0%,#7c7c80 35%,#b9b9be 55%,#6b6b70 100%); box-shadow:0 30px 70px var(--shadow), 0 0 0 .5px rgba(0,0,0,.5); }
  .device.max { --w:440px; --h:956px; --r:58px; }
  .device.se { --w:375px; --h:667px; --r:0px; border-radius:60px; }
  .bezel { position:relative; padding:11px; border-radius:calc(var(--r) + 11px); background:#050506; }
  .device.se .bezel { padding:96px 18px 98px; border-radius:57px; }
  .sbtn { position:absolute; width:3px; border-radius:1.5px; background:linear-gradient(90deg,#5c5c60,#a1a1a6); }
  .sbtn.l { left:-2px; } .sbtn.r { right:-2px; }
  .speaker, .homebtn, .fcam { display:none; position:absolute; left:50%; transform:translateX(-50%); }
  .device.se .speaker { display:block; top:46px; width:54px; height:6px; border-radius:3px; background:#1c1c1e; }
  .device.se .fcam { display:block; top:20px; width:10px; height:10px; border-radius:50%; background:#1c1c24; }
  .device.se .homebtn { display:block; bottom:20px; width:58px; height:58px; border-radius:50%; background:#0d0d0e; box-shadow:inset 0 0 0 2px #3a3a3c; }

  /* iOS system colours for the screen (Light/Dark from the canvas bar) */
  .screen { --ios-sysbg:#ffffff; --ios-bg:#f2f2f7; --ios-card:#ffffff; --ios-label:#000000; --ios-secondary:rgba(60,60,67,.6); --ios-separator:rgba(60,60,67,.29); --ios-fill:rgba(120,120,128,.2); --ios-green:#34c759; --ios-red:#ff3b30; --ios-blue:#007aff; --ios-orange:#ff9500; }
  .screen.dark { --ios-sysbg:#000000; --ios-bg:#000000; --ios-card:#1c1c1e; --ios-label:#ffffff; --ios-secondary:rgba(235,235,245,.6); --ios-separator:rgba(84,84,88,.6); --ios-fill:rgba(120,120,128,.36); --ios-green:#30d158; --ios-red:#ff453a; --ios-blue:#0a84ff; --ios-orange:#ff9f0a; }
  .screen { position:relative; width:var(--w); height:var(--h); border-radius:var(--r); overflow:hidden; display:flex; flex-direction:column; background:var(--ios-sysbg); color:var(--ios-label); font-family:-apple-system, "SF Pro Text", "SF Pro", system-ui, "Segoe UI", sans-serif; font-size:17px; line-height:normal; user-select:none; }
  .island { position:absolute; top:11px; left:50%; transform:translateX(-50%); width:125px; height:37px; border-radius:20px; background:#000; z-index:20; }
  .statusbar { flex:none; height:54px; box-sizing:border-box; padding:6px 30px 0 50px; display:grid; grid-template-columns:1fr auto 1fr; align-items:center; font-weight:600; font-size:17px; z-index:15; }
  .statusbar .sb-r { justify-self:end; display:flex; gap:5px; align-items:center; }
  .statusbar svg { fill:currentColor; display:block; }
  .device.se .island, .device.se .homebar { display:none; }
  .device.se .statusbar { height:20px; padding:0 6px; font-size:12px; }
  .device.se .statusbar svg { transform:scale(.8); }
  .app { flex:1; min-height:0; position:relative; display:flex; flex-direction:column; }
  .homebar { position:absolute; bottom:8px; left:50%; transform:translateX(-50%); width:139px; height:5px; border-radius:3px; background:var(--ios-label); z-index:20; }
  .pick { position:absolute; inset:0; z-index:40; cursor:default; }

  /* ---- Links between the preview and the code: blue on both sides ---- */
  .linkbox { position:absolute; pointer-events:none; z-index:58; box-sizing:border-box; border:1.5px solid var(--accent); background:rgba(10,132,255,.16); border-radius:3px; }
  .linkbox.hovering { background:rgba(10,132,255,.1); border-style:dashed; }
  .tag { position:absolute; z-index:62; pointer-events:none; transform:translateY(-100%); margin-top:-3px; max-width:260px; padding:1px 6px 1px 4px; border-radius:4px; background:var(--accent); color:#fff; font-size:10.5px; line-height:16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center; gap:4px; box-shadow:0 1px 4px rgba(0,0,0,.3); }
  .tag svg { flex:none; }
  .tag.miss { background:#636366; }
  .hoverbox.linked { border-color:var(--accent); background:rgba(10,132,255,.14); }
  .codesec pre { margin:2px 0 6px; padding:7px 8px; border-radius:6px; background:var(--field); border:1px solid var(--fieldline); font:11px/1.45 ui-monospace, "SF Mono", "Cascadia Code", Consolas, monospace; color:var(--text); white-space:pre; overflow:auto; max-height:110px; }
  .codesec .where { display:flex; align-items:center; gap:6px; }
  .codesec .where span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text2); font-size:11px; }
  .linkbtn { border:0; border-radius:5px; background:var(--accent); color:#fff; height:20px; padding:0 8px; cursor:pointer; font-size:11px; display:inline-flex; align-items:center; gap:5px; }
  .linkbtn:hover { filter:brightness(1.1); }
  .linkbtn.ghost { background:transparent; color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); }

  /* ---- Library ---- */
  .lib { position:fixed; z-index:110; width:min(540px, calc(100vw - 16px)); height:min(380px, calc(100vh - 70px)); display:flex; flex-direction:column; background:var(--menu); border:1px solid var(--line); border-radius:10px; box-shadow:0 18px 44px var(--shadow); overflow:hidden; }
  .lib.dragging { opacity:0; pointer-events:none; transition:opacity .12s; }
  .lib-search { flex:none; position:relative; padding:8px; border-bottom:1px solid var(--line); }
  .lib-search svg { position:absolute; left:17px; top:15px; color:var(--text2); }
  .lib-search input { width:100%; box-sizing:border-box; height:24px; border-radius:6px; border:1px solid var(--fieldline); background:var(--field); color:var(--text); padding:0 8px 0 26px; font:inherit; outline:none; }
  .lib-search input:focus { border-color:var(--accent); box-shadow:0 0 0 2px rgba(10,132,255,.3); }
  .lib-body { flex:1; min-height:0; display:grid; grid-template-columns:minmax(170px, 44%) minmax(0,1fr); }
  .lib-list { overflow:auto; padding:4px 6px 8px; border-right:1px solid var(--line); }
  .lib-group { padding:8px 6px 3px; font-size:10.5px; font-weight:700; color:var(--text2); text-transform:uppercase; letter-spacing:.04em; }
  .lib-item { display:flex; align-items:center; gap:8px; height:30px; padding:0 8px; border-radius:6px; cursor:grab; touch-action:none; user-select:none; }
  .lib-item:hover { background:var(--hover); }
  .lib-item.sel { background:var(--sel); color:#fff; }
  .lib-item .glyph { width:20px; height:20px; border-radius:5px; font-size:10px; }
  .lib-detail { overflow:auto; padding:12px 14px; }
  .lib-detail h3 { margin:0 0 4px; font-size:14px; }
  .lib-detail p { margin:0 0 10px; color:var(--text2); line-height:1.45; }
  .lib-detail pre { margin:0 0 10px; padding:8px 10px; border-radius:6px; background:var(--field); border:1px solid var(--fieldline); font:11px/1.5 ui-monospace, "SF Mono", "Cascadia Code", Consolas, monospace; white-space:pre-wrap; overflow-wrap:anywhere; }
  .lib-detail .hint { font-size:11px; color:var(--text2); }
  .lib-empty { padding:24px 12px; color:var(--text2); text-align:center; }
  @media (max-width: 460px) { .lib-body { grid-template-columns:1fr; } .lib-detail { display:none; } .lib-list { border-right:0; } }

  .ghost { position:fixed; z-index:130; pointer-events:none; display:flex; align-items:center; gap:7px; padding:5px 10px 5px 6px; border-radius:8px; background:var(--menu); border:1px solid var(--accent); box-shadow:0 10px 26px var(--shadow); font-weight:600; transform:translate(10px, 10px); }
  .ghost .glyph { width:18px; height:18px; }
  body.dragging-lib, body.dragging-lib * { cursor:copy !important; }
  body.dragging-lib.nodrop, body.dragging-lib.nodrop * { cursor:no-drop !important; }
  .dropline { position:absolute; z-index:64; pointer-events:none; background:var(--accent); border-radius:2px; box-shadow:0 0 0 1px rgba(255,255,255,.6); }
  .dropline::before, .dropline::after { content:''; position:absolute; width:7px; height:7px; border-radius:50%; background:var(--accent); box-shadow:0 0 0 1.5px #fff; }
  .dropline.h { height:3px; } .dropline.h::before { left:-4px; top:-2px; } .dropline.h::after { right:-4px; top:-2px; }
  .dropline.v { width:3px; } .dropline.v::before { top:-4px; left:-2px; } .dropline.v::after { bottom:-4px; left:-2px; }
  .dropbox { position:absolute; z-index:63; pointer-events:none; box-sizing:border-box; border:2px dashed var(--accent); background:rgba(10,132,255,.1); border-radius:4px; }
  .lib-new { animation:libnew 1.6s ease-out; }
  @keyframes libnew { 0%, 40% { box-shadow:0 0 0 2px #0a84ff, 0 0 0 6px rgba(10,132,255,.35); } 100% { box-shadow:0 0 0 2px rgba(10,132,255,0), 0 0 0 6px rgba(10,132,255,0); } }

  .toast { position:absolute; left:50%; bottom:40px; transform:translateX(-50%); z-index:90; width:max-content; max-width:calc(100% - 24px); box-sizing:border-box; display:flex; align-items:center; gap:10px; padding:7px 8px 7px 12px; border-radius:9px; background:var(--menu); border:1px solid var(--line); box-shadow:0 8px 24px var(--shadow); }
  .toast .tt { min-width:0; }
  .toast .tt b { font-weight:600; }
  .toast .tt small { display:block; color:var(--text2); font-size:11px; }
  .toast.err { border-color:#ff453a; }
  .toast button { flex:none; }
  .missing { padding:140px 34px; text-align:center; color:var(--ios-secondary); line-height:1.45; }
</style>
<script>
  const vscode = acquireVsCodeApi();
  // Small key/value store for the preview screen; survives reloads of the panel.
  window.preview = {
    get(key, fallback) { const s = vscode.getState() || {}; return key in s ? s[key] : fallback; },
    set(key, value) { const s = vscode.getState() || {}; s[key] = value; vscode.setState(s); }
  };
</script>
</head>
<body>
<div id="ib">
  <header class="toolbar">
    <button class="ibtn" id="toggleLeft" title="Show or hide the outline">${ICON.sidebarLeft}</button>
    <button class="ibtn run" id="run" title="Run on iPhone (xtool dev)">${ICON.play}</button>
    <div class="proj"><div class="n">${p}</div><div class="s">xtool</div></div>
    <div class="activity">
      <div class="scheme"><span class="appicon"></span>${p}<span class="chev">${ICON.chevron}</span>${ICON.phone}<span>iPhone</span></div>
      <div class="act" id="act"></div>
    </div>
    <button class="ibtn" id="libBtn" title="Library (Ctrl+Shift+L): drag views onto the phone to add them to your code">${ICON.plus}</button>
    <button class="ibtn" id="toggleRight" title="Show or hide the inspector">${ICON.sidebarRight}</button>
  </header>
  <nav class="jump" id="jump"></nav>
  <div class="main" id="main">
    <aside class="outline" id="outline">
      <div class="tree" id="tree"></div>
      <div class="filterbar">${ICON.filter}<input id="filter" placeholder="Filter" spellcheck="false"></div>
    </aside>
    <div class="sash" id="sashL" role="separator" aria-orientation="vertical" aria-label="Outline width. Drag, or use the arrow keys; double-click to reset" tabindex="0"></div>
    <div class="canvaswrap">
      <section class="canvas" id="canvas">
        <div class="stage">
          <div class="scene" id="scene">
            <div class="entry" title="This screen is where the app starts">${ICON.entry}</div>
            <div class="scenecol">
              <div class="dock"><span>${p}</span><span class="chip">HTML lookalike</span></div>
              <div class="device" id="device">
                <i class="sbtn l" style="top:118px;height:30px"></i><i class="sbtn l" style="top:172px;height:56px"></i><i class="sbtn l" style="top:240px;height:56px"></i><i class="sbtn r" style="top:200px;height:86px"></i>
                <div class="bezel">
                  <span class="fcam"></span><span class="speaker"></span><span class="homebtn"></span>
                  <div class="screen" id="screen">
                    <div class="island"></div>
                    <div class="statusbar"><span class="sb-l" id="sbL"></span><span class="sb-c" id="sbC"></span><span class="sb-r">
                      <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
                      <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 2.6c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .8C5.2.8 2.7 1.9.8 3.7L2 5c1.6-1.5 3.7-2.4 6-2.4zm0 3.5c1.3 0 2.5.5 3.5 1.3l1.2-1.3A6.9 6.9 0 0 0 8 4.3c-1.8 0-3.4.7-4.7 1.8l1.2 1.3c1-.8 2.2-1.3 3.5-1.3zM8 9.6l1.9-2a2.8 2.8 0 0 0-3.8 0z"/></svg>
                      <svg width="27" height="12" viewBox="0 0 27 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="2"/><rect x="24" y="4" width="2" height="4" rx="1" opacity=".4"/></svg>
                    </span></div>
                    <div class="app" id="appRoot">
${body}
                    </div>
                    <div class="homebar"></div>
                    <div class="pick hidden" id="pick"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="hoverbox" id="hoverBox" hidden></div>
        <div id="linkLayer"></div>
        <div class="tag" id="hoverTag" hidden></div>
        <div class="tag" id="selTag" hidden></div>
        <div class="tag" id="codeTag" hidden></div>
        <div class="dropbox" id="dropBox" hidden></div>
        <div class="dropline" id="dropLine" hidden></div>
        <div class="tag" id="dropTag" hidden></div>
        <div class="selbox" id="selBox" hidden><i style="left:-3px;top:-3px"></i><i style="left:calc(50% - 3px);top:-3px"></i><i style="right:-3px;top:-3px"></i><i style="left:-3px;top:calc(50% - 3px)"></i><i style="right:-3px;top:calc(50% - 3px)"></i><i style="left:-3px;bottom:-3px"></i><i style="left:calc(50% - 3px);bottom:-3px"></i><i style="right:-3px;bottom:-3px"></i></div>
      </section>
      <footer class="canvasbar">
        <div class="seg">
          <button class="ibtn" id="modeLive" title="Live: tap buttons and use the screen">${ICON.liveMode}</button>
          <button class="ibtn" id="modeSelect" title="Selectable: click elements to inspect them">${ICON.selectMode}</button>
        </div>
        <button class="ibtn" id="scheme" title="Color scheme: light or dark">${ICON.appearance}</button>
        <button class="ibtn" id="linkBtn" title="Link to code: highlight the SwiftUI code for what you point at, and the other way round">${ICON.link}</button>
        <button class="ibtn devbtn" id="devBtn" title="Preview device">${ICON.phone}<span id="devName"></span></button>
        <span class="sp"></span>
        <button class="ibtn" id="zoomOut" title="Zoom out">${ICON.zoomOut}</button>
        <button class="ibtn zoomval" id="zoomVal" title="Zoom to fit"></button>
        <button class="ibtn" id="zoomIn" title="Zoom in">${ICON.zoomIn}</button>
        <button class="ibtn" id="zoomFit" title="Zoom to fit">${ICON.fit}</button>
      </footer>
      <div class="toast" id="toast" hidden></div>
    </div>
    <div class="sash" id="sashR" role="separator" aria-orientation="vertical" aria-label="Inspector width. Drag, or use the arrow keys; double-click to reset" tabindex="0"></div>
    <aside class="inspector" id="inspector"></aside>
  </div>
</div>
<div class="lib hidden" id="lib" role="dialog" aria-label="Library">
  <div class="lib-search">${ICON.search}<input id="libQ" placeholder="Search views" spellcheck="false"></div>
  <div class="lib-body"><div class="lib-list" id="libList"></div><div class="lib-detail" id="libDetail"></div></div>
</div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var store = window.preview;
  var PROJECT = ${JSON.stringify(project)};
  var ICON_CHECK = ${JSON.stringify(ICON.check)};
  var ICON_CHEVRON = ${JSON.stringify(ICON.chevron)};
  var ICON_WARN = ${JSON.stringify(ICON.warning)};
  var DEVICES = {
    pro: { name: 'iPhone 17 Pro', w: 402, h: 874, frame: 28 },
    max: { name: 'iPhone 17 Pro Max', w: 440, h: 956, frame: 28 },
    se:  { name: 'iPhone SE', w: 375, h: 667, frame: 42 }
  };
  var ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2];
  var canvas = $('canvas'), scene = $('scene'), device = $('device'), screen = $('screen'), appRoot = $('appRoot');
  var pick = $('pick'), selBox = $('selBox'), hoverBox = $('hoverBox');
  var selected = null, hovered = null;
  var collapsed = new WeakSet();
  var ICON_LINK = ${JSON.stringify(ICON.link)};
  var ICON_CODE = ${JSON.stringify(ICON.code)};
  var ICON_PLUS = ${JSON.stringify(ICON.plus.replace('width="13" height="13"', 'width="9" height="9"'))};
  var LIBRARY = ${JSON.stringify(LIBRARY).replace(/</g, '\\u003c')};
  // Links to code: state shared by the hover/selection code, the drawing loop and the message handler.
  var linkOn = store.get('__link', true);
  var hoverLink = null, selLink = null, linkSeq = 0;
  var codeMatches = [], codeLabel = '', codeSource = '', codeTimer = 0;
  var libDrag = null, dropSpotNow = null;

  // ---------- device, scheme, clock ----------
  function deviceKey() { var d = store.get('__device', 'pro'); return DEVICES[d] ? d : 'pro'; }
  function applyDevice() {
    var d = deviceKey();
    device.className = 'device ' + d;
    $('devName').textContent = DEVICES[d].name;
    tick();
    applyZoom();
  }
  function tick() {
    var t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(' AM', '').replace(' PM', '').replace(' am', '').replace(' pm', '');
    var se = deviceKey() === 'se';
    $('sbL').textContent = se ? '' : t;
    $('sbC').textContent = se ? t : '';
  }
  setInterval(tick, 10000);
  function applyScheme() {
    var dark = store.get('__dark', false);
    screen.classList.toggle('dark', dark);
    $('scheme').classList.toggle('on', dark);
    $('scheme').title = dark ? 'Color scheme: Dark (click for Light)' : 'Color scheme: Light (click for Dark)';
  }
  $('scheme').onclick = function () { store.set('__dark', !store.get('__dark', false)); applyScheme(); refreshInspector(); };

  // ---------- zoom ----------
  function zoomSetting() { return store.get('__zoom', 'fit'); }
  function fitScale() {
    var d = DEVICES[deviceKey()];
    var w = d.w + d.frame + 80, h = d.h + d.frame + 36 + (deviceKey() === 'se' ? 190 : 0);
    var s = Math.min((canvas.clientWidth - 80) / w, (canvas.clientHeight - 72) / h, 1);
    return Math.max(0.2, s);
  }
  function scale() { var z = zoomSetting(); return z === 'fit' ? fitScale() : z; }
  function applyZoom() {
    var s = scale();
    scene.style.zoom = s;
    $('zoomVal').textContent = Math.round(s * 100) + '%';
    $('zoomFit').classList.toggle('on', zoomSetting() === 'fit');
  }
  function stepZoom(dir) {
    var s = scale(), next = s;
    if (dir > 0) { for (var i = 0; i < ZOOMS.length; i++) if (ZOOMS[i] > s + 0.001) { next = ZOOMS[i]; break; } }
    else { for (var j = ZOOMS.length - 1; j >= 0; j--) if (ZOOMS[j] < s - 0.001) { next = ZOOMS[j]; break; } }
    store.set('__zoom', next); applyZoom();
  }
  $('zoomIn').onclick = function () { stepZoom(1); };
  $('zoomOut').onclick = function () { stepZoom(-1); };
  $('zoomFit').onclick = $('zoomVal').onclick = function () { store.set('__zoom', 'fit'); applyZoom(); };
  // Re-fit whenever the canvas changes size: window resizes, panels shown/hidden or dragged.
  if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(applyZoom); }).observe(canvas, { box: 'border-box' });
  else window.addEventListener('resize', applyZoom);

  // ---------- panes: show/hide, and drag the dividers to resize ----------
  var main = $('main');
  var PANES = {
    left:  { el: $('outline'),   sash: $('sashL'), btn: $('toggleLeft'),  show: '__left',  width: '__leftW',  def: 208, min: 150, dir: 1 },
    right: { el: $('inspector'), sash: $('sashR'), btn: $('toggleRight'), show: '__right', width: '__rightW', def: 236, min: 200, dir: -1 }
  };
  var MAX_PANE = 520, MIN_CANVAS = 240, CANVAS_ROOM = 540;
  function paneWidth(side) {
    var p = PANES[side], w = Number(store.get(p.width, p.def));
    return isFinite(w) && w > 0 ? Math.round(Math.max(p.min, Math.min(MAX_PANE, w))) : p.def;
  }
  function paneShown(side) {
    // Until you show or hide a panel yourself, it shows when the view is wide enough (judged at the default widths,
    // so widening one panel never hides the other).
    var room = window.innerWidth - CANVAS_ROOM;
    var fits = side === 'left' ? room >= PANES.left.def : room >= PANES.left.def + PANES.right.def;
    return !!store.get(PANES[side].show, fits);
  }
  function setPane(side, w, keepSash) {
    var p = PANES[side], shown = w > 0;
    p.el.classList.toggle('hidden', !shown);
    p.sash.classList.toggle('hidden', !shown && !keepSash);
    p.btn.classList.toggle('on', shown);
    if (shown) { p.el.style.width = w + 'px'; p.sash.setAttribute('aria-valuenow', String(w)); }
  }
  function applyPanes() {
    var l = paneShown('left') ? paneWidth('left') : 0, r = paneShown('right') ? paneWidth('right') : 0;
    // In a narrow view, keep room for the canvas: narrow the inspector, then the outline, down to their minimums.
    var over = l + r + MIN_CANVAS - main.clientWidth;
    if (over > 0 && r) { var dr = Math.min(over, r - PANES.right.min); r -= dr; over -= dr; }
    if (over > 0 && l) { l -= Math.min(over, l - PANES.left.min); }
    setPane('left', l); setPane('right', r);
    applyZoom();
  }
  function maxWidth(side) {
    var other = PANES[side === 'left' ? 'right' : 'left'].el;
    var otherW = other.classList.contains('hidden') ? 0 : other.getBoundingClientRect().width;
    return Math.max(PANES[side].min, Math.min(MAX_PANE, main.clientWidth - MIN_CANVAS - otherW));
  }
  PANES.left.btn.onclick = function () { store.set('__left', !paneShown('left')); applyPanes(); };
  PANES.right.btn.onclick = function () { store.set('__right', !paneShown('right')); applyPanes(); };
  Object.keys(PANES).forEach(function (side) {
    var p = PANES[side], sash = p.sash, drag = null, hotTimer = 0;
    sash.setAttribute('aria-valuemin', String(p.min));
    sash.setAttribute('aria-valuemax', String(MAX_PANE));
    sash.addEventListener('pointerenter', function () { clearTimeout(hotTimer); hotTimer = setTimeout(function () { sash.classList.add('hot'); }, 250); });
    sash.addEventListener('pointerleave', function () { clearTimeout(hotTimer); if (!drag) sash.classList.remove('hot'); });
    sash.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      sash.setPointerCapture(e.pointerId);
      closeMenu();
      drag = { x: e.clientX, w: p.el.getBoundingClientRect().width, max: maxWidth(side), width: 0, collapsed: false, moved: false };
      sash.classList.add('drag');
      document.body.classList.add('resizing');
    });
    sash.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (Math.abs(dx) > 2) drag.moved = true;
      if (!drag.moved) return;
      var raw = drag.w + p.dir * dx;
      // Drag a panel well past its minimum width and it closes, like Xcode; drag back out to reopen it.
      drag.collapsed = raw < p.min / 2;
      drag.width = Math.round(Math.max(p.min, Math.min(drag.max, raw)));
      setPane(side, drag.collapsed ? 0 : drag.width, true);
    });
    function end() {
      if (!drag) return;
      var d = drag; drag = null;
      sash.classList.remove('drag', 'hot');
      document.body.classList.remove('resizing');
      if (d.moved) {
        if (d.collapsed) store.set(p.show, false);
        else store.set(p.width, d.width);
      }
      applyPanes();
    }
    sash.addEventListener('pointerup', end);
    sash.addEventListener('pointercancel', end);
    sash.addEventListener('lostpointercapture', end);
    sash.addEventListener('dblclick', function () { store.set(p.width, p.def); applyPanes(); });
    sash.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 40 : 10, delta;
      if (e.key === 'ArrowLeft') delta = -step * p.dir;
      else if (e.key === 'ArrowRight') delta = step * p.dir;
      else return;
      e.preventDefault();
      var w = Math.max(p.min, Math.min(maxWidth(side), p.el.getBoundingClientRect().width + delta));
      store.set(p.width, Math.round(w));
      applyPanes();
    });
  });
  window.addEventListener('resize', applyPanes);

  // ---------- modes ----------
  function applyMode() {
    var m = store.get('__mode', 'live');
    $('modeLive').classList.toggle('on', m === 'live');
    $('modeSelect').classList.toggle('on', m === 'select');
    pick.classList.toggle('hidden', m !== 'select');
    hovered = null;
  }
  $('modeLive').onclick = function () { store.set('__mode', 'live'); applyMode(); };
  $('modeSelect').onclick = function () { store.set('__mode', 'select'); applyMode(); };

  // ---------- element model (SwiftUI-style names for the outline) ----------
  function isShown(el) { var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
  function kids(el) {
    if (el.tagName.toLowerCase() === 'svg' || el.tagName === 'BUTTON') return [];
    // A view marked as one control (data-kind="Toggle", "Slider"…) shows as one row, not its parts.
    if (LEAF_KINDS && el.dataset && LEAF_KINDS[el.dataset.kind]) return [];
    var out = [];
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i], t = c.tagName;
      if (t === 'STYLE' || t === 'SCRIPT' || t === 'TEMPLATE' || t === 'BR') continue;
      if (isShown(c)) out.push(c);
    }
    return out;
  }
  function ownText(el) { return (el.textContent || '').replace(/\\s+/g, ' ').trim(); }
  function kind(el) {
    if (el === appRoot) return 'Screen';
    if (el.dataset && el.dataset.kind) return el.dataset.kind;
    var t = el.tagName.toLowerCase();
    if (t === 'button') return 'Button';
    if (t === 'svg' || t === 'img') return 'Image';
    if (t === 'input' || t === 'textarea') return 'TextField';
    var cs = getComputedStyle(el);
    if (kids(el).length === 0) return ownText(el) ? 'Text' : (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? 'Rectangle' : 'Spacer');
    if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') return 'List';
    if (cs.display.indexOf('flex') >= 0 || cs.display.indexOf('grid') >= 0) return cs.flexDirection.indexOf('column') === 0 || cs.display.indexOf('grid') >= 0 ? 'VStack' : 'HStack';
    if (kids(el).some(function (c) { var p = getComputedStyle(c).position; return p === 'absolute' || p === 'fixed'; })) return 'ZStack';
    return 'VStack';
  }
  function label(el) {
    if (el.dataset && el.dataset.name) return el.dataset.name;
    var k = kind(el);
    if (k === 'Screen') return PROJECT;
    if (k === 'Text' || k === 'Button') { var s = ownText(el); return k + ' "' + (s.length > 26 ? s.slice(0, 25) + '…' : s) + '"'; }
    return k;
  }
  function glyphClass(k) {
    return { Screen: 'g-screen', VStack: 'g-stack', HStack: 'g-stack', ZStack: 'g-stack', Text: 'g-text', TextField: 'g-text', Button: 'g-button', Image: 'g-image', List: 'g-list' }[k] || 'g-view';
  }
  function glyphText(k) {
    return { VStack: 'V', HStack: 'H', ZStack: 'Z', Text: 'T', TextField: 'F', Button: 'B', List: 'L' }[k] || '';
  }

  // ---------- outline ----------
  var tree = $('tree');
  function buildOutline() {
    var scroll = tree.scrollTop;
    tree.textContent = '';
    var q = $('filter').value.trim().toLowerCase();
    (function walk(el, depth) {
      var ks = kids(el), lbl = label(el), k = kind(el);
      var show = !q || lbl.toLowerCase().indexOf(q) >= 0;
      if (show) {
        var row = document.createElement('div');
        row.className = 'row' + (el === selected ? ' sel' : '') + (ks.length && !collapsed.has(el) ? ' open' : '');
        row.style.paddingLeft = (4 + (q ? 0 : depth) * 14) + 'px';
        var tw = document.createElement('span'); tw.className = 'tw';
        if (ks.length && !q) { tw.innerHTML = ICON_CHEVRON; tw.onclick = function (e) { e.stopPropagation(); if (collapsed.has(el)) collapsed.delete(el); else collapsed.add(el); buildOutline(); }; }
        var g = document.createElement('span'); g.className = 'glyph ' + glyphClass(k); g.textContent = glyphText(k);
        var l = document.createElement('span'); l.className = 'lbl'; l.textContent = lbl;
        row.appendChild(tw); row.appendChild(g); row.appendChild(l);
        row.onclick = function () { select(el); };
        row.ondblclick = function () { revealInCode(el); };
        row.onmouseenter = function () { setHovered(el); };
        row.onmouseleave = function () { setHovered(null); };
        tree.appendChild(row);
      }
      if (q || !collapsed.has(el)) for (var i = 0; i < ks.length; i++) walk(ks[i], depth + 1);
    })(appRoot, 0);
    tree.scrollTop = scroll;
  }
  $('filter').oninput = buildOutline;
  var pending = 0;
  new MutationObserver(function () {
    if (pending) return;
    pending = setTimeout(function () { pending = 0; if (selected && !selected.isConnected) selected = null; buildOutline(); buildJump(); }, 120);
  }).observe(appRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

  // ---------- jump bar ----------
  function buildJump() {
    var jump = $('jump'); jump.textContent = '';
    var chain = [];
    for (var el = selected; el && el !== appRoot; el = el.parentElement) chain.unshift(el);
    var parts = [PROJECT, '.preview', 'screen.html', PROJECT + ' Scene'].concat(chain.map(label));
    parts.forEach(function (t, i) {
      if (i) { var c = document.createElement('span'); c.innerHTML = ICON_CHEVRON; c.style.opacity = '.6'; jump.appendChild(c); }
      var s = document.createElement('span'); s.className = 'crumb'; s.textContent = t; jump.appendChild(s);
    });
  }

  // ---------- selection & hover ----------
  function select(el) {
    var changed = el !== selected;
    selected = el; buildOutline(); buildJump();
    if (changed) { selLink = null; linkSelect(el); }
    refreshInspector();
  }
  function selectable(el) {
    while (el && el !== appRoot && !appRoot.contains(el)) return null;
    if (!el) return null;
    var svg = el.closest && el.closest('svg'); if (svg && appRoot.contains(svg)) el = svg;
    var btn = el.closest && el.closest('button'); if (btn && appRoot.contains(btn)) el = btn;
    return el;
  }
  function elementAt(x, y) {
    pick.style.pointerEvents = 'none';
    var el = document.elementFromPoint(x, y);
    pick.style.pointerEvents = '';
    return el && appRoot.contains(el) ? selectable(el) : null;
  }
  pick.addEventListener('mousemove', function (e) { if (!libDrag) setHovered(elementAt(e.clientX, e.clientY)); });
  pick.addEventListener('mouseleave', function () { setHovered(null); });
  pick.addEventListener('click', function (e) { var el = elementAt(e.clientX, e.clientY); if (el) select(el); });
  pick.addEventListener('dblclick', function (e) { var el = elementAt(e.clientX, e.clientY); if (el) revealInCode(el); });
  canvas.addEventListener('click', function (e) { if (e.target === canvas || e.target.classList.contains('stage')) select(null); });

  function place(box, el) {
    if (!el || !el.isConnected || !isShown(el)) { box.hidden = true; return; }
    var r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    if (!r.width && !r.height) { box.hidden = true; return; }
    box.hidden = false;
    box.style.left = (r.left - c.left + canvas.scrollLeft) + 'px';
    box.style.top = (r.top - c.top + canvas.scrollTop) + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  }
  // A small blue label above a box: where in the code it links to.
  function placeTag(tag, box, text, miss, icon) {
    if (box.hidden || !text) { tag.hidden = true; return; }
    tag.hidden = false;
    if (tag.__t !== text) { tag.__t = text; tag.innerHTML = icon || ICON_LINK; tag.appendChild(document.createTextNode(text)); }
    tag.classList.toggle('miss', !!miss);
    tag.style.left = box.style.left;
    tag.style.top = box.style.top;
  }
  var linkBoxes = [];
  (function frame() {
    place(selBox, selected);
    var hv = hovered && hovered !== selected ? hovered : null;
    place(hoverBox, hv);
    var hl = hv && hoverLink && hoverLink.el === hv ? hoverLink : null;
    hoverBox.classList.toggle('linked', !!(hl && hl.found));
    placeTag($('hoverTag'), hoverBox, hl ? (hl.found ? hl.file + ':' + hl.line : 'No matching code') : '', hl && !hl.found);
    var sl = selected && selLink && selLink.el === selected && selLink.found ? selLink : null;
    placeTag($('selTag'), selBox, sl ? sl.file + ':' + sl.line : '');
    // elements the code cursor / mouse points at
    var shown = linkOn ? codeMatches : [];
    while (linkBoxes.length < shown.length) { var b = document.createElement('div'); b.className = 'linkbox'; $('linkLayer').appendChild(b); linkBoxes.push(b); }
    for (var i = 0; i < linkBoxes.length; i++) {
      linkBoxes[i].classList.toggle('hovering', codeSource === 'hover');
      place(linkBoxes[i], i < shown.length ? shown[i] : null);
    }
    placeTag($('codeTag'), linkBoxes.length && shown.length ? linkBoxes[0] : { hidden: true }, codeLabel);
    placeDrop();
    requestAnimationFrame(frame);
  })();

  // ---------- inspector (read-only) ----------
  var WEIGHTS = { 100: 'Ultralight', 200: 'Thin', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Heavy', 900: 'Black' };
  function hex(c) {
    var n = (c.match(/[0-9.]+/g) || []).map(Number);
    if (n.length < 3) return { hex: c, alpha: 1 };
    var a = n.length > 3 ? n[3] : 1;
    var h = '#' + n.slice(0, 3).map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase();
    return { hex: h, alpha: a, css: c };
  }
  function colorVal(c) {
    var h = hex(c);
    if (h.alpha === 0) return { text: 'Clear', css: 'transparent' };
    return { text: h.hex + (h.alpha < 1 ? '  ' + Math.round(h.alpha * 100) + '%' : ''), css: c };
  }
  function prop(labelText, value, swatch) {
    var d = document.createElement('div'); d.className = 'prop';
    var l = document.createElement('label'); l.textContent = labelText; d.appendChild(l);
    var v = document.createElement('div'); v.className = 'val';
    if (swatch !== undefined) { var s = document.createElement('i'); s.className = 'swatch'; s.style.background = swatch; v.appendChild(s); }
    var t = document.createElement('span'); t.textContent = value; v.appendChild(t);
    d.appendChild(v); return d;
  }
  function pair(labelText, a, b, an, bn) {
    var d = document.createElement('div'); d.className = 'prop';
    var l = document.createElement('label'); l.textContent = labelText; d.appendChild(l);
    var g = document.createElement('div'); g.className = 'pair';
    [[a, an], [b, bn]].forEach(function (x) {
      var w = document.createElement('div');
      var v = document.createElement('div'); v.className = 'val'; v.textContent = x[0];
      var s = document.createElement('small'); s.textContent = x[1];
      w.appendChild(v); w.appendChild(s); g.appendChild(w);
    });
    d.appendChild(g); return d;
  }
  function section(title, rows) {
    var s = document.createElement('div'); s.className = 'sec';
    var h = document.createElement('h4'); h.textContent = title; s.appendChild(h);
    rows.forEach(function (r) { s.appendChild(r); });
    return s;
  }
  function refreshInspector() {
    var insp = $('inspector');
    insp.textContent = '';
    if (!selected || !selected.isConnected) {
      var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No Selection'; insp.appendChild(e);
      var n0 = document.createElement('div'); n0.className = 'note'; n0.textContent = 'Pick Selectable at the bottom of the canvas and click an element, or click a row in the outline.';
      insp.appendChild(n0);
      return;
    }
    var el = selected, k = kind(el), cs = getComputedStyle(el), s = scale();
    var title = document.createElement('div'); title.className = 'insp-title'; title.textContent = k === 'Screen' ? PROJECT : k; insp.appendChild(title);

    if (linkOn && el !== appRoot) {
      var cs0 = document.createElement('div'); cs0.className = 'sec codesec';
      var h0 = document.createElement('h4'); h0.textContent = 'Code'; cs0.appendChild(h0);
      var sl = selLink && selLink.el === el ? selLink : null;
      var where = document.createElement('div'); where.className = 'where';
      var ws = document.createElement('span');
      ws.textContent = !sl ? 'Looking for the SwiftUI code…' : sl.found ? sl.file + ', line ' + sl.line : 'No SwiftUI code matches this element. Add data-swift="…" to it in screen.html to link it.';
      ws.style.whiteSpace = sl && !sl.found ? 'normal' : '';
      where.appendChild(ws);
      if (sl && sl.found) {
        var go = document.createElement('button'); go.className = 'linkbtn'; go.innerHTML = ICON_CODE; go.appendChild(document.createTextNode('Show'));
        go.title = 'Open the code in the editor (or double-click the element)';
        go.onclick = function () { revealInCode(el); };
        where.appendChild(go);
      }
      cs0.appendChild(where);
      if (sl && sl.found && sl.code) { var pre = document.createElement('pre'); pre.textContent = sl.code; cs0.appendChild(pre); }
      insp.appendChild(cs0);
    }

    var text = ownText(el);
    if (text && k !== 'Screen' && kids(el).length === 0) {
      var fw = WEIGHTS[Math.round(parseInt(cs.fontWeight, 10) / 100) * 100] || cs.fontWeight;
      var fc = colorVal(cs.color);
      insp.appendChild(section(k === 'Button' ? 'Button' : 'Text', [
        prop('Content', text),
        prop('Font', 'System ' + Math.round(parseFloat(cs.fontSize)) + ' pt'),
        prop('Weight', fw),
        prop('Color', fc.text, fc.css),
        prop('Alignment', cs.textAlign === 'center' ? 'Center' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'Trailing' : 'Leading')
      ]));
    }
    var bg = colorVal(cs.backgroundColor);
    var rawRadius = cs.borderTopLeftRadius, radius = parseFloat(rawRadius) || 0;
    var isPct = rawRadius.indexOf('%') >= 0;
    var circle = isPct ? radius >= 50 : (radius > 0 && radius * 2 >= Math.min(el.offsetWidth, el.offsetHeight));
    insp.appendChild(section('View', [
      prop('Background', bg.text, bg.css),
      prop('Corner Radius', circle ? 'Circle' : isPct ? Math.round(radius / 100 * Math.min(el.offsetWidth, el.offsetHeight)) + ' pt' : Math.round(radius) + ' pt'),
      prop('Opacity', Math.round(parseFloat(cs.opacity) * 100) + '%')
    ]));
    var r = el.getBoundingClientRect(), sr = screen.getBoundingClientRect();
    insp.appendChild(section('Frame', [
      pair('Position', String(Math.round((r.left - sr.left) / s)), String(Math.round((r.top - sr.top) / s)), 'X', 'Y'),
      pair('Size', String(Math.round(r.width / s)), String(Math.round(r.height / s)), 'Width', 'Height')
    ]));
    var n = document.createElement('div'); n.className = 'note';
    n.textContent = 'Read-only. These values come from the HTML lookalike; change the SwiftUI code to change the real app. Drag views from the Library (+) onto the phone to add them.';
    insp.appendChild(n);
  }
  setInterval(function () { if (selected && !$('inspector').matches(':hover')) refreshInspector(); }, 700);

  // ---------- device menu ----------
  var menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  $('devBtn').onclick = function (e) {
    e.stopPropagation();
    if (menu) { closeMenu(); return; }
    menu = document.createElement('div'); menu.className = 'menu';
    var h = document.createElement('div'); h.className = 'mh'; h.textContent = 'iOS Devices'; menu.appendChild(h);
    Object.keys(DEVICES).forEach(function (key) {
      var b = document.createElement('button');
      b.innerHTML = '<span class="ck">' + (key === deviceKey() ? ICON_CHECK : '') + '</span>';
      b.appendChild(document.createTextNode(DEVICES[key].name));
      b.onclick = function () { store.set('__device', key); closeMenu(); applyDevice(); };
      menu.appendChild(b);
    });
    menu.appendChild(document.createElement('hr'));
    var ed = document.createElement('button');
    ed.innerHTML = '<span class="ck"></span>';
    ed.appendChild(document.createTextNode('Edit Preview Source…'));
    ed.onclick = function () { closeMenu(); vscode.postMessage({ type: 'edit' }); };
    menu.appendChild(ed);
    document.body.appendChild(menu);
    var r = $('devBtn').getBoundingClientRect();
    menu.style.left = Math.max(6, r.left) + 'px';
    menu.style.top = (r.top - menu.offsetHeight - 6) + 'px';
  };
  document.addEventListener('click', function (e) { if (menu && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (libDrag) { endLibDrag(false); return; }
      if (!$('lib').classList.contains('hidden')) { closeLibrary(); return; }
      closeMenu(); select(null);
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); toggleLibrary(); }
  });

  // ---------- run / activity ----------
  $('run').onclick = function () { vscode.postMessage({ type: 'run' }); };
  function showRun(state) {
    var act = $('act'); act.textContent = '';
    var txt = { idle: 'Ready', running: 'Building and installing ' + PROJECT + ' on iPhone…', done: 'Finished installing ' + PROJECT + ' on iPhone', failed: 'Install failed. See the terminal for details.' }[state] || 'Ready';
    if (state === 'running') { var sp = document.createElement('i'); sp.className = 'spinner'; act.appendChild(sp); }
    if (state === 'failed') { var w = document.createElement('i'); w.innerHTML = ICON_WARN; w.style.display = 'inline-flex'; act.appendChild(w); }
    var t = document.createElement('span'); t.textContent = txt; act.appendChild(t);
    if (state === 'done') { var tm = document.createElement('span'); tm.textContent = '|  Today at ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); tm.style.opacity = '.75'; act.appendChild(tm); }
    $('run').disabled = state === 'running';
  }
  window.addEventListener('message', function (e) {
    var m = e.data || {};
    if (m.type === 'runStatus') showRun(m.state);
    else if (m.type === 'linkResult') onLinkResult(m);
    else if (m.type === 'codeFocus') onCodeFocus(m);
    else if (m.type === 'dropResult') onDropResult(m);
    else if (m.type === 'undoResult') onUndoResult(m);
    else if (m.type === 'showLibrary') openLibrary();
  });

  // ---------- links between the preview and the SwiftUI code ----------
  var LEAF_KINDS = { Text: 1, Button: 1, Label: 1, Toggle: 1, TextField: 1, Slider: 1, Stepper: 1, ProgressView: 1, Image: 1, Circle: 1, RoundedRectangle: 1, Rectangle: 1, Divider: 1, Spacer: 1 };
  function norm(s) { return String(s || '').replace(/\\s+/g, ' ').trim(); }
  function isLeafish(el) { return kids(el).length === 0 || el.tagName === 'BUTTON' || !!LEAF_KINDS[el.dataset && el.dataset.kind]; }
  function leafTexts(el, max) {
    var out = [];
    (function walk(n) {
      if (out.length >= max) return;
      var ks = kids(n);
      if (!ks.length || n.tagName === 'BUTTON') { var t = norm(ownText(n)); if (t && t.length <= 200 && out.indexOf(t) < 0) out.push(t); return; }
      for (var i = 0; i < ks.length; i++) walk(ks[i]);
    })(el);
    return out;
  }
  // What the host needs to find an element's code: its data-swift hint, its text, or the texts inside it.
  function describe(el) {
    if (!el || el === appRoot || !el.isConnected) return null;
    var d = { kind: kind(el) };
    var sw = el.getAttribute('data-swift'); if (sw) d.swift = sw;
    var sf = el.getAttribute('data-swift-file'); if (sf) d.file = sf;
    if (isLeafish(el)) {
      var t = norm(ownText(el) || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '');
      if (t) d.text = t.slice(0, 200);
      if (kids(el).length) d.parts = leafTexts(el, 6);
      var cs = getComputedStyle(el);
      if (parseFloat(cs.fontSize) >= 28 && parseInt(cs.fontWeight, 10) >= 600) d.role = 'title';
      // Neighbouring texts, to tell apart two views in different files with the same text.
      for (var a = el.parentElement, hops = 0; a && a !== appRoot && hops < 4; a = a.parentElement, hops++) {
        var ctx = leafTexts(a, 10);
        if (ctx.length > 1) { d.context = ctx; break; }
      }
    } else {
      d.texts = leafTexts(el, 12);
    }
    return (d.swift || d.text || (d.parts && d.parts.length) || (d.texts && d.texts.length)) ? d : null;
  }
  var hoverTimer = 0, lastHoverSent;
  function setHovered(el) {
    hovered = el;
    if (!linkOn || el === lastHoverSent) return;
    lastHoverSent = el;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(function () {
      var d = el && el !== appRoot ? describe(el) : null;
      var id = ++linkSeq;
      hoverLink = el && d ? { el: el, id: id, pending: true } : (el ? { el: el, id: id, found: false } : null);
      vscode.postMessage({ type: 'link', mode: 'hover', id: id, desc: d });
    }, el ? 60 : 150);
  }
  function linkSelect(el) {
    if (!linkOn) return;
    var d = el ? describe(el) : null;
    var id = ++linkSeq;
    selLink = el ? (d ? { el: el, id: id, pending: true } : { el: el, id: id, found: false }) : null;
    vscode.postMessage({ type: 'link', mode: 'select', id: id, desc: d, open: true });
  }
  function revealInCode(el) {
    var d = describe(el);
    if (d) vscode.postMessage({ type: 'reveal', desc: d });
    else toast('No SwiftUI code matches this element.', 'Give it a data-swift="…" attribute in screen.html to link it.', null, true);
  }
  function onLinkResult(m) {
    var target = m.mode === 'select' ? selLink : hoverLink;
    if (!target || target.id !== m.id) return;
    target.pending = false; target.found = m.found; target.file = m.file; target.line = m.line; target.code = m.code;
    if (m.mode === 'select') refreshInspector();
  }
  function applyLink() {
    $('linkBtn').classList.toggle('on', linkOn);
    $('linkBtn').title = linkOn ? 'Link to code is on: pointing at an element highlights its SwiftUI code in blue, and the code highlights the element. Click to turn off.' : 'Link to code is off. Click to turn on.';
  }
  $('linkBtn').onclick = function () {
    linkOn = !linkOn; store.set('__link', linkOn); applyLink();
    hoverLink = selLink = null; lastHoverSent = undefined; codeMatches = [];
    vscode.postMessage({ type: 'link', mode: 'hover', desc: null });
    if (linkOn) linkSelect(selected); else vscode.postMessage({ type: 'link', mode: 'select', desc: null });
    refreshInspector();
  };

  // Code -> preview: find the elements that show the texts of the SwiftUI view under the cursor.
  function textMatcher(m) {
    var res = [];
    (m.patterns || []).forEach(function (p) { try { res.push(new RegExp(p)); } catch (_) {} });
    var texts = m.texts || [];
    return function (t) {
      if (!t) return -1;
      var bare = t.replace(/^[^\\p{L}\\p{N}]+/u, '').trim();
      for (var i = 0; i < texts.length; i++) if (texts[i] === t || texts[i] === bare) return i;
      for (var j = 0; j < res.length; j++) if (res[j].test(t) || res[j].test(bare)) return texts.length + j;
      return -1;
    };
  }
  function findByCode(m) {
    var match = textMatcher(m), hits = [], keys = {};
    (function walk(el) {
      var ks = kids(el);
      if (el !== appRoot && (!ks.length || el.tagName === 'BUTTON')) {
        var k = match(norm(ownText(el)));
        if (k >= 0) { hits.push(el); keys[k] = 1; }
        return;
      }
      for (var i = 0; i < ks.length; i++) walk(ks[i]);
    })(appRoot);
    if (!hits.length) return [];
    if (m.leaf) return hits.slice(0, 24);
    // A container: the innermost element around the first hit that shows every text found.
    var need = Object.keys(keys).length;
    for (var a = hits[0].parentElement; a && a !== appRoot; a = a.parentElement) {
      var seen = {};
      hits.forEach(function (h) { if (a.contains(h)) seen[match(norm(ownText(h)))] = 1; });
      if (Object.keys(seen).length >= need && (need > 1 || kids(a).length > 1)) return [a];
    }
    return [hits[0].parentElement || hits[0]];
  }
  function onCodeFocus(m) {
    clearTimeout(codeTimer);
    if (m.clear || !linkOn) { if (codeSource !== 'hover' || m.source === 'hover') { codeMatches = []; codeLabel = ''; } return; }
    var found = findByCode(m);
    // The mouse in the code shows its link for a moment; the cursor keeps its link until it moves.
    if (m.source === 'hover' && !found.length) return;
    codeMatches = found;
    codeSource = m.source;
    codeLabel = found.length ? m.name + ' · ' + m.file + ':' + m.line + (found.length > 1 ? '  (' + found.length + ')' : '') : '';
    if (m.source === 'hover') codeTimer = setTimeout(function () { if (codeSource === 'hover') { codeMatches = []; codeLabel = ''; } }, 3500);
    if (found.length && (m.source === 'reveal' || m.source === 'cursor')) {
      var r = found[0].getBoundingClientRect(), sr = screen.getBoundingClientRect();
      if (r.bottom < sr.top || r.top > sr.bottom) found[0].scrollIntoView({ block: 'center' });
    }
    if (m.source === 'reveal' && !found.length) toast('Nothing in the preview shows that code.', 'The preview links code to elements by their text.', null, true);
  }

  // ---------- toast ----------
  var toastTimer = 0;
  function toast(title, sub, action, err) {
    var t = $('toast'); t.textContent = ''; t.hidden = false; t.classList.toggle('err', !!err);
    var tt = document.createElement('div'); tt.className = 'tt';
    var b = document.createElement('b'); b.textContent = title; tt.appendChild(b);
    if (sub) { var s = document.createElement('small'); s.textContent = sub; tt.appendChild(s); }
    t.appendChild(tt);
    if (action) { var a = document.createElement('button'); a.className = 'linkbtn ghost'; a.textContent = action.label; a.onclick = function () { t.hidden = true; action.run(); }; t.appendChild(a); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, action ? 9000 : 4500);
  }

  // ---------- Library: drag views onto the phone ----------
  var libSel = LIBRARY[0] && LIBRARY[0].id;
  function libItem(id) { for (var i = 0; i < LIBRARY.length; i++) if (LIBRARY[i].id === id) return LIBRARY[i]; return null; }
  function glyphEl(item) { var g = document.createElement('span'); g.className = 'glyph'; g.style.background = item.color; g.textContent = item.glyph; return g; }
  function buildLibrary() {
    var list = $('libList'), q = $('libQ').value.trim().toLowerCase(), group = '';
    list.textContent = '';
    var shown = LIBRARY.filter(function (it) { return !q || (it.name + ' ' + it.group + ' ' + it.swift + ' ' + it.about).toLowerCase().indexOf(q) >= 0; });
    if (shown.length && !shown.some(function (it) { return it.id === libSel; })) libSel = shown[0].id;
    shown.forEach(function (it) {
      if (it.group !== group) { group = it.group; var g = document.createElement('div'); g.className = 'lib-group'; g.textContent = group; list.appendChild(g); }
      var row = document.createElement('div'); row.className = 'lib-item' + (it.id === libSel ? ' sel' : ''); row.dataset.id = it.id;
      row.title = 'Drag onto the phone, or double-click to add it after the selected element';
      row.appendChild(glyphEl(it));
      var n = document.createElement('span'); n.textContent = it.name; row.appendChild(n);
      row.addEventListener('pointerdown', function (e) { if (e.button === 0) beginLibDrag(it, e); });
      row.addEventListener('dblclick', function () { quickAdd(it); });
      list.appendChild(row);
    });
    if (!shown.length) { var none = document.createElement('div'); none.className = 'lib-empty'; none.textContent = 'No views match.'; list.appendChild(none); }
    showLibDetail(shown.length ? libItem(libSel) : null);
  }
  function showLibDetail(it) {
    var d = $('libDetail'); d.textContent = '';
    if (!it) return;
    var h = document.createElement('h3'); h.textContent = it.name; d.appendChild(h);
    var p = document.createElement('p'); p.textContent = it.about; d.appendChild(p);
    var pre = document.createElement('pre'); pre.textContent = it.swift; d.appendChild(pre);
    var hint = document.createElement('div'); hint.className = 'hint';
    hint.textContent = 'Drag it onto the phone: a blue line shows where it goes. It is added to your SwiftUI code at the matching place, and to the preview.';
    d.appendChild(hint);
  }
  function openLibrary() {
    var lib = $('lib');
    lib.classList.remove('hidden', 'dragging');
    $('libBtn').classList.add('on');
    buildLibrary();
    var r = $('libBtn').getBoundingClientRect();
    lib.style.top = (r.bottom + 6) + 'px';
    lib.style.left = Math.max(8, Math.min(window.innerWidth - lib.offsetWidth - 8, r.right - lib.offsetWidth)) + 'px';
    $('libQ').focus(); $('libQ').select();
  }
  function closeLibrary() { $('lib').classList.add('hidden'); $('libBtn').classList.remove('on'); }
  function toggleLibrary() { if ($('lib').classList.contains('hidden')) openLibrary(); else closeLibrary(); }
  $('libBtn').onclick = function (e) { e.stopPropagation(); toggleLibrary(); };
  $('libQ').oninput = buildLibrary;
  $('libQ').addEventListener('keydown', function (e) {
    var rows = [].slice.call($('libList').querySelectorAll('.lib-item'));
    var i = rows.findIndex(function (r) { return r.dataset.id === libSel; });
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { libSel = next.dataset.id; buildLibrary(); var s = $('libList').querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter' && libSel) { e.preventDefault(); quickAdd(libItem(libSel)); }
  });
  document.addEventListener('pointerdown', function (e) {
    var lib = $('lib');
    if (!lib.classList.contains('hidden') && !lib.contains(e.target) && e.target !== $('libBtn') && !$('libBtn').contains(e.target)) closeLibrary();
  });

  function beginLibDrag(item, e) {
    e.preventDefault();
    libSel = item.id;
    [].forEach.call($('libList').querySelectorAll('.lib-item'), function (r) { r.classList.toggle('sel', r.dataset.id === item.id); });
    showLibDetail(item);
    libDrag = { item: item, x: e.clientX, y: e.clientY, started: false };
  }
  window.addEventListener('pointermove', function (e) {
    if (!libDrag) return;
    if (!libDrag.started) {
      if (Math.abs(e.clientX - libDrag.x) + Math.abs(e.clientY - libDrag.y) < 5) return;
      libDrag.started = true;
      $('lib').classList.add('dragging');
      document.body.classList.add('dragging-lib');
      var g = document.createElement('div'); g.className = 'ghost';
      g.appendChild(glyphEl(libDrag.item)); g.appendChild(document.createTextNode(libDrag.item.name));
      document.body.appendChild(g); libDrag.ghost = g;
    }
    libDrag.ghost.style.left = e.clientX + 'px'; libDrag.ghost.style.top = e.clientY + 'px';
    dropSpotNow = dropSpot(e.clientX, e.clientY);
    document.body.classList.toggle('nodrop', !dropSpotNow);
  });
  window.addEventListener('pointerup', function (e) {
    if (!libDrag) return;
    if (!libDrag.started) { libDrag = null; return; } // a click: just shows the item
    dropSpotNow = dropSpot(e.clientX, e.clientY);
    endLibDrag(true);
  });
  window.addEventListener('blur', function () { if (libDrag) endLibDrag(false); });
  function endLibDrag(commit) {
    var d = libDrag, spot = dropSpotNow;
    libDrag = null; dropSpotNow = null;
    if (d && d.ghost) d.ghost.remove();
    document.body.classList.remove('dragging-lib', 'nodrop');
    $('lib').classList.remove('dragging');
    if (commit && d && spot) { closeLibrary(); dropItem(d.item, spot.el, spot.placement); }
  }

  function isRow(el) {
    if (!el || el === appRoot) return false;
    var cs = getComputedStyle(el);
    return cs.display.indexOf('flex') >= 0 && cs.flexDirection.indexOf('row') === 0 && kids(el).length > 1;
  }
  // Where a drop at (x, y) goes: { el, placement: before | after | inside }, or null off the screen.
  function dropSpot(x, y) {
    var sr = screen.getBoundingClientRect();
    if (x < sr.left || x > sr.right || y < sr.top || y > sr.bottom) return null;
    var el = elementAt(x, y) || appRoot;
    if (el === appRoot) return { el: appRoot, placement: 'inside' };
    // Very large elements (the whole page) behave like the screen: add inside, at the end.
    var r = el.getBoundingClientRect();
    var container = !isLeafish(el);
    var row = isRow(el.parentElement);
    if (container) {
      var f = row ? (x - r.left) / r.width : (y - r.top) / r.height;
      if (f > 0.22 && f < 0.78) return { el: el, placement: 'inside' };
    }
    var before = row ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
    return { el: el, placement: before ? 'before' : 'after' };
  }
  function placeDrop() {
    var line = $('dropLine'), box = $('dropBox'), tag = $('dropTag');
    var s = libDrag && libDrag.started ? dropSpotNow : null;
    if (!s) { line.hidden = box.hidden = tag.hidden = true; return; }
    var c = canvas.getBoundingClientRect(), r = s.el.getBoundingClientRect();
    var L = r.left - c.left + canvas.scrollLeft, T = r.top - c.top + canvas.scrollTop;
    if (s.placement === 'inside') {
      line.hidden = true; box.hidden = false;
      box.style.left = L + 'px'; box.style.top = T + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
      placeTag(tag, box, 'Add ' + libDrag.item.name + ' inside ' + (s.el === appRoot ? PROJECT : label(s.el)), false, ICON_PLUS);
      return;
    }
    box.hidden = true; line.hidden = false;
    var row = isRow(s.el.parentElement);
    line.className = 'dropline ' + (row ? 'v' : 'h');
    if (row) {
      line.style.left = (s.placement === 'before' ? L - 2 : L + r.width - 1) + 'px'; line.style.top = T + 'px';
      line.style.width = ''; line.style.height = r.height + 'px';
    } else {
      line.style.left = L + 'px'; line.style.top = (s.placement === 'before' ? T - 2 : T + r.height - 1) + 'px';
      line.style.width = r.width + 'px'; line.style.height = '';
    }
    placeTag(tag, line, (s.placement === 'before' ? 'Before ' : 'After ') + label(s.el), false, ICON_PLUS);
  }

  var dropReq = 0, pendingDrop = null, lastLive = null;
  function dropItem(item, el, placement) {
    var targets = [];
    for (var a = el; a && a !== appRoot && targets.length < 10; a = a.parentElement) targets.push(describe(a) || { kind: kind(a) });
    var anchor = el !== appRoot && isLeafish(el) && kids(el).length === 0 ? norm(ownText(el)) : '';
    pendingDrop = { id: ++dropReq, el: el, placement: placement, item: item };
    vscode.postMessage({ type: 'drop', reqId: dropReq, itemId: item.id, targets: el === appRoot ? [] : targets, placement: el === appRoot ? 'inside' : placement, htmlAnchor: anchor ? { text: anchor } : null });
    toast('Adding ' + item.name + '…');
  }
  function quickAdd(item) {
    if (!item) return;
    closeLibrary();
    if (selected && selected !== appRoot) dropItem(item, selected, 'after');
    else dropItem(item, appRoot, 'inside');
  }
  function onDropResult(m) {
    var p = pendingDrop;
    if (!p || p.id !== m.reqId) return;
    pendingDrop = null;
    if (!m.ok) { toast('Couldn’t add ' + p.item.name, m.message || '', null, true); return; }
    lastLive = null;
    if (!m.htmlWritten && p.el.isConnected) {
      // Show it in the preview now. screen.html wasn't changed, so it lasts until the preview reloads.
      var tpl = document.createElement('template'); tpl.innerHTML = m.html.trim();
      var node = tpl.content.firstElementChild;
      if (node) {
        node.setAttribute('data-swift', m.swift.split('\\n')[0]);
        node.setAttribute('data-swift-file', m.swiftFile);
        if (p.placement === 'inside' || p.el === appRoot) p.el.appendChild(node);
        else p.el.parentNode.insertBefore(node, p.placement === 'before' ? p.el : p.el.nextSibling);
        node.classList.add('lib-new');
        lastLive = node;
        if (store.get('__mode', 'live') === 'select') select(node);
      }
    }
    toast('Added ' + p.item.name + ' to ' + m.file + ':' + m.line,
      m.htmlWritten ? 'Also added to .preview/screen.html.' : 'Shown here until the preview reloads; screen.html is unchanged.',
      { label: 'Undo', run: function () { vscode.postMessage({ type: 'undoDrop' }); } });
  }
  function onUndoResult(m) {
    if (lastLive && lastLive.isConnected) { if (selected === lastLive) select(null); lastLive.remove(); }
    lastLive = null;
    if (m.ok) toast('Removed the ' + m.name);
  }

  // ---------- start ----------
  showRun(${JSON.stringify(state)});
  applyScheme();
  applyLink();
  applyMode();
  applyPanes();
  applyDevice();
  buildOutline();
  buildJump();
  refreshInspector();
})();
</script>
</body>
</html>`;
}

function deactivate() {}

module.exports = { activate, deactivate, frameHtml, findHtmlElement };
