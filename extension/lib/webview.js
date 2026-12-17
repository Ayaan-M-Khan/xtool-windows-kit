'use strict';
// The panel's webview page. The project's screen.html runs in a sandboxed iframe inside it (see agent.js).
const { LIBRARY } = require('./library');
const { agentMain } = require('./agent');
const { panelMain } = require('./panel');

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

// JSON that is safe inside a <script> element.
function scriptJson(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');
}

// The document inside the sandboxed iframe: iOS colours, the overlay styles, the agent, then the project's screen.
const INNER_CSS = `
  :root { --ios-sysbg:#ffffff; --ios-bg:#f2f2f7; --ios-card:#ffffff; --ios-label:#000000; --ios-secondary:rgba(60,60,67,.6); --ios-separator:rgba(60,60,67,.29); --ios-fill:rgba(120,120,128,.2); --ios-green:#34c759; --ios-red:#ff3b30; --ios-blue:#007aff; --ios-orange:#ff9500; --pv-accent:#0a84ff; }
  :root.dark { --ios-sysbg:#000000; --ios-bg:#000000; --ios-card:#1c1c1e; --ios-label:#ffffff; --ios-secondary:rgba(235,235,245,.6); --ios-separator:rgba(84,84,88,.6); --ios-fill:rgba(120,120,128,.36); --ios-green:#30d158; --ios-red:#ff453a; --ios-blue:#0a84ff; --ios-orange:#ff9f0a; }
  html, body { margin:0; height:100%; overflow:hidden; }
  body { background:var(--ios-sysbg); color:var(--ios-label); font-family:-apple-system, "SF Pro Text", "SF Pro", system-ui, "Segoe UI", sans-serif; font-size:17px; line-height:normal; user-select:none; -webkit-font-smoothing:antialiased; }
  .app { height:100%; position:relative; display:flex; flex-direction:column; }
  .missing { padding:140px 34px; text-align:center; color:var(--ios-secondary); line-height:1.45; }
  #__pv_pick { position:fixed; inset:0; z-index:2147483000; cursor:default; }
  #__pv_pick[hidden] { display:none; }
  #__pv_layer { position:fixed; inset:0; z-index:2147483001; pointer-events:none; font:10.5px/16px system-ui, "Segoe UI", sans-serif; }
  #__pv_layer > div { position:absolute; box-sizing:border-box; }
  #__pv_layer > [hidden] { display:none; }
  .__pv-sel { border:1px solid var(--pv-accent); }
  .__pv-sel i { position:absolute; width:6px; height:6px; background:#fff; border:1px solid #8e8e93; box-sizing:border-box; }
  .__pv-sel i:nth-child(1) { left:-3px; top:-3px; } .__pv-sel i:nth-child(2) { left:calc(50% - 3px); top:-3px; } .__pv-sel i:nth-child(3) { right:-3px; top:-3px; }
  .__pv-sel i:nth-child(4) { left:-3px; top:calc(50% - 3px); } .__pv-sel i:nth-child(5) { right:-3px; top:calc(50% - 3px); }
  .__pv-sel i:nth-child(6) { left:-3px; bottom:-3px; } .__pv-sel i:nth-child(7) { left:calc(50% - 3px); bottom:-3px; } .__pv-sel i:nth-child(8) { right:-3px; bottom:-3px; }
  .__pv-hover { border:1px solid rgba(10,132,255,.75); background:rgba(10,132,255,.08); }
  .__pv-hover.linked { border-color:var(--pv-accent); background:rgba(10,132,255,.14); }
  .__pv-link { border:1.5px solid var(--pv-accent); background:rgba(10,132,255,.16); border-radius:3px; }
  .__pv-link.hovering { background:rgba(10,132,255,.1); border-style:dashed; }
  .__pv-tag { transform:translateY(-100%); margin-top:-3px; max-width:260px; padding:1px 6px 1px 4px; border-radius:4px; background:var(--pv-accent); color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center; gap:4px; box-shadow:0 1px 4px rgba(0,0,0,.3); }
  .__pv-tag svg { flex:none; }
  .__pv-tag.miss { background:#636366; }
  .__pv-dropline { background:var(--pv-accent); border-radius:2px; box-shadow:0 0 0 1px rgba(255,255,255,.6); }
  .__pv-dropline::before, .__pv-dropline::after { content:''; position:absolute; width:7px; height:7px; border-radius:50%; background:var(--pv-accent); box-shadow:0 0 0 1.5px #fff; }
  .__pv-dropline.h { height:3px; } .__pv-dropline.h::before { left:-4px; top:-2px; } .__pv-dropline.h::after { right:-4px; top:-2px; }
  .__pv-dropline.v { width:3px; } .__pv-dropline.v::before { top:-4px; left:-2px; } .__pv-dropline.v::after { bottom:-4px; left:-2px; }
  .__pv-dropbox { border:2px dashed var(--pv-accent); background:rgba(10,132,255,.1); border-radius:4px; }
  .__pv-new { animation:__pvnew 1.6s ease-out; }
  @keyframes __pvnew { 0%, 40% { box-shadow:0 0 0 2px #0a84ff, 0 0 0 6px rgba(10,132,255,.35); } 100% { box-shadow:0 0 0 2px rgba(10,132,255,0), 0 0 0 6px rgba(10,132,255,0); } }
`;
function innerDoc(body) {
  // __PV_CONFIG__ is filled in by the panel (it needs the webview state), before any screen content.
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + INNER_CSS + '</style>' +
    '<script>(' + agentMain.toString() + ')(__PV_CONFIG__);</script></head><body>' +
    '<div class="app" id="__pv_app">\n' + body + '\n</div><div id="__pv_pick" hidden></div><div id="__pv_layer"></div></body></html>';
}

function frameHtml(body, state, project) {
  const p = escapeHtml(project);
  const config = { project: String(project), runState: state, icons: ICON, library: LIBRARY, inner: innerDoc(body) };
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
  .hidden, [hidden] { display:none !important; }
  /* the screen iframe would swallow pointer events in the middle of a drag */
  body.resizing iframe, body.dragging-lib iframe { pointer-events:none; }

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

  [hidden] { display:none !important; } /* rules like .toast { display:flex } must not show hidden elements */
  .toast { position:absolute; left:50%; bottom:40px; transform:translateX(-50%); z-index:90; width:max-content; max-width:calc(100% - 24px); box-sizing:border-box; display:flex; align-items:center; gap:10px; padding:7px 8px 7px 12px; border-radius:9px; background:var(--menu); border:1px solid var(--line); box-shadow:0 8px 24px var(--shadow); }
  .toast .tt { min-width:0; }
  .toast .tt b { font-weight:600; }
  .toast .tt small { display:block; color:var(--text2); font-size:11px; }
  .toast.err { border-color:#ff453a; }
  .toast button { flex:none; }
  .app iframe { flex:1; display:block; width:100%; height:100%; border:0; background:transparent; }
</style>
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
                    <div class="app" id="appArea"><iframe id="frame" sandbox="allow-scripts" title="App screen"></iframe></div>
                    <div class="homebar"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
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

<script>(${panelMain.toString()})(${scriptJson(config)});</script>
</body>
</html>`;
}

module.exports = { frameHtml, escapeHtml };
