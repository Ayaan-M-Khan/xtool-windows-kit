'use strict';
// The panel's own script: the toolbar, outline, inspector, Library and canvas around the phone.
// This is the only code with the VS Code API. The project's screen.html runs in a sandboxed iframe and
// reaches this code only through window messages from that iframe, which are treated as untrusted data.
// This function is stringified into the webview, so it must not use anything from module scope.
function panelMain(C) {
  const vscode = acquireVsCodeApi(); // kept in this closure: nothing else in the page can reach it
  const $ = (id) => document.getElementById(id);
  const store = {
    get(key, fallback) { const s = vscode.getState() || {}; return Object.prototype.hasOwnProperty.call(s, key) ? s[key] : fallback; },
    set(key, value) { const s = vscode.getState() || {}; s[key] = value; vscode.setState(s); }
  };
  const PROJECT = C.project;
  const I = C.icons;
  const LIBRARY = C.library;
  const DEVICES = {
    pro: { name: 'iPhone 17 Pro', w: 402, h: 874, frame: 28 },
    max: { name: 'iPhone 17 Pro Max', w: 440, h: 956, frame: 28 },
    se: { name: 'iPhone SE', w: 375, h: 667, frame: 42 }
  };
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2];
  const canvas = $('canvas'), scene = $('scene'), device = $('device'), screen = $('screen'), frame = $('frame');

  // ---------- helpers for untrusted data from the screen iframe ----------
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max || 300) : '');
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
  const strs = (v, n, max) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, max || 200)) : undefined);
  function cleanDesc(d) {
    if (!d || typeof d !== 'object') return null;
    const o = { kind: str(d.kind, 40) };
    if (d.swift) o.swift = str(d.swift, 300);
    if (d.file) o.file = str(d.file, 120);
    if (d.text) o.text = str(d.text, 200);
    if (d.role === 'title') o.role = 'title';
    const parts = strs(d.parts, 6), texts = strs(d.texts, 12), context = strs(d.context, 10);
    if (parts && parts.length) o.parts = parts;
    if (texts && texts.length) o.texts = texts;
    if (context && context.length) o.context = context;
    return o.swift || o.text || o.parts || o.texts ? o : null;
  }
  const toFrame = (m) => { try { frame.contentWindow.postMessage(m, '*'); } catch (_) { /* frame reloading */ } };

  // ---------- the screen iframe ----------
  // The screen's own key/value store (window.preview inside the iframe) lives in the webview state, apart
  // from the panel's settings, which start with "__" and which the screen cannot change.
  function screenState() {
    const s = vscode.getState() || {}, o = {};
    Object.keys(s).forEach((k) => { if (k.indexOf('__') !== 0) o[k] = s[k]; });
    return o;
  }
  const cfg = { state: screenState(), project: PROJECT, mode: store.get('__mode', 'live'), dark: !!store.get('__dark', false) };
  frame.srcdoc = C.inner.replace('__PV_CONFIG__', () => JSON.stringify(cfg).replace(/</g, '\\u003c'));

  // ---------- device, scheme, clock ----------
  function deviceKey() { const d = store.get('__device', 'pro'); return DEVICES[d] ? d : 'pro'; }
  function applyDevice() {
    const d = deviceKey();
    device.className = 'device ' + d;
    $('devName').textContent = DEVICES[d].name;
    tick();
    applyZoom();
    toFrame({ type: 'appTop', top: $('appArea').offsetTop });
  }
  function tick() {
    const t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AaPp][Mm]$/, '');
    const se = deviceKey() === 'se';
    $('sbL').textContent = se ? '' : t;
    $('sbC').textContent = se ? t : '';
  }
  setInterval(tick, 10000);
  function applyScheme() {
    const dark = !!store.get('__dark', false);
    screen.classList.toggle('dark', dark);
    $('scheme').classList.toggle('on', dark);
    $('scheme').title = dark ? 'Color scheme: Dark (click for Light)' : 'Color scheme: Light (click for Dark)';
    toFrame({ type: 'scheme', dark });
  }
  $('scheme').onclick = () => { store.set('__dark', !store.get('__dark', false)); applyScheme(); };

  // ---------- zoom ----------
  function zoomSetting() { return store.get('__zoom', 'fit'); }
  function fitScale() {
    const d = DEVICES[deviceKey()];
    const w = d.w + d.frame + 80, h = d.h + d.frame + 36 + (deviceKey() === 'se' ? 190 : 0);
    const s = Math.min((canvas.clientWidth - 80) / w, (canvas.clientHeight - 72) / h, 1);
    return Math.max(0.2, s);
  }
  function scale() { const z = zoomSetting(); return z === 'fit' ? fitScale() : z; }
  function applyZoom() {
    const s = scale();
    scene.style.zoom = s;
    $('zoomVal').textContent = Math.round(s * 100) + '%';
    $('zoomFit').classList.toggle('on', zoomSetting() === 'fit');
  }
  function stepZoom(dir) {
    const s = scale();
    let next = s;
    if (dir > 0) { for (let i = 0; i < ZOOMS.length; i++) if (ZOOMS[i] > s + 0.001) { next = ZOOMS[i]; break; } }
    else { for (let j = ZOOMS.length - 1; j >= 0; j--) if (ZOOMS[j] < s - 0.001) { next = ZOOMS[j]; break; } }
    store.set('__zoom', next); applyZoom();
  }
  $('zoomIn').onclick = () => stepZoom(1);
  $('zoomOut').onclick = () => stepZoom(-1);
  $('zoomFit').onclick = $('zoomVal').onclick = () => { store.set('__zoom', 'fit'); applyZoom(); };
  if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(applyZoom)).observe(canvas, { box: 'border-box' });
  else window.addEventListener('resize', applyZoom);

  // ---------- panes: show/hide, and drag the dividers to resize ----------
  const main = $('main');
  const PANES = {
    left: { el: $('outline'), sash: $('sashL'), btn: $('toggleLeft'), show: '__left', width: '__leftW', def: 208, min: 150, dir: 1 },
    right: { el: $('inspector'), sash: $('sashR'), btn: $('toggleRight'), show: '__right', width: '__rightW', def: 236, min: 200, dir: -1 }
  };
  const MAX_PANE = 520, MIN_CANVAS = 240, CANVAS_ROOM = 540;
  function paneWidth(side) {
    const p = PANES[side], w = Number(store.get(p.width, p.def));
    return isFinite(w) && w > 0 ? Math.round(Math.max(p.min, Math.min(MAX_PANE, w))) : p.def;
  }
  function paneShown(side) {
    // Until you show or hide a panel yourself, it shows when the view is wide enough (judged at the default widths,
    // so widening one panel never hides the other).
    const room = window.innerWidth - CANVAS_ROOM;
    const fits = side === 'left' ? room >= PANES.left.def : room >= PANES.left.def + PANES.right.def;
    return !!store.get(PANES[side].show, fits);
  }
  function setPane(side, w, keepSash) {
    const p = PANES[side], shown = w > 0;
    p.el.classList.toggle('hidden', !shown);
    p.sash.classList.toggle('hidden', !shown && !keepSash);
    p.btn.classList.toggle('on', shown);
    if (shown) { p.el.style.width = w + 'px'; p.sash.setAttribute('aria-valuenow', String(w)); }
  }
  function applyPanes() {
    let l = paneShown('left') ? paneWidth('left') : 0, r = paneShown('right') ? paneWidth('right') : 0;
    // In a narrow view, keep room for the canvas: narrow the inspector, then the outline, down to their minimums.
    let over = l + r + MIN_CANVAS - main.clientWidth;
    if (over > 0 && r) { const dr = Math.min(over, r - PANES.right.min); r -= dr; over -= dr; }
    if (over > 0 && l) { l -= Math.min(over, l - PANES.left.min); }
    setPane('left', l); setPane('right', r);
    applyZoom();
  }
  function maxWidth(side) {
    const other = PANES[side === 'left' ? 'right' : 'left'].el;
    const otherW = other.classList.contains('hidden') ? 0 : other.getBoundingClientRect().width;
    return Math.max(PANES[side].min, Math.min(MAX_PANE, main.clientWidth - MIN_CANVAS - otherW));
  }
  PANES.left.btn.onclick = () => { store.set('__left', !paneShown('left')); applyPanes(); };
  PANES.right.btn.onclick = () => { store.set('__right', !paneShown('right')); applyPanes(); };
  Object.keys(PANES).forEach((side) => {
    const p = PANES[side], sash = p.sash;
    let drag = null, hotTimer = 0;
    sash.setAttribute('aria-valuemin', String(p.min));
    sash.setAttribute('aria-valuemax', String(MAX_PANE));
    // Highlight after a short hover, like VS Code's dividers. Also arm on pointermove: after a drag the browser
    // can miss the pointer leaving into the screen's iframe, and then sends no pointerenter on the way back.
    const armHot = () => { if (drag || hotTimer || sash.classList.contains('hot')) return; hotTimer = setTimeout(() => { hotTimer = 0; sash.classList.add('hot'); }, 250); };
    const disarmHot = () => { clearTimeout(hotTimer); hotTimer = 0; };
    p.unhot = () => { disarmHot(); if (!drag) sash.classList.remove('hot'); };
    sash.addEventListener('pointerenter', armHot);
    sash.addEventListener('pointerleave', () => { disarmHot(); if (!drag) sash.classList.remove('hot'); });
    sash.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      sash.setPointerCapture(e.pointerId);
      closeMenu();
      drag = { x: e.clientX, w: p.el.getBoundingClientRect().width, max: maxWidth(side), width: 0, collapsed: false, moved: false };
      sash.classList.add('drag');
      document.body.classList.add('resizing');
    });
    sash.addEventListener('pointermove', (e) => {
      if (!drag) { armHot(); return; }
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 2) drag.moved = true;
      if (!drag.moved) return;
      const raw = drag.w + p.dir * dx;
      // Drag a panel well past its minimum width and it closes, like Xcode; drag back out to reopen it.
      drag.collapsed = raw < p.min / 2;
      drag.width = Math.round(Math.max(p.min, Math.min(drag.max, raw)));
      setPane(side, drag.collapsed ? 0 : drag.width, true);
    });
    function end() {
      if (!drag) return;
      const d = drag; drag = null;
      disarmHot();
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
    sash.addEventListener('dblclick', () => { store.set(p.width, p.def); applyPanes(); });
    sash.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 40 : 10;
      let delta;
      if (e.key === 'ArrowLeft') delta = -step * p.dir;
      else if (e.key === 'ArrowRight') delta = step * p.dir;
      else return;
      e.preventDefault();
      const w = Math.max(p.min, Math.min(maxWidth(side), p.el.getBoundingClientRect().width + delta));
      store.set(p.width, Math.round(w));
      applyPanes();
    });
  });
  window.addEventListener('resize', applyPanes);

  // ---------- modes ----------
  function applyMode() {
    const m = store.get('__mode', 'live');
    $('modeLive').classList.toggle('on', m === 'live');
    $('modeSelect').classList.toggle('on', m === 'select');
    toFrame({ type: 'mode', mode: m });
  }
  $('modeLive').onclick = () => { store.set('__mode', 'live'); applyMode(); };
  $('modeSelect').onclick = () => { store.set('__mode', 'select'); applyMode(); };

  // ---------- outline (rows come from the screen iframe) ----------
  let rows = [], selectedId = 0, selInfo = null, hoverId = 0;
  const collapsed = new Set();
  const GLYPH = { Screen: 'g-screen', VStack: 'g-stack', HStack: 'g-stack', ZStack: 'g-stack', Text: 'g-text', TextField: 'g-text', Button: 'g-button', Image: 'g-image', List: 'g-list' };
  const GLYPH_TEXT = { VStack: 'V', HStack: 'H', ZStack: 'Z', Text: 'T', TextField: 'F', Button: 'B', List: 'L' };
  const tree = $('tree');
  function buildOutline() {
    const scroll = tree.scrollTop;
    tree.textContent = '';
    const q = $('filter').value.trim().toLowerCase();
    let hideBelow = -1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!q && hideBelow >= 0) { if (r.depth > hideBelow) continue; hideBelow = -1; }
      const open = r.n > 0 && !collapsed.has(r.id);
      if (!q && r.n > 0 && !open) hideBelow = r.depth;
      if (q && r.label.toLowerCase().indexOf(q) < 0) continue;
      const row = document.createElement('div');
      row.className = 'row' + (r.id === selectedId ? ' sel' : '') + (open ? ' open' : '');
      row.style.paddingLeft = (4 + (q ? 0 : r.depth) * 14) + 'px';
      const tw = document.createElement('span'); tw.className = 'tw';
      if (r.n > 0 && !q) {
        tw.innerHTML = I.chevron;
        tw.onclick = (e) => { e.stopPropagation(); if (collapsed.has(r.id)) collapsed.delete(r.id); else collapsed.add(r.id); buildOutline(); };
      }
      const g = document.createElement('span'); g.className = 'glyph ' + (GLYPH[r.kind] || 'g-view'); g.textContent = GLYPH_TEXT[r.kind] || '';
      const l = document.createElement('span'); l.className = 'lbl'; l.textContent = r.label;
      row.append(tw, g, l);
      row.onclick = () => toFrame({ type: 'select', id: r.id });
      row.ondblclick = () => toFrame({ type: 'reveal', id: r.id });
      row.onmouseenter = () => toFrame({ type: 'hover', id: r.id });
      row.onmouseleave = () => toFrame({ type: 'hover', id: 0 });
      tree.appendChild(row);
    }
    tree.scrollTop = scroll;
  }
  $('filter').oninput = buildOutline;

  // ---------- jump bar ----------
  function buildJump() {
    const jump = $('jump'); jump.textContent = '';
    const parts = [PROJECT, '.preview', 'screen.html', PROJECT + ' Scene'].concat(selInfo && selectedId ? selInfo.chain : []);
    parts.forEach((t, i) => {
      if (i) { const c = document.createElement('span'); c.innerHTML = I.chevron; c.style.opacity = '.6'; jump.appendChild(c); }
      const s = document.createElement('span'); s.className = 'crumb'; s.textContent = t; jump.appendChild(s);
    });
  }

  // ---------- inspector (values measured inside the iframe) ----------
  function prop(labelText, value, swatch) {
    const d = document.createElement('div'); d.className = 'prop';
    const l = document.createElement('label'); l.textContent = labelText; d.appendChild(l);
    const v = document.createElement('div'); v.className = 'val';
    if (swatch !== undefined) { const s = document.createElement('i'); s.className = 'swatch'; s.style.background = /^(rgba\([\d.,]+\)|transparent)$/.test(swatch) ? swatch : 'transparent'; v.appendChild(s); }
    const t = document.createElement('span'); t.textContent = value; v.appendChild(t);
    d.appendChild(v); return d;
  }
  function pair(labelText, a, b, an, bn) {
    const d = document.createElement('div'); d.className = 'prop';
    const l = document.createElement('label'); l.textContent = labelText; d.appendChild(l);
    const g = document.createElement('div'); g.className = 'pair';
    [[a, an], [b, bn]].forEach((x) => {
      const w = document.createElement('div');
      const v = document.createElement('div'); v.className = 'val'; v.textContent = x[0];
      const s = document.createElement('small'); s.textContent = x[1];
      w.append(v, s); g.appendChild(w);
    });
    d.appendChild(g); return d;
  }
  function section(title, list) {
    const s = document.createElement('div'); s.className = 'sec';
    const h = document.createElement('h4'); h.textContent = title; s.appendChild(h);
    list.forEach((r) => s.appendChild(r));
    return s;
  }
  function refreshInspector() {
    const insp = $('inspector');
    insp.textContent = '';
    const o = selectedId ? selInfo : null;
    if (!o) {
      const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No Selection'; insp.appendChild(e);
      const n0 = document.createElement('div'); n0.className = 'note'; n0.textContent = 'Pick Selectable at the bottom of the canvas and click an element, or click a row in the outline.';
      insp.appendChild(n0);
      return;
    }
    const title = document.createElement('div'); title.className = 'insp-title'; title.textContent = str(o.title, 80); insp.appendChild(title);
    if (linkOn && o.kind !== 'Screen') {
      const cs0 = document.createElement('div'); cs0.className = 'sec codesec';
      const h0 = document.createElement('h4'); h0.textContent = 'Code'; cs0.appendChild(h0);
      const sl = selLink && selLink.id === selectedId ? selLink : null;
      const where = document.createElement('div'); where.className = 'where';
      const ws = document.createElement('span');
      ws.textContent = !sl || sl.pending ? 'Looking for the SwiftUI code…' : sl.found ? sl.file + ', line ' + sl.line : 'No SwiftUI code matches this element. Add data-swift="…" to it in screen.html to link it.';
      if (sl && !sl.pending && !sl.found) ws.style.whiteSpace = 'normal';
      where.appendChild(ws);
      if (sl && sl.found) {
        const go = document.createElement('button'); go.className = 'linkbtn'; go.innerHTML = I.code; go.appendChild(document.createTextNode('Show'));
        go.title = 'Open the code in the editor (or double-click the element)';
        go.onclick = () => { if (selDesc) vscode.postMessage({ type: 'reveal', desc: selDesc }); };
        where.appendChild(go);
      }
      cs0.appendChild(where);
      if (sl && sl.found && sl.code) { const pre = document.createElement('pre'); pre.textContent = sl.code; cs0.appendChild(pre); }
      insp.appendChild(cs0);
    }
    if (o.text && typeof o.text === 'object') {
      const t = o.text, c = t.color || {};
      insp.appendChild(section(t.button ? 'Button' : 'Text', [
        prop('Content', str(t.content)), prop('Font', str(t.font, 40)), prop('Weight', str(t.weight, 40)),
        prop('Color', str(c.text, 40), str(c.css, 60)), prop('Alignment', str(t.align, 20))
      ]));
    }
    const bg = o.bg || {};
    insp.appendChild(section('View', [prop('Background', str(bg.text, 40), str(bg.css, 60)), prop('Corner Radius', str(o.radius, 20)), prop('Opacity', str(o.opacity, 10))]));
    const f = Array.isArray(o.frame) ? o.frame.map(num) : [0, 0, 0, 0];
    insp.appendChild(section('Frame', [pair('Position', String(f[0]), String(f[1]), 'X', 'Y'), pair('Size', String(f[2]), String(f[3]), 'Width', 'Height')]));
    const n = document.createElement('div'); n.className = 'note';
    n.textContent = 'Read-only. These values come from the HTML lookalike; change the SwiftUI code to change the real app. Drag views from the Library (+) onto the phone to add them.';
    insp.appendChild(n);
  }

  // ---------- links between the preview and the SwiftUI code ----------
  let linkOn = !!store.get('__link', true);
  let hoverLink = null, selLink = null, selDesc = null, linkSeq = 0, hoverTimer = 0;
  function sendTags() {
    const t = (l, miss) => (l && !l.pending ? { id: l.id, text: l.found ? l.file + ':' + l.line : 'No matching code', miss: !l.found } : null);
    toFrame({ type: 'tags', hover: linkOn ? t(hoverLink) : null, sel: linkOn && selLink && selLink.found ? t(selLink) : null });
  }
  function onHovered(id, desc) {
    hoverId = id;
    if (!linkOn) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      const seq = ++linkSeq;
      hoverLink = id ? (desc ? { id, seq, pending: true } : { id, seq, found: false }) : null;
      vscode.postMessage({ type: 'link', mode: 'hover', id: seq, desc: id ? desc : null });
      sendTags();
    }, id ? 60 : 150);
  }
  function onSelected(id, desc, info) {
    const changed = id !== selectedId;
    selectedId = id; selInfo = info; selDesc = desc;
    if (changed && linkOn) {
      const seq = ++linkSeq;
      selLink = id ? (desc ? { id, seq, pending: true } : { id, seq, found: false }) : null;
      vscode.postMessage({ type: 'link', mode: 'select', id: seq, desc: id ? desc : null, open: true });
      sendTags();
    }
    buildOutline(); buildJump(); refreshInspector();
  }
  function onLinkResult(m) {
    const target = m.mode === 'select' ? selLink : hoverLink;
    if (!target || target.seq !== m.id) return;
    target.pending = false; target.found = !!m.found; target.file = str(m.file, 120); target.line = num(m.line); target.code = str(m.code, 2000);
    sendTags();
    if (m.mode === 'select') refreshInspector();
  }
  function applyLink() {
    $('linkBtn').classList.toggle('on', linkOn);
    $('linkBtn').title = linkOn ? 'Link to code is on: pointing at an element highlights its SwiftUI code in blue, and the code highlights the element. Click to turn off.' : 'Link to code is off. Click to turn on.';
  }
  $('linkBtn').onclick = () => {
    linkOn = !linkOn; store.set('__link', linkOn); applyLink();
    hoverLink = selLink = null;
    vscode.postMessage({ type: 'link', mode: 'hover', desc: null });
    vscode.postMessage({ type: 'link', mode: 'select', desc: null });
    if (!linkOn) toFrame({ type: 'clearCode' });
    else if (selectedId) { const id = selectedId; selectedId = -1; onSelected(id, selDesc, selInfo); }
    sendTags();
    refreshInspector();
  };

  // ---------- toast ----------
  let toastTimer = 0;
  function toast(title, sub, action, err) {
    const t = $('toast'); t.textContent = ''; t.hidden = false; t.classList.toggle('err', !!err);
    const tt = document.createElement('div'); tt.className = 'tt';
    const b = document.createElement('b'); b.textContent = title; tt.appendChild(b);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; tt.appendChild(s); }
    t.appendChild(tt);
    if (action) { const a = document.createElement('button'); a.className = 'linkbtn ghost'; a.textContent = action.label; a.onclick = () => { t.hidden = true; action.run(); }; t.appendChild(a); }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, action ? 9000 : 4500);
  }

  // ---------- Library: drag views onto the phone ----------
  let libSel = LIBRARY[0] && LIBRARY[0].id;
  const libItem = (id) => LIBRARY.find((i) => i.id === id) || null;
  function glyphEl(item) { const g = document.createElement('span'); g.className = 'glyph'; g.style.background = item.color; g.textContent = item.glyph; return g; }
  function buildLibrary() {
    const list = $('libList'), q = $('libQ').value.trim().toLowerCase();
    let group = '';
    list.textContent = '';
    const shown = LIBRARY.filter((it) => !q || (it.name + ' ' + it.group + ' ' + it.swift + ' ' + it.about).toLowerCase().indexOf(q) >= 0);
    if (shown.length && !shown.some((it) => it.id === libSel)) libSel = shown[0].id;
    shown.forEach((it) => {
      if (it.group !== group) { group = it.group; const g = document.createElement('div'); g.className = 'lib-group'; g.textContent = group; list.appendChild(g); }
      const row = document.createElement('div'); row.className = 'lib-item' + (it.id === libSel ? ' sel' : ''); row.dataset.id = it.id;
      row.title = 'Drag onto the phone, or double-click to add it after the selected element';
      row.appendChild(glyphEl(it));
      const n = document.createElement('span'); n.textContent = it.name; row.appendChild(n);
      row.addEventListener('pointerdown', (e) => { if (e.button === 0) beginLibDrag(it, e, row); });
      row.addEventListener('dblclick', () => quickAdd(it));
      list.appendChild(row);
    });
    if (!shown.length) { const none = document.createElement('div'); none.className = 'lib-empty'; none.textContent = 'No views match.'; list.appendChild(none); }
    showLibDetail(shown.length ? libItem(libSel) : null);
  }
  function showLibDetail(it) {
    const d = $('libDetail'); d.textContent = '';
    if (!it) return;
    const h = document.createElement('h3'); h.textContent = it.name; d.appendChild(h);
    const p = document.createElement('p'); p.textContent = it.about; d.appendChild(p);
    const pre = document.createElement('pre'); pre.textContent = it.swift; d.appendChild(pre);
    const hint = document.createElement('div'); hint.className = 'hint';
    hint.textContent = 'Drag it onto the phone: a blue line shows where it goes. It is added to your SwiftUI code at the matching place, and to the preview.';
    d.appendChild(hint);
  }
  function openLibrary() {
    const lib = $('lib');
    lib.classList.remove('hidden', 'dragging');
    $('libBtn').classList.add('on');
    buildLibrary();
    const r = $('libBtn').getBoundingClientRect();
    lib.style.top = (r.bottom + 6) + 'px';
    lib.style.left = Math.max(8, Math.min(window.innerWidth - lib.offsetWidth - 8, r.right - lib.offsetWidth)) + 'px';
    $('libQ').focus(); $('libQ').select();
  }
  function closeLibrary() { $('lib').classList.add('hidden'); $('libBtn').classList.remove('on'); }
  function toggleLibrary() { if ($('lib').classList.contains('hidden')) openLibrary(); else closeLibrary(); }
  $('libBtn').onclick = (e) => { e.stopPropagation(); toggleLibrary(); };
  $('libQ').oninput = buildLibrary;
  $('libQ').addEventListener('keydown', (e) => {
    const rowsEl = [].slice.call($('libList').querySelectorAll('.lib-item'));
    const i = rowsEl.findIndex((r) => r.dataset.id === libSel);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = rowsEl[Math.max(0, Math.min(rowsEl.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { libSel = next.dataset.id; buildLibrary(); const s = $('libList').querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter' && libSel) { e.preventDefault(); quickAdd(libItem(libSel)); }
  });
  document.addEventListener('pointerdown', (e) => {
    const lib = $('lib');
    if (!lib.classList.contains('hidden') && !lib.contains(e.target) && !$('libBtn').contains(e.target)) closeLibrary();
  });

  // A drag starts here in the panel. The pointer is captured, so moves over the phone still come here (not into the
  // iframe); the panel asks the iframe where a drop would go and draws nothing itself but the ghost.
  let libDrag = null, spot = null, spotSeq = 0, dropReq = 0, pendingDrop = null;
  function beginLibDrag(item, e, row) {
    e.preventDefault();
    try { row.setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
    libSel = item.id;
    [].forEach.call($('libList').querySelectorAll('.lib-item'), (r) => r.classList.toggle('sel', r.dataset.id === item.id));
    showLibDetail(item);
    libDrag = { item, x: e.clientX, y: e.clientY, started: false };
    spot = null;
  }
  function frameXY(x, y) {
    const r = frame.getBoundingClientRect();
    if (!r.width || x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    const k = frame.clientWidth / r.width; // undo the canvas zoom
    return { x: (x - r.left) * k, y: (y - r.top) * k };
  }
  window.addEventListener('pointermove', (e) => {
    if (!libDrag) return;
    if (!libDrag.started) {
      if (Math.abs(e.clientX - libDrag.x) + Math.abs(e.clientY - libDrag.y) < 5) return;
      libDrag.started = true;
      $('lib').classList.add('dragging');
      document.body.classList.add('dragging-lib');
      const g = document.createElement('div'); g.className = 'ghost';
      g.appendChild(glyphEl(libDrag.item)); g.appendChild(document.createTextNode(libDrag.item.name));
      document.body.appendChild(g); libDrag.ghost = g;
    }
    libDrag.ghost.style.left = e.clientX + 'px'; libDrag.ghost.style.top = e.clientY + 'px';
    const p = frameXY(e.clientX, e.clientY);
    if (!p) spot = null;
    toFrame(p ? { type: 'dragOver', seq: ++spotSeq, x: p.x, y: p.y, name: libDrag.item.name } : { type: 'dragOver', seq: ++spotSeq, none: true });
    document.body.classList.toggle('nodrop', !p);
  });
  window.addEventListener('pointerup', (e) => {
    if (!libDrag) return;
    if (!libDrag.started) { libDrag = null; return; } // a click: just shows the item
    const p = frameXY(e.clientX, e.clientY);
    endLibDrag(!!p && !!spot);
  });
  window.addEventListener('blur', () => { if (libDrag && document.activeElement !== frame) endLibDrag(false); });
  function endLibDrag(commit) {
    const d = libDrag, s = spot;
    libDrag = null; spot = null;
    if (d && d.ghost) d.ghost.remove();
    document.body.classList.remove('dragging-lib', 'nodrop');
    $('lib').classList.remove('dragging');
    if (commit && d && s) { closeLibrary(); dropItem(d.item, s); }
    else toFrame({ type: 'dragEnd' });
  }
  function onSpot(m) {
    if (num(m.seq) !== spotSeq) return; // an old answer
    if (!m.ok) { spot = null; if (libDrag) document.body.classList.add('nodrop'); return; }
    spot = {
      placement: m.placement === 'before' || m.placement === 'after' ? m.placement : 'inside',
      targets: Array.isArray(m.targets) ? m.targets.slice(0, 10).map((t) => cleanDesc(t) || { kind: str(t && t.kind, 40) }) : [],
      anchor: str(m.anchor, 200)
    };
    if (libDrag) document.body.classList.remove('nodrop');
    if (quickPending) { const item = quickPending; quickPending = null; dropItem(item, spot); spot = null; }
  }
  function dropItem(item, s) {
    pendingDrop = { id: ++dropReq, item };
    toFrame({ type: 'dragEnd', reqId: dropReq });
    vscode.postMessage({
      type: 'drop', reqId: dropReq, itemId: item.id, targets: s.targets, placement: s.placement,
      htmlAnchor: s.anchor && s.placement !== 'inside' ? { text: s.anchor } : null
    });
    toast('Adding ' + item.name + '…');
  }
  let quickPending = null;
  function quickAdd(item) {
    if (!item) return;
    closeLibrary();
    quickPending = item;
    toFrame(selectedId ? { type: 'dragOver', seq: ++spotSeq, id: selectedId, placement: 'after', name: item.name } : { type: 'dragOver', seq: ++spotSeq, x: 1, y: frame.clientHeight - 2, name: item.name });
  }
  function onDropResult(m) {
    const p = pendingDrop;
    if (!p || p.id !== m.reqId) return;
    pendingDrop = null;
    if (!m.ok) { toast('Couldn’t add ' + p.item.name, str(m.message, 300), null, true); return; }
    if (!m.htmlWritten) toFrame({ type: 'insertLive', reqId: p.id, html: p.item.html, swift: p.item.swift, file: str(m.file, 120) });
    toast('Added ' + p.item.name + ' to ' + str(m.file, 120) + ':' + num(m.line),
      m.htmlWritten ? 'Also added to .preview/screen.html.' : 'Shown here until the preview reloads; screen.html is unchanged.',
      { label: 'Undo', run: () => vscode.postMessage({ type: 'undoDrop' }) });
  }
  function onUndoResult(m) {
    toFrame({ type: 'removeLive' });
    if (m.ok) toast('Removed the ' + str(m.name, 60));
  }

  // ---------- device menu ----------
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  $('devBtn').onclick = (e) => {
    e.stopPropagation();
    if (menu) { closeMenu(); return; }
    menu = document.createElement('div'); menu.className = 'menu';
    const h = document.createElement('div'); h.className = 'mh'; h.textContent = 'iOS Devices'; menu.appendChild(h);
    Object.keys(DEVICES).forEach((key) => {
      const b = document.createElement('button');
      b.innerHTML = '<span class="ck">' + (key === deviceKey() ? I.check : '') + '</span>';
      b.appendChild(document.createTextNode(DEVICES[key].name));
      b.onclick = () => { store.set('__device', key); closeMenu(); applyDevice(); };
      menu.appendChild(b);
    });
    menu.appendChild(document.createElement('hr'));
    const ed = document.createElement('button');
    ed.innerHTML = '<span class="ck"></span>';
    ed.appendChild(document.createTextNode('Edit Preview Source…'));
    ed.onclick = () => { closeMenu(); vscode.postMessage({ type: 'edit' }); };
    menu.appendChild(ed);
    document.body.appendChild(menu);
    const r = $('devBtn').getBoundingClientRect();
    menu.style.left = Math.max(6, r.left) + 'px';
    menu.style.top = (r.top - menu.offsetHeight - 6) + 'px';
  };
  document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); });
  canvas.addEventListener('click', (e) => { if (e.target === canvas || e.target.classList.contains('stage')) toFrame({ type: 'select', id: 0 }); });
  function onKey(key) {
    if (key === 'Escape') {
      if (libDrag) { endLibDrag(false); return; }
      if (!$('lib').classList.contains('hidden')) { closeLibrary(); return; }
      closeMenu(); toFrame({ type: 'select', id: 0 });
    } else if (key === 'Library') toggleLibrary();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') onKey('Escape');
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l')) { e.preventDefault(); onKey('Library'); }
  });

  // ---------- run / activity ----------
  $('run').onclick = () => vscode.postMessage({ type: 'run' });
  function showRun(state) {
    const act = $('act'); act.textContent = '';
    const txt = { idle: 'Ready', running: 'Building and installing ' + PROJECT + ' on iPhone…', done: 'Finished installing ' + PROJECT + ' on iPhone', failed: 'Install failed. See the terminal for details.' }[state] || 'Ready';
    if (state === 'running') { const sp = document.createElement('i'); sp.className = 'spinner'; act.appendChild(sp); }
    if (state === 'failed') { const w = document.createElement('i'); w.innerHTML = I.warning; w.style.display = 'inline-flex'; act.appendChild(w); }
    const t = document.createElement('span'); t.textContent = txt; act.appendChild(t);
    if (state === 'done') { const tm = document.createElement('span'); tm.textContent = '|  Today at ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); tm.style.opacity = '.75'; act.appendChild(tm); }
    $('run').disabled = state === 'running';
  }

  // ---------- messages ----------
  // From the screen iframe: untrusted. Only display updates, the outline/selection state, and link look-ups
  // (which only read code) come from here; running, editing files and undo are started by the panel's own UI.
  function fromScreen(m) {
    switch (m.type) {
      case 'pointerIn': Object.keys(PANES).forEach((s) => PANES[s].unhot && PANES[s].unhot()); break;
      case 'ready': applyMode(); applyScheme(); toFrame({ type: 'appTop', top: $('appArea').offsetTop }); sendTags(); break;
      case 'tree':
        rows = Array.isArray(m.rows) ? m.rows.slice(0, 3000).map((r) => ({ id: num(r.id), depth: Math.min(60, num(r.depth)), kind: str(r.kind, 40), label: str(r.label, 120), n: num(r.n) })) : [];
        if (selectedId && !rows.some((r) => r.id === selectedId)) onSelected(0, null, null);
        else buildOutline();
        break;
      case 'selected': onSelected(num(m.id), cleanDesc(m.desc), m.info && typeof m.info === 'object' ? m.info : null); break;
      case 'info': if (num(m.id) === selectedId) { selInfo = m.info && typeof m.info === 'object' ? m.info : null; buildJump(); if (!$('inspector').matches(':hover')) refreshInspector(); } break;
      case 'hovered': onHovered(num(m.id), cleanDesc(m.desc)); break;
      case 'reveal': {
        const d = cleanDesc(m.desc);
        if (d) vscode.postMessage({ type: 'reveal', desc: d });
        else toast('No SwiftUI code matches this element.', 'Give it a data-swift="…" attribute in screen.html to link it.', null, true);
        break;
      }
      case 'spot': onSpot(m); break;
      case 'codeFound': if (m.source === 'reveal' && !num(m.n)) toast('Nothing in the preview shows that code.', 'The preview links code to elements by their text.', null, true); break;
      case 'key': onKey(m.key === 'Escape' ? 'Escape' : m.key === 'Library' ? 'Library' : ''); break;
      case 'store': {
        const k = str(m.key, 100);
        if (!k || k.indexOf('__') === 0) break;
        let size = 0;
        try { size = JSON.stringify(m.value).length; } catch (_) { break; }
        if (size <= 512 * 1024) store.set(k, m.value);
        break;
      }
    }
  }
  // From the extension.
  function fromHost(m) {
    switch (m.type) {
      case 'runStatus': showRun(m.state); break;
      case 'linkResult': onLinkResult(m); break;
      case 'codeFocus':
        if (!linkOn) break;
        toFrame({ type: 'codeFocus', source: str(m.source, 10), clear: !!m.clear, name: str(m.name, 40), leaf: !!m.leaf, texts: strs(m.texts, 60), patterns: strs(m.patterns, 30, 600), file: str(m.file, 120), line: num(m.line) });
        break;
      case 'dropResult': onDropResult(m); break;
      case 'undoResult': onUndoResult(m); break;
      case 'showLibrary': openLibrary(); break;
    }
  }
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
    if (e.source === frame.contentWindow) { if (m.__pv === 1) fromScreen(m); return; }
    // The extension's messages arrive from the webview host, never from a frame inside this page.
    if (e.source === null || e.source === window.parent || e.source === window) fromHost(m);
  });

  // ---------- start ----------
  showRun(C.runState);
  applyScheme();
  applyLink();
  applyMode();
  applyPanes();
  applyDevice();
  buildOutline();
  buildJump();
  refreshInspector();
}

module.exports = { panelMain };
