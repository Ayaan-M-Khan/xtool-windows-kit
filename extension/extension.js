'use strict';
const vscode = require('vscode');
const swiftlink = require('./lib/swiftlink');
const { LIBRARY } = require('./lib/library');
const { frameHtml, escapeHtml } = require('./lib/webview');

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
// The panel's page sends these. The project's screen.html runs in a sandboxed iframe that cannot send them
// itself, but everything is still checked here: known types only, plain strings and numbers of bounded size.
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const strList = (v, n, max) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, max)) : []);
function cleanDesc(d) {
  if (!d || typeof d !== 'object') return null;
  const o = { kind: str(d.kind, 40) };
  if (d.swift) o.swift = str(d.swift, 300);
  if (d.file) o.file = str(d.file, 120);
  if (d.text) o.text = str(d.text, 200);
  if (d.role === 'title') o.role = 'title';
  for (const [k, n] of [['parts', 6], ['texts', 12], ['context', 10]]) { const l = strList(d[k], n, 200); if (l.length) o[k] = l; }
  return o.swift || o.text || o.parts || o.texts ? o : null;
}
function cleanMessage(m) {
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'run': case 'edit': case 'undoDrop': return { type: m.type };
    case 'link': return { type: 'link', mode: m.mode === 'select' ? 'select' : 'hover', id: num(m.id), desc: cleanDesc(m.desc), open: m.open !== false };
    case 'reveal': return { type: 'reveal', desc: cleanDesc(m.desc) };
    case 'drop': {
      if (!LIBRARY.some((i) => i.id === m.itemId)) return null;
      return {
        type: 'drop', reqId: num(m.reqId), itemId: m.itemId,
        placement: m.placement === 'before' || m.placement === 'after' ? m.placement : 'inside',
        // keep positions: targets[0] is the element dropped on, the rest are the elements around it
        targets: Array.isArray(m.targets) ? m.targets.slice(0, 10).map((t) => cleanDesc(t) || { kind: '' }) : [],
        htmlAnchor: m.htmlAnchor && typeof m.htmlAnchor.text === 'string' ? { text: str(m.htmlAnchor.text, 200) } : null
      };
    }
  }
  return null;
}

async function onMessage(raw) {
  const m = cleanMessage(raw);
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
        if (!r) { vscode.window.setStatusBarMessage('Pocket Canvas: no matching SwiftUI code for that element', 3000); return; }
        setLink('select', { key: r.key, range: r.range });
        await revealLink(r, { open: true, focus: true });
        return;
      }
      case 'drop': return handleDrop(m);
      case 'undoDrop': return undoDrop();
    }
  } catch (err) {
    console.error('[Pocket Canvas]', err);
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
  if (!inWorkspace(uri)) {
    post({ type: 'dropResult', reqId: m.reqId, ok: false, message: shortName(uri) + ' is outside the workspace.' });
    return;
  }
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

// Edits go through WorkspaceEdit (so Edit > Undo works too) and only ever touch files in the workspace.
function inWorkspace(uri) { return !!(uri && vscode.workspace.getWorkspaceFolder(uri)); }

async function insertHtml(anchor, placement, item, swiftFile) {
  const uri = await findScreen();
  if (!uri || !inWorkspace(uri)) return null;
  const doc = await vscode.workspace.openTextDocument(uri);
  if (doc.isDirty) return null; // don't touch a screen.html with unsaved edits
  const before = doc.getText();
  const at = findHtmlElement(before, anchor.text);
  if (!at) return null;
  const firstLine = item.swift.split('\n')[0];
  const tagged = item.html.replace(/^<(\w+)/, (s) => s + ' data-swift="' + escapeHtml(firstLine) + '" data-swift-file="' + escapeHtml(swiftFile) + '"');
  const offset = placement === 'before' ? at.start : at.end;
  const edit = new vscode.WorkspaceEdit();
  edit.insert(uri, doc.positionAt(offset), tagged);
  if (!(await vscode.workspace.applyEdit(edit))) return null;
  await doc.save(); // the preview reloads from the saved file
  return { uri, start: offset, text: tagged };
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
    const hdoc = await vscode.workspace.openTextDocument(d.html.uri);
    const hs = hdoc.positionAt(d.html.start), he = hdoc.positionAt(d.html.start + d.html.text.length);
    if (hdoc.getText(new vscode.Range(hs, he)) === d.html.text) {
      const edit = new vscode.WorkspaceEdit();
      edit.delete(d.html.uri, new vscode.Range(hs, he));
      if (await vscode.workspace.applyEdit(edit)) await hdoc.save();
    }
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
  previewItem.text = '$(device-mobile) Pocket Canvas';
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
    'Pocket Canvas',
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    // localResourceRoots: [] - the page loads nothing from disk, so give it no file access at all
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] }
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
  panel.title = `Pocket Canvas: ${project}`;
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
      'Pocket Canvas',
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

function deactivate() {}

module.exports = { activate, deactivate, frameHtml, findHtmlElement };
