'use strict';
// Runs INSIDE the sandboxed iframe, next to the project's screen.html (which is untrusted).
// It has no VS Code API. It builds the outline, measures elements, answers hit tests and draws the
// selection, hover, link and drop overlays, and talks to the panel with plain-data postMessage.
// Everything it sends is treated by the panel as untrusted data.
// This function is stringified into the iframe, so it must not use anything from module scope.
function agentMain(C) {
  var state = C.state && typeof C.state === 'object' ? C.state : {};
  function post(m) { m.__pv = 1; try { parent.postMessage(m, '*'); } catch (_) { /* unserializable */ } }

  // Small key/value store for the screen; the panel keeps it in the webview state.
  window.preview = {
    get: function (key, fallback) {
      return Object.prototype.hasOwnProperty.call(state, key) ? JSON.parse(JSON.stringify(state[key])) : fallback;
    },
    set: function (key, value) {
      var v;
      try { v = JSON.parse(JSON.stringify(value === undefined ? null : value)); } catch (_) { return; }
      state[key] = v;
      post({ type: 'store', key: String(key), value: v });
    }
  };

  var appRoot, layer, pick, boxes = {};
  var PROJECT = String(C.project || 'App');
  var mode = C.mode === 'select' ? 'select' : 'live';
  var appTop = 54;
  var selected = null, hovered = null;
  var tags = { hover: null, sel: null };
  var codeMatches = [], codeLabel = '', codeSource = '', codeTimer = 0;
  var spot = null, spotName = '';
  var pendingDrops = {}, lastLive = null;
  var LEAF_KINDS = { Text: 1, Button: 1, Label: 1, Toggle: 1, TextField: 1, Slider: 1, Stepper: 1, ProgressView: 1, Image: 1, Circle: 1, RoundedRectangle: 1, Rectangle: 1, Divider: 1, Spacer: 1 };

  // ---------- ids for elements (the panel only ever sees numbers) ----------
  var ids = new WeakMap(), byId = new Map(), nextId = 1;
  function idOf(el) { if (!el) return 0; var i = ids.get(el); if (!i) { i = nextId++; ids.set(el, i); } byId.set(i, el); return i; }
  function elOf(i) { var el = byId.get(i); return el && el.isConnected && appRoot.contains(el) ? el : null; }

  // ---------- element model (SwiftUI-style names) ----------
  function isShown(el) { var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
  function kids(el) {
    if (el.tagName.toLowerCase() === 'svg' || el.tagName === 'BUTTON') return [];
    if (el.dataset && LEAF_KINDS[el.dataset.kind]) return [];
    var out = [];
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i], t = c.tagName;
      if (t === 'STYLE' || t === 'SCRIPT' || t === 'TEMPLATE' || t === 'BR') continue;
      if (isShown(c)) out.push(c);
    }
    return out;
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function ownText(el) { return norm(el.textContent); }
  function kind(el) {
    if (el === appRoot) return 'Screen';
    if (el.dataset && el.dataset.kind) return String(el.dataset.kind).slice(0, 40);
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
    if (el.dataset && el.dataset.name) return String(el.dataset.name).slice(0, 80);
    var k = kind(el);
    if (k === 'Screen') return PROJECT;
    if (k === 'Text' || k === 'Button') { var s = ownText(el); return k + ' "' + (s.length > 26 ? s.slice(0, 25) + '…' : s) + '"'; }
    return k;
  }
  function isLeafish(el) { return kids(el).length === 0 || el.tagName === 'BUTTON' || !!LEAF_KINDS[el.dataset && el.dataset.kind]; }
  function leafTexts(el, max) {
    var out = [];
    (function walk(n) {
      if (out.length >= max) return;
      var ks = kids(n);
      if (!ks.length || n.tagName === 'BUTTON') { var t = ownText(n); if (t && t.length <= 200 && out.indexOf(t) < 0) out.push(t); return; }
      for (var i = 0; i < ks.length; i++) walk(ks[i]);
    })(el);
    return out;
  }
  // What the extension needs to find an element's SwiftUI code.
  function describe(el) {
    if (!el || el === appRoot || !el.isConnected) return null;
    var d = { kind: kind(el) };
    var sw = el.getAttribute('data-swift'); if (sw) d.swift = sw.slice(0, 300);
    var sf = el.getAttribute('data-swift-file'); if (sf) d.file = sf.slice(0, 120);
    if (isLeafish(el)) {
      var t = norm(ownText(el) || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '');
      if (t) d.text = t.slice(0, 200);
      if (kids(el).length) d.parts = leafTexts(el, 6);
      var cs = getComputedStyle(el);
      if (parseFloat(cs.fontSize) >= 28 && parseInt(cs.fontWeight, 10) >= 600) d.role = 'title';
      for (var a = el.parentElement, hops = 0; a && a !== appRoot && hops < 4; a = a.parentElement, hops++) {
        var ctx = leafTexts(a, 10);
        if (ctx.length > 1) { d.context = ctx; break; }
      }
    } else {
      d.texts = leafTexts(el, 12);
    }
    return (d.swift || d.text || (d.parts && d.parts.length) || (d.texts && d.texts.length)) ? d : null;
  }

  // ---------- outline ----------
  function sendTree() {
    var rows = [], fresh = new Map();
    (function walk(el, depth) {
      if (rows.length >= 3000) return;
      var ks = kids(el), id = idOf(el);
      fresh.set(id, el);
      rows.push({ id: id, depth: depth, kind: kind(el), label: label(el), n: ks.length });
      for (var i = 0; i < ks.length; i++) walk(ks[i], depth + 1);
    })(appRoot, 0);
    byId = fresh;
    if (selected && !selected.isConnected) setSelected(null);
    post({ type: 'tree', rows: rows });
  }

  // ---------- inspector data ----------
  var WEIGHTS = { 100: 'Ultralight', 200: 'Thin', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Heavy', 900: 'Black' };
  function colorVal(c) {
    var n = (String(c).match(/[0-9.]+/g) || []).map(Number);
    if (n.length < 3) return { text: String(c), css: '' };
    var a = n.length > 3 ? n[3] : 1;
    if (a === 0) return { text: 'Clear', css: 'transparent' };
    var h = '#' + n.slice(0, 3).map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase();
    return { text: h + (a < 1 ? '  ' + Math.round(a * 100) + '%' : ''), css: 'rgba(' + n.slice(0, 3).map(Math.round).join(',') + ',' + a + ')' };
  }
  function info(el) {
    if (!el) return null;
    var k = kind(el), cs = getComputedStyle(el), o = { kind: k, title: k === 'Screen' ? PROJECT : k };
    var text = ownText(el);
    if (text && k !== 'Screen' && kids(el).length === 0) {
      o.text = {
        content: text.slice(0, 300),
        font: 'System ' + Math.round(parseFloat(cs.fontSize)) + ' pt',
        weight: WEIGHTS[Math.round(parseInt(cs.fontWeight, 10) / 100) * 100] || String(cs.fontWeight),
        color: colorVal(cs.color),
        align: cs.textAlign === 'center' ? 'Center' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'Trailing' : 'Leading',
        button: k === 'Button'
      };
    }
    var rawRadius = cs.borderTopLeftRadius, radius = parseFloat(rawRadius) || 0, isPct = rawRadius.indexOf('%') >= 0;
    var circle = isPct ? radius >= 50 : (radius > 0 && radius * 2 >= Math.min(el.offsetWidth, el.offsetHeight));
    o.bg = colorVal(cs.backgroundColor);
    o.radius = circle ? 'Circle' : isPct ? Math.round(radius / 100 * Math.min(el.offsetWidth, el.offsetHeight)) + ' pt' : Math.round(radius) + ' pt';
    o.opacity = Math.round(parseFloat(cs.opacity) * 100) + '%';
    var r = el.getBoundingClientRect();
    o.frame = [Math.round(r.left), Math.round(r.top + appTop), Math.round(r.width), Math.round(r.height)];
    var chain = [];
    for (var a = el; a && a !== appRoot; a = a.parentElement) chain.unshift(label(a));
    o.chain = chain.slice(-12);
    return o;
  }
  function setSelected(el) {
    selected = el;
    lastInfo = '';
    post({ type: 'selected', id: el ? idOf(el) : 0, desc: el ? describe(el) : null, info: info(el) });
  }
  var lastInfo = '';
  setInterval(function () {
    if (!selected) return;
    var i = info(selected), s = JSON.stringify(i);
    if (s !== lastInfo) { lastInfo = s; post({ type: 'info', id: idOf(selected), info: i }); }
  }, 700);
  function setHovered(el) {
    if (el === hovered) return;
    hovered = el;
    post({ type: 'hovered', id: el ? idOf(el) : 0, desc: el && el !== appRoot ? describe(el) : null });
  }

  // ---------- hit testing ----------
  function selectable(el) {
    if (!el || !appRoot.contains(el)) return null;
    var svg = el.closest && el.closest('svg'); if (svg && appRoot.contains(svg)) el = svg;
    var btn = el.closest && el.closest('button'); if (btn && appRoot.contains(btn)) el = btn;
    // Inside a view marked as one control (data-kind="Toggle"…), pick the control.
    for (var a = el; a && a !== appRoot; a = a.parentElement) if (a.dataset && LEAF_KINDS[a.dataset.kind]) el = a;
    return el;
  }
  function elementAt(x, y) {
    var was = pick.style.display;
    pick.style.display = 'none';
    var el = document.elementFromPoint(x, y);
    pick.style.display = was;
    return el && appRoot.contains(el) ? selectable(el) : null;
  }

  // ---------- code -> preview ----------
  function textMatcher(m) {
    var res = [];
    (m.patterns || []).forEach(function (p) { try { res.push(new RegExp(p)); } catch (_) { /* skip */ } });
    var texts = m.texts || [];
    return function (t) {
      if (!t) return -1;
      var bare = t.replace(/^[^\p{L}\p{N}]+/u, '').trim();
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
        var k = match(ownText(el));
        if (k >= 0) { hits.push(el); keys[k] = 1; }
        return;
      }
      for (var i = 0; i < ks.length; i++) walk(ks[i]);
    })(appRoot);
    if (!hits.length) return [];
    if (m.leaf) return hits.slice(0, 24);
    var need = Object.keys(keys).length;
    for (var a = hits[0].parentElement; a && a !== appRoot; a = a.parentElement) {
      var seen = {};
      hits.forEach(function (h) { if (a.contains(h)) seen[match(ownText(h))] = 1; });
      if (Object.keys(seen).length >= need && (need > 1 || kids(a).length > 1)) return [a];
    }
    return [hits[0].parentElement || hits[0]];
  }

  // ---------- drops ----------
  function isRow(el) {
    if (!el || el === appRoot) return false;
    var cs = getComputedStyle(el);
    return cs.display.indexOf('flex') >= 0 && cs.flexDirection.indexOf('row') === 0 && kids(el).length > 1;
  }
  function spotAt(x, y) {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return null;
    var el = elementAt(x, y) || appRoot;
    if (el === appRoot) return { el: appRoot, placement: 'inside' };
    var r = el.getBoundingClientRect(), row = isRow(el.parentElement);
    if (!isLeafish(el)) {
      var f = row ? (x - r.left) / r.width : (y - r.top) / r.height;
      if (f > 0.22 && f < 0.78) return { el: el, placement: 'inside' };
    }
    var before = row ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
    return { el: el, placement: before ? 'before' : 'after' };
  }
  function spotInfo(s) {
    if (!s) return { ok: false };
    var targets = [];
    if (s.el !== appRoot) for (var a = s.el; a && a !== appRoot && targets.length < 10; a = a.parentElement) targets.push(describe(a) || { kind: kind(a) });
    var anchor = s.el !== appRoot && kids(s.el).length === 0 ? ownText(s.el).slice(0, 200) : '';
    var where = s.placement === 'inside' ? 'Inside ' + (s.el === appRoot ? PROJECT : label(s.el)) : (s.placement === 'before' ? 'Before ' : 'After ') + label(s.el);
    return { ok: true, placement: s.el === appRoot ? 'inside' : s.placement, targets: targets, anchor: anchor, where: where };
  }
  function insertLive(p, html, swift, file) {
    if (!p || !p.el.isConnected) return;
    var tpl = document.createElement('template'); tpl.innerHTML = String(html).trim();
    var node = tpl.content.firstElementChild;
    if (!node) return;
    node.setAttribute('data-swift', String(swift).split('\n')[0]);
    node.setAttribute('data-swift-file', String(file));
    if (p.placement === 'inside' || p.el === appRoot) p.el.appendChild(node);
    else p.el.parentNode.insertBefore(node, p.placement === 'before' ? p.el : p.el.nextSibling);
    node.classList.add('__pv-new');
    lastLive = node;
    if (mode === 'select') setSelected(node);
  }

  // ---------- overlays ----------
  function box(name, cls) {
    if (!boxes[name]) { var b = document.createElement('div'); b.className = cls; layer.appendChild(b); boxes[name] = b; }
    return boxes[name];
  }
  function place(b, el) {
    if (!el || !el.isConnected || !isShown(el)) { b.hidden = true; return false; }
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) { b.hidden = true; return false; }
    b.hidden = false;
    b.style.left = r.left + 'px'; b.style.top = r.top + 'px'; b.style.width = r.width + 'px'; b.style.height = r.height + 'px';
    return true;
  }
  var LINK_SVG = '<svg width="11" height="10" viewBox="0 0 16 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6.6 9.4l2.8-4.8"/><path d="M5.3 6.3L3.9 8.7a2.4 2.4 0 0 0 4.2 2.4l1.4-2.4"/><path d="M10.7 7.7l1.4-2.4a2.4 2.4 0 0 0-4.2-2.4L6.5 5.3"/></svg>';
  var PLUS_SVG = '<svg width="9" height="9" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 1.2v10.6M1.2 6.5h10.6"/></svg>';
  function tag(name, over, text, miss, plus) {
    var t = box(name, '__pv-tag');
    if (!over || over.hidden || !text) { t.hidden = true; return; }
    t.hidden = false;
    var key = text + (plus ? '+' : '');
    if (t.__k !== key) { t.__k = key; t.innerHTML = plus ? PLUS_SVG : LINK_SVG; t.appendChild(document.createTextNode(text)); }
    t.classList.toggle('miss', !!miss);
    t.style.left = over.style.left;
    t.style.top = over.style.top;
  }
  function frame() {
    var sel = box('sel', '__pv-sel');
    if (!sel.firstChild) for (var i = 0; i < 8; i++) sel.appendChild(document.createElement('i'));
    place(sel, selected);
    var hv = hovered && hovered !== selected && hovered !== appRoot ? hovered : null;
    var hb = box('hover', '__pv-hover');
    place(hb, hv);
    var hl = hv && tags.hover && tags.hover.id === idOf(hv) ? tags.hover : null;
    hb.classList.toggle('linked', !!(hl && !hl.miss));
    tag('hoverTag', hb, hl ? hl.text : '', hl && hl.miss);
    var sl = selected && tags.sel && tags.sel.id === idOf(selected) ? tags.sel : null;
    tag('selTag', sel, sl ? sl.text : '');
    for (var j = 0; j < Math.max(codeMatches.length, 24); j++) {
      var lb = boxes['link' + j];
      if (!lb && j >= codeMatches.length) break;
      lb = box('link' + j, '__pv-link');
      lb.classList.toggle('hovering', codeSource === 'hover');
      place(lb, j < codeMatches.length ? codeMatches[j] : null);
    }
    tag('codeTag', codeMatches.length ? boxes.link0 : null, codeLabel);
    var line = box('dropLine', '__pv-dropline'), db = box('dropBox', '__pv-dropbox');
    if (!spot || !spot.el.isConnected) { line.hidden = db.hidden = true; tag('dropTag', null, ''); }
    else {
      var r = spot.el.getBoundingClientRect(), si = spotInfo(spot);
      if (spot.placement === 'inside') {
        line.hidden = true; place(db, spot.el);
        tag('dropTag', db, 'Add ' + spotName + ' · ' + si.where, false, true);
      } else {
        db.hidden = true; line.hidden = false;
        var row = isRow(spot.el.parentElement);
        line.className = '__pv-dropline ' + (row ? 'v' : 'h');
        if (row) { line.style.left = (spot.placement === 'before' ? r.left - 2 : r.right - 1) + 'px'; line.style.top = r.top + 'px'; line.style.width = ''; line.style.height = r.height + 'px'; }
        else { line.style.left = r.left + 'px'; line.style.top = (spot.placement === 'before' ? r.top - 2 : r.bottom - 1) + 'px'; line.style.width = r.width + 'px'; line.style.height = ''; }
        tag('dropTag', line, si.where, false, true);
      }
    }
    requestAnimationFrame(frame);
  }

  // ---------- messages from the panel ----------
  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data || {};
    switch (m.type) {
      case 'mode': mode = m.mode === 'select' ? 'select' : 'live'; pick.hidden = mode !== 'select'; hovered = null; break;
      case 'scheme': document.documentElement.classList.toggle('dark', !!m.dark); break;
      case 'appTop': appTop = Number(m.top) || 0; break;
      case 'select': setSelected(m.id ? elOf(m.id) : null); break;
      case 'hover': setHovered(m.id ? elOf(m.id) : null); break;
      case 'tags': tags = { hover: m.hover || null, sel: m.sel || null }; break;
      case 'reveal': { var el0 = elOf(m.id); if (el0) post({ type: 'reveal', desc: describe(el0) }); break; }
      case 'codeFocus': {
        clearTimeout(codeTimer);
        if (m.clear) { if (codeSource !== 'hover' || m.source === 'hover') { codeMatches = []; codeLabel = ''; } break; }
        var found = findByCode(m);
        if (m.source === 'hover' && !found.length) break;
        codeMatches = found; codeSource = m.source;
        codeLabel = found.length ? m.name + ' · ' + m.file + ':' + m.line + (found.length > 1 ? '  (' + found.length + ')' : '') : '';
        if (m.source === 'hover') codeTimer = setTimeout(function () { if (codeSource === 'hover') { codeMatches = []; codeLabel = ''; } }, 3500);
        if (found.length && (m.source === 'reveal' || m.source === 'cursor')) {
          var r = found[0].getBoundingClientRect();
          if (r.bottom < 0 || r.top > innerHeight) found[0].scrollIntoView({ block: 'center' });
        }
        post({ type: 'codeFound', n: found.length, source: m.source });
        break;
      }
      case 'clearCode': codeMatches = []; codeLabel = ''; break;
      case 'dragOver': {
        spotName = String(m.name || '');
        spot = m.none ? null : m.id ? (elOf(m.id) ? { el: elOf(m.id), placement: m.placement === 'before' ? 'before' : 'after' } : null) : spotAt(Number(m.x), Number(m.y));
        var si = spotInfo(spot); si.type = 'spot'; si.seq = m.seq; post(si);
        break;
      }
      case 'dragEnd':
        if (m.reqId && spot) pendingDrops[m.reqId] = { el: spot.el, placement: spot.placement };
        spot = null;
        break;
      case 'insertLive': insertLive(pendingDrops[m.reqId], m.html, m.swift, m.file); delete pendingDrops[m.reqId]; break;
      case 'removeLive': if (lastLive && lastLive.isConnected) { if (selected === lastLive) setSelected(null); lastLive.remove(); } lastLive = null; break;
    }
  });

  function init() {
    appRoot = document.getElementById('__pv_app');
    layer = document.getElementById('__pv_layer');
    pick = document.getElementById('__pv_pick');
    pick.hidden = mode !== 'select';
    document.documentElement.classList.toggle('dark', !!C.dark);
    pick.addEventListener('mousemove', function (e) { setHovered(elementAt(e.clientX, e.clientY)); });
    pick.addEventListener('mouseleave', function () { setHovered(null); });
    pick.addEventListener('click', function (e) { var el = elementAt(e.clientX, e.clientY); if (el) setSelected(el); });
    pick.addEventListener('dblclick', function (e) { var el = elementAt(e.clientX, e.clientY); if (el) post({ type: 'reveal', desc: describe(el) }); });
    // Tell the panel the pointer is over the screen (at most every 250 ms): after a divider drag the panel
    // can't see the pointer leave the divider, and the browser may not send pointerenter here either.
    var lastIn = 0;
    document.addEventListener('pointermove', function () {
      var t = Date.now();
      if (t - lastIn > 250) { lastIn = t; post({ type: 'pointerIn' }); }
    }, { passive: true });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l'))) {
        e.preventDefault();
        post({ type: 'key', key: e.key === 'Escape' ? 'Escape' : 'Library' });
      }
    });
    var pending = 0;
    new MutationObserver(function () {
      if (pending) return;
      pending = setTimeout(function () { pending = 0; sendTree(); }, 120);
    }).observe(appRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    sendTree();
    requestAnimationFrame(frame);
    post({ type: 'ready' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}

module.exports = { agentMain };
