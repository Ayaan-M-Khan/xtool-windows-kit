'use strict';
const vscode = require('vscode');

const TASK_LABEL = 'xtool dev: run on iPhone';
const SCREEN_GLOB = '**/.preview/screen.html';

/** @type {vscode.WebviewPanel | undefined} */
let panel;
let runState = 'idle'; // idle | running | done | failed

function activate(context) {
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
  panel.onDidDispose(() => { panel = undefined; });
  panel.webview.onDidReceiveMessage((m) => {
    if (m && m.type === 'run') runOnIphone();
    else if (m && m.type === 'edit') editScreen();
  });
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
  panel.title = folder ? `iPhone Preview: ${folder.name}` : 'iPhone Preview';
  panel.webview.html = frameHtml(body, runState);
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

function frameHtml(body, state) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: var(--vscode-editor-background); color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  .toolbar { display: flex; gap: 6px; align-items: center; padding: 8px 10px; height: 28px; }
  .toolbar button { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: none; border-radius: 4px; padding: 5px 10px; cursor: pointer; font: inherit; white-space: nowrap; }
  .toolbar button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .toolbar button:hover { filter: brightness(1.12); }
  .toolbar button:disabled { opacity: .6; cursor: default; }
  .status { font-size: 12px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .stage { position: absolute; top: 48px; bottom: 26px; left: 0; right: 0; display: flex; justify-content: center; align-items: flex-start; overflow: hidden; }
  .phone { flex: none; width: 414px; height: 868px; box-sizing: border-box; padding: 12px; border-radius: 66px; background: #1b1b1d; box-shadow: 0 0 0 2px #48484a, 0 18px 50px rgba(0,0,0,.45); transform-origin: top center; }
  .caption { position: absolute; bottom: 6px; left: 0; right: 0; text-align: center; font-size: 11px; opacity: .6; }

  /* iOS system colours (light / dark) for the screen to use */
  .screen { --ios-sysbg:#ffffff; --ios-bg:#f2f2f7; --ios-card:#ffffff; --ios-label:#000000; --ios-secondary:rgba(60,60,67,.6); --ios-separator:rgba(60,60,67,.29); --ios-fill:rgba(120,120,128,.2); --ios-green:#34c759; --ios-red:#ff3b30; --ios-blue:#007aff; --ios-orange:#ff9500; }
  .screen.dark { --ios-sysbg:#000000; --ios-bg:#000000; --ios-card:#1c1c1e; --ios-label:#ffffff; --ios-secondary:rgba(235,235,245,.6); --ios-separator:rgba(84,84,88,.6); --ios-fill:rgba(120,120,128,.36); --ios-green:#30d158; --ios-red:#ff453a; --ios-blue:#0a84ff; --ios-orange:#ff9f0a; }
  .screen { position: relative; width: 390px; height: 844px; border-radius: 54px; overflow: hidden; display: flex; flex-direction: column; background: var(--ios-sysbg); color: var(--ios-label); font-family: -apple-system, "SF Pro Text", "SF Pro", system-ui, "Segoe UI", sans-serif; font-size: 17px; -webkit-font-smoothing: antialiased; user-select: none; }
  .island { position: absolute; top: 11px; left: 50%; transform: translateX(-50%); width: 124px; height: 36px; border-radius: 20px; background: #000; z-index: 20; }
  .statusbar { flex: none; height: 54px; box-sizing: border-box; padding: 8px 30px 0 46px; display: flex; justify-content: space-between; align-items: center; font-weight: 600; font-size: 17px; z-index: 15; }
  .statusbar svg { fill: currentColor; }
  .app { flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column; }
  .homebar { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); width: 134px; height: 5px; border-radius: 3px; background: var(--ios-label); z-index: 20; }
  .missing { padding: 140px 34px; text-align: center; color: var(--ios-secondary); line-height: 1.45; }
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
  <div class="toolbar">
    <button class="primary" id="run">▶ Run on iPhone</button>
    <button id="theme">Dark</button>
    <button id="edit">Edit preview</button>
    <span class="status" id="status"></span>
  </div>
  <div class="stage" id="stage">
    <div class="phone" id="phone">
      <div class="screen" id="screen">
        <div class="island"></div>
        <div class="statusbar">
          <span id="clock"></span>
          <span>
            <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
            <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 2.6c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .8C5.2.8 2.7 1.9.8 3.7L2 5c1.6-1.5 3.7-2.4 6-2.4zm0 3.5c1.3 0 2.5.5 3.5 1.3l1.2-1.3A6.9 6.9 0 0 0 8 4.3c-1.8 0-3.4.7-4.7 1.8l1.2 1.3c1-.8 2.2-1.3 3.5-1.3zM8 9.6l1.9-2a2.8 2.8 0 0 0-3.8 0z"/></svg>
            <svg width="27" height="12" viewBox="0 0 27 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="2"/><rect x="24" y="4" width="2" height="4" rx="1" opacity=".4"/></svg>
          </span>
        </div>
        <div class="app" id="app">
${body}
        </div>
        <div class="homebar"></div>
      </div>
    </div>
  </div>
  <div class="caption">Lookalike preview drawn in HTML, not your compiled app. Run on iPhone to see the real thing.</div>
<script>
  (function () {
    const screen = document.getElementById('screen');
    const phone = document.getElementById('phone');
    const stage = document.getElementById('stage');
    const themeBtn = document.getElementById('theme');
    const runBtn = document.getElementById('run');
    const statusEl = document.getElementById('status');

    function fit() {
      const s = Math.min(stage.clientHeight / 868, stage.clientWidth / 414, 1);
      phone.style.transform = 'scale(' + s + ')';
    }
    window.addEventListener('resize', fit);
    fit();

    function tick() {
      document.getElementById('clock').textContent =
        new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\\s?[AP]M$/i, '');
    }
    setInterval(tick, 10000);
    tick();

    function applyTheme() {
      const dark = window.preview.get('__dark', false);
      screen.classList.toggle('dark', dark);
      themeBtn.textContent = dark ? 'Light' : 'Dark';
    }
    themeBtn.onclick = () => { window.preview.set('__dark', !window.preview.get('__dark', false)); applyTheme(); };
    applyTheme();

    document.getElementById('edit').onclick = () => vscode.postMessage({ type: 'edit' });
    runBtn.onclick = () => vscode.postMessage({ type: 'run' });

    const labels = { idle: '', running: 'Installing on iPhone… (see terminal)', done: 'Installed on iPhone ✓', failed: 'Install failed, see terminal' };
    function showRun(state) {
      statusEl.textContent = labels[state] || '';
      runBtn.disabled = state === 'running';
    }
    window.addEventListener('message', (e) => { if (e.data && e.data.type === 'runStatus') showRun(e.data.state); });
    showRun(${JSON.stringify(state)});
  })();
</script>
</body>
</html>`;
}

function deactivate() {}

module.exports = { activate, deactivate };
