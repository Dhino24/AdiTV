/* ADI TV pour Samsung (Tizen 5.0+). JavaScript ES2017 sans syntaxe récente (pas de ?. ni ?? ni catch sans paramètre)
 * pour le moteur Chromium 63 des TV 2019. Aucune donnée du fournisseur n'est insérée comme HTML (textContent seulement). */
'use strict';
(function () {
  var VERSION = '2.3.4';
  var ON_TV = typeof tizen !== 'undefined';
  var HAS_AV = typeof webapis !== 'undefined' && !!webapis.avplay;
  var K = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BKSP: 8, PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252,
    STOP: 413, FF: 417, RW: 412, CHUP: 427, CHDOWN: 428, INFO: 457, RED: 403, DONE: 65376, CANCEL: 65385 };
  if (ON_TV) {
    ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'ChannelUp', 'ChannelDown', 'Info', 'ColorF0Red']
      .forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* touche absente */ } });
  }

  // ---------------- utilitaires ----------------
  function $(s, r) { return (r || document).querySelector(s); }
  function safeUrl(u) { return (typeof u === 'string' && /^https?:\/\//i.test(u)) ? u.replace(/["\\\n\r]/g, '') : ''; }
  function el(tag, attrs) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'cls') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'bg') { var u = safeUrl(v); if (u) e.style.backgroundImage = 'url("' + u + '")'; }
      else if (k === 'ok') e._ok = v;
      else if (k === 'onfocus') e._focus = v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, k) {
    if (k == null || k === false) return;
    if (Array.isArray(k)) { k.forEach(function (x) { add(e, x); }); return; }
    e.appendChild(k.nodeType ? k : document.createTextNode(String(k)));
  }
  function load(k, d) { try { var v = localStorage.getItem('aditv.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('aditv.' + k, JSON.stringify(v)); } catch (e) { /* plein */ } }
  function fmt(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x; }
  function hhmm(sec) { var d = new Date(sec * 1000); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function str(v) { return v == null ? '' : String(v); }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  var toastT;
  function toast(t, ms) { var e = $('#toast'); e.textContent = t; e.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.add('hidden'); }, ms || 3500); }
  // Indicateur de chargement : affiché seulement si l'attente dure (> 0,6 s), masqué dès que l'image avance.
  // Sur la TV, un élément simplement masqué au-dessus de la vidéo peut laisser une trace (point gris au centre) :
  // le cercle est donc créé à la demande, retiré de la page, puis la zone est redessinée.
  var spinT = null;
  function spinOn() { return !!document.getElementById('spinner'); }
  function spinner(on) {
    clearTimeout(spinT);
    if (!on) {
      var sp = document.getElementById('spinner');
      if (sp) {
        sp.style.animation = 'none'; sp.style.visibility = 'hidden';
        if (sp.parentNode) sp.parentNode.removeChild(sp);
        var w = document.createElement('div'); w.className = 'repaint'; document.body.appendChild(w);
        setTimeout(function () { if (w.parentNode) w.parentNode.removeChild(w); }, 120);
      }
      return;
    }
    spinT = setTimeout(function () { if (!spinOn()) { var d = document.createElement('div'); d.id = 'spinner'; document.body.appendChild(d); } }, 600);
  }

  // ---------------- fournisseur (API Xtream) ----------------
  var acc = load('account', null);
  var mem = {};
  function get(url, timeoutMs) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = timeoutMs || 90000;
      x.onload = function () {
        if (x.status !== 200) return rej(new Error('Le fournisseur a répondu HTTP ' + x.status));
        try { res(JSON.parse(x.responseText)); } catch (e) { rej(new Error('Réponse inattendue du fournisseur (identifiants refusés ?)')); }
      };
      x.onerror = function () { rej(new Error('Fournisseur injoignable (adresse ou réseau)')); };
      x.ontimeout = function () { rej(new Error('Le fournisseur ne répond pas (délai dépassé)')); };
      x.send();
    });
  }
  function apiUrl(a, params) {
    var q = 'username=' + encodeURIComponent(a.user) + '&password=' + encodeURIComponent(a.pass);
    Object.keys(params || {}).forEach(function (k) { q += '&' + k + '=' + encodeURIComponent(params[k]); });
    return a.server.replace(/\/+$/, '') + '/player_api.php?' + q;
  }
  function api(params, ttlMin) {
    var key = JSON.stringify(params || {});
    var c = mem[key];
    if (ttlMin && c && Date.now() - c.at < ttlMin * 60000) return Promise.resolve(c.v);
    return get(apiUrl(acc, params)).then(function (v) { if (ttlMin) mem[key] = { at: Date.now(), v: v }; return v; });
  }
  function streamUrl(kind, id, ext) {
    var seg = kind === 'live' ? 'live' : kind === 'movie' ? 'movie' : 'series';
    return acc.server.replace(/\/+$/, '') + '/' + seg + '/' + encodeURIComponent(acc.user) + '/' + encodeURIComponent(acc.pass) + '/' + id + '.' + ext;
  }
  var ACT = { live: ['get_live_categories', 'get_live_streams'], movie: ['get_vod_categories', 'get_vod_streams'], series: ['get_series_categories', 'get_series'] };
  function compact(kind, o) {
    var it = { kind: kind, name: str(o.name).trim(), cat: str(o.category_id), rating: num(o.rating) };
    if (kind === 'live') { it.id = str(o.stream_id); it.image = str(o.stream_icon); }
    else if (kind === 'movie') { it.id = str(o.stream_id); it.image = str(o.stream_icon); it.ext = str(o.container_extension) || 'mp4'; it.added = num(o.added); }
    else { it.id = str(o.series_id); it.image = str(o.cover); it.added = num(o.last_modified); it.year = str(o.releaseDate).slice(0, 4); }
    return it;
  }
  function items(kind, cat) {
    var p = { action: ACT[kind][1] };
    if (cat) p.category_id = cat;
    return api(p, 360).then(function (arr) { return (Array.isArray(arr) ? arr : []).map(function (o) { return compact(kind, o); }).filter(function (i) { return i.id && i.name; }); });
  }
  function categories(kind) { return api({ action: ACT[kind][0] }, 360).then(function (a) { return (Array.isArray(a) ? a : []).map(function (c) { return { id: str(c.category_id), name: str(c.category_name) }; }); }); }
  // Ajouts récents : la liste complète est lourde ; on garde les 60 plus récents 6 h (même après redémarrage).
  function recent(kind) {
    var c = load('recent.' + kind, null);
    if (c && Date.now() - c.at < 6 * 3600000) return Promise.resolve(c.list);
    return items(kind, '').then(function (all) {
      var list = all.filter(function (i) { return i.added > 0; }).sort(function (a, b) { return b.added - a.added; }).slice(0, 60);
      save('recent.' + kind, { at: Date.now(), list: list });
      return list;
    });
  }
  function b64(s) { try { return decodeURIComponent(escape(atob(s))); } catch (e) { return s; } }

  // ---------------- reprise, Ma liste, favoris (sur la TV) ----------------
  // Profils : reprises, Ma liste, favoris et dernière chaîne séparés (profil principal = clés d'origine).
  var profiles = load('profiles', null) || [{ id: 'main', name: 'Moi', color: '#22D3C5' }];
  var activeProfile = load('activeProfile', 'main');
  if (!profiles.some(function (p0) { return p0.id === activeProfile; })) activeProfile = 'main';
  function pk(name) { return activeProfile === 'main' ? name : name + '~' + activeProfile; }
  var progress = load(pk('progress'), {}), wlist = load(pk('watchlist'), {}), favs = load(pk('favorites'), {});
  function loadProfileData() { progress = load(pk('progress'), {}); wlist = load(pk('watchlist'), {}); favs = load(pk('favorites'), {}); }
  TRAKT.setProfileKey(pk);
  function setProgress(o) {
    if (o.dur > 0 && o.pos / o.dur > 0.95) delete progress[o.key];
    else if (o.pos > 30000) { o.at = Date.now(); progress[o.key] = o; }
    save(pk('progress'), progress);
    if (typeof updatePreview === 'function') updatePreview();
  }
  function resumeList() { return Object.keys(progress).map(function (k) { return progress[k]; }).sort(function (a, b) { return b.at - a.at; }).slice(0, 20); }
  function toggle(map, name, key, val) {
    var old = map[key];
    if (old) delete map[key]; else { val.at = Date.now(); map[key] = val; }
    save(pk(name), map);
    if (name === 'watchlist') traktToggle(map[key] || null, old || null);
    if (typeof updatePreview === 'function') updatePreview();
    return !!map[key];
  }
  function sorted(map) { return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.at - a.at; }); }

  // ---------------- navigation à la télécommande ----------------
  var cur = null;
  function visible(e) { return e.offsetParent !== null && !e.closest('.hidden'); }
  function focusables() { return Array.prototype.filter.call(document.querySelectorAll('#shell .f'), visible); }
  function setFocus(e, noScroll) {
    if (cur) cur.classList.remove('focus');
    if (e && e.classList.contains('nv')) Array.prototype.forEach.call(document.querySelectorAll('.nv.focus'), function (n) { n.classList.remove('focus'); });
    cur = e;
    if (!e) return;
    e.classList.add('focus');
    var row = e.closest('.row, .vlist');
    if (row) row._last = e;
    if (!noScroll) reveal(e);
    heroDepth(e);
    if (isGlass()) {
      // Barre du haut : s'efface quand on descend dans le contenu, revient en remontant.
      var vs = e.closest('.vs'), top = $('#top');
      if (top) top.classList.toggle('away', !e.closest('header') && !!vs && (vs._y || 0) > 60);
    }
    if (e._focus) e._focus(e);
  }
  // V2 : les actions du bloc titre ne sont joignables (▲) que depuis la première rangée : plus bas, elles s'effacent
  // et les rangées remontent d'un cran (un seul transform, rien n'est recalculé).
  function heroDepth(e) {
    var v = e.closest('.home-rows'), box = v && v.parentNode.querySelector('.home-info');
    if (!box || !box.acts) return;
    var r = e.closest('.row'), f0 = v.querySelector('.f'), deep = !r || !f0 || r !== f0.closest('.row');
    if (deep === !!box._deep) return;
    box._deep = deep;
    box.classList.toggle('deep', deep); v.classList.toggle('deep', deep);
  }
  // ---------- Défilement fluide, façon Apple TV ----------
  // Rien ne « saute » : rangées et listes glissent par transform (animé par la carte graphique, sans redessiner la page).
  // Rangée d'affiches : la sélection reste en 2e position, la rangée glisse dessous (la carte précédente reste visible).
  // Page ou liste verticale : son contenu est placé dans une piste (.vtrk) qui glisse ; l'accueil et Films/Séries
  // calent la rangée sélectionnée en haut de la zone des rangées.
  function absTop(x) { var y = 0; while (x) { y += x.offsetTop; x = x.offsetParent; } return y; }
  function absLeft(x) { var v = 0; while (x) { v += x.offsetLeft; x = x.offsetParent; } return v; }
  function vtrack(v) {
    var t = v._trk;
    if (!t || t.parentNode !== v) {
      t = document.createElement('div'); t.className = 'vtrk'; v._trk = t; v._y = 0;
      var cs = getComputedStyle(v); v._pt = parseFloat(cs.paddingTop) || 0; v._pb = parseFloat(cs.paddingBottom) || 0;
      // Contenu remplacé ou ajouté plus tard par l'écran : remis dans la piste avant l'affichage.
      if (!v._mo && window.MutationObserver) { v._mo = new MutationObserver(function () { vtrack(v); }); v._mo.observe(v, { childList: true }); }
    }
    if (v.firstChild !== t || v.lastChild !== t) {
      var nodes = Array.prototype.slice.call(v.childNodes), at = nodes.indexOf(t), i;
      if (at < 0) { for (i = 0; i < nodes.length; i++) t.appendChild(nodes[i]); v.appendChild(t); }
      else {
        for (i = at - 1; i >= 0; i--) t.insertBefore(nodes[i], t.firstChild);
        for (i = at + 1; i < nodes.length; i++) t.appendChild(nodes[i]);
      }
    }
    return t;
  }
  function setY(v, y) {
    var t = vtrack(v), max = Math.max(0, v._pt + t.offsetHeight + v._pb - v.clientHeight);
    y = Math.max(0, Math.min(Math.round(y), max));
    if (v.scrollTop) v.scrollTop = 0; // le navigateur peut faire défiler seul (champ de saisie) : on reste sur la piste
    if (y === v._y) return;
    v._y = y;
    t.style.transform = 'translate3d(0,' + (-y) + 'px,0)';
  }
  function glideX(row, x) {
    x = Math.max(0, Math.round(x));
    if (x === (row._x || 0)) return;
    row._x = x;
    row.style.transform = x ? 'translate3d(' + (-x) + 'px,0,0)' : '';
  }
  // Fait glisser les rangées (horizontal) et l'écran ou la liste (vertical) pour montrer l'élément.
  function reveal(e) {
    var row = e.closest('.row');
    if (row) {
      var x0 = absLeft(row), l = absLeft(e) - x0, r = l + e.offsetWidth, cw = row.clientWidth, x = row._x || 0;
      if (row._pl == null) row._pl = parseFloat(getComputedStyle(row).paddingLeft) || 0;
      var last = row.lastElementChild, max = Math.max(0, absLeft(last) - x0 + last.offsetWidth + row._pl - cw);
      if (e.classList.contains('card') || e.classList.contains('topc') || e.classList.contains('pc')) {
        var prev = e.previousElementSibling;
        x = l - row._pl - (prev ? l - (absLeft(prev) - x0) : 0);
      } else if (l - 40 < x) x = l - 40;
      else if (r + 60 > x + cw) x = r + 60 - cw;
      glideX(row, Math.min(x, max));
    }
    var v = e.closest('.vs');
    if (!v) return;
    if (e.closest('.ftop')) { setY(v, 0); return; }
    var t = vtrack(v), base = absTop(t), top = absTop(e) - base, bot = top + e.offsetHeight, y = v._y || 0, view = v.clientHeight;
    if (row && v.contains(row)) {
      var h = row.previousElementSibling;
      top = Math.min(top, (h && h.tagName === 'H2' ? absTop(h) - (v.classList.contains('home-rows') ? 0 : 14) : absTop(row)) - base);
      bot = Math.max(bot, absTop(row) - base + row.offsetHeight);
    }
    if (v.classList.contains('home-rows')) y = v._pt + top;
    else {
      var m = v.classList.contains('scroll') ? 150 : Math.min(160, view / 4);
      if (v._pt + top - y < m) y = v._pt + top - m;
      else if (v._pt + bot - y > view - m) y = v._pt + bot - (view - m);
    }
    setY(v, y);
  }
  var navFrom = null;
  function sibling(dir) {
    var sib = cur;
    do { sib = dir === 'right' ? sib.nextElementSibling : sib.previousElementSibling; } while (sib && !(sib.classList.contains('f') && visible(sib)));
    if (sib) setFocus(sib);
  }
  function move(dir) {
    if (!cur || !visible(cur)) { var f = focusables(); setFocus(f[0]); return; }
    // V2 : ▼ depuis le menu du haut ramène exactement là où l'on était dans l'écran.
    if (dir === 'down' && cur.closest('header') && navFrom && navFrom.isConnected && visible(navFrom)) { setFocus(navFrom); return; }
    // V2 : actions du bloc titre : ◀ ▶ entre elles, ▼ vers la carte d'où l'on vient.
    var hacts = cur.closest('.hi-acts');
    if (hacts && (dir === 'left' || dir === 'right')) { sibling(dir); return; }
    if (hacts && dir === 'down') { var bk = hacts.parentNode._card; if (bk && bk.isConnected && visible(bk)) { setFocus(bk); return; } }
    var inRows = cur.closest('.home-rows');
    // V2 Réglages : ▶ depuis une rubrique → son premier réglage.
    if (dir === 'right' && cur.closest('.snav')) { var s0 = app.querySelector('.spane .panel:not(.hidden) .f'); if (s0 && visible(s0)) setFocus(s0); return; }
    if ((dir === 'left' || dir === 'right') && cur.parentNode && cur.parentNode.classList.contains('row') &&
      (cur.classList.contains('card') || cur.classList.contains('topc') || cur.classList.contains('pc'))) {
      sibling(dir);
      return;
    }
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = 1e9, inHeader = !!cur.closest('header');
    // Depuis un champ de saisie (large) : ▲ ▼ vont à l'élément aligné à gauche, dans le sens de lecture.
    var wideIn = cur.tagName === 'INPUT' && a.width > 600;
    focusables().forEach(function (c) {
      if (c === cur) return;
      // ◀ ▶ restent dans l'écran : le menu du haut ne s'atteint qu'avec ▲.
      if ((dir === 'left' || dir === 'right') && !inHeader && c.closest('header')) return;
      // Actions du bloc titre : atteintes seulement depuis la rangée du haut (règle plus bas), jamais en biais.
      if (c.closest('.hi-acts') && !inHeader) return;
      var b = c.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var p, s;
      if (dir === 'right') { if (b.left < a.right - 8) return; p = b.left - a.right; s = (b.bottom > a.top && b.top < a.bottom) ? 0 : Math.abs(by - ay); if (s > 500) return; }
      else if (dir === 'left') { if (b.right > a.left + 8) return; p = a.left - b.right; s = (b.bottom > a.top && b.top < a.bottom) ? 0 : Math.abs(by - ay); if (s > 500) return; }
      else if (dir === 'down') { if (b.top < a.bottom - 8) return; p = b.top - a.bottom; s = wideIn ? Math.abs(b.left - a.left) : Math.abs(bx - ax); }
      else { if (b.bottom > a.top + 8) return; p = a.top - b.bottom; s = wideIn ? Math.abs(b.left - a.left) : Math.abs(bx - ax); }
      var score = (dir === 'left' || dir === 'right') ? p + s * 4 : p * 2 + s;
      if (score < bestScore) { bestScore = score; best = c; }
    });
    if (best && (dir === 'up' || dir === 'down')) {
      var row = best.closest('.row');
      if (row && row._last && visible(row._last) && !row.contains(cur)) best = row._last;
    }
    // V2 : en entrant dans une liste verticale par le côté (catégories, chaînes), retour sur l'élément où l'on était.
    if (best && (dir === 'left' || dir === 'right')) {
      var vl = best.closest('.vlist');
      if (vl && (vl.classList.contains('cats') || vl.classList.contains('chs')) && vl._last && vl._last.isConnected && visible(vl._last) && !vl.contains(cur)) best = vl._last;
    }
    // ◀ depuis l'aperçu (Regarder, favoris, guide) : toujours la chaîne d'où l'on vient, jamais les catégories.
    if (dir === 'left' && cur.closest('.preview')) {
      var cl = app.querySelector('.vlist.chs');
      if (cl && cl._last && cl._last.isConnected && visible(cl._last)) best = cl._last;
    }
    // V2 Réglages : ▲ ▼ restent dans leur colonne (rubriques ou réglages) ; tout en haut, le menu.
    var spl = cur.closest('.snav, .spane');
    if (spl && (dir === 'up' || dir === 'down') && best && !spl.contains(best) && !best.closest('header')) {
      best = null;
      if (dir === 'up') { var sn = document.querySelector('.nv.sel'); if (sn && visible(sn)) best = sn; }
    }
    // ▲ depuis la première rangée : les actions du bloc titre (première action), avant le menu.
    if (dir === 'up' && inRows && (!best || !inRows.contains(best))) {
      var ha = inRows.parentNode.querySelector('.home-info:not(.deep) .hi-acts .f:not(.hidden)');
      if (ha && visible(ha)) best = ha;
    }
    // ▼ depuis le menu (sans position mémorisée) sur un écran à bloc titre : ses actions d'abord.
    if (dir === 'down' && inHeader && best && best.closest('.home-rows')) {
      var hb = app.querySelector('.hi-acts .f:not(.hidden)');
      if (hb && visible(hb)) best = hb;
    }
    // En remontant vers le menu du haut : on arrive sur l'onglet de l'écran affiché (comme sur Apple TV).
    if (best && dir === 'up' && !inHeader && best.classList.contains('nv')) { var sel = document.querySelector('.nv.sel'); if (sel && visible(sel)) best = sel; }
    if (best && !inHeader && best.closest('header')) navFrom = cur;
    if (best) setFocus(best);
  }

  // ---------------- écrans ----------------
  var stack = [];
  var app = $('#app');
  function show(nodes) { app.innerHTML = ''; add(app, nodes); }
  function go(name, arg, replace) {
    if (stack.length && !replace) { var top = stack[stack.length - 1]; top.focusPath = cur ? pathOf(cur) : null; }
    if (replace) stack.pop();
    stack.push({ name: name, arg: arg });
    render();
  }
  function back() {
    if (stack.length <= 1) { exitAsk(); return; }
    stack.pop();
    render(true);
  }
  // V2 : Retour d'abord « local » (sortir d'une rubrique des réglages, du mode suppression de Ma liste), puis écran précédent.
  function localBack() {
    if (!cur) return false;
    if (cur.closest('.spane')) { var ne = app.querySelector('.snav .cat.on'); if (ne && visible(ne)) { setFocus(ne); return true; } }
    var ed = app.querySelector('.mylist.editing');
    if (ed && ed._stopEdit) { ed._stopEdit(); return true; }
    return false;
  }
  function pathOf(e) { return e.getAttribute('data-k') || null; }
  var exitAt = 0;
  function exitAsk() {
    if (Date.now() - exitAt < 2500) { try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* navigateur */ } return; }
    exitAt = Date.now(); toast('Appuyez encore sur Retour pour quitter ADI TV', 2500);
  }
  var renderId = 0;
  var lateWant = null, enterT = null;
  // Arrivée d'un écran : fondu court et léger glissement vers le haut (opacité + transform seulement).
  function enterAnim() {
    if (document.documentElement.classList.contains('noanim')) return;
    clearTimeout(enterT);
    app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    enterT = setTimeout(function () { app.classList.remove('enter'); }, 420);
  }
  // Rangée ajoutée après coup (Sport en direct, Nouveautés, Top 10…) : rien ne saute.
  // Arrivée sur l'écran sans avoir bougé : la sélection va à la première rangée ; sinon la rangée sélectionnée reste en place.
  var autoF = null, navMoves = 0;
  function settle(v) {
    if (!v.isConnected) return;
    lateFocus();
    if (!cur || !(v.contains(cur) || cur.closest('.hi-acts'))) return;
    var first = autoF && autoF.id === renderId && autoF.n === navMoves && cur === autoF.el ? v.querySelector('.f') : null;
    app.classList.add('still');
    if (first && first !== cur) { setFocus(first); autoF.el = first; } else { reveal(cur); heroDepth(cur); }
    void app.offsetHeight;
    app.classList.remove('still');
  }
  function lateFocus() {
    if (!lateWant || lateWant.id !== renderId || cur !== lateWant.from) return;
    var e = app.querySelector('[data-k="' + lateWant.path + '"]');
    if (e) { lateWant = null; setFocus(e); }
  }
  function render(restoring) {
    var s = stack[stack.length - 1], my = ++renderId;
    var topNav = { home: 1, movies: 1, series: 1, live: 1, search: 1, list: 1, settings: 1 };
    $('#top').classList.toggle('hidden', s.name === 'login');
    Array.prototype.forEach.call(document.querySelectorAll('.nv'), function (n) { n.classList.toggle('sel', n.getAttribute('data-go') === s.name); });
    // Aucune sélection fantôme : le menu du haut reste à l'écran d'un écran à l'autre.
    Array.prototype.forEach.call(document.querySelectorAll('.focus'), function (e) { e.classList.remove('focus'); });
    cur = null;
    if (modal) modal.close(false);
    if (phoneActive) phoneActive.stop();
    document.documentElement.classList.toggle('onfiche', s.name === 'movie' || s.name === 'serie');
    setBackdrop(null);
    show(el('div', { cls: 'loading', text: 'Chargement…' }));
    var fn = SCREENS[s.name];
    Promise.resolve(fn(s.arg)).then(function (nodes) {
      if (my !== renderId) return;
      show(nodes);
      var want = restoring && s.focusPath ? app.querySelector('[data-k="' + s.focusPath + '"]') : null;
      app.classList.add('still'); // retour sur un écran : rangées remises en place d'un coup, sans glisser
      // Écrans à bloc titre : l'arrivée se fait sur la première rangée (reprise en priorité), pas sur les actions.
      setFocus(want || app.querySelector('.f.first') || (topNav[s.name] ? app.querySelector('.home-rows .f') || app.querySelector('.f') : null) || focusables()[0]);
      void app.offsetHeight;
      app.classList.remove('still');
      enterAnim();
      // Élément ajouté plus tard (bande-annonce, distribution TMDB) : le focus y revient s'il n'a pas bougé entre-temps.
      lateWant = restoring && s.focusPath && !want ? { path: s.focusPath, id: my, from: cur } : null;
      autoF = want || lateWant ? null : { id: my, el: cur, n: navMoves };
    }).catch(function (e) {
      if (my !== renderId) return;
      show(el('div', { cls: 'scroll' }, el('h1', { text: 'Oups' }), el('p', { cls: 'err', text: e.message || String(e) }),
        el('div', { cls: 'btn primary f first', text: 'Réessayer', ok: function () { render(); } })));
      setFocus(app.querySelector('.f'));
    });
  }
  // Menu du haut : icônes (mêmes dessins que sur Fire TV), nom affiché sous l'icône sélectionnée.
  [['search', 'Rechercher', 'search'], ['home', 'Accueil', 'home'], ['movies', 'Films', 'movies'], ['series', 'Séries', 'tv'], ['live', 'En direct', 'live'], ['foot', 'FootAdi', 'ball'],
    ['list', 'Ma liste', 'bookmark'], ['settings', 'Réglages', 'settings']].forEach(function (t) {
    var n = el('div', { cls: 'nv f', 'data-go': t[0] }, el('span', { cls: 'ic' }), el('span', { cls: 'lb', text: t[1] }));
    n.firstChild.innerHTML = ICONS[t[2]] || '';
    n._ok = function () { stack = []; go(t[0]); };
    $('#nav').appendChild(n);
  });

  var PCOLORS = ['#22D3C5', '#FF6B57', '#E0B75F', '#7EE7F2', '#26C281', '#B98CFF'];
  function drawAvatar() {
    var a = $('#avatar'), p0 = profiles.filter(function (x) { return x.id === activeProfile; })[0] || profiles[0];
    a.textContent = (p0.name || '?').charAt(0).toUpperCase(); a.style.background = p0.color;
    a._ok = function () { go('profiles'); };
  }
  drawAvatar();

  // ---------- fond plein écran (suit la sélection, fondu enchaîné) ----------
  var bdUrl = null, bdFlip = false, bdT = null;
  function setBackdrop(url) {
    url = safeUrl(url || '') || null;
    if (url === bdUrl) return;
    bdUrl = url;
    clearTimeout(bdT);
    bdT = setTimeout(function () {
      var a = $('#bd1'), b = $('#bd2'), show = bdFlip ? a : b, hide = bdFlip ? b : a;
      bdFlip = !bdFlip;
      if (!url) { a.classList.remove('on'); b.classList.remove('on'); frostUrl = null; setFrost(null); return; }
      var im = new Image();
      im.onload = function () { if (bdUrl !== url) return; show.style.backgroundImage = 'url("' + url + '")'; show.classList.add('on'); hide.classList.remove('on'); if (isGlass()) makeFrost(url); };
      im.src = url;
    }, 180);
  }

  // ---------- thème Verre : verre dépoli ----------
  // La TV ne sait pas flouter en direct ce qu'il y a derrière un panneau : on calcule UNE fois par image
  // une version floutée du fond plein écran, posée en fond « fixe » des panneaux (même cadrage que le fond).
  function isGlass() { return document.documentElement.classList.contains('glass'); }
  var frostUrl = null, frostCache = {};
  // Appliqué à la seule barre du menu (changer une variable de toute la page ferait tout recalculer à chaque mouvement).
  var frostT = null;
  function setFrost(data) {
    clearTimeout(frostT);
    frostT = setTimeout(function () {
      var nav = $('#nav'); if (!nav) return;
      if (!data || !isGlass()) { nav.style.backgroundImage = ''; nav.style.backgroundPosition = ''; return; }
      var r = nav.getBoundingClientRect();
      nav.style.backgroundImage = 'linear-gradient(rgba(24,32,46,0.45), rgba(24,32,46,0.45)), url("' + data + '")';
      nav.style.backgroundPosition = '0 0, ' + (-Math.round(r.left)) + 'px ' + (-Math.round(r.top)) + 'px';
    }, 350);
  }
  function makeFrost(url) {
    if (url === frostUrl) return;
    frostUrl = url;
    if (frostCache[url]) { setFrost(frostCache[url]); return; }
    var im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = function () {
      if (frostUrl !== url) return;
      try {
        var W = 240, H = 135, c = document.createElement('canvas'); c.width = W; c.height = H;
        var x = c.getContext('2d'), sc = Math.max(W / im.width, H / im.height), dw = im.width * sc, dh = im.height * sc;
        if ('filter' in x) x.filter = 'blur(6px) saturate(160%)';
        x.drawImage(im, (W - dw) / 2, 0, dw, dh); // même cadrage que le fond (centré, calé en haut)
        if (!('filter' in x)) { x.globalAlpha = 0.5; x.drawImage(c, -2, -2, W + 4, H + 4); x.drawImage(c, 2, 2, W - 4, H - 4); }
        var d = c.toDataURL('image/jpeg', 0.7);
        var keys = Object.keys(frostCache); if (keys.length > 20) delete frostCache[keys[0]];
        frostCache[url] = d; setFrost(d);
      } catch (e) { setFrost(null); } // image sans autorisation de lecture : verre teinté simple
    };
    im.onerror = function () { if (frostUrl === url) setFrost(null); };
    im.src = url;
  }

  // ---------- index du catalogue (disponibilité des titres TMDB, nouveautés) ----------
  var indexP = null, indexAt = 0;
  function catalogIndex() {
    if (indexP && Date.now() - indexAt < 6 * 3600000) return indexP;
    indexAt = Date.now();
    indexP = Promise.all([items('movie', '').catch(function () { return []; }), items('series', '').catch(function () { return []; })]).then(function (r) {
      var idx = { movie: {}, series: {}, all: r };
      ['movie', 'series'].forEach(function (k, i) {
        r[i].forEach(function (it) { var c = TMDB.clean(it.name); it._key = c.key; it._year = c.year; (idx[k][c.key] = idx[k][c.key] || []).push(it); });
      });
      return idx;
    });
    return indexP;
  }
  // Titre TMDB → élément du catalogue (titre ou titre original, année à ±1 près quand elle est connue).
  function available(idx, kind, t) {
    var y = parseInt(String(t.release_date || t.first_air_date || '').slice(0, 4), 10) || null;
    var keys = [TMDB.searchKey(t.title || t.name), TMDB.searchKey(t.original_title || t.original_name)];
    for (var i = 0; i < keys.length; i++) {
      var l = idx[kind][keys[i]];
      if (!l) continue;
      var ok = l.filter(function (it) { return !y || !it._year || Math.abs(it._year - y) <= 1; });
      if (ok.length) return ok[0];
    }
    return null;
  }
  // Carte : l'affiche TMDB remplace l'image du fournisseur dès qu'elle est connue.
  function enrich(cardEl, it) {
    if (!TMDB.hasKey() || (it.kind !== 'movie' && it.kind !== 'series')) return;
    var apply = function (d) { if (!d) return; var t = cardEl.querySelector('.t'); if (t && d.title) t.textContent = d.title; if (!d.p) return; var im = cardEl.querySelector('.img'); if (im) { im.style.backgroundImage = 'url("' + TMDB.img(d.p, 'w342') + '")'; im.classList.add('poster'); } };
    var c = TMDB.cached(it);
    if (c) apply(c); else TMDB.match(it).then(apply);
  }
  // V2 : bloc titre de l'accueil et de Films / Séries : surtitre, titre ou logo, infos, résumé (2 lignes),
  // puis trois actions sur l'élément choisi. Les actions restent à la même place (mêmes éléments) : seul leur texte change.
  // box.show(it, extra)        : film ou série (habillage TMDB) ;
  // box.show(it, extra, spec)  : spec.title → autre élément (chaîne) : spec = { kicker, title, meta: [nœuds], plot, acts, late(body, still) } ;
  //                              sans spec.title → habillage TMDB de it, actions de spec.acts (reprise).
  // spec.acts : liste ou fonction (recalculée après Ma liste / Favori).
  function infoPanel() {
    var box = el('div', { cls: 'home-info' }), body = el('div', { cls: 'hi-body' }), acts = el('div', { cls: 'hi-acts' }), cur0 = null;
    var btns = [0, 1, 2].map(function (i) {
      var b = el('div', { cls: 'btn f hidden', 'data-k': 'ha' + i }, el('span', { cls: 'bi' }), el('span', { cls: 'bl' }));
      b._ok = function () { if (b._act) b._act(); };
      return b;
    });
    add(acts, btns);
    add(box, [body, acts]);
    box.acts = acts;
    function setActs(list) {
      list = (list || []).filter(Boolean);
      btns.forEach(function (b, i) {
        var a = list[i];
        b.classList.toggle('hidden', !a);
        if (!a) { if (cur === b) setFocus(btns[0]); return; }
        b._act = a.ok;
        // Même bouton qu'avant (cas courant d'une affiche à l'autre) : rien n'est réécrit, donc rien n'est redessiné.
        var sig = a.label + '|' + a.icon + '|' + !!a.primary + '|' + !!a.on;
        if (b._sig === sig) return;
        b._sig = sig;
        b.classList.toggle('primary', !!a.primary);
        b.classList.toggle('inlist', !!a.on);
        b.firstChild.innerHTML = FICONS[a.icon] || '';
        b.lastChild.textContent = a.label;
      });
    }
    box.show = function (it, extra, spec) {
      cur0 = it;
      // Carte d'où l'on vient : ▼ depuis les actions y revient.
      if (cur && !acts.contains(cur)) box._card = cur;
      clearTimeout(box._t);
      var t0 = Date.now(), quick = t0 - (box._at || 0) < 260;
      box._at = t0;
      // Le glissement part d'abord ; le texte suit dès que la sélection se pose (tout de suite à l'arrivée sur l'écran).
      if (!box.isConnected || !body.firstChild) run();
      else box._t = setTimeout(function () { if (cur0 === it) run(); }, quick ? 170 : 90);
      function swap() {
        body.innerHTML = '';
        if (!document.documentElement.classList.contains('noanim')) { body.classList.remove('swap'); void body.offsetWidth; body.classList.add('swap'); }
      }
      function run() {
        var mk = spec && spec.acts ? (typeof spec.acts === 'function' ? spec.acts : function () { return spec.acts; }) : null;
        if (spec && spec.title) {
          swap();
          add(body, [el('div', { cls: 'kicker', text: spec.kicker || extra || '' }), el('h1', { text: spec.title }),
            spec.meta && spec.meta.length ? el('div', { cls: 'meta' }, spec.meta) : null, spec.plot ? el('div', { cls: 'plot', text: spec.plot }) : null]);
          setActs(mk && mk());
          box.redraw = function () { if (cur0 === it) setActs(mk && mk()); };
          setBackdrop(spec.bd || null);
          if (spec.late) spec.late(body, function () { return cur0 === it; });
          return;
        }
        var draw = function (d) {
          if (cur0 !== it) return;
          swap();
          var kind = it.kind === 'movie' ? 'Film' : 'Série';
          add(body, el('div', { cls: 'kicker', text: extra && extra !== kind ? extra + '  ·  ' + kind : kind }));
          if (d && d.l) add(body, el('img', { cls: 'logo', src: TMDB.img(d.l, 'w500') }));
          else add(body, el('h1', { text: d && d.title ? d.title : TMDB.clean(it.name).title }));
          var om = d && d.im ? OMDB.cached({ imdb: d.im }) : null;
          var meta = [d && d.y || it.year, d && d.g, d && d.d ? durFr(d.d) : '', om && om.imdb ? 'IMDb ' + OMDB.fr(om.imdb) : d && d.r ? '★ ' + d.r.toFixed(1).replace('.', ',') : ''].filter(Boolean);
          if (meta.length) add(body, el('div', { cls: 'meta' }, meta.map(function (m) { return el('span', { text: m }); })));
          if (d && d.o) add(body, el('div', { cls: 'plot', text: d.o }));
          var acts0 = function () { return mk ? mk() : vodActs(it, d); };
          setActs(acts0());
          box.redraw = function () { if (cur0 === it) setActs(acts0()); };
          setBackdrop(d && d.b ? TMDB.img(d.b, 'w1280') : null);
        };
        var c = (it.kind === 'movie' || it.kind === 'series') ? TMDB.cached(it) : null;
        draw(c);
        if (!c && TMDB.hasKey() && (it.kind === 'movie' || it.kind === 'series')) TMDB.match(it).then(draw);
      }
    };
    // Actions d'un film ou d'une série : lecture directe (ou reprise), Ma liste, bande-annonce (sinon la fiche).
    function vodActs(it, d) {
      var mv = it.kind === 'movie', name = d && d.title || TMDB.clean(it.name).title, a = [];
      if (mv) {
        var p = progress['movie:' + it.id];
        a.push({ label: p ? 'Reprendre' : 'Regarder', icon: 'play', primary: true, ok: function () {
          playVod({ key: 'movie:' + it.id, kind: 'movie', id: it.id, ext: it.ext || 'mp4', title: name, image: it.image }, p ? p.pos : 0); } });
      } else {
        var last = resumeList().filter(function (r) { return r.kind !== 'movie' && String(r.seriesId) === String(it.id); })[0];
        a.push(last ? { label: 'Reprendre ' + String(last.subtitle || '').split(' · ')[0], icon: 'play', primary: true, ok: function () { playVod(last, last.pos); } }
          : { label: 'Épisodes', icon: 'play', primary: true, ok: function () { go('serie', it.id); } });
      }
      a.push(listAct((mv ? 'movie' : 'series') + it.id, { kind: it.kind, id: it.id, name: name, image: it.image }));
      a.push(d && d.tr ? { label: 'Bande-annonce', icon: 'trailer', ok: function () { openTrailer(d.tr, name); } }
        : { label: 'Fiche', icon: 'info', ok: function () { go(mv ? 'movie' : 'serie', it.id); } });
      return a;
    }
    function listAct(key, val) {
      var on = !!wlist[key];
      return { label: on ? 'Dans Ma liste' : 'Ma liste', icon: on ? 'check' : 'plus', on: on, ok: function () { toggle(wlist, 'watchlist', key, val); if (box.redraw) box.redraw(); } };
    }
    box.favAct = function (c) {
      var on = !!favs[c.id];
      return { label: on ? 'Favori' : 'Ajouter aux favoris', icon: on ? 'starOn' : 'star', on: on, ok: function () {
        toggle(favs, 'favorites', c.id, { kind: 'live', id: c.id, name: c.display || c.name, image: c.image }); if (box.redraw) box.redraw(); } };
    };
    return box;
  }

  // Bande-annonce : le PC (ADI TV Web + yt-dlp) fournit la vidéo, lue par le lecteur de la TV.
  // (L'appli YouTube s'ouvre sans la vidéo et le lecteur YouTube intégré est refusé par la TV.)
  // Comme sur le Cube : la bande-annonce s'ouvre dans l'appli YouTube de la TV.
  // Retour dans YouTube ramène à ADI TV. Repli : lecture via le PC (ADI TV Web + yt-dlp).
  var YT_APP = '111299001912';
  function openTrailer(key, title) {
    if (ON_TV && window.tizen && tizen.application) {
      // YouTube s'ouvre sur son accueil : le PC (ADI TV Web) lui envoie ensuite la vidéo, comme un téléphone qui caste.
      var pc = mpxPc(), done = false;
      var go = function () { if (done) return; done = true; launchYoutube(key, title); };
      if (!pc) { go(); return; }
      var x = new XMLHttpRequest(); x.open('GET', pc.url + '/api/ytcast/' + encodeURIComponent(key) + '?k=' + encodeURIComponent(pc.code), true); x.timeout = 2500;
      x.onload = x.onerror = x.ontimeout = go; x.send();
      setTimeout(go, 3000);
      return;
    }
    trailerViaPc(key, title, false);
  }
  function launchYoutube(key, title) {
    try {
      var data = [new tizen.ApplicationControlData('PAYLOAD', [JSON.stringify({ values: 'v=' + key })])];
      var ac = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', 'https://www.youtube.com/watch?v=' + key, null, null, data);
      tizen.application.launchAppControl(ac, YT_APP, function () { saveNow(); }, function () { trailerViaPc(key, title, true); });
    } catch (e) { trailerViaPc(key, title, true); }
  }
  function trailerViaPc(key, title, ytFailed) {
    var pc = mpxPc();
    if (!pc) { toast(ytFailed ? 'Bande-annonce : l\'appli YouTube de la TV ne s\'ouvre pas. Installez-la depuis Apps, ou renseignez le PC dans Réglages → Multiplex.' : 'Bandes-annonces : renseignez l\'adresse du PC et le code TV dans Réglages → Multiplex (ADI TV Web), puis installez yt-dlp sur le PC.', 9000); return; }
    saveNow();
    P = { live: false, trailer: true, o: { kind: 'trailer', id: key }, key: 'trailer:' + key, title: 'Bande-annonce', sub: title || '', pos: 0, dur: 0 };
    osd(true, 4000);
    toast('Bande-annonce · Retour pour revenir à la fiche', 3000);
    var mine = P, u = pc.url + '/trailer/' + encodeURIComponent(key) + '.mp4?k=' + encodeURIComponent(pc.code);
    engine.open(u, 0, false, function (err) {
      if (P !== mine) return;
      // Le PC explique lui-même ce qui bloque.
      var x = new XMLHttpRequest(); x.open('GET', u + '&probe=1', true); x.timeout = 50000;
      x.onload = function () {
        if (P !== mine) return;
        var t = String(x.responseText || '').replace(/\s+/g, ' ').trim();
        if (x.status === 401 || x.status === 403 || x.status === 429) t = 'Bande-annonce : code TV refusé par le PC (Réglages → Multiplex).';
        else if (x.status < 400) t = 'Bande-annonce : la TV n\'arrive pas à lire cette vidéo (' + err + '). Réessayez.';
        toast(t.slice(0, 220), 10000);
      };
      x.onerror = x.ontimeout = function () { if (P === mine) toast('Bande-annonce : PC injoignable (ADI TV Web lancé ?).', 7000); };
      x.send();
    });
  }
  function closeTrailer() { var yt = $('#yt'); if (yt.classList.contains('hidden')) return false; yt.innerHTML = ''; yt.classList.add('hidden'); return true; }

  function card(it, o) {
    o = o || {};
    var land = !!o.land;
    var meta = o.sub != null ? o.sub : [it.year, it.rating ? '★ ' + Number(it.rating).toFixed(1) : ''].filter(Boolean).join(' · ');
    var c = el('div', { cls: 'card f' + (land ? ' land' : '') + (it.kind === 'sp' || it.kind === 'f' || it.kind === 'live' ? ' chan' : ''), 'data-k': (o.keyPrefix || '') + it.kind + it.id, ok: o.ok || function () { go(it.kind === 'movie' ? 'movie' : 'serie', it.id); },
      onfocus: o.info ? function () { o.info.show(it, o.extra); } : null },
      el('div', { cls: 'img', bg: it.image }, it.image ? '' : it.name),
      o.progress != null ? el('div', { cls: 'bar' }, el('i', { style: 'width:' + Math.min(100, o.progress * 100) + '%' })) : null,
      el('div', { cls: 't', text: (it.kind === 'movie' || it.kind === 'series') ? TMDB.clean(it.name).title : it.name }), el('div', { cls: 's', text: meta }));
    if (!land) enrich(c, it);
    return c;
  }
  // Top 10 : grand chiffre détouré + affiche.
  function topCard(it, n, info) {
    var inner = card(it, { info: info, extra: 'N° ' + n + ' cette semaine' });
    inner.classList.remove('f');
    var t = el('div', { cls: 'topc f', 'data-k': 'top' + it.kind + it.id, ok: inner._ok, onfocus: inner._focus }, el('div', { cls: 'n', text: String(n) }), inner);
    return t;
  }
  function rowOf(title, list, mk) {
    if (!list || !list.length) return null;
    return [el('h2', { text: title }), el('div', { cls: 'row' }, list.map(mk))];
  }

  var SCREENS = {};
  SCREENS.login = function () {
    var a = acc || {};
    var sv = el('input', { cls: 'inp f first', type: 'url', placeholder: 'http://exemple.fournisseur:8080', value: a.server || '', 'data-k': 'sv' });
    var us = el('input', { cls: 'inp f', type: 'text', placeholder: 'Identifiant', value: a.user || '', 'data-k': 'us' });
    var pw = el('input', { cls: 'inp f', type: 'password', placeholder: 'Mot de passe', 'data-k': 'pw' });
    var msg = el('p', { cls: 'muted', text: 'OK sur un champ pour ouvrir le clavier de la TV.' });
    [sv, us, pw].forEach(function (i) { i._ok = function () { i.focus(); }; });
    var go1 = el('div', { cls: 'btn primary f', text: 'Se connecter', ok: function () {
      var server = sv.value.trim();
      if (!/^https?:\/\//i.test(server)) server = 'http://' + server;
      var trial = { server: server.replace(/\/+$/, ''), user: us.value.trim(), pass: pw.value };
      if (!trial.user || !trial.pass) { msg.className = 'err'; msg.textContent = 'Renseignez l\'identifiant et le mot de passe.'; return; }
      msg.className = 'muted'; msg.textContent = 'Vérification auprès du fournisseur…';
      get(apiUrl(trial, {}), 30000).then(function (r) {
        if (!r || !r.user_info || String(r.user_info.auth) !== '1') throw new Error('Identifiant ou mot de passe refusé par le fournisseur.');
        acc = trial; save('account', acc); mem = {};
        stack = []; go('home');
      }).catch(function (e) { msg.className = 'err'; msg.textContent = e.message; });
    } });
    var fields = [el('img', { src: 'img/logo.png', style: 'height:52px' }),
      el('h1', { text: 'Connectez votre abonnement' }),
      el('p', { cls: 'sub', text: 'ADI TV ne fournit aucun contenu. Saisissez les accès de votre fournisseur\u00a0: ils restent sur ce téléviseur.' }),
      el('div', { cls: 'field', text: 'Adresse du serveur' }), sv, el('div', { cls: 'field', text: 'Identifiant' }), us,
      el('div', { cls: 'field', text: 'Mot de passe' }), pw, el('div', { style: 'margin-top:34px' }, go1), msg];
    if (!PHONE.available()) return el('div', { cls: 'form' }, fields);
    // Sur la TV : QR code à côté des champs, ouvert d'office. Les accès reçus remplissent les champs et la connexion part seule.
    var box = phoneBox(PHONE_FORMS.login, function (v) {
      var ae = document.activeElement; if (ae && ae.tagName === 'INPUT') ae.blur();
      if (v.server) sv.value = v.server;
      if (v.username) us.value = v.username;
      if (v.password) pw.value = v.password;
      setFocus(go1);
      go1._ok();
    }, { kicker: 'Ou depuis votre téléphone', cls: 'pcol', againAfter: true, fallback: function () { return sv; } });
    box.start();
    return el('div', { cls: 'form wph' }, el('div', { cls: 'fcol' }, fields), box.node);
  };

  // Bloc titre d'une chaîne : programme en cours, ajouté dès que le guide répond.
  function nowOn(c) {
    return function (body, still) {
      epgNow(c.id).then(function (l) {
        var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0];
        if (n && still() && body.isConnected) add(body, el('div', { cls: 'plot' }, el('b', { text: hhmm(n.s) + ' – ' + hhmm(n.e) + '   ' }), n.t));
      }).catch(function () { });
    };
  }
  SCREENS.home = function () {
    return Promise.all([recent('movie').catch(function () { return []; }), recent('series').catch(function () { return []; })]).then(function (r) {
      var movies = r[0], series = r[1], res = resumeList(), fv = sorted(favs), wl = sorted(wlist);
      var info = infoPanel();
      var rows = el('div', { cls: 'home-rows vs' });
      var slot = {};
      function place(name, nodes) { var s0 = slot[name]; if (!s0) return; s0.innerHTML = ''; add(s0, nodes); settle(rows); }
      ['night', 'resume', 'sport', 'top-movie', 'news', 'favs', 'because', 'trakt', 'top-series', 'recent-movie', 'recent-series', 'list', 'hint'].forEach(function (n) { slot[n] = el('div'); rows.appendChild(slot[n]); });
      var feat = movies.filter(function (m) { return m.image; })[0] || series[0];
      place('resume', rowOf('Reprendre la lecture', res, function (p) {
        return card({ kind: 'r', id: p.key, name: p.title, image: p.image }, { land: true, progress: p.dur ? p.pos / p.dur : 0,
          sub: (p.subtitle ? p.subtitle + ' · ' : '') + 'reste ' + fmt(p.dur - p.pos), ok: function () { playVod(p, p.pos); },
          info: { show: function () {
            var mv = p.kind === 'movie', it = { kind: mv ? 'movie' : 'series', id: mv ? p.id : p.seriesId, name: p.title };
            info.show(it, 'Reprendre' + (p.subtitle ? ' ' + String(p.subtitle).split(' · ')[0] : ''), { acts: [
              { label: 'Reprendre', icon: 'play', primary: true, ok: function () { playVod(p, p.pos); } },
              { label: 'Depuis le début', icon: 'restart', ok: function () { playVod(p, 0); } },
              { label: 'Fiche', icon: 'info', ok: function () { go(mv ? 'movie' : 'serie', it.id); } }] });
          } } });
      }));
      place('favs', rowOf('Vos chaînes favorites', fv, function (c) {
        return card({ kind: 'f', id: c.id, name: c.name, image: c.image }, { land: true, sub: 'En direct', ok: function () { playLive(c, fv, '__fav'); },
          info: { show: function (it) { info.show(it, '', { kicker: 'Chaîne favorite', title: c.name, meta: [el('span', { cls: 'tag', text: 'EN DIRECT' })], late: nowOn(c), acts: function () { return [
            { label: 'Regarder', icon: 'play', primary: true, ok: function () { playLive(c, fv, '__fav'); } }, info.favAct(c),
            { label: 'Guide TV', icon: 'guide', ok: function () { go('guide', '__fav'); } }]; } }); } } });
      }));
      place('recent-movie', rowOf('Films ajoutés récemment', movies, function (m) { return card(m, { info: info, extra: 'Film' }); }));
      place('recent-series', rowOf('Séries à suivre', series, function (m) { return card(m, { info: info, extra: 'Série' }); }));
      place('list', rowOf('Ma liste', wl, function (w) { return card(w, { info: info }); }));
      if (!TMDB.hasKey()) place('hint', el('div', { cls: 'hintcard f', text: 'Ajoutez votre clé TMDB (Réglages) pour les affiches, les logos, le Top 10 et les suggestions.', ok: function () { stack = []; go('settings'); } }));
      if (feat) info.show(feat, 'À l\'affiche');
      // Soir de match : une équipe suivie joue en ce moment ou dans les 3 h.
      if (FOOT.hasKey()) FOOT.fixtures(0).then(function (fx) {
        var now = Date.now(), mine = fx.filter(function (f) { return FOOT.followed(f) && !FOOT.isDone(f); });
        var f = mine.filter(FOOT.isLive)[0] || mine.filter(function (x) { return x.kickoff - now >= 0 && x.kickoff - now < 3 * 3600000; })[0];
        if (!f) return;
        broadcasts([f]).then(function (bm) {
          var b = (bm[f.id] || [])[0], live = FOOT.isLive(f);
          place('night', el('div', { cls: 'night' + (live ? ' is-live' : '') },
            el('div', { cls: 'nk' }, el('b', { text: live ? '● EN DIRECT' : 'SOIR DE MATCH' }), FOOT.compName(f)),
            el('div', { cls: 'nt' }, f.home.name, crest(f.home.logo),
              el('div', { cls: 'nsc' }, live ? scoreTxt(f) : hhmm(f.kickoff / 1000), el('small', { text: live ? (f.elapsed || '') + "'" : 'dans ' + Math.max(0, Math.round((f.kickoff - now) / 60000)) + ' min' })),
              crest(f.away.logo), f.away.name),
            b ? el('div', { cls: 'btn primary f', text: '▶  ' + (b.ch.display || b.ch.name), ok: function () { playLive(b.ch, (bm[f.id] || []).map(function (y) { return y.ch; }), null); } }) : null,
            el('div', { cls: 'btn f', text: 'Détails', ok: function () { go('foot', { day: 0 }); } })));
        });
      }).catch(function () { });
      // Sport en direct : chaînes de sport françaises, tout de suite à l'écran (comme sur Fire TV).
      liveIndex().then(function (li) {
        var sp = (li.byFam.SPORT_FR || []).slice(0, 16);
        place('sport', rowOf('Sport en direct', sp, function (c) {
          return card({ kind: 'sp', id: c.id, name: c.display || c.name, image: c.image }, { land: true, sub: c.place.broadcaster, ok: function () { playLive(c, li.byFam.SPORT_FR, 'fam:SPORT_FR'); },
            info: { show: function (it) { info.show(it, '', { kicker: 'Sport en direct', title: c.display || c.name, late: nowOn(c),
              meta: [el('span', { cls: 'tag', text: 'EN DIRECT' }), c.place.broadcaster ? el('span', { text: c.place.broadcaster }) : null].filter(Boolean), acts: function () { return [
              { label: 'Regarder', icon: 'play', primary: true, ok: function () { playLive(c, li.byFam.SPORT_FR, 'fam:SPORT_FR'); } }, info.favAct(c),
              { label: 'Guide TV', icon: 'guide', ok: function () { go('guide', 'fam:SPORT_FR'); } }]; } }); } } });
        }));
      }).catch(function () { });
      // Calculs plus longs (catalogue complet, TMDB) : rangées ajoutées dès qu'elles sont prêtes.
      catalogIndex().then(function (idx) {
        var week = Date.now() / 1000 - 7 * 86400;
        var news = idx.all[0].concat(idx.all[1]).filter(function (i) { return i.added >= week; }).sort(function (x, y) { return y.added - x.added; });
        var seen = {}, uniq = news.filter(function (i) { var k = i.kind + i._key; if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 30);
        var nf = news.filter(function (i) { return i.kind === 'movie'; }).length, ns = news.length - nf;
        place('news', rowOf('Nouveautés de la semaine' + (news.length ? '  ·  ' + [nf ? nf + ' film' + (nf > 1 ? 's' : '') : '', ns ? ns + ' série' + (ns > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') : ''), uniq,
          function (m) { return card(m, { info: info, extra: 'Nouveau' }); }));
        // Trakt : Ma liste synchronisée en arrière-plan, puis « Recommandé pour vous » (titres présents dans l'abonnement).
        if (TRAKT.connected()) {
          traktSync(false);
          traktRecs(idx).then(function (out) {
            if (out.length) place('trakt', rowOf('Recommandé pour vous sur Trakt', out, function (m) { return card(m, { info: info, extra: 'Trakt' }); }));
          }).catch(function () { });
        }
        if (!TMDB.hasKey()) return;
        [['movie', 'movie', 'top-movie', 'Top 10 des films du moment'], ['tv', 'series', 'top-series', 'Top 10 des séries du moment']].forEach(function (t) {
          TMDB.trending(t[0]).then(function (list) {
            var out = [], ids = {};
            list.forEach(function (x) { if (out.length >= 10) return; var it = available(idx, t[1], x); if (it && !ids[it.id]) { ids[it.id] = 1; out.push(it); } });
            if (out.length >= 3) place(t[2], [el('h2', { text: t[3] }), el('div', { cls: 'row' }, out.map(function (it, i) { return topCard(it, i + 1, info); }))]);
          }).catch(function () { });
        });
        // « Parce que vous avez regardé » : recommandations TMDB du dernier titre regardé, disponibles dans l'abonnement.
        var last = resumeList()[0];
        if (last) {
          var it0 = { kind: last.kind === 'movie' ? 'movie' : 'series', id: last.kind === 'movie' ? last.id : last.seriesId, name: last.title };
          TMDB.match(it0).then(function (d) {
            if (!d) return;
            return TMDB.recommendations(d.type, d.id).then(function (recs) {
              var out = [], ids = {};
              recs.forEach(function (x) { var it = available(idx, it0.kind, x); if (it && !ids[it.id] && out.length < 15) { ids[it.id] = 1; out.push(it); } });
              if (out.length) place('because', rowOf('Parce que vous avez regardé « ' + TMDB.clean(last.title).title + ' »', out, function (m) { return card(m, { info: info, extra: 'Suggestion' }); }));
            });
          }).catch(function () { });
        }
      });
      return el('div', {}, info, rows);
    });
  };

  function browse(kind) {
    return categories(kind).then(function (cats) {
      var grid = el('div', { cls: 'grid' });
      var title = el('h1', { text: kind === 'movie' ? 'Films' : 'Séries' });
      var chips = el('div', { cls: 'row' });
      var shownCat = null;
      function fill(list, label) {
        grid.innerHTML = '';
        if (!list.length) { add(grid, el('p', { cls: 'empty', text: 'Rien dans cette catégorie.' })); return; }
        var n = 0;
        function more() {
          var chunk = list.slice(n, n + 140); n += chunk.length;
          var btn = grid.querySelector('.morebtn'); if (btn) btn.remove();
          chunk.forEach(function (i) { add(grid, card(i, { info: { show: function (it) { var d = TMDB.cached(it); setBackdrop(d && d.b ? TMDB.img(d.b, 'w1280') : null); } } })); });
          if (n < list.length) add(grid, el('div', { cls: 'btn f morebtn', text: 'Afficher plus (' + (list.length - n) + ')', ok: function () { var f = cur; more(); setFocus(grid.querySelectorAll('.card')[n - chunk.length] || f); } }));
        }
        more();
      }
      function pick(cat, chip) {
        Array.prototype.forEach.call(chips.children, function (c) { c.classList.toggle('on', c === chip); });
        if (shownCat === cat) return;
        shownCat = cat;
        grid.innerHTML = ''; add(grid, el('div', { cls: 'loading', text: 'Chargement…' }));
        (cat ? items(kind, cat) : recent(kind)).then(function (l) { if (shownCat === cat) fill(l, chip.textContent); })
          .catch(function (e) { grid.innerHTML = ''; add(grid, el('p', { cls: 'err', text: e.message })); });
      }
      var first = el('div', { cls: 'chip f first on', text: 'Ajouts récents', 'data-k': 'c-' });
      first._ok = function () { pick('', first); };
      add(chips, first);
      cats.forEach(function (c) { var ch = el('div', { cls: 'chip f', text: c.name, 'data-k': 'c-' + c.id }); ch._ok = function () { pick(c.id, ch); }; add(chips, ch); });
      pick('', first);
      return el('div', { cls: 'scroll vs', style: 'padding-top:24px' }, title, el('p', { cls: 'muted', text: 'Choisissez une catégorie puis OK.' }), chips, grid);
    });
  }
  SCREENS.browse = function (kind) { return browse(kind || 'movie'); };
  SCREENS.movies = function () { return cinema('movie'); };
  SCREENS.series = function () { return cinema('series'); };

  // Films / Séries comme sur le Cube : visuel plein écran + Top 10, derniers ajouts, sorties de l'année, suggestions,
  // puis « Parcourir par catégorie » pour tout le catalogue.
  function cinema(kind) {
    var label = kind === 'movie' ? 'films' : 'séries', tk = kind === 'movie' ? 'movie' : 'tv';
    return recent(kind).catch(function () { return []; }).then(function (rec) {
      var info = infoPanel(), rows = el('div', { cls: 'home-rows vs' }), slot = {};
      function place(n, nodes) { var s0 = slot[n]; if (!s0) return; s0.innerHTML = ''; add(s0, nodes); settle(rows); }
      ['top', 'recent', 'year', 'because', 'cats', 'hint'].forEach(function (n) { slot[n] = el('div'); rows.appendChild(slot[n]); });
      var extra = kind === 'movie' ? 'Film' : 'Série';
      place('recent', rowOf(kind === 'movie' ? 'Derniers films ajoutés' : 'Dernières séries ajoutées', rec, function (m) { return card(m, { info: info, extra: 'Nouveau' }); }));
      if (rec[0]) info.show(rec.filter(function (m) { return m.image; })[0] || rec[0], 'À l\'affiche');
      if (!TMDB.hasKey()) place('hint', el('div', { cls: 'hintcard f', text: 'Ajoutez votre clé TMDB (Réglages) pour le Top 10 et les visuels.', ok: function () { stack = []; go('settings'); } }));
      catalogIndex().then(function (idx) {
        var all = idx.all[kind === 'movie' ? 0 : 1], y = new Date().getFullYear(), seen = {};
        var yr = all.filter(function (i) { var yy = i._year || parseInt(i.year, 10); return yy >= y - 1; })
          .sort(function (a, b) { return (b._year || 0) - (a._year || 0) || b.added - a.added; })
          .filter(function (i) { if (seen[i._key]) return false; seen[i._key] = 1; return true; }).slice(0, 30);
        place('year', rowOf('Sorties ' + (y - 1) + ' – ' + y, yr, function (m) { return card(m, { info: info, extra: extra }); }));
        if (TMDB.hasKey()) {
          TMDB.trending(tk).then(function (list) {
            var out = [], ids = {};
            list.forEach(function (x) { if (out.length >= 10) return; var it = available(idx, kind, x); if (it && !ids[it.id]) { ids[it.id] = 1; out.push(it); } });
            if (out.length >= 3) {
              place('top', [el('h2', { text: 'Top 10 des ' + label + ' du moment' }), el('div', { cls: 'row' }, out.map(function (it, i) { return topCard(it, i + 1, info); }))]);
              // Arrivée sur l'écran : le Top 10 d'abord.
              if (cur && rows.contains(cur) && !cur.closest('[data-slot="top"]')) { var t0 = slot.top.querySelector('.f'); if (t0 && cur === rows.querySelector('.f.first')) setFocus(t0); }
            }
          }).catch(function () { });
          var last = resumeList().filter(function (r) { return (r.kind === 'movie') === (kind === 'movie'); })[0];
          if (last) {
            var it0 = { kind: kind, id: kind === 'movie' ? last.id : last.seriesId, name: last.title };
            TMDB.match(it0).then(function (d) {
              if (!d) return;
              return TMDB.recommendations(d.type, d.id).then(function (recs) {
                var out = [], ids = {};
                recs.forEach(function (x) { var it = available(idx, kind, x); if (it && !ids[it.id] && out.length < 15) { ids[it.id] = 1; out.push(it); } });
                if (out.length) place('because', rowOf('Parce que vous avez regardé « ' + TMDB.clean(last.title).title + ' »', out, function (m) { return card(m, { info: info, extra: 'Suggestion' }); }));
              });
            }).catch(function () { });
          }
        }
      });
      categories(kind).then(function (cats) {
        place('cats', [el('h2', { text: 'Parcourir par catégorie' }), el('div', { cls: 'row' }, [el('div', { cls: 'chip f', text: 'Tout le catalogue', ok: function () { go('browse', kind); } })]
          .concat(cats.slice(0, 40).map(function (c) { return el('div', { cls: 'chip f', text: c.name, ok: function () { go('browse', kind); setTimeout(function () { var ch = app.querySelector('[data-k="c-' + c.id + '"]'); if (ch && ch._ok) { ch._ok(); setFocus(ch); } }, 400); } }); })))]);
      }).catch(function () { });
      slot.top.setAttribute('data-slot', 'top');
      var firstCard = slot.recent.querySelector('.f'); if (firstCard) firstCard.classList.add('first');
      return el('div', {}, info, rows);
    });
  }

  // ---------- Fiche film / série : composition cinéma ----------
  // Fond plein écran + colonne à gauche (titre, infos, résumé, actions). L'affiche ne sert qu'en repli, sans fond.
  // Rien n'attend TMDB : Lecture est utilisable tout de suite, TMDB habille la fiche quand il répond.
  function durFr(min) {
    min = Math.round(min);
    if (!(min > 0)) return '';
    var h = Math.floor(min / 60), m = min % 60;
    return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }
  // Durée annoncée par le fournisseur (« 01:46:00 », secondes ou minutes) → minutes.
  function provMin(i) {
    var s = num(i.duration_secs);
    if (s > 0) return s / 60;
    var d = str(i.duration).trim(), m = d.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) return m[3] != null ? +m[1] * 60 + +m[2] + +m[3] / 60 : +m[1] + +m[2] / 60;
    var n = parseInt(d, 10);
    return n > 0 ? n : 0;
  }
  function genres2(g) { return str(g).split(/\s*[,/|]\s*/).filter(Boolean).slice(0, 2).join(', '); }
  function ico(name) { var s = el('span', { cls: 'bi' }); s.innerHTML = FICONS[name] || ''; return s; }
  function fbtn(label, icon, k, ok, primary) {
    return el('div', { cls: 'btn f' + (primary ? ' primary first' : ''), 'data-k': k, ok: ok }, ico(icon), el('span', { cls: 'bl', text: label }));
  }
  function listBtn(key, val) {
    var b = fbtn('', 'plus', 'mylist', null);
    function paint(on) { b.classList.toggle('inlist', on); b.firstChild.innerHTML = FICONS[on ? 'check' : 'plus']; b.lastChild.textContent = on ? 'Dans Ma liste' : 'Ma liste'; }
    paint(!!wlist[key]);
    b._ok = function () { paint(toggle(wlist, 'watchlist', key, val)); };
    return b;
  }
  function svg(d, fill) { return '<svg viewBox="0 0 24 24" width="100%" height="100%" ' + (fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"') + '>' + d + '</svg>'; }
  var FICONS = {
    play: svg('<path d="M7 4.6v14.8l12.2-7.4z"/>', true),
    restart: svg('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.6h4.6"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    check: svg('<path d="M5 12.5l4.6 4.5L19 7.5"/>'),
    trailer: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.2"/>'),
    list: svg('<path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.2M4 12h.2M4 17.5h.2"/>'),
    star: svg('<path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 17l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>'),
    starOn: svg('<path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 17l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>', true),
    stop: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>', true),
    guide: svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 9.5h18M9 9.5v10"/>'),
    trash: svg('<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/>')
  };
  var PERSON = '<svg viewBox="0 0 24 24" width="54%" height="54%"><circle cx="12" cy="8.3" r="4.2" fill="currentColor"/><path d="M3.8,21 C4.6,16.4 8,14 12,14 C16,14 19.4,16.4 20.2,21 Z" fill="currentColor"/></svg>';
  function ficheParts(kind, name, plot) {
    var h = el('h1', { text: name });
    var parts = { kind: kind, name: name, poster: el('div', { cls: 'fposter hidden' }), tbox: el('div', { cls: 'ftitle' }, h), h1: h,
      facts: el('div', { cls: 'fmeta' }), rates: el('div', { cls: 'frates hidden' }), plot: el('div', { cls: 'fplot', text: plot }), crew: el('div', { cls: 'fcrew hidden' }),
      actions: el('div', { cls: 'actions' }), after: el('div'), details: el('div'), det: {} };
    parts.more = el('div', { cls: 'fmore f hidden', 'data-k': 'more', ok: function () { openMore(parts.name, parts.plot.textContent); } }, ico('info'), el('span', { text: 'En savoir plus' }));
    if (!plot) parts.plot.classList.add('hidden');
    return parts;
  }
  function setMeta(parts, v) {
    parts.lastMeta = v;
    parts.facts.innerHTML = '';
    [v.year, v.genre, v.dur, v.seasons].filter(Boolean).forEach(function (t) { add(parts.facts, el('span', { text: t })); });
    // Notes de sources connues : IMDb, Rotten Tomatoes, Metacritic (OMDb) sur leur propre ligne, sinon TMDB dans la ligne d'infos.
    // La note du fournisseur est masquée.
    var om = parts.om, r = parts.rates;
    r.innerHTML = '';
    if (om) [['IMDb', om.imdb ? OMDB.fr(om.imdb) : ''], ['Rotten Tomatoes', om.rt ? om.rt.replace('%', '\u00a0%') : ''], ['Metacritic', om.mc]].forEach(function (x) {
      if (x[1]) add(r, el('span', { cls: 'rt' }, el('b', { text: x[0] }), el('span', { text: x[1] })));
    });
    r.classList.toggle('hidden', !r.firstChild);
    if (!(om && om.imdb) && v.rate > 0) add(parts.facts, el('span', { cls: 'rate', text: '★ ' + v.rate.toFixed(1).replace('.', ',') + ' TMDB' }));
    parts.facts.classList.toggle('hidden', !parts.facts.firstChild);
  }
  function setCrew(parts, who) {
    if (!who || parts.crewSet) return;
    parts.crewSet = true;
    parts.crew.innerHTML = '';
    add(parts.crew, [el('span', { cls: 'fl', text: (parts.kind === 'series' ? 'Création' : 'Réalisation') + ' : ' }), el('span', { text: who })]);
    parts.crew.classList.remove('hidden');
  }
  function checkMore(parts) {
    var p = parts.plot;
    if (!p.isConnected) return;
    parts.more.classList.toggle('hidden', p.classList.contains('hidden') || p.scrollHeight <= p.clientHeight + 4);
  }
  function showPoster(parts, url) {
    url = safeUrl(url);
    if (!url) return;
    parts.poster.style.backgroundImage = 'url("' + url + '")';
    parts.poster.classList.remove('hidden');
  }
  function ficheNode(parts, kicker, middle) {
    return el('div', { cls: 'scroll vs fiche' },
      el('div', { cls: 'ftop' }, parts.poster,
        el('div', { cls: 'fcol' }, el('div', { cls: 'kicker', text: kicker }), parts.tbox, parts.facts, parts.rates, parts.plot, parts.more, parts.actions, parts.crew)),
      middle, parts.after, parts.details);
  }
  // V2 : panneau « Détails » en bas de fiche (atteint avec ▼) ; valeurs du fournisseur, complétées par TMDB.
  function setDetails(parts, v) {
    Object.keys(v).forEach(function (k) { if (v[k]) parts.det[k] = v[k]; });
    var order = [['genre', 'Genre'], ['dur', 'Durée'], ['seasons', 'Saisons'], ['eps', 'Épisodes'], ['year', 'Sortie'],
      ['imdb', 'Note IMDb'], ['rt', 'Rotten Tomatoes'], ['mc', 'Metacritic'], ['rate', 'Note TMDB'], ['country', 'Pays'], ['video', 'Vidéo'], ['audio', 'Audio']];
    var rows = order.filter(function (o) { return parts.det[o[0]]; });
    parts.details.innerHTML = '';
    if (rows.length < 2) return;
    add(parts.details, [el('h2', { cls: 'fsec', text: 'Détails' }), el('div', { cls: 'fdet f', 'data-k': 'details' }, rows.map(function (o) {
      return el('div', { cls: 'dt' }, el('div', { cls: 'dl', text: o[1] }), el('div', { cls: 'dv', text: parts.det[o[0]] }));
    }))]);
  }
  // (Réalisation / Création restent dans la ligne de crédits sous les boutons : pas de doublon ici.)
  // Caractéristiques techniques annoncées par le fournisseur (si présentes).
  function techOf(i) {
    var v = i.video || {}, a = i.audio || {}, out = {};
    if (num(v.width) && num(v.height)) out.video = (num(v.height) >= 2000 ? '4K · ' : num(v.height) >= 1000 ? 'Full HD · ' : num(v.height) >= 700 ? 'HD · ' : '') + num(v.width) + '×' + num(v.height) + (v.codec_name ? ' · ' + String(v.codec_name).toUpperCase() : '');
    if (a.codec_name) out.audio = String(a.codec_name).toUpperCase() + (num(a.channels) >= 6 ? ' 5.1' : num(a.channels) === 2 ? ' stéréo' : '');
    if (i.country) out.country = str(i.country);
    return out;
  }
  // Distribution : portraits chargés au fur et à mesure (8 d'avance), silhouette neutre sans photo.
  function castRow(cast) {
    var row = el('div', { cls: 'row cast' });
    function near(i) {
      for (var j = i; j < i + 9 && j < row.children.length; j++) {
        var ph = row.children[j].firstChild, u = ph.getAttribute('data-bg');
        if (u) { ph.style.backgroundImage = 'url("' + u + '")'; ph.removeAttribute('data-bg'); }
      }
    }
    cast.forEach(function (c, i) {
      var u = c.photo ? safeUrl(TMDB.img(c.photo, 'w185')) : '';
      var ph = el('div', { cls: 'ph' + (u ? '' : ' none') });
      if (!u) ph.innerHTML = PERSON;
      else if (i < 9) ph.style.backgroundImage = 'url("' + u + '")';
      else ph.setAttribute('data-bg', u);
      add(row, el('div', { cls: 'pc f', 'data-k': 'cast' + i, onfocus: function () { near(i); } }, ph,
        el('div', { cls: 'pn', text: c.name }), c.role ? el('div', { cls: 'pr', text: c.role }) : null));
    });
    return row;
  }
  // Synopsis complet : fenêtre au-dessus de la fiche, ▲ ▼ pour défiler, OK ou Retour pour fermer.
  var modal = null;
  function openMore(title, text) {
    var prev = cur;
    var txt = el('div', { cls: 'more-txt', text: text });
    var ov = el('div', { cls: 'more-ov' }, el('div', { cls: 'more-box' }, el('div', { cls: 'kicker', text: 'Synopsis' }), el('h2', { text: title }), txt,
      el('div', { cls: 'more-hint', text: 'OK ou Retour pour fermer' })));
    if (cur) cur.classList.remove('focus');
    $('#shell').appendChild(ov);
    modal = { box: txt, close: function (restore) {
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      modal = null;
      if (restore) setFocus(prev && prev.isConnected ? prev : focusables()[0]);
    } };
  }
  function modalKey(k) {
    if (modal.key) { modal.key(k); return; }
    if (k === K.UP) modal.box.scrollTop -= 130;
    else if (k === K.DOWN) modal.box.scrollTop += 130;
    else if (k === K.ENTER || k === K.BACK || k === K.ESC || k === K.BKSP) modal.close(true);
  }

  // ---------------- saisie depuis le téléphone (QR code), comme sur la Fire TV ----------------
  // Le service AdItvSmTv2.Phone (service/phone.js) ouvre une page sur le réseau local de la TV, protégée par le jeton du
  // QR code ou le code à 4 chiffres ; les valeurs saisies reviennent ici par message port, une seule fois.
  var PHONE_FORMS = {
    login: { title: 'Connexion à votre abonnement', intro: 'Saisissez les accès donnés par votre fournisseur. Ils sont envoyés directement à la TV, sur votre Wi-Fi.', fields: [
      { name: 'server', label: 'Adresse du serveur', placeholder: 'http://exemple.fournisseur:8080', type: 'url' },
      { name: 'username', label: 'Identifiant', placeholder: 'Identifiant fourni' },
      { name: 'password', label: 'Mot de passe', placeholder: '', secret: true }] },
    tmdbKey: { title: 'Clé TMDB', intro: 'Collez la clé API (v3) ou le jeton d\'accès en lecture (v4) de votre compte themoviedb.org.',
      fields: [{ name: 'value', label: 'Clé ou jeton TMDB', placeholder: 'Coller ici', secret: true }] },
    footKey: { title: 'Clé API-Football', intro: 'Collez la clé de votre compte api-football.com (tableau de bord, « API Key »).',
      fields: [{ name: 'value', label: 'Clé API-Football', placeholder: 'Coller ici', secret: true }] },
    omdbKey: { title: 'Clé OMDb', intro: 'Collez la clé reçue par e-mail d\'omdbapi.com (après avoir cliqué sur le lien d\'activation).',
      fields: [{ name: 'value', label: 'Clé OMDb', placeholder: 'Coller ici', secret: true }] },
    traktApp: { title: 'Application Trakt', intro: 'Sur developer.trakt.tv/apps, ouvrez votre application « ADI TV » et copiez son Client ID.',
      fields: [{ name: 'clientid', label: 'Client ID', placeholder: 'Coller ici' }] },
    fdKey: { title: 'Clé football-data.org', intro: 'Collez la clé reçue par e-mail après l\'inscription gratuite sur football-data.org (« API Token »).',
      fields: [{ name: 'value', label: 'Clé football-data.org', placeholder: 'Coller ici', secret: true }] }
  };
  var PHONE = (function () {
    var PORT = 'aditv.phone', listeners = {}, state = 0, appId = '', svcId = '';
    function setup() {
      if (state) return state > 0;
      state = -1;
      if (!ON_TV || !window.tizen || !tizen.messageport || !tizen.application) return false;
      try {
        var info = tizen.application.getCurrentApplication().appInfo;
        appId = info.id; svcId = info.packageId + '.Phone';
        var onMsg = function (items) {
          var m = {};
          (items || []).forEach(function (x) { m[x.key] = Array.isArray(x.value) ? x.value[0] : x.value; });
          var l = listeners[m.sid];
          if (l) l(m);
        }, n = 0;
        // Port de confiance (même certificat) ; port ordinaire en secours. Seuls les messages portant l'identifiant
        // aléatoire d'une saisie en cours sont pris en compte.
        try { tizen.messageport.requestTrustedLocalMessagePort(PORT).addMessagePortListener(onMsg); n++; } catch (e) { }
        try { tizen.messageport.requestLocalMessagePort(PORT).addMessagePortListener(onMsg); n++; } catch (e) { }
        if (!n) return false;
        state = 1;
        watchIp();
      } catch (e) { return false; }
      return true;
    }
    function call(data, okf, fail) {
      // Valeur vide refusée par la TV (InvalidValuesError, vu sur la QE55Q65R avec « ip ») : la donnée est omise.
      var ac = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service', null, null, null,
        Object.keys(data).filter(function (k) { return data[k] != null && String(data[k]) !== ''; })
          .map(function (k) { return new tizen.ApplicationControlData(k, [String(data[k])]); }));
      tizen.application.launchAppControl(ac, svcId, function () { if (okf) okf(); }, function (e) { if (fail) fail(e); });
    }
    // Adresse de la TV sur le réseau local, en secours de celle que le service trouve lui-même.
    var ipSeen = '';
    function lanIp() {
      var ip = '';
      try { ip = (window.webapis && webapis.network && webapis.network.getIp()) || ''; } catch (e) { }
      return ip || ipSeen;
    }
    function watchIp() {
      try {
        ['WIFI_NETWORK', 'ETHERNET_NETWORK'].forEach(function (t) {
          tizen.systeminfo.getPropertyValue(t, function (v) { if (v && v.ipAddress && /^\d+\.\d+\.\d+\.\d+$/.test(v.ipAddress) && v.ipAddress !== '0.0.0.0') ipSeen = v.ipAddress; }, function () { });
        });
      } catch (e) { }
    }
    function rnd(n) { var a = new Uint32Array(n || 2), s = ''; crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) s += ('0000000' + a[i].toString(16)).slice(-8); return s; }
    function errTxt(e) { return e ? String((e.name ? e.name : '') + (e.message ? ' : ' + e.message : '')).slice(0, 140) || 'erreur' : 'erreur'; }
    // Port de contrôle du service sur la TV elle-même (2e chemin de réponse, comme TizenBrew). Même valeur que service/phone.js.
    var CTRL = 'http://127.0.0.1:47123';
    function ctrlGet(path, cb) {
      var x = new XMLHttpRequest(), fired = false;
      function fin(c, j) { if (!fired) { fired = true; cb(c, j); } }
      try {
        x.open('GET', CTRL + path, true); x.timeout = 1500;
        x.onload = function () { var j = null; try { j = JSON.parse(x.responseText); } catch (e) { } fin(x.status, j); };
        x.onerror = x.ontimeout = x.onabort = function () { fin(0, null); };
        x.send();
      } catch (e) { fin(0, null); }
    }
    // Dernière étape notée par le service (jamais de valeur saisie).
    function svcDiag(since) {
      try { var d = tizen.preference.exists('phoneDiag') ? JSON.parse(tizen.preference.getValue('phoneDiag')) : null; return d && d.at >= since ? d : null; } catch (e) { return null; }
    }
    return {
      available: setup,
      // on(m) : m.state = 'ready' (url, short, pin) | 'received' (v_<champ>) | 'closed' (reason, detail). Renvoie stop().
      open: function (form, on) {
        var noSvc = 'La saisie depuis le téléphone n\'a pas pu démarrer sur cette TV. Saisissez les informations avec la télécommande.';
        if (!setup()) { on({ state: 'closed', reason: noSvc, detail: 'messagerie Tizen (message port) indisponible dans l\'appli' }); return function () { }; }
        var sid = rnd(2), key = rnd(4), t0 = Date.now() - 2000, done = false, seen = false, ready = false;
        var launched = false, launchErr = '', heard = false, pollT = null, failT = null;
        function finish() { done = true; clearTimeout(pollT); clearTimeout(failT); delete listeners[sid]; }
        function end(m) { if (done) return; finish(); on(m); }
        function got(m) {
          if (done) return;
          seen = true;
          if (m.state === 'ready') { if (!ready) { ready = true; on(m); } }
          else if (m.state === 'received' || m.state === 'closed') end(m);
        }
        listeners[sid] = got;
        // Ce qui a échoué, en clair : montré sous le message pour pouvoir le signaler.
        function detail() {
          var d = svcDiag(t0);
          if (d && d.stage === 'erreur') return 'erreur dans le service (' + d.info + ')';
          if (d) return 'service démarré (dernière étape : ' + d.stage + (d.info ? ' — ' + d.info : '') + '), mais sa réponse n\'arrive pas' + (heard ? '' : ' ; port 47123 muet');
          if (launchErr) return 'lancement du service refusé (' + launchErr + ')';
          if (heard) return 'service actif, mais la demande ne lui est pas parvenue';
          return launched ? 'service lancé, mais aucune trace de démarrage' : 'le lancement du service ne répond pas';
        }
        function launch(retry) {
          try {
            call({ cmd: 'start', reply: appId, port: PORT, sid: sid, k: key, ip: lanIp(), form: JSON.stringify(form) },
              function () { launched = true; },
              function (e) { launchErr = errTxt(e); if (!retry && !done) setTimeout(function () { if (!done) launch(true); }, 1500); });
          } catch (e) { launchErr = errTxt(e); }
        }
        function poll() {
          if (done) return;
          ctrlGet('/s?sid=' + sid + '&k=' + key, function (code, j) {
            if (done) return;
            if (code) heard = true;
            if (code === 200 && j && j.state && j.state !== 'starting' && j.state !== 'done') got(j);
            pollT = setTimeout(poll, ready ? 1200 : 600);
          });
        }
        launch(false);
        pollT = setTimeout(poll, 500);
        // Pas de réponse du service, par aucun des deux chemins : il n'a pas démarré.
        failT = setTimeout(function () { if (!seen) end({ state: 'closed', reason: noSvc, detail: detail() }); }, 15000);
        return function stop() { if (done) return; finish(); try { call({ cmd: 'stop', sid: sid }); } catch (e) { } };
      }
    };
  })();
  var qrLoad = null;
  function needQr(cb) {
    if (window.qrcode) { cb(); return; }
    if (!qrLoad) {
      qrLoad = [];
      var s = document.createElement('script');
      s.src = 'js/qrcode.js';
      s.onload = function () { var l = qrLoad; qrLoad = null; l.forEach(function (f) { f(); }); };
      s.onerror = function () { qrLoad = null; };
      document.head.appendChild(s);
    }
    qrLoad.push(cb);
  }
  // QR code dessiné en modules entiers (net à 3 m), marge blanche de 4 modules.
  function qrCanvas(text) {
    var q = qrcode(0, 'M');
    q.addData(text); q.make();
    var n = q.getModuleCount(), m = 4, cell = Math.max(4, Math.floor(344 / (n + 2 * m))), size = cell * (n + 2 * m);
    var c = document.createElement('canvas');
    c.width = c.height = size; c.className = 'qr';
    var g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, size, size); g.fillStyle = '#000000';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
    return c;
  }
  var phoneActive = null;
  // Bloc QR code + adresse courte + code. received(values) est appelé une fois ; again = bouton « nouveau QR code ».
  function phoneBox(form, received, opts) {
    opts = opts || {};
    var qr = el('div', { cls: 'qrbox' });
    var info = el('div', { cls: 'ph-info' });
    var msg = el('p', { cls: 'ph-msg muted' }), det = el('p', { cls: 'ph-det' });
    var again = el('div', { cls: 'btn f hidden', 'data-k': 'phagain', text: 'Afficher un nouveau QR code' });
    var node = el('div', { cls: 'phone' + (opts.cls ? ' ' + opts.cls : '') }, opts.kicker ? el('div', { cls: 'kicker', text: opts.kicker }) : null, qr,
      el('div', { cls: 'ph-txt' }, info, msg, det, again));
    var stop = null, api;
    function wait(t) { qr.innerHTML = ''; qr.classList.add('off'); add(qr, el('div', { cls: 'qrwait', text: t })); }
    function closedState(reason, detail) {
      stop = null; if (phoneActive === api) phoneActive = null;
      wait('');
      info.innerHTML = '';
      msg.className = 'ph-msg err'; msg.textContent = reason;
      det.textContent = detail ? 'Détail technique (ADI TV ' + VERSION + ') : ' + detail + '.' : '';
      again.classList.remove('hidden');
      if (opts.onClosed) opts.onClosed();
    }
    function start() {
      if (stop) stop();
      var wasOn = cur === again;
      again.classList.add('hidden');
      if (wasOn && opts.fallback) setFocus(opts.fallback());
      info.innerHTML = ''; det.textContent = '';
      msg.className = 'ph-msg muted'; msg.textContent = 'Ouverture de la saisie sur le réseau local…';
      wait('…');
      phoneActive = api;
      stop = PHONE.open(form, function (m) {
        if (m.state === 'ready') {
          needQr(function () {
            if (phoneActive !== api) return;
            qr.innerHTML = ''; qr.classList.remove('off'); qr.appendChild(qrCanvas(m.url));
            msg.textContent = '';
            info.innerHTML = '';
            add(info, [
              el('div', { cls: 'ph-step' }, el('b', { text: '1' }), 'Scannez le QR code avec l\'appareil photo du téléphone (même Wi-Fi que la TV).'),
              el('div', { cls: 'ph-step' }, el('b', { text: '2' }), 'Tapez ou collez les informations, puis «\u00a0Envoyer à la TV\u00a0».'),
              el('div', { cls: 'ph-alt' }, 'Sans QR code\u00a0: ouvrez ', el('span', { cls: 'ph-url', text: m.short }), ' puis tapez le code ',
                el('span', { cls: 'ph-pin', text: m.pin })),
              el('p', { cls: 'ph-note', text: 'La page est servie par la TV elle-même, sur votre réseau local, sans passer par Internet. Elle se ferme après l\'envoi, au bout de 10 minutes ou après 5 essais faux.' })]);
          });
        } else if (m.state === 'received') {
          stop = null; if (phoneActive === api) phoneActive = null;
          wait('✓');
          info.innerHTML = '';
          msg.className = 'ph-msg ok'; msg.textContent = 'Reçu depuis le téléphone.';
          if (opts.againAfter) again.classList.remove('hidden');
          var v = {};
          Object.keys(m).forEach(function (k) { if (k.indexOf('v_') === 0) v[k.slice(2)] = String(m[k] == null ? '' : m[k]); });
          received(v);
        } else closedState(m.reason || 'Saisie fermée.', m.detail);
      });
    }
    again._ok = start;
    api = { node: node, start: start, again: again, stop: function (reason) {
      if (!stop) return;
      stop(); stop = null;
      if (reason) closedState(reason); else if (phoneActive === api) phoneActive = null;
    } };
    return api;
  }
  // Fenêtre « Saisir depuis mon téléphone » (clés TMDB, FootAdi). Retour ferme ; OK sur « Fermer » aussi.
  function phoneModal(form, onValues) {
    var prev = cur, sel = null, closeBtn = el('div', { cls: 'btn', 'data-k': 'phclose', text: 'Fermer' });
    var box = phoneBox(form, function (v) { m.close(true); onValues(v); }, { cls: 'prow', onClosed: function () { mark(box.again); } });
    var ov = el('div', { cls: 'more-ov ph-ov' }, el('div', { cls: 'ph-box' }, el('div', { cls: 'kicker', text: form.title }),
      el('h2', { text: 'Saisir depuis mon téléphone' }), box.node, el('div', { cls: 'ph-acts' }, closeBtn)));
    function mark(e) { [box.again, closeBtn].forEach(function (x) { x.classList.toggle('focus', x === e); }); sel = e; }
    if (cur) cur.classList.remove('focus');
    $('#shell').appendChild(ov);
    var m = modal = { box: null, key: function (k) {
      if (k === K.BACK || k === K.ESC || k === K.BKSP) { m.close(true); return; }
      var two = !box.again.classList.contains('hidden');
      if (two && (k === K.UP || k === K.DOWN || k === K.LEFT || k === K.RIGHT)) mark(sel === closeBtn ? box.again : closeBtn);
      else if (k === K.ENTER) { if (sel === closeBtn) m.close(true); else { mark(closeBtn); box.start(); } }
    }, close: function (restore) {
      box.stop();
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      if (modal === m) modal = null;
      if (restore) setFocus(prev && prev.isConnected ? prev : focusables()[0]);
    } };
    mark(closeBtn);
    box.start();
  }
  // Bouton « Depuis mon téléphone » à côté d'un champ (seulement sur la TV, si le service répond).
  function phoneBtn(formKey, onValues) {
    if (!PHONE.available()) return null;
    return el('div', { cls: 'btn f', 'data-k': 'ph' + formKey, text: 'Depuis mon téléphone (QR code)', ok: function () { phoneModal(PHONE_FORMS[formKey], onValues); } });
  }

  // Habillage TMDB : fond, logo-titre, résumé, infos, bande-annonce, réalisation, distribution. fb = repli fournisseur.
  function enrichDetail(it, parts, fb) {
    var tries = 0;
    function whenShown(fn) { if (parts.tbox.isConnected) fn(); else if (tries++ < 60) setTimeout(function () { whenShown(fn); }, 50); }
    function fallback() { if (fb.bd) setBackdrop(fb.bd); else showPoster(parts, fb.poster); }
    setMeta(parts, fb.meta);
    setCrew(parts, fb.director);
    setDetails(parts, { year: fb.meta.year, genre: fb.meta.genre, dur: fb.meta.dur, seasons: fb.meta.seasons, eps: fb.meta.eps, who: fb.director });
    if (fb.tech) setDetails(parts, fb.tech);
    // Notes OMDb : par l'identifiant IMDb (TMDB), sinon par le titre et l'année.
    function omdbFor(d) {
      if (!OMDB.hasKey()) return;
      (d ? TMDB.imdb(d) : Promise.resolve('')).then(function (im) {
        var c = TMDB.clean(it.name);
        return OMDB.ratings({ imdb: im, title: (d && d.ot) || c.title, year: (d && d.y) || c.year || fb.meta.year, kind: it.kind });
      }).then(function (om) {
        if (!om || !parts.tbox.isConnected) return;
        parts.om = om;
        setMeta(parts, parts.lastMeta);
        setDetails(parts, { imdb: om.imdb ? OMDB.fr(om.imdb) + ' / 10' + (om.votes ? ' · ' + OMDB.votesFr(om.votes) : '') : '',
          rt: om.rt ? om.rt.replace('%', '\u00a0%') : '', mc: om.mc ? om.mc + ' / 100' : '' });
      });
    }
    if (!TMDB.hasKey()) { whenShown(function () { fallback(); checkMore(parts); }); omdbFor(null); return; }
    TMDB.match(it).then(function (d) { whenShown(function () { apply(d); }); });
    function apply(d) {
      if (!parts.tbox.isConnected) return;
      if (!d) { fallback(); checkMore(parts); omdbFor(null); return; }
      if (d.b) setBackdrop(TMDB.img(d.b, 'w1280'));
      else if (fb.bd) setBackdrop(fb.bd);
      else showPoster(parts, d.p ? TMDB.img(d.p, 'w500') : fb.poster);
      if (d.l) {
        var lg = el('img', { cls: 'dlogo', src: TMDB.img(d.l, 'w500'), alt: d.title || parts.name });
        lg.onerror = function () { if (lg.parentNode) lg.parentNode.replaceChild(parts.h1, lg); };
        parts.tbox.replaceChild(lg, parts.h1);
      } else if (d.title && !parts.h1.textContent) parts.h1.textContent = d.title;
      if (d.title) parts.name = d.title;
      if (d.o && (!parts.plot.textContent || parts.plot.textContent.length < 40)) { parts.plot.textContent = d.o; parts.plot.classList.remove('hidden'); }
      var m = fb.meta;
      setMeta(parts, { year: d.y || m.year, genre: d.g || m.genre, dur: it.kind === 'movie' ? (durFr(d.d) || m.dur) : '', seasons: m.seasons, rate: d.r });
      setDetails(parts, { year: d.y, genre: d.g, dur: it.kind === 'movie' ? durFr(d.d) : '', rate: d.r ? d.r.toFixed(1).replace('.', ',') + ' / 10' : '' });
      omdbFor(d);
      if (d.tr) add(parts.actions, fbtn('Bande-annonce', 'trailer', 'trailer', function () { openTrailer(d.tr, d.title || parts.name); }));
      lateFocus();
      setTimeout(function () { checkMore(parts); }, 60);
      TMDB.credits(d.type, d.id).then(function (cast) {
        if (!parts.tbox.isConnected) return;
        setCrew(parts, cast.director);
        if (cast.director) setDetails(parts, { who: cast.director });
        if (cast.length) add(parts.after, [el('h2', { cls: 'fsec', text: 'Distribution' }), castRow(cast)]);
        lateFocus();
      }).catch(function () { });
    }
  }

  SCREENS.movie = function (id) {
    return api({ action: 'get_vod_info', vod_id: id }, 1440).then(function (r) {
      var i = r.info || {}, md = r.movie_data || {};
      var name = TMDB.clean(str(i.name || md.name)).title || str(i.name || md.name), ext = str(md.container_extension) || 'mp4', image = str(i.movie_image || i.cover_big);
      var bd = Array.isArray(i.backdrop_path) ? str(i.backdrop_path[0]) : str(i.backdrop_path);
      var key = 'movie:' + id, p = progress[key];
      var base = { key: key, kind: 'movie', id: id, ext: ext, title: name, image: image };
      var parts = ficheParts('movie', name, str(i.plot || i.description));
      add(parts.actions, [
        fbtn(p ? 'Reprendre à ' + fmt(p.pos) : 'Regarder', 'play', 'play', function () { playVod(base, p ? p.pos : 0); }, true),
        p ? fbtn('Depuis le début', 'restart', 'restart', function () { playVod(base, 0); }) : null,
        listBtn('movie' + id, { kind: 'movie', id: id, name: name, image: image })]);
      enrichDetail({ kind: 'movie', id: id, name: str(i.name || md.name) }, parts, { bd: bd, poster: image, director: str(i.director), tech: techOf(i),
        meta: { year: str(i.releasedate || i.release_date).slice(0, 4), genre: genres2(i.genre), dur: durFr(provMin(i)) } });
      return ficheNode(parts, 'Film', null);
    });
  };

  SCREENS.serie = function (id) {
    return api({ action: 'get_series_info', series_id: id }, 60).then(function (r) {
      var i = r.info || {}, name = TMDB.clean(str(i.name)).title || str(i.name), image = str(i.cover);
      var bd = Array.isArray(i.backdrop_path) ? str(i.backdrop_path[0]) : str(i.backdrop_path);
      var eps = [];
      Object.keys(r.episodes || {}).forEach(function (s) {
        (r.episodes[s] || []).forEach(function (e) {
          var inf = e.info || {};
          eps.push({ key: 'episode:' + str(e.id), kind: 'series', id: str(e.id), ext: str(e.container_extension) || 'mp4', season: parseInt(s, 10) || 0, num: num(e.episode_num),
            ep: str(e.title), image: str(inf.movie_image) || image, plot: str(inf.plot), duration: durFr(provMin(inf)), seriesId: id, title: name });
        });
      });
      eps.sort(function (a, b) { return a.season - b.season || a.num - b.num; });
      eps.forEach(function (e) { e.subtitle = 'S' + e.season + ' É' + e.num + ' · ' + e.ep; });
      var seasons = eps.map(function (e) { return e.season; }).filter(function (v, k, a) { return a.indexOf(v) === k; });
      var list = el('div', { cls: 'vlist' });
      var tabs = el('div', { cls: 'row' });
      function showSeason(n, chip) {
        Array.prototype.forEach.call(tabs.children, function (c) { c.classList.toggle('on', c === chip); });
        list.innerHTML = '';
        eps.filter(function (e) { return e.season === n; }).forEach(function (e) {
          var p = progress[e.key];
          add(list, el('div', { cls: 'ep f', 'data-k': 'e' + e.id, ok: function () { playVod(Object.assign({ queue: eps }, e), p ? p.pos : 0); } },
            el('div', { cls: 'th', bg: e.image }, p && p.dur ? el('div', { cls: 'bar' }, el('i', { style: 'width:' + (100 * p.pos / p.dur) + '%' })) : null),
            el('div', {}, el('div', { cls: 'et', text: e.num + '. ' + e.ep }), el('div', { cls: 'muted', text: [e.duration, p ? 'reprendre à ' + fmt(p.pos) : ''].filter(Boolean).join(' · ') }),
              el('div', { cls: 'ed', text: e.plot }))));
        });
      }
      seasons.forEach(function (n, k) { var c = el('div', { cls: 'chip f' + (k ? '' : ' on'), text: 'Saison ' + n, 'data-k': 's' + n }); c._ok = function () { showSeason(n, c); }; add(tabs, c); });
      if (seasons.length) showSeason(seasons[0], tabs.firstChild);
      var resume = eps.filter(function (e) { return progress[e.key]; })[0] || eps[0];
      var parts = ficheParts('series', name, str(i.plot));
      add(parts.actions, [
        resume ? fbtn((progress[resume.key] ? 'Reprendre ' : 'Lecture ') + 'S' + resume.season + ' É' + resume.num, 'play', 'play',
          function () { var p = progress[resume.key]; playVod(Object.assign({ queue: eps }, resume), p ? p.pos : 0); }, true) : null,
        listBtn('series' + id, { kind: 'series', id: id, name: name, image: image }),
        // V2 : accès direct à la liste des épisodes (sur l'épisode à reprendre s'il est dans la saison affichée).
        eps.length ? fbtn('Épisodes', 'list', 'eps', function () {
          var e = (resume && list.querySelector('[data-k="e' + resume.id + '"]')) || list.querySelector('.ep');
          if (e) setFocus(e);
        }) : null]);
      enrichDetail({ kind: 'series', id: id, name: str(i.name) }, parts, { bd: bd, poster: image, director: str(i.director),
        meta: { year: str(i.releaseDate).slice(0, 4), genre: genres2(i.genre), seasons: seasons.length ? seasons.length + ' saison' + (seasons.length > 1 ? 's' : '') : '',
          eps: eps.length ? eps.length + ' épisode' + (eps.length > 1 ? 's' : '') : '' } });
      return ficheNode(parts, 'Série', [seasons.length ? el('h2', { cls: 'fsec', text: 'Épisodes' }) : null, tabs, list]);
    });
  };

  // ---------- familles de chaînes (mêmes règles que Fire TV) ----------
  var FAMS = [['SPORT_FR', 'Sport France'], ['CINEMA_FR', 'Cinéma France'], ['DIVERTISSEMENT_FR', 'Divertissement France'], ['INFO_FR', 'Info France'],
    ['JEUNESSE_FR', 'Jeunesse France'], ['DOCS_FR', 'Documentaires France'], ['SENEGAL', 'Sénégal'], ['AFRIQUE', 'Afrique'], ['MONDE', 'Autres pays']];
  var CPREFIX = /^\s*[\[|(]?\s*([A-Za-z]{2,3})\s*[\]|):\-]\s*/;
  var CQUAL = /(^|[^a-z0-9])(uhd|fhd|hd|sd|4k|8k|hevc|h\.?265|h\.?264|50 ?fps|60 ?fps|1080p?|720p?|raw|backup|multi(?:audio)?|vip|\+1)(?=$|[^a-z0-9])/gi;
  var COUNTRIES = { fr: 'France', fra: 'France', sn: 'Sénégal', sen: 'Sénégal', be: 'Belgique', bel: 'Belgique', ch: 'Suisse', sui: 'Suisse', ca: 'Canada', qc: 'Canada',
    ma: 'Maroc', dz: 'Algérie', tn: 'Tunisie', ci: "Côte d'Ivoire", cm: 'Cameroun', ml: 'Mali', bf: 'Burkina Faso', gn: 'Guinée', bj: 'Bénin', tg: 'Togo', cd: 'RD Congo',
    cg: 'Congo', ga: 'Gabon', ng: 'Nigeria', gh: 'Ghana', af: 'Afrique', afr: 'Afrique', uk: 'Royaume-Uni', gb: 'Royaume-Uni', us: 'États-Unis', usa: 'États-Unis',
    es: 'Espagne', it: 'Italie', de: 'Allemagne', pt: 'Portugal', nl: 'Pays-Bas', ar: 'Monde arabe', tr: 'Turquie' };
  var AFRICA = ["Côte d'Ivoire", 'Cameroun', 'Mali', 'Burkina Faso', 'Guinée', 'Bénin', 'Togo', 'RD Congo', 'Congo', 'Gabon', 'Nigeria', 'Ghana', 'Afrique'];
  function nrm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var RX = {
    sport: /\b(bein|rmc sport|canal\+? ?(sport|foot)|foot\+|eurosport|l ?equipe|infosport|golf\+|automoto|equidia|sport en france|ligue ?1\+?|dazn|multisport|ol ?tv|om ?tv|psg ?tv|tennis|nba|nfl|motorsport|rugby|sports?)\b/,
    cinema: /\b(canal\+? ?(cinema|cinemas|premier|grand ecran)|cine\+?|cine ?(premier|frisson|emotion|famiz|club|classic)|ocs|tcm|paramount|action|polar\+?|warner tv|13e? ?rue|syfy|novelas|cinema|films?)\b/,
    info: /\b(bfm ?tv|bfm|cnews|lci|franceinfo|france ?info|france 24|lcp|public senat|euronews|i24|bfm business|tv5 ?monde info)\b/,
    kids: /\b(gulli|canal j|tiji|boomerang|cartoon|disney|nickelodeon|nick|piwi|boing|teletoon|mangas|baby ?tv|kids|enfants?)\b/,
    docs: /\b(planete\+?|national geographic|nat ?geo|discovery|histoire|toute l.?histoire|ushuaia|science ?&? ?vie|rmc decouverte|animaux|museum|trek|chasse|seasons|documentaires?)\b/,
    catFr: /\b(france|french|francais|fr)\b/, catSn: /\bsenegal/, catAf: /\b(afrique|africa)\b/, catCine: /\b(cinema|films?)\b/, catInfo: /\b(info|news|actualites?)\b/,
    catKids: /\b(jeunesse|enfants?|kids)\b/, catDocs: /\bdocumentaires?\b/,
    canalSport: /(canal\+?|\bc\+) ?(sport|foot|live|premier|formula|f1|motogp|moto|rugby|top 14|golf|euro|ligue|champions|360)/
  };
  var BROAD = [[/\bbein/, 'beIN SPORTS'], [/\brmc sport/, 'RMC Sport'], [/\bcanal\+? ?sport ?(afrique|africa)|\bcanal\+? .*afrique/, 'Canal+ Afrique'],
    [/\bcanal\+?|\bc ?8\b|\bcstar\b|\bcnews\b|\bfoot\+/, 'Canal+'], [/\beurosport/, 'Eurosport'], [/\bl ?equipe/, "L'Équipe"], [/\bocs\b/, 'OCS'], [/\bcine\+?\b/, 'Ciné+'],
    [/\b(france [2345]|franceinfo|france info|la1ere|1ere)\b/, 'France Télévisions'], [/\b(tf1|tmc|tfx|lci|tf1 series)/, 'Groupe TF1'],
    [/\b(m6|w9|6ter|paris premiere|teva|gulli)\b/, 'Groupe M6'], [/\bbfm/, 'BFM'], [/\brmc\b|\brmc (story|decouverte)/, 'RMC'], [/\brts\b/, 'RTS'], [/\bnew world|nwtv\b/, 'New World TV']];
  var PRIORITY = ['beIN SPORTS', 'Canal+', 'RMC Sport', 'Eurosport', "L'Équipe", 'Canal+ Afrique', 'New World TV', 'Groupe TF1', 'France Télévisions', 'Groupe M6', 'OCS', 'Ciné+', 'BFM', 'RMC', 'RTS'];
  // Sénégal (demande d'Adama, comme Fire TV 0.24.4) : RTS (RTS 1, 2…), TFM, SEN TV, Walf TV (Walfadjri), 7TV, puis les autres par ordre alphabétique.
  var SN_BROAD = [[/\brts ?\d*\b/, 'RTS'], [/\btfm\b/, 'TFM'], [/\bsen ?tv\b/, 'SEN TV'], [/\bwal ?f/, 'Walf TV'], [/\b(7 ?tv|seven ?tv)\b/, '7TV']];
  var SN_ORDER = SN_BROAD.map(function (r) { return r[1]; });
  var CORDER = ['Belgique', 'Suisse', 'Canada', 'Maroc', 'Algérie', 'Tunisie'];
  function cleanCh(raw) { return String(raw || '').replace(CPREFIX, '').replace(CQUAL, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s|\-:]+|[\s|\-:]+$/g, ''); }
  function qualityOf(raw) { var t = nrm(raw); return /\b(4k|uhd|2160)/.test(t) ? 4 : /\b(fhd|1080)/.test(t) ? 3 : /\b(hd|720)\b/.test(t) ? 2 : /\bsd\b/.test(t) ? 1 : 0; }
  function placeCh(raw, catName) {
    var m = String(raw || '').match(CPREFIX), code = m ? m[1].toLowerCase() : null;
    var clean = cleanCh(raw), name = nrm(clean), cat = nrm(catName);
    var cc = RX.catSn.test(cat) ? 'Sénégal' : RX.catFr.test(cat) ? 'France' : RX.catAf.test(cat) ? 'Afrique' : null;
    if (!cc) Object.keys(COUNTRIES).some(function (k) { var v = COUNTRIES[k]; if (cat.indexOf(nrm(v)) >= 0) { cc = v; return true; } return false; });
    var country = (cc === 'Sénégal' ? cc : null) || (code && COUNTRIES[code]) || cc;
    var french = country === 'France';
    var fam = country === 'Sénégal' ? 'SENEGAL' : AFRICA.indexOf(country) >= 0 ? 'AFRIQUE' : !french ? 'MONDE'
      : (RX.sport.test(name) || cat.indexOf('sport') >= 0) ? 'SPORT_FR' : (RX.cinema.test(name) || RX.catCine.test(cat)) ? 'CINEMA_FR'
      : (RX.info.test(name) || RX.catInfo.test(cat)) ? 'INFO_FR' : (RX.kids.test(name) || RX.catKids.test(cat)) ? 'JEUNESSE_FR'
      : (RX.docs.test(name) || RX.catDocs.test(cat)) ? 'DOCS_FR' : 'DIVERTISSEMENT_FR';
    var text = name + ' ' + cat, b = null;
    if (fam === 'SENEGAL') SN_BROAD.some(function (r) { if (r[0].test(name)) { b = r[1]; return true; } return false; });
    if (!b) BROAD.some(function (r) { if (r[0].test(text)) { b = r[1]; return true; } return false; });
    if (!b) b = fam === 'MONDE' ? (country || 'Autres') : clean.replace(/\s*\d+\s*$/, '') || clean;
    var nm = clean.match(/(\d+)\s*$/);
    return { family: fam, broadcaster: b, number: nm ? parseInt(nm[1], 10) : 0, country: country, french: french, canal: RX.canalSport.test(nrm(raw)), clean: clean };
  }
  var QPREF = { 3: 0, 2: 1, 0: 2, 4: 3, 1: 4 }; // FHD, HD, sans mention, 4K, SD
  var liveIdxP = null, liveIdxAt = 0;
  function liveIndex() {
    if (liveIdxP && Date.now() - liveIdxAt < 6 * 3600000) return liveIdxP;
    liveIdxAt = Date.now();
    liveIdxP = Promise.all([categories('live'), items('live', '')]).then(function (r) {
      var cn = {}; r[0].forEach(function (c) { cn[c.id] = c.name; });
      var groups = {}, order = [];
      r[1].forEach(function (ch) {
        var pl = placeCh(ch.name, cn[ch.cat]), key = nrm(pl.clean) + '|' + pl.family;
        ch.q = qualityOf(ch.name); ch.place = pl;
        if (!groups[key]) { groups[key] = []; order.push(key); }
        groups[key].push(ch);
      });
      var chans = order.map(function (k) {
        var g = groups[k].slice().sort(function (a, b) { return QPREF[a.q] - QPREF[b.q]; });
        var best = Object.assign({}, g[0]);
        best.variants = g.map(function (x) { return x.id; });
        best.variantNames = g.map(function (x) { return x.name; });
        best.display = g[0].place.clean || g[0].name;
        if (!best.image) { var wi = g.filter(function (x) { return x.image; })[0]; if (wi) best.image = wi.image; }
        return best;
      });
      function sortList(l) {
        return l.slice().sort(function (a, b) {
          var pa = a.place, pb = b.place;
          var ca = pa.family === 'MONDE' ? (CORDER.indexOf(pa.country) < 0 ? 99 : CORDER.indexOf(pa.country)) : 0, cb = pb.family === 'MONDE' ? (CORDER.indexOf(pb.country) < 0 ? 99 : CORDER.indexOf(pb.country)) : 0;
          if (ca !== cb) return ca - cb;
          if (pa.family === 'MONDE' && pa.country !== pb.country) return String(pa.country || '~').localeCompare(String(pb.country || '~'));
          var ia = (pa.family === 'SENEGAL' ? SN_ORDER : PRIORITY).indexOf(pa.broadcaster), ib = (pb.family === 'SENEGAL' ? SN_ORDER : PRIORITY).indexOf(pb.broadcaster);
          ia = ia < 0 ? 99 : ia; ib = ib < 0 ? 99 : ib;
          if (ia !== ib) return ia - ib;
          if (pa.broadcaster !== pb.broadcaster) return pa.broadcaster.toLowerCase().localeCompare(pb.broadcaster.toLowerCase());
          if (pa.french !== pb.french) return pa.french ? -1 : 1;
          if (pa.number !== pb.number) return pa.number - pb.number;
          return a.display.toLowerCase().localeCompare(b.display.toLowerCase());
        });
      }
      var byFam = {};
      FAMS.forEach(function (f) { byFam[f[0]] = sortList(chans.filter(function (c) { return c.place.family === f[0]; })); });
      var canal = chans.filter(function (c) { return c.place.canal; }).sort(function (a, b) { return (/live/i.test(a.name) ? 1 : 0) - (/live/i.test(b.name) ? 1 : 0) || a.place.number - b.place.number; });
      var byId = {}; chans.forEach(function (c) { byId[c.id] = c; c.variants.forEach(function (v) { byId[v] = byId[v] || c; }); });
      return { cats: r[0], byFam: byFam, canal: canal, all: chans, byId: byId };
    });
    liveIdxP.catch(function () { liveIdxP = null; });
    return liveIdxP;
  }
  function famList(idx, key) {
    if (key === '__fav') return sorted(favs).map(function (f) { return idx.byId[f.id] || f; });
    if (key === '__canal') return idx.canal;
    if (key && key.indexOf('fam:') === 0) return idx.byFam[key.slice(4)] || [];
    return null; // catégorie fournisseur
  }
  function epgNow(id) {
    return api({ action: 'get_short_epg', stream_id: id, limit: 4 }, 5).then(function (r) {
      return (r.epg_listings || []).map(function (e) { return { t: b64(str(e.title)), d: b64(str(e.description)), s: num(e.start_timestamp), e: num(e.stop_timestamp) }; });
    }).catch(function () { return []; });
  }

  SCREENS.live = function (startKey) {
    return liveIndex().then(function (idx) {
      // V2 : trois panneaux : catégories · chaînes (programme en cours sous le nom) · aperçu.
      var catBox = el('div', { cls: 'cats vs vlist' }), chBox = el('div', { cls: 'chs vs vlist' }), pv = el('div', { cls: 'preview lpanel' });
      var chHead = el('div', { cls: 'lph', text: 'Chaînes' });
      var channels = [], loadT, epgT, shown = null, shownKey = null, nowT, nowGen = 0;
      // Programme en cours des chaînes proches de la sélection : chargé une fois la sélection posée, une chaîne à la fois.
      function fillNow(center) {
        clearTimeout(nowT);
        var gen = ++nowGen;
        nowT = setTimeout(function () {
          var rows = chBox.querySelectorAll('.ch'), queue = [];
          for (var i = Math.max(0, center - 4); i < Math.min(rows.length, center + 9); i++) if (!rows[i]._now) queue.push(rows[i]);
          (function next() {
            if (gen !== nowGen || !queue.length || !chBox.isConnected) return;
            var r = queue.shift(); r._now = 1;
            epgNow(r._ch.id).then(function (l) {
              var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0], c = r.querySelector('.cnow');
              if (c) c.textContent = n ? n.t : '';
              next();
            });
          })();
        }, 650);
      }
      function preview(ch) {
        pv.innerHTML = '';
        var now = el('div', { cls: 'now', text: '' }), time = el('div', { cls: 'time' }), bar = el('div', { cls: 'pbar' }, el('i', { style: 'width:0' })), next = el('div', { cls: 'next' });
        var star = fbtn('', 'star', 'fav', null);
        function paint(on) { star.classList.toggle('inlist', on); star.firstChild.innerHTML = FICONS[on ? 'starOn' : 'star']; star.lastChild.textContent = on ? 'Retirer des favoris' : 'Ajouter aux favoris'; }
        paint(!!favs[ch.id]);
        star._ok = function () { paint(toggle(favs, 'favorites', ch.id, { kind: 'live', id: ch.id, name: ch.display || ch.name, image: ch.image })); drawList(); };
        add(pv, [el('div', { cls: 'pvis' }, el('div', { cls: 'plogo', bg: ch.image }), el('span', { cls: 'tag', text: 'EN DIRECT' })),
          el('div', { cls: 'kicker', text: ch.display || ch.name }), time, now, bar, next,
          el('div', { cls: 'pacts' }, fbtn('Regarder', 'play', 'watch', function () { playLive(ch, channels, shownKey); }, true)),
          el('div', { cls: 'pacts' }, star, fbtn('Guide TV', 'guide', 'pguide', function () { go('guide', shownKey || '__fav'); }))]);
        clearTimeout(epgT);
        epgT = setTimeout(function () {
          epgNow(ch.id).then(function (l) {
            var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0] || l[0];
            if (!n) { now.textContent = 'Programme non communiqué'; bar.style.display = 'none'; return; }
            time.textContent = hhmm(n.s) + ' – ' + hhmm(n.e);
            now.textContent = n.t;
            bar.firstChild.style.width = Math.max(0, Math.min(100, 100 * (t - n.s) / (n.e - n.s))) + '%';
            var nx = l[l.indexOf(n) + 1]; if (nx) next.textContent = 'Ensuite · ' + hhmm(nx.s) + '  ' + nx.t;
          });
        }, 300);
      }
      function drawList() {
        var keep = cur && chBox.contains(cur) ? cur.getAttribute('data-k') : null;
        chBox.innerHTML = '';
        channels.slice(0, 900).forEach(function (ch, i) {
          var r = el('div', { cls: 'ch f', 'data-k': 'ch' + ch.id, ok: function () { playLive(ch, channels, shownKey); }, onfocus: function () { preview(ch); fillNow(i); } },
            el('div', { cls: 'num', text: String(i + 1) }), el('div', { cls: 'logo', bg: ch.image }),
            el('div', { style: 'min-width:0' }, el('div', { cls: 'cn', text: ch.display || ch.name }), el('div', { cls: 'cnow' })), favs[ch.id] ? el('div', { cls: 'star', text: '★' }) : null);
          r._ch = ch;
          add(chBox, r);
        });
        fillNow(0);
        if (!channels.length) add(chBox, el('p', { cls: 'empty', text: 'Aucune chaîne ici.' }));
        if (keep) { var k = chBox.querySelector('[data-k="' + keep + '"]'); if (k) setFocus(k, true); }
      }
      function pick(key, row) {
        Array.prototype.forEach.call(catBox.querySelectorAll('.cat'), function (c) { c.classList.toggle('on', c === row); });
        if (shownKey === key) return;
        shownKey = key; save('liveKey', key);
        var l = famList(idx, key);
        var p = l ? Promise.resolve(l) : items('live', key).then(function (raw) { return raw.map(function (c) { return idx.byId[c.id] || c; }).filter(function (c, i, a) { return a.indexOf(c) === i; }); });
        chBox.innerHTML = ''; add(chBox, el('div', { cls: 'loading', text: 'Chargement…' }));
        chHead.textContent = row.lastChild.textContent.replace(/^★\s*/, '');
        p.then(function (list) { if (shownKey !== key) return; channels = list; chHead.textContent = row.lastChild.textContent.replace(/^★\s*/, '') + '  ·  ' + list.length; drawList(); if (list[0]) preview(list[0]); })
          .catch(function (e) { chBox.innerHTML = ''; add(chBox, el('p', { cls: 'err', text: e.message })); });
      }
      function entry(key, label, count) {
        var row = el('div', { cls: 'cat f', 'data-k': 'cat' + key }, el('span', { cls: 'cnt', text: count != null ? String(count) : '' }), label);
        // La liste se charge quand on s'arrête sur une famille (comme sur Fire TV).
        row._focus = function () { clearTimeout(loadT); loadT = setTimeout(function () { pick(key, row); }, 400); };
        row._ok = function () { pick(key, row); setTimeout(function () { var f = chBox.querySelector('.f'); if (f) setFocus(f); }, 60); };
        return row;
      }
      var nfav = Object.keys(favs).length;
      add(catBox, el('div', { cls: 'cat f', 'data-k': 'guide', text: '📅  Guide TV', ok: function () { go('guide', shownKey || '__fav'); } }));
      if (nfav) add(catBox, entry('__fav', '★ Favoris', nfav));
      if (idx.canal.length) add(catBox, entry('__canal', 'Canal+ Sport', idx.canal.length));
      FAMS.forEach(function (f) { var n = idx.byFam[f[0]].length; if (n) add(catBox, entry('fam:' + f[0], f[1], n)); });
      add(catBox, el('div', { cls: 'fam-h', text: 'Catégories du fournisseur' }));
      idx.cats.forEach(function (c) { add(catBox, entry(c.id, c.name)); });
      var want = startKey || load('liveKey', null);
      var first = (want && catBox.querySelector('[data-k="cat' + want + '"]')) || catBox.querySelectorAll('.cat')[1];
      if (first) { first.classList.add('first'); var k0 = first.getAttribute('data-k').slice(3); setTimeout(function () { pick(k0, first); }, 0); }
      return el('div', { cls: 'scroll', style: 'padding-top:0' }, el('h1', { text: 'En direct' }), el('div', { cls: 'live' },
        el('div', { cls: 'lpanel lcats' }, el('div', { cls: 'lph', text: 'Catégories' }), catBox), el('div', { cls: 'lpanel lchs' }, chHead, chBox), pv));
    });
  };

  SCREENS.guide = function (key) {
    return liveIndex().then(function (idx) {
      var list = famList(idx, key || '__fav');
      var p = list ? Promise.resolve(list) : items('live', key).then(function (raw) { return raw.map(function (c) { return idx.byId[c.id] || c; }).filter(function (c, i, a) { return a.indexOf(c) === i; }); });
      return p.then(function (chs) {
        if (!chs.length) chs = idx.byFam.SPORT_FR || [];
        chs = chs.slice(0, 200);
        var now = Date.now() / 1000, start = Math.floor(now / 1800) * 1800 - 1800, span = 4 * 3600;
        var W = 1920 - 160 - 300, ppm = W / (span / 60);
        function x(t) { return 300 + (t - start) / 60 * ppm; }
        var times = el('div', { cls: 'g-times' });
        for (var t = start; t < start + span; t += 1800) add(times, el('span', { style: 'left:' + ((t - start) / 60 * ppm) + 'px', text: hhmm(t) }));
        var infoT = el('div', { cls: 'it', text: '' }), infoD = el('div', { cls: 'id', text: '' });
        var rows = el('div', { cls: 'g-rows vs vlist' });
        var loaded = {};
        function fill(row, ch) {
          if (loaded[ch.id]) return; loaded[ch.id] = 1;
          api({ action: 'get_short_epg', stream_id: ch.id, limit: 12 }, 15).then(function (r) {
            var l = (r.epg_listings || []).map(function (e) { return { t: b64(str(e.title)), d: b64(str(e.description)), s: num(e.start_timestamp), e: num(e.stop_timestamp) }; })
              .filter(function (e) { return e.e > start && e.s < start + span; });
            var wasFocused = cur && row.contains(cur);
            Array.prototype.forEach.call(row.querySelectorAll('.g-prog'), function (n) { n.remove(); });
            if (!l.length) l = [{ t: 'Programme non communiqué', d: '', s: start, e: start + span, none: true }];
            l.forEach(function (e) {
              var l0 = Math.max(x(e.s), 300), r0 = Math.min(x(e.e), 300 + W);
              if (r0 - l0 < 8) return;
              var isLive = e.s <= now && e.e > now;
              var b = el('div', { cls: 'g-prog f' + (isLive ? ' live' : ''), style: 'left:' + (l0 + 6) + 'px;width:' + (r0 - l0 - 6) + 'px',
                ok: function () { playLive(ch, chs, key); },
                onfocus: function () { infoT.textContent = (ch.display || ch.name) + '  ·  ' + e.t; infoD.textContent = (e.none ? '' : hhmm(e.s) + ' – ' + hhmm(e.e) + (isLive ? '  ·  en direct' : '') + '   ') + (e.d || ''); } },
                el('div', { cls: 'gt', text: e.t }), el('div', { cls: 'gh', text: e.none ? '' : hhmm(e.s) + ' – ' + hhmm(e.e) }));
              row.appendChild(b);
            });
            if (wasFocused) { var lv = row.querySelector('.g-prog.live') || row.querySelector('.g-prog'); if (lv) setFocus(lv, true); }
          }).catch(function () { loaded[ch.id] = 0; });
        }
        chs.forEach(function (ch, i) {
          var row = el('div', { cls: 'g-row' }, el('div', { cls: 'g-ch' }, el('div', { cls: 'logo', bg: ch.image }), el('div', { cls: 'cn', text: (i + 1) + '  ' + (ch.display || ch.name) })));
          // Ligne en attente du guide : un bloc provisoire, pour pouvoir y aller tout de suite.
          row.appendChild(el('div', { cls: 'g-prog f' + (i === 0 ? ' first' : ''), style: 'left:306px;width:' + (W - 6) + 'px', ok: function () { playLive(ch, chs, key); },
            onfocus: function () { infoT.textContent = ch.display || ch.name; infoD.textContent = 'Chargement du programme…'; fill(row, ch); } }, el('div', { cls: 'gt', text: '…' })));
          row._ch = ch;
          rows.appendChild(row);
          if (i < 9) setTimeout(function () { fill(row, ch); }, i * 80);
        });
        var label = key === '__fav' ? 'Favoris' : key === '__canal' ? 'Canal+ Sport' : key && key.indexOf('fam:') === 0 ? (FAMS.filter(function (f) { return 'fam:' + f[0] === key; })[0] || [0, ''])[1] : ((idx.cats || []).filter(function (c) { return String(c.id) === String(key); })[0] || { name: 'Catégorie' }).name;
        // Le guide des lignes suivantes se charge quand on descend.
        rows.addEventListener('scroll', function () { });
        var nowLine = el('div', { cls: 'g-now', style: 'left:' + (80 + x(now)) + 'px' });
        var view = el('div', { cls: 'guide' }, el('div', { cls: 'g-info' }, el('div', { cls: 'kicker', text: 'Guide TV · ' + label }), infoT, infoD),
          el('div', { cls: 'g-head' }, times), rows, nowLine);
        setTimeout(function () {
          // Charge le guide des lignes qui deviennent visibles.
          var tick = setInterval(function () {
            if (!view.isConnected) { clearInterval(tick); return; }
            var top = rows._y || 0, h = rows.clientHeight;
            Array.prototype.forEach.call(rows.querySelectorAll('.g-row'), function (r) { if (r.offsetTop >= top - 100 && r.offsetTop <= top + h + 100) fill(r, r._ch); });
          }, 700);
        }, 1000);
        return view;
      });
    });
  };


  // ---------------- FootAdi ----------------
  // Chaînes qui diffusent : programmes du guide des chaînes de sport (lus 2 h), sinon diffuseur habituel.
  var sportGuideP = null, sportGuideAt = 0;
  function sportGuide() {
    if (sportGuideP && Date.now() - sportGuideAt < 2 * 3600000) return sportGuideP;
    sportGuideAt = Date.now();
    sportGuideP = liveIndex().then(function (idx) {
      var chs = (idx.byFam.SPORT_FR || []).concat(idx.canal).filter(function (c, i, a) { return a.indexOf(c) === i; }).slice(0, 120);
      var out = [], i = 0;
      return new Promise(function (done) {
        var running = 0;
        function next() {
          if (i >= chs.length && running === 0) return done(out);
          while (running < 4 && i < chs.length) {
            (function (ch) {
              running++;
              api({ action: 'get_short_epg', stream_id: ch.id, limit: 24 }, 120).then(function (r) {
                out.push({ ch: ch, progs: (r.epg_listings || []).map(function (e) { return { s: num(e.start_timestamp) * 1000, t: ' ' + FOOT.norm(b64(str(e.title))) + ' ' }; }) });
              }).catch(function () { }).then(function () { running--; next(); });
            })(chs[i++]);
          }
        }
        next();
      });
    });
    sportGuideP.catch(function () { sportGuideP = null; });
    return sportGuideP;
  }
  function broadcasts(fx) {
    return Promise.all([sportGuide(), liveIndex()]).then(function (r) {
      var guide = r[0], idx = r[1], map = {};
      fx.forEach(function (f) {
        var h = FOOT.tokens(f.home.name), a = FOOT.tokens(f.away.name), hits = [];
        guide.forEach(function (g) {
          if (g.progs.some(function (p) { return p.s >= f.kickoff - 45 * 60000 && p.s <= f.kickoff + 30 * 60000 && FOOT.mentions(p.t, h) && FOOT.mentions(p.t, a); })) hits.push({ ch: g.ch, guide: true });
        });
        if (!hits.length && FOOT.USUAL[f.comp.id]) (idx.byFam.SPORT_FR || []).forEach(function (c) { if (hits.length < 4 && FOOT.USUAL[f.comp.id].test(nrm(c.display))) hits.push({ ch: c, guide: false }); });
        map[f.id] = hits.slice(0, 5);
      });
      return map;
    }).catch(function () { return {}; });
  }
  function scoreTxt(f) { return (f.hg == null ? 0 : f.hg) + ' – ' + (f.ag == null ? 0 : f.ag); }
  function crest(url) { return el('div', { cls: 'crest', bg: url }); }
  var reminders = load('footRem', {});
  function remind(f, b) {
    var on = !reminders[f.id];
    if (on) reminders[f.id] = { id: f.id, at: f.kickoff, title: f.home.name + ' – ' + f.away.name, ch: b ? { id: b.ch.id, name: b.ch.display || b.ch.name, image: b.ch.image, variants: b.ch.variants } : null };
    else delete reminders[f.id];
    save('footRem', reminders);
    // Lancement d'ADI TV à l'heure du match si l'appli est fermée (alarme de la TV, si disponible).
    if (on && ON_TV) { try { var al = new tizen.AlarmAbsolute(new Date(f.kickoff - 120000)); tizen.alarm.add(al, tizen.application.getCurrentApplication().appInfo.id); } catch (e) { /* alarme indisponible */ } }
    return on;
  }
  function matchPanel(panel, f, bmap, onFocusBack) {
    panel.innerHTML = '';
    var b = (bmap && bmap[f.id]) || [];
    add(panel, el('div', { cls: 'kicker', text: FOOT.compName(f) + (f.round ? ' · ' + f.round : '') }));
    add(panel, el('div', { cls: 'mp-teams' }, el('div', { cls: 'mp-team' }, crest(f.home.logo), f.home.name),
      el('div', { cls: 'mp-sc' + (FOOT.isLive(f) ? ' is-live' : '') }, FOOT.isLive(f) || FOOT.isDone(f) ? scoreTxt(f) : hhmm(f.kickoff / 1000),
        el('small', { text: FOOT.isLive(f) ? (f.status === 'HT' ? 'mi-temps' : (f.elapsed || '') + "'") : FOOT.isDone(f) ? 'terminé' : new Date(f.kickoff).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) })),
      el('div', { cls: 'mp-team' }, crest(f.away.logo), f.away.name)));
    add(panel, el('div', { cls: 'oh', text: 'Où regarder dans votre abonnement' }));
    if (!b.length) add(panel, el('p', { cls: 'muted', text: 'Aucune chaîne trouvée dans le guide pour ce match.' }));
    b.forEach(function (x, i) { add(panel, el('div', { cls: 'btn f' + (i === 0 ? ' primary' : ''), text: '▶  ' + (x.ch.display || x.ch.name) + (x.guide ? '' : ' · habituel'), ok: function () { playLive(x.ch, b.map(function (y) { return y.ch; }), null); } })); });
    if (!FOOT.isLive(f) && !FOOT.isDone(f)) {
      var rb = el('div', { cls: 'btn f', text: reminders[f.id] ? '✓ Rappel programmé' : '🔔  Me rappeler le match' });
      rb._ok = function () { var on = remind(f, b[0]); rb.textContent = on ? '✓ Rappel programmé' : '🔔  Me rappeler le match'; toast(on ? 'Rappel programmé : ADI TV vous prévient au coup d\'envoi.' : 'Rappel annulé.'); };
      add(panel, rb);
    }
    var det = el('div');
    add(panel, det);
    var due = FOOT.isLive(f) || FOOT.isDone(f) || f.kickoff - Date.now() < 70 * 60000;
    if (due) {
      add(det, el('div', { cls: 'btn f', text: '⚽  Buts et compositions', ok: function () {
        det.innerHTML = ''; add(det, el('p', { cls: 'muted', text: 'Chargement…' }));
        FOOT.matchDetails(f).then(function (d) {
          det.innerHTML = '';
          if (d.goals.length) { add(det, el('div', { cls: 'oh', text: 'Buts' })); d.goals.forEach(function (g) { add(det, el('div', { cls: 'goal-l', text: (g.min || '?') + "'  " + g.player + (/penalty/i.test(g.detail) ? ' (pén.)' : /own/i.test(g.detail) ? ' (csc)' : '') + '  ·  ' + (g.team === f.home.id ? f.home.name : f.away.name) })); }); }
          if (d.lineups.length >= 2) add(det, el('div', { cls: 'btn f', text: '📋  Compositions sur le terrain', ok: function () { go('lineups', { f: f, l: d.lineups }); } }));
          else add(det, el('p', { cls: 'muted', text: 'Compositions non communiquées.' }));
          if (onFocusBack) onFocusBack(det.querySelector('.f'));
        });
      } }));
    } else add(det, el('p', { cls: 'muted', text: 'Compositions annoncées environ 1 h avant le coup d\'envoi.' }));
    if (FOOT.FD[f.comp.id]) add(panel, el('div', { cls: 'btn f', text: '🏆  Classement', ok: function () { go('standings', f.comp.id); } }));
  }
  SCREENS.foot = function (arg) {
    if (!FOOT.hasKey()) return el('div', { cls: 'scroll' }, el('h1', { text: 'FootAdi' }),
      el('p', { cls: 'sub', text: 'Matchs du jour, où les regarder dans votre abonnement, scores en direct, buteurs, compositions et classements.' }),
      el('div', { cls: 'hintcard f first', text: 'Ajoutez votre clé API-Football (gratuite, api-football.com) dans Réglages → FootAdi.', ok: function () { stack = []; go('settings'); } }));
    var state = arg || { day: 0 };
    var list = el('div', { cls: 'fl vs vlist' }), panel = el('div', { cls: 'fp' }), chips = el('div', { cls: 'row', style: 'padding-top:6px' });
    var labels = { '-1': 'Hier', '0': 'Aujourd\'hui', '1': 'Demain' };
    function dayLabel(o) { return labels[o] || new Date(Date.now() + o * 86400000).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }); }
    function load2(day) {
      state.day = day; stack[stack.length - 1].arg = state;
      Array.prototype.forEach.call(chips.children, function (c) { c.classList.toggle('on', c._day === day); });
      list.innerHTML = ''; add(list, el('div', { cls: 'loading', text: 'Chargement des matchs…' }));
      var p = day === 'mine' ? Promise.all([-1, 0, 1, 2, 3, 4, 5, 6].map(function (o) { return FOOT.fixtures(o).catch(function () { return []; }); }))
        .then(function (r) { return [].concat.apply([], r).filter(FOOT.followed).sort(function (a, b) { return a.kickoff - b.kickoff; }); }) : FOOT.fixtures(day);
      p.then(function (fx) {
        return broadcasts(fx).then(function (bmap) {
          list.innerHTML = '';
          if (!fx.length) { add(list, el('p', { cls: 'empty', text: 'Aucun match retenu ce jour-là.' })); return; }
          var lastComp = null, first = null;
          fx.forEach(function (f) {
            var head = day === 'mine' ? new Date(f.kickoff).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : FOOT.compName(f);
            if (head !== lastComp) { lastComp = head; add(list, el('div', { cls: 'comp-h', text: head })); }
            var bc = bmap[f.id] && bmap[f.id][0];
            var row = el('div', { cls: 'fx f' + (FOOT.followed(f) ? ' mine' : ''), 'data-k': 'fx' + f.id,
              onfocus: function () { matchPanel(panel, f, bmap); },
              ok: function () { var b0 = bmap[f.id] && bmap[f.id][0]; if (FOOT.isLive(f) && b0) playLive(b0.ch, bmap[f.id].map(function (y) { return y.ch; }), null); else { var fb = panel.querySelector('.f'); if (fb) setFocus(fb); } } },
              el('div', { cls: 'tm r' }, el('span', { cls: 'nm', text: f.home.name }), crest(f.home.logo)),
              el('div', { cls: 'sc' + (FOOT.isLive(f) ? ' is-live' : '') }, FOOT.isLive(f) || FOOT.isDone(f) ? scoreTxt(f) : hhmm(f.kickoff / 1000),
                FOOT.isLive(f) ? el('span', { cls: 'el', text: f.status === 'HT' ? 'MT' : (f.elapsed || '') + "'" }) : null),
              el('div', { cls: 'tm' }, crest(f.away.logo), el('span', { cls: 'nm', text: f.away.name })),
              el('div', { cls: 'chn', text: bc ? (bc.ch.display || bc.ch.name) : '' }));
            if (!first) first = row;
            add(list, row);
          });
          if (first) { matchPanel(panel, fx[0], bmap); if (cur && cur._day != null) { } }
        });
      }).catch(function (e) { list.innerHTML = ''; add(list, el('p', { cls: 'err', text: e.message })); });
    }
    [-1, 0, 1, 2, 3, 4, 5].forEach(function (o) { var c = el('div', { cls: 'chip f' + (o === state.day ? ' first' : ''), text: dayLabel(o), 'data-k': 'd' + o }); c._day = o; c._ok = function () { load2(o); var f0 = list.querySelector('.f'); }; add(chips, c); });
    var mine = el('div', { cls: 'chip f' + (state.day === 'mine' ? ' first' : ''), text: '★ Mes équipes', 'data-k': 'dmine' }); mine._day = 'mine'; mine._ok = function () { load2('mine'); }; add(chips, mine);
    add(chips, el('div', { cls: 'chip f', text: '🏆 Classements', 'data-k': 'dst', ok: function () { go('standings', 61); } }));
    load2(state.day);
    var q = FOOT.quota();
    return el('div', { cls: 'foot' }, el('div', { style: 'display:flex;align-items:baseline' }, el('h1', { text: 'FootAdi' }),
      el('div', { cls: 'muted', style: 'margin-left:auto;font-size:20px', text: q.remaining != null ? 'API-Football : ' + q.remaining + ' requêtes restantes aujourd\'hui' : '' })), chips, list, panel);
  };
  // Forme : pastilles ✓ (victoire), = (nul), ✕ (défaite), du plus ancien au plus récent (souligné).
  var FRM = { W: ['win', '<path d="M6 12.5l4 4 8-9" />'], D: ['draw', '<path d="M7 10h10M7 14h10" />'], L: ['loss', '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9" />'] };
  function formIcons(r) {
    var f = String(r.form || '').slice(-5).split('').filter(function (c) { return FRM[c]; });
    if (!f.length) return [el('span', { cls: 'muted', text: '—' })];
    return f.map(function (c, i) {
      var e = r.last && r.last[r.last.length - f.length + i], s = el('span', { cls: 'frm ' + FRM[c][0] + (i === f.length - 1 ? ' last' : '') });
      s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + FRM[c][1] + '</svg>';
      if (e) s.title = (e.home ? 'vs ' : '@ ') + e.vs + ' ' + e.s;
      return s;
    });
  }
  SCREENS.standings = function (league) {
    league = parseInt(league, 10) || 61;
    var left = el('div', { cls: 'cats vs vlist', style: 'position:absolute;left:72px;top:150px;bottom:20px' }), right = el('div', { cls: 'vs vlist', style: 'position:absolute;left:480px;right:72px;top:150px;bottom:20px;overflow:hidden' });
    function show(lg, row) {
      Array.prototype.forEach.call(left.querySelectorAll('.cat'), function (c) { c.classList.toggle('on', c === row); });
      right.innerHTML = ''; add(right, el('div', { cls: 'loading', text: 'Chargement du classement…' }));
      FOOT.standings(lg).then(function (rows) {
        right.innerHTML = '';
        var t = el('table', { cls: 'st-table' }, el('tr', { cls: 'muted' }, ['#', 'Équipe', 'J', 'G', 'N', 'P', 'Diff', 'Pts', 'Forme'].map(function (h) { return el('td', { text: h, style: 'font-size:17px;color:#7F93A6' }); })));
        var grp = null;
        rows.forEach(function (r) {
          if (r.group && r.group !== grp) { grp = r.group; t.appendChild(el('tr', {}, el('td', { colspan: '9', cls: 'comp-h', text: grp }))); }
          var mine2 = FOOT.teams().some(function (k) { return FOOT.norm(r.team).indexOf(k) === 0; });
          t.appendChild(el('tr', { cls: 'f', 'data-k': 'st' + r.rank + r.team, style: mine2 ? 'color:#22D3C5' : '' }, el('td', { text: String(r.rank) }), el('td', {}, el('span', { cls: 'crest', bg: r.logo }), r.team),
            el('td', { text: String(r.pl) }), el('td', { text: String(r.w) }), el('td', { text: String(r.d) }), el('td', { text: String(r.l) }),
            el('td', { text: (r.gd > 0 ? '+' : '') + r.gd }), el('td', { text: String(r.pts), style: 'font-weight:800' }),
            el('td', { cls: 'frms' }, formIcons(r))));
        });
        add(right, t);
      }).catch(function (e) { right.innerHTML = ''; add(right, el('p', { cls: 'err', text: e.message })); });
    }
    [[61, 'Ligue 1'], [39, 'Premier League'], [140, 'LaLiga'], [135, 'Serie A'], [78, 'Bundesliga'], [2, 'Ligue des champions']].forEach(function (c) {
      var r = el('div', { cls: 'cat f' + (c[0] === league ? ' first' : ''), text: c[1], 'data-k': 'lg' + c[0] }); r._ok = function () { show(c[0], r); }; r._focus = function () { clearTimeout(r._t); r._t = setTimeout(function () { show(c[0], r); }, 400); };
      add(left, r);
    });
    setTimeout(function () { var r = left.querySelector('[data-k="lg' + league + '"]'); if (r) show(league, r); }, 0);
    return el('div', { cls: 'foot' }, el('h1', { text: 'Classements' }), el('p', { cls: 'muted', text: 'Source : football-data.org · en bleu, vos équipes · Forme : 5 derniers matchs (✓ victoire, = nul, ✕ défaite), le plus récent souligné' }), left, right);
  };
  SCREENS.lineups = function (a) {
    var f = a.f, L = a.l, pitch = el('div', { cls: 'pitch' }, el('div', { cls: 'mid' }), el('div', { cls: 'circle' }));
    L.slice(0, 2).forEach(function (l, side) {
      var pos = l.xi.map(function (p, i) { var g = String(p.grid || '').split(':'); return { p: p, r: parseInt(g[0], 10), c: parseInt(g[1], 10) }; });
      if (pos.some(function (x) { return !x.r || !x.c; })) {
        var rows = [1].concat(String(l.formation || '4-4-2').split('-').map(function (n) { return parseInt(n, 10); })), i = 0;
        pos = []; rows.forEach(function (n, r) { for (var c = 1; c <= n; c++) { if (l.xi[i]) pos.push({ p: l.xi[i], r: r + 1, c: c }); i++; } });
      }
      var maxR = Math.max.apply(null, pos.map(function (x) { return x.r; }));
      pos.forEach(function (x) {
        var inRow = pos.filter(function (y) { return y.r === x.r; }).length;
        var px = 6 + (x.r - 1) / Math.max(1, maxR - 1) * 38; if (side === 1) px = 100 - px;
        var py = 100 * x.c / (inRow + 1); if (side === 1) py = 100 - py;
        add(pitch, el('div', { cls: 'pl', style: 'left:' + px + '%;top:calc(' + py + '% - 40px)' },
          el('div', { cls: 'sh', text: x.p.n != null ? String(x.p.n) : '', style: 'background:#' + (l.shirt || (side ? 'e6e6e6' : '1b4fd6')) + ';color:#' + (l.num || (side ? '111' : 'fff')) }),
          el('div', { cls: 'pn', text: String(x.p.name || '').split(' ').slice(-1)[0] })));
      });
    });
    return el('div', { cls: 'foot' }, el('div', { cls: 'kicker', text: FOOT.compName(f) }),
      el('h1', { text: f.home.name + '  ' + (L[0] && L[0].formation || '') + '   ·   ' + f.away.name + '  ' + (L[1] && L[1].formation || '') }),
      el('div', { cls: 'btn f first', style: 'position:absolute;right:72px;top:40px', text: 'Retour', ok: function () { back(); } }), pitch);
  };

  // Alertes FootAdi : buts de vos équipes et rappels de match, même pendant la lecture.
  var bannerT = null, bannerOk = null, lastTotals = {};
  function banner(kind, kicker, title, sub, ok, ms) {
    var b = $('#banner'); b.className = kind === 'rem' ? 'rem' : '';
    b.innerHTML = ''; add(b, [el('div', { cls: 'bk', text: kicker }), el('div', { cls: 'bt', text: title }), sub ? el('div', { cls: 'bs', text: sub }) : null]);
    bannerOk = ok || null;
    clearTimeout(bannerT); bannerT = setTimeout(function () { b.classList.add('hidden'); bannerOk = null; }, ms || 8000);
  }
  function footWatch() {
    if (!acc || !FOOT.hasKey()) { setTimeout(footWatch, 30 * 60000); return; }
    var now = Date.now();
    FOOT.fixtures(0).then(function (fx) {
      var mine = fx.filter(FOOT.followed), active = mine.some(function (f) { return FOOT.isLive(f) || (f.kickoff - now > -5 * 60000 && f.kickoff - now < 10 * 60000); });
      return (active ? FOOT.liveScores(20000) : Promise.resolve(fx)).then(function (l) {
        l.filter(FOOT.followed).forEach(function (f) {
          if (!FOOT.isLive(f) && !FOOT.isDone(f)) return;
          var tot = (f.hg || 0) + (f.ag || 0), before = lastTotals[f.id];
          if (before != null && tot > before) banner('goal', '⚽ BUT !  ·  ' + (f.elapsed ? f.elapsed + "' · " : '') + FOOT.compName(f), f.home.name + '  ' + scoreTxt(f) + '  ' + f.away.name, null, null, 8000);
          lastTotals[f.id] = tot;
        });
        setTimeout(footWatch, active ? FOOT.pollInterval(l.filter(FOOT.followed)) : 30 * 60000);
      });
    }).catch(function () { setTimeout(footWatch, 30 * 60000); });
  }
  // Rappels : vérifiés toutes les 30 s (coup d'envoi dans moins d'une minute).
  window.ADITV_footWatch = function () { footWatch(); };
  window.ADITV_checkHealth = function () { checkHealth(); };
  setInterval(function () {
    var now = Date.now();
    Object.keys(reminders).forEach(function (k) {
      var r = reminders[k];
      if (now >= r.at - 60000 && now < r.at + 15 * 60000) {
        delete reminders[k]; save('footRem', reminders);
        banner('rem', 'LE MATCH COMMENCE', r.title, r.ch ? 'OK : regarder sur ' + r.ch.name : 'Ouvrez FootAdi pour trouver la chaîne', r.ch ? function () { playLive(r.ch, [r.ch], null); } : null, 60000);
      } else if (now > r.at + 15 * 60000) { delete reminders[k]; save('footRem', reminders); }
    });
  }, 30000);

  SCREENS.search = function () {
    var input = el('input', { cls: 'inp f first', type: 'search', placeholder: 'Rechercher un film, une série ou une chaîne…  (OK pour écrire)', 'data-k': 'q' });
    var out = el('div'), hist = el('div', { cls: 'shist' }), jump = false;
    input._ok = function () { input.focus(); };
    // V2 : recherches récentes (par profil, 8 au plus), proposées tant qu'aucun résultat n'est affiché.
    function histList() { return load(pk('searchHist'), []) || []; }
    function remember(q) { var h = histList().filter(function (x) { return norm(x) !== norm(q); }); h.unshift(q); save(pk('searchHist'), h.slice(0, 8)); }
    function drawHist() {
      hist.innerHTML = '';
      var h = histList();
      if (!h.length) return;
      add(hist, [el('h2', { text: 'Recherches récentes' }), el('div', { cls: 'chips' }, h.map(function (q, i) {
        return el('div', { cls: 'chip f', 'data-k': 'h' + i, text: q, ok: function () { input.value = q; jump = true; setFocus(input); input._done(); } });
      }).concat([el('div', { cls: 'chip f clr', 'data-k': 'hclr', text: 'Effacer l\'historique', ok: function () { save(pk('searchHist'), []); setFocus(input); drawHist(); } })]))]);
    }
    input._done = function () {
      var raw = input.value.trim(), q = norm(raw), go1 = jump;
      jump = false;
      out.innerHTML = '';
      if (q.length < 2) { drawHist(); return; }
      hist.innerHTML = '';
      add(out, el('div', { cls: 'loading', text: 'Recherche…' }));
      Promise.all(['movie', 'series', 'live'].map(function (k) { return items(k, '').catch(function () { return []; }); })).then(function (r) {
        if (norm(input.value) !== q) return;
        out.innerHTML = '';
        var labels = ['Films', 'Séries', 'Chaînes'], found = 0;
        r.forEach(function (list, k) {
          var all = list.filter(function (i) { return norm(i.name).indexOf(q) >= 0; }), hits = all.slice(0, 40);
          found += all.length;
          var kids = rowOf(labels[k] + '  ·  ' + all.length, hits, function (i) { return k === 2 ? card(i, { land: true, sub: 'En direct', ok: function () { playLive(i, hits, null); } }) : card(i); });
          if (kids) add(out, kids);
        });
        if (!found) add(out, el('p', { cls: 'empty', text: 'Aucun résultat pour « ' + raw + ' ».' }));
        else remember(raw);
        // Recherche lancée depuis l'historique : on arrive sur le premier résultat.
        if (go1 && cur === input) { var f1 = out.querySelector('.f'); if (f1) setFocus(f1); }
      });
    };
    drawHist();
    return el('div', { cls: 'scroll vs' }, el('h1', { text: 'Rechercher' }), input, hist, out);
  };

  SCREENS.list = function () {
    if (!TRAKT.connected()) return listScreen();
    return Promise.race([traktSync(false, 120000), new Promise(function (r) { setTimeout(r, 4000); })]).catch(function () { }).then(listScreen);
  };
  function listScreen() {
    var box = el('div', { cls: 'scroll vs mylist' }), editing = false;
    var editBtn = fbtn('', 'trash', 'edit', function () { setEdit(!editing); });
    function setEdit(on) {
      editing = on; box.classList.toggle('editing', on);
      editBtn.firstChild.innerHTML = FICONS[on ? 'check' : 'trash']; editBtn.lastChild.textContent = on ? 'Terminer' : 'Retirer des éléments';
    }
    setEdit(false);
    box._stopEdit = function () { setEdit(false); };
    // V2 : trois groupes (films, séries, chaînes), un état vide par groupe, et un mode « Retirer » (OK retire l'élément).
    var groups = [
      { title: 'Films', name: 'watchlist', map: wlist, empty: 'Aucun film. Sur la fiche d\'un film : « + Ma liste ».',
        list: sorted(wlist).filter(function (w) { return w.kind === 'movie'; }), key: function (w) { return w.kind + w.id; }, mk: function (w) { return card(w); } },
      { title: 'Séries', name: 'watchlist', map: wlist, empty: 'Aucune série. Sur la fiche d\'une série : « + Ma liste ».',
        list: sorted(wlist).filter(function (w) { return w.kind !== 'movie'; }), key: function (w) { return w.kind + w.id; }, mk: function (w) { return card(w); } },
      { title: 'Chaînes', name: 'favorites', map: favs, empty: 'Aucune chaîne. Dans En direct : « Ajouter aux favoris ».',
        list: sorted(favs), key: function (c) { return c.id; },
        mk: function (c, all) { return card({ kind: 'f', id: c.id, name: c.name, image: c.image }, { land: true, sub: 'En direct', ok: function () { playLive(c, all, '__fav'); } }); } }
    ];
    var total = groups.reduce(function (n, g) { return n + g.list.length; }, 0);
    add(box, el('div', { cls: 'lhead' }, el('h1', { text: 'Ma liste' }), total ? editBtn : null));
    if (!total) {
      add(box, el('div', { cls: 'lempty' }, el('h2', { text: 'Votre liste est vide' }),
        el('p', { cls: 'muted', text: 'Films et séries : « + Ma liste » sur leur fiche (ou depuis le bloc titre de l\'accueil). Chaînes : « Ajouter aux favoris » dans En direct.' })));
      return box;
    }
    var firstSet = false;
    groups.forEach(function (g) {
      var h = el('h2', { text: g.title + (g.list.length ? '  ·  ' + g.list.length : '') });
      if (!g.list.length) { add(box, [h, el('p', { cls: 'empty', text: g.empty })]); return; }
      var row = el('div', { cls: 'row' }, g.list.map(function (it) {
        var c = g.mk(it, g.list), open = c._ok;
        if (!firstSet) { c.classList.add('first'); firstSet = true; }
        var im = c.querySelector('.img'); if (im) add(im, el('div', { cls: 'rm' }, ico('trash')));
        c._ok = function () {
          if (!editing) { open(); return; }
          toggle(g.map, g.name, g.key(it), it);
          var nx = c.nextElementSibling || c.previousElementSibling;
          row.removeChild(c);
          toast(g.name === 'favorites' ? 'Retirée des favoris' : 'Retiré de Ma liste');
          var n = row.children.length;
          h.textContent = g.title + (n ? '  ·  ' + n : '');
          if (!n) { row.parentNode.replaceChild(el('p', { cls: 'empty', text: g.empty }), row); nx = null; }
          setFocus(nx || editBtn);
        };
        return c;
      }));
      add(box, [h, row]);
    });
    if (TRAKT.connected()) add(box, el('p', { cls: 'muted lsync', text: 'Films et séries synchronisés avec la liste de suivi Trakt de ' + (TRAKT.user() || 'ce profil') + '.' }));
    return box;
  }

  // ---------------- Trakt : Ma liste synchronisée, historique, recommandations ----------------
  function tkOf(ids) { return ids.tmdb ? 'tmdb' + ids.tmdb : 'trakt' + ids.trakt; }
  function tkBody(kind, ids, extra) { var o = Object.assign({ ids: ids }, extra || {}), b = {}; b[kind === 'movie' ? 'movies' : 'shows'] = [o]; return b; }
  function tkNotFound(r) { var n = (r && r.not_found) || {}; return (n.movies || []).length + (n.shows || []).length > 0; }
  // Identifiants d'un titre du catalogue : TMDB (correspondance déjà faite pour les affiches), sinon recherche Trakt.
  function traktIds(it) {
    if (it.ids) return Promise.resolve(it.ids);
    var kind = it.kind === 'movie' ? 'movie' : 'series';
    var viaTmdb = TMDB.hasKey() ? TMDB.match({ kind: kind, id: it.id, name: it.name }).then(function (d) { return d ? { tmdb: d.id } : null; }) : Promise.resolve(null);
    return viaTmdb.then(function (ids) {
      if (ids) return ids;
      var c = TMDB.clean(it.name);
      return TRAKT.search(kind === 'movie' ? 'movie' : 'show', c.title, c.year).then(function (x) { return x ? (x.tmdb ? { tmdb: x.tmdb } : { trakt: x.trakt }) : null; });
    }).catch(function () { return null; });
  }
  function tkRetry(e) { return !e || !e.status || e.status === 429 || e.status >= 500; }
  function tkQueue(t, b) { var q = TRAKT.pending(); q.push({ t: t, b: b }); TRAKT.setPending(q); }
  function traktFail(e) { if (e && e.status === 420) toast('Trakt : limite du compte gratuit atteinte (liste de suivi).', 6000); }
  // « + Ma liste » / retrait : envoyé tout de suite à Trakt (le titre est marqué synchronisé s'il est reconnu).
  function traktToggle(added, removed) {
    var it = added || removed;
    if (!TRAKT.connected() || !it || (it.kind !== 'movie' && it.kind !== 'series')) return;
    traktIds(it).then(function (ids) {
      if (!ids) { if (added) toast('Trakt ne reconnaît pas ce titre : ajouté sur la TV seulement.'); return; }
      var body = tkBody(it.kind, ids);
      return (added ? TRAKT.addWatchlist(body) : TRAKT.removeWatchlist(body)).then(function (r) {
        if (added && !tkNotFound(r) && wlist[it.kind + it.id] === added) { added.tk = tkOf(ids); added.ids = ids; save(pk('watchlist'), wlist); }
      }, function (e) {
        // Retrait pas encore parvenu à Trakt : gardé, sinon la prochaine synchronisation remettrait le titre dans Ma liste.
        if (removed && tkRetry(e)) tkQueue('rm', body);
        throw e;
      });
    }).catch(traktFail);
  }
  // Titre Trakt → élément du catalogue (titre français via TMDB quand la clé est là, sinon titre Trakt et année).
  function catalogMatch(idx, kind, t) {
    var plain = function () { return available(idx, kind, { title: t.title, release_date: t.year ? String(t.year) : '' }); };
    if (!TMDB.hasKey() || !t.ids || !t.ids.tmdb) return Promise.resolve(plain());
    return TMDB.frTitle(kind === 'movie' ? 'movie' : 'tv', t.ids.tmdb).then(function (d) { return available(idx, kind, d) || plain(); }, plain);
  }
  function traktRecs(idx) {
    return Promise.all([TRAKT.recommendations('movies').catch(function () { return []; }), TRAKT.recommendations('shows').catch(function () { return []; })]).then(function (r) {
      var list = [], n = Math.max(r[0].length, r[1].length);
      for (var i = 0; i < n; i++) { if (r[0][i]) list.push({ kind: 'movie', t: r[0][i] }); if (r[1][i]) list.push({ kind: 'series', t: r[1][i] }); }
      return Promise.all(list.map(function (x) { return catalogMatch(idx, x.kind, x.t); })).then(function (found) {
        var out = [], ids = {};
        found.forEach(function (it) { if (it && !ids[it.kind + it.id] && out.length < 20) { ids[it.kind + it.id] = 1; out.push(it); } });
        return out;
      });
    });
  }
  // « Vu » en fin de film ou d'épisode (gardé pour plus tard si la TV est hors ligne).
  function traktWatched(o) {
    if (!TRAKT.connected()) return;
    var movie = o.kind === 'movie';
    if (!movie && !(o.season >= 0 && o.num > 0)) return;
    var at = new Date().toISOString();
    traktIds(movie ? { kind: 'movie', id: o.id, name: o.title } : { kind: 'series', id: o.seriesId, name: o.title }).then(function (ids) {
      if (!ids) return;
      var body = movie ? tkBody('movie', ids, { watched_at: at }) : tkBody('series', ids, { seasons: [{ number: o.season, episodes: [{ number: o.num, watched_at: at }] }] });
      return TRAKT.history(body).catch(function (e) { if (tkRetry(e)) tkQueue('h', body); });
    });
  }
  // Synchronisation de Ma liste (films, séries) avec la liste de suivi Trakt, dans les deux sens :
  // - titre retiré sur Trakt (marqué synchronisé ici) → retiré de Ma liste ;
  // - titre ajouté sur la TV (non marqué) → envoyé à Trakt ;
  // - titre de la liste Trakt présent dans l'abonnement → ajouté à Ma liste.
  var tkSyncP = null;
  function traktSync(force, minGapMs) {
    if (!TRAKT.connected()) return Promise.resolve(null);
    if (tkSyncP) return tkSyncP;
    var last = TRAKT.syncInfo();
    if (!force && last && Date.now() - last.at < (minGapMs || 15 * 60000)) return Promise.resolve(last);
    var prof = activeProfile, sum = { at: Date.now(), added: 0, removed: 0, pushed: 0, history: 0 }, held = {};
    var q = TRAKT.pending();
    TRAKT.setPending(null);
    tkSyncP = q.reduce(function (p, x) {
      return p.then(function () {
        if (!x || !x.b) return;
        return (x.t === 'rm' ? TRAKT.removeWatchlist(x.b) : TRAKT.history(x.b)).then(function () { if (x.t === 'h') sum.history++; }, function (e) {
          if (!tkRetry(e)) return;
          tkQueue(x.t, x.b);
          if (x.t === 'rm') ((x.b.movies || []).concat(x.b.shows || [])).forEach(function (o) { held[tkOf(o.ids)] = 1; });
        });
      });
    }, Promise.resolve()).then(function () {
      return Promise.all([TRAKT.watchlist('movies'), TRAKT.watchlist('shows'), catalogIndex()]);
    }).then(function (r) {
      if (prof !== activeProfile) return null;
      var idx = r[2], remote = r[0].map(function (x) { return { kind: 'movie', t: x.movie, at: x.listed_at }; })
        .concat(r[1].map(function (x) { return { kind: 'series', t: x.show, at: x.listed_at }; })).filter(function (x) { return x.t && x.t.ids; });
      var rk = {};
      remote.forEach(function (x) { if (x.t.ids.tmdb) rk['tmdb' + x.t.ids.tmdb] = 1; if (x.t.ids.trakt) rk['trakt' + x.t.ids.trakt] = 1; });
      Object.keys(wlist).forEach(function (k) { var w = wlist[k]; if (w.tk && !rk[w.tk]) { delete wlist[k]; sum.removed++; } });
      var todo = Object.keys(wlist).map(function (k) { return wlist[k]; }).filter(function (w) { return !w.tk && (w.kind === 'movie' || w.kind === 'series'); });
      return Promise.all(todo.map(traktIds)).then(function (idl) {
        var body = { movies: [], shows: [] }, sent = [];
        todo.forEach(function (w, i) { if (!idl[i]) return; (w.kind === 'movie' ? body.movies : body.shows).push({ ids: idl[i] }); sent.push({ w: w, ids: idl[i] }); });
        if (!sent.length) return;
        return TRAKT.addWatchlist(body).then(function (res) {
          var nf = {};
          (((res || {}).not_found || {}).movies || []).concat((((res || {}).not_found || {}).shows) || []).forEach(function (x) { if (x.ids) nf[tkOf(x.ids)] = 1; });
          sent.forEach(function (s0) { if (nf[tkOf(s0.ids)]) return; s0.w.tk = tkOf(s0.ids); s0.w.ids = s0.ids; sum.pushed++; });
        });
      }).then(function () {
        var mine = {};
        Object.keys(wlist).forEach(function (k) { if (wlist[k].tk) mine[wlist[k].tk] = 1; });
        // 200 titres au plus par synchronisation (les titres absents de l'abonnement ne coûtent ensuite plus rien : titres gardés 30 jours).
        var missing = remote.filter(function (x) {
          var k1 = x.t.ids.tmdb ? 'tmdb' + x.t.ids.tmdb : '', k2 = 'trakt' + x.t.ids.trakt;
          return !(k1 && (mine[k1] || held[k1])) && !mine[k2] && !held[k2];
        }).slice(0, 200);
        return Promise.all(missing.map(function (x) { return catalogMatch(idx, x.kind, x.t); })).then(function (found) {
          found.forEach(function (it, i) {
            if (!it) return;
            var x = missing[i], ids = x.t.ids.tmdb ? { tmdb: x.t.ids.tmdb } : { trakt: x.t.ids.trakt }, key = it.kind + it.id;
            if (wlist[key]) { wlist[key].tk = tkOf(ids); wlist[key].ids = ids; return; }
            wlist[key] = { kind: it.kind, id: it.id, name: TMDB.clean(it.name).title || it.name, image: it.image, at: Date.parse(x.at) || Date.now(), tk: tkOf(ids), ids: ids };
            sum.added++;
          });
        });
      }).then(function () {
        if (prof === activeProfile) save(pk('watchlist'), wlist);
      });
    }).then(function () {
      tkSyncP = null;
      if (prof !== activeProfile) return null;
      TRAKT.setSyncInfo(sum);
      if (typeof updatePreview === 'function') updatePreview();
      return sum;
    }, function (e) { tkSyncP = null; traktFail(e); throw e; });
    return tkSyncP;
  }
  function agoFr(ms) { var m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'à l\'instant' : m < 60 ? 'il y a ' + m + ' min' : m < 1440 ? 'il y a ' + Math.round(m / 60) + ' h' : 'il y a ' + Math.round(m / 1440) + ' j'; }
  function syncTxt(s) {
    if (!s) return 'Pas encore synchronisé.';
    var parts = syncParts(s);
    return 'Dernière synchronisation ' + agoFr(s.at) + (parts.length ? ' : ' + parts.join(', ') + '.' : ' : rien de nouveau.');
  }
  function syncParts(s) {
    var parts = [];
    if (s.added) parts.push(s.added + ' ajouté' + (s.added > 1 ? 's' : '') + ' depuis Trakt');
    if (s.pushed) parts.push(s.pushed + ' envoyé' + (s.pushed > 1 ? 's' : '') + ' à Trakt');
    if (s.removed) parts.push(s.removed + ' retiré' + (s.removed > 1 ? 's' : ''));
    if (s.history) parts.push(s.history + ' visionnage' + (s.history > 1 ? 's' : '') + ' envoyé' + (s.history > 1 ? 's' : ''));
    return parts;
  }

  // Connexion d'un profil : code à saisir sur trakt.tv/activate (QR code vers la page), vérifié toutes les 5 s.
  function traktConnect(done) {
    var prev = cur, closeBtn = el('div', { cls: 'btn', 'data-k': 'tkclose', text: 'Fermer' });
    var qr = el('div', { cls: 'qrbox off' }, el('div', { cls: 'qrwait', text: '…' }));
    var info = el('div', { cls: 'ph-info' }), msg = el('p', { cls: 'ph-msg muted', text: 'Demande d\'un code à Trakt…' });
    var ov = el('div', { cls: 'more-ov ph-ov' }, el('div', { cls: 'ph-box' }, el('div', { cls: 'kicker', text: 'Trakt' }),
      el('h2', { text: 'Connecter ce profil à Trakt' }), el('div', { cls: 'phone prow' }, qr, el('div', { cls: 'ph-txt' }, info, msg)), el('div', { cls: 'ph-acts' }, closeBtn)));
    var timer = null, over = false;
    if (cur) cur.classList.remove('focus');
    closeBtn.classList.add('focus');
    $('#shell').appendChild(ov);
    var m = modal = { box: null, key: function (k) {
      if (k === K.BACK || k === K.ESC || k === K.BKSP || k === K.ENTER) m.close(true);
    }, close: function (restore) {
      over = true; clearTimeout(timer);
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      if (modal === m) modal = null;
      if (restore) setFocus(prev && prev.isConnected ? prev : focusables()[0]);
    } };
    TRAKT.start().then(function (d) {
      if (over) return;
      var end = Date.now() + d.expiresIn * 1000, wait = d.interval * 1000;
      needQr(function () { if (over) return; qr.innerHTML = ''; qr.classList.remove('off'); qr.appendChild(qrCanvas(d.url)); });
      add(info, [
        el('div', { cls: 'ph-step' }, el('b', { text: '1' }), el('div', {}, 'Scannez le QR code avec le téléphone, ou ouvrez sur un ordinateur\u00a0:', el('span', { cls: 'ph-url', text: d.url.replace(/^https?:\/\//, '') }))),
        el('div', { cls: 'ph-step' }, el('b', { text: '2' }), 'Connectez-vous à Trakt, puis saisissez ce code :'),
        el('div', { cls: 'tk-code', text: d.code }),
        el('p', { cls: 'ph-note', text: 'ADI TV reçoit l\'accès à votre liste de suivi et à votre historique Trakt, pour ce profil seulement. Votre mot de passe Trakt n\'est jamais saisi sur la TV.' })]);
      msg.textContent = 'En attente de la validation sur Trakt…';
      function tick() {
        if (over) return;
        var left = Math.round((end - Date.now()) / 1000);
        if (left <= 0) { msg.className = 'ph-msg err'; msg.textContent = 'Code expiré. Fermez et recommencez.'; return; }
        msg.className = 'ph-msg muted'; msg.textContent = 'En attente de la validation sur Trakt… (code valable ' + Math.ceil(left / 60) + ' min)';
        TRAKT.poll(d.device).then(function (r) {
          if (over) return;
          if (r === 'slow') wait += 1000;
          if (r === 'pending' || r === 'slow') { timer = setTimeout(tick, wait); return; }
          m.close(false);
          toast('Profil connecté à Trakt' + (TRAKT.user() ? ' : ' + TRAKT.user() : '') + '. Synchronisation de Ma liste…', 5000);
          traktSync(true).then(function (s) { if (s) toast('Ma liste synchronisée avec Trakt' + (syncParts(s).length ? ' : ' + syncParts(s).join(', ') : '') + '.', 5000); }).catch(function (e) { toast('Trakt : ' + e.message, 6000); });
          done();
        }, function (e) {
          if (over) return;
          if (!e.status) { timer = setTimeout(tick, wait * 2); return; } // réseau : on réessaie
          msg.className = 'ph-msg err'; msg.textContent = e.message;
        });
      }
      timer = setTimeout(tick, wait);
    }).catch(function (e) { if (over) return; qr.innerHTML = ''; add(qr, el('div', { cls: 'qrwait', text: '!' })); msg.className = 'ph-msg err'; msg.textContent = e.message; });
  }

  function traktPanel() {
    var a = TRAKT.app() || {}, prof = profiles.filter(function (x) { return x.id === activeProfile; })[0] || profiles[0];
    var id = el('input', { cls: 'inp f', type: 'text', placeholder: 'Client ID de votre application Trakt', value: a.id || '', 'data-k': 'tkid' });
    id._ok = function () { id.focus(); };
    var appMsg = el('p', { cls: a.id ? 'ok' : 'muted', text: a.id ? 'Application Trakt enregistrée.' : 'Pas encore d\'application Trakt.' });
    var saveBtn = el('div', { cls: 'btn f', 'data-k': 'tksave', text: 'Enregistrer', ok: function () {
      var v1 = id.value.trim();
      if (!v1) { TRAKT.disconnect(); save('traktApp', null); render(); toast('Application Trakt effacée'); return; }
      if (!/^[A-Za-z0-9._-]{16,200}$/.test(v1)) { appMsg.className = 'err'; appMsg.textContent = 'Collez le Client ID complet de votre application Trakt (sans espace).'; return; }
      var changed = v1 !== a.id;
      save('traktApp', { id: v1 }); // un ancien Client Secret enregistré est effacé : Trakt ne l'utilise plus
      if (changed) TRAKT.clearMemo();
      toast('Application Trakt enregistrée'); render();
    } });
    var ph2 = phoneBtn('traktApp', function (v) { id.value = (v.clientid || '').trim(); setFocus(saveBtn); saveBtn._ok(); });
    var acts = [], status;
    if (!TRAKT.hasApp()) status = el('p', { cls: 'muted', text: 'Étape 1 : enregistrez votre application Trakt ci-dessous. Étape 2 : connectez chaque profil.' });
    else if (!TRAKT.connected()) {
      status = el('p', { cls: 'muted', text: 'Profil « ' + prof.name + ' » : pas connecté à Trakt.' });
      acts.push(el('div', { cls: 'btn primary f', 'data-k': 'tkconnect', text: 'Connecter ce profil à Trakt', ok: function () { traktConnect(function () { render(); }); } }));
    } else {
      var syncMsg = el('p', { cls: 'muted', text: syncTxt(TRAKT.syncInfo()) });
      status = el('div', {}, el('p', { cls: 'ok', text: 'Profil « ' + prof.name + ' » connecté à Trakt' + (TRAKT.user() ? ' : ' + TRAKT.user() : '') + '.' }), syncMsg);
      acts.push(el('div', { cls: 'btn f', 'data-k': 'tksync', text: '↻  Synchroniser maintenant', ok: function () {
        syncMsg.className = 'muted'; syncMsg.textContent = 'Synchronisation…';
        traktSync(true).then(function (s) { syncMsg.textContent = syncTxt(s); }).catch(function (e) { syncMsg.className = 'err'; syncMsg.textContent = e.message; });
      } }));
      acts.push(el('div', { cls: 'btn f', 'data-k': 'tkoff', text: 'Déconnecter ce profil', ok: function () {
        TRAKT.disconnect();
        Object.keys(wlist).forEach(function (k) { delete wlist[k].tk; delete wlist[k].ids; });
        save(pk('watchlist'), wlist);
        toast('Profil déconnecté de Trakt (Ma liste reste sur la TV)'); render();
      } }));
    }
    return el('div', { cls: 'panel' }, el('h2', { text: 'Trakt : Ma liste, historique, suggestions', style: 'margin-top:0' }), status,
      acts.length ? el('div', { cls: 'sacts' }, acts) : null,
      el('p', { cls: 'muted', text: 'Une fois connecté : Ma liste (films, séries) suit votre liste de suivi Trakt dans les deux sens, les films et épisodes regardés jusqu\'au bout sont marqués « vus » sur Trakt, et l\'accueil propose « Recommandé pour vous sur Trakt » (titres présents dans votre abonnement). Chaque profil relie son propre compte.' }),
      el('div', { cls: 'field', text: 'Application Trakt (à créer une seule fois, gratuit)' }), id,
      el('div', { style: 'margin-top:18px' }, saveBtn, ph2), appMsg,
      el('p', { cls: 'muted', text: 'Sur developer.trakt.tv/apps : reliez une fois votre compte GitHub (exigé par Trakt), puis créez l\'application « ADI TV » (si une Redirect URI est demandée : urn:ietf:wg:oauth:2.0:oob). Copiez son Client ID, le plus simple « Depuis mon téléphone » ; aucun Client Secret n\'est nécessaire. Pour connecter le compte Trakt d\'une autre personne, invitez-la dans l\'application (16 au plus).' }));
  }

  function footPanel() {
    function keyField(store, ph, test, label) {
      var ph2 = phoneBtn(store, function (v) { inp.value = (v.value || '').trim(); setFocus(btn); btn._ok(); });
      var inp = el('input', { cls: 'inp f', type: 'text', placeholder: ph, value: load(store, '') || '', 'data-k': store });
      inp._ok = function () { inp.focus(); };
      var msg = el('p', { cls: load(store, '') ? 'ok' : 'muted', text: load(store, '') ? label + ' : clé enregistrée.' : label + ' : pas de clé.' });
      var btn = el('div', { cls: 'btn f', text: 'Enregistrer et tester', ok: function () {
        var v = inp.value.trim();
        if (!v) { save(store, null); msg.className = 'muted'; msg.textContent = 'Clé effacée.'; return; }
        msg.className = 'muted'; msg.textContent = 'Test…';
        test(v).then(function (t) { save(store, v); msg.className = 'ok'; msg.textContent = label + ' : ' + t + '.'; }).catch(function (e) { msg.className = 'err'; msg.textContent = e.message; });
      } });
      return [inp, el('div', { style: 'margin-top:14px' }, btn, ph2), msg];
    }
    var teams = el('input', { cls: 'inp f', type: 'text', value: (load('footTeams', null) || FOOT.DEFAULT_TEAMS).join(', '), 'data-k': 'teams' });
    teams._ok = function () { teams.focus(); };
    teams._done = function () { var l = teams.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); save('footTeams', l.length ? l : null); toast('Équipes suivies enregistrées'); };
    return el('div', { cls: 'panel' }, el('h2', { text: 'FootAdi', style: 'margin-top:0' }),
      el('div', { cls: 'field', text: 'Clé API-Football (matchs, scores, compositions — api-football.com, gratuit)' }), keyField('footKey', 'Clé API-Football', FOOT.test, 'API-Football'),
      el('div', { cls: 'field', text: 'Clé football-data.org (classements — gratuit)' }), keyField('fdKey', 'Clé football-data.org', FOOT.testFd, 'football-data.org'),
      el('div', { cls: 'field', text: 'Équipes suivies (séparées par des virgules) : alertes de but, « Mes équipes », Soir de match' }), teams);
  }

  function mpxPanel() {
    var url = el('input', { cls: 'inp f', type: 'url', value: load('mpxPc', ''), placeholder: 'Adresse d\'ADI TV Web sur le PC (ex. http://192.168.1.20:8790)', 'data-k': 'mpxurl' });
    var code = el('input', { cls: 'inp f', type: 'text', value: load('mpxCode', ''), placeholder: 'Code TV (6 chiffres, Réglages d\'ADI TV Web)', 'data-k': 'mpxcode', style: 'margin-top:14px' });
    url._ok = function () { url.focus(); }; code._ok = function () { code.focus(); };
    var msg = el('p', { cls: load('mpxPc', '') ? 'ok' : 'muted', text: load('mpxPc', '') ? 'Multiplex par le PC configuré.' : 'Facultatif : votre TV n\'affiche qu\'une vidéo à la fois ; le PC peut assembler les deux chaînes en une image.' });
    var btn = el('div', { cls: 'btn f', text: 'Enregistrer et tester', ok: function () {
      var u = url.value.trim().replace(/\/+$/, ''), c = code.value.trim();
      if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u;
      if (!u || !c) { save('mpxPc', ''); save('mpxCode', ''); msg.className = 'muted'; msg.textContent = 'Multiplex par le PC désactivé.'; return; }
      msg.className = 'muted'; msg.textContent = 'Test…';
      var x = new XMLHttpRequest(); x.open('GET', u + '/api/tvcheck?k=' + encodeURIComponent(c), true); x.timeout = 8000;
      x.onload = function () {
        var j = {}; try { j = JSON.parse(x.responseText); } catch (e) { }
        if (x.status === 200) { save('mpxPc', u); save('mpxCode', c); msg.className = j.ffmpeg && j.ytdlp ? 'ok' : 'warn'; msg.textContent = (j.ffmpeg ? 'C\'est bon : le Multiplex utilisera le PC.' : 'Code bon, mais installez ffmpeg sur le PC (winget install ffmpeg).') + (j.ytdlp ? ' Bandes-annonces : OK.' : ' Pour les bandes-annonces : winget install yt-dlp.'); }
        else { msg.className = 'err'; msg.textContent = j.error || ('Refusé (HTTP ' + x.status + ')'); }
      };
      x.onerror = x.ontimeout = function () { msg.className = 'err'; msg.textContent = 'PC injoignable : ADI TV Web est-il lancé ? Même réseau ?'; };
      x.send();
    } });
    return el('div', { cls: 'panel' }, el('h2', { text: 'Multiplex', style: 'margin-top:0' }), url, code, el('div', { style: 'margin-top:14px' }, btn), msg);
  }

  function comfortPanel() {
    function cycle(label, store, values, labels, def) {
      var v = load(store, def), b = el('div', { cls: 'btn f cyc' });
      function txt() { b.textContent = label + ' : ' + labels[values.indexOf(v) < 0 ? 0 : values.indexOf(v)]; }
      b._ok = function () { v = values[(values.indexOf(v) + 1) % values.length]; save(store, v); txt(); if (store === 'theme') applyTheme(); if (store === 'anim') applyAnim(); };
      txt(); return b;
    }
    var city = el('input', { cls: 'inp f', type: 'text', value: load('weatherCity', ''), placeholder: 'Ville pour la météo de l\'écran de veille (ex. Paris, Dakar)', 'data-k': 'city', style: 'margin-top:14px' });
    city._ok = function () { city.focus(); };
    city._done = function () { save('weatherCity', city.value.trim()); save('wxCache', null); toast('Ville enregistrée'); };
    return el('div', { cls: 'panel' }, el('h2', { text: 'Thème, veille et confort', style: 'margin-top:0' }),
      cycle('Thème', 'theme', ['cinema', 'glass', 'oled', 'auto'], ['Cinéma (bleu nuit)', 'Verre (photos plein cadre, effet verre)', 'Nuit OLED (noir pur)', 'Automatique (OLED de 20 h à 7 h)'], 'cinema'),
      cycle('Animations', 'anim', ['smooth', 'off', 'ultra'], ['Équilibrées (recommandé)', 'Turbo, aucune animation (si la TV rame)', 'Ultra cinéma (fond animé, fondus plus longs)'], 'smooth'),
      cycle('Écran de veille', 'saverMin', [5, 10, 3, 0], ['après 5 min', 'après 10 min', 'après 3 min', 'jamais'], 5),
      cycle('« Toujours là ? »', 'stillHours', [3, 4, 2, 0], ['après 3 h', 'après 4 h', 'après 2 h', 'jamais'], 3),
      cycle('Réserve de lecture', 'turbo', [false, true], ['normale', 'renforcée (Turbo : moins de coupures, démarrage +1 à 2 s)'], false),
      city,
      el('p', { cls: 'muted', text: '« Toujours là ? » met la lecture en pause après ce temps sans télécommande, puis l\'arrête 2 min plus tard (connexion libérée). Météo : Open-Meteo, seul le nom de la ville est envoyé.' }));
  }

  function startPanel() {
    var introMode = load('introMode', 'full'), lastOn = load('startLast', false);
    var labels = { full: 'Image et son', image: 'Image seule', off: 'Désactivée' }, nextMode = { full: 'image', image: 'off', off: 'full' };
    var ib = el('div', { cls: 'btn f cyc', text: 'Ouverture : ' + labels[introMode] });
    ib._ok = function () { introMode = nextMode[introMode]; save('introMode', introMode); ib.textContent = 'Ouverture : ' + labels[introMode]; };
    var lb2 = el('div', { cls: 'btn f cyc', text: 'Démarrer sur la dernière chaîne : ' + (lastOn ? 'oui' : 'non') });
    lb2._ok = function () { lastOn = !lastOn; save('startLast', lastOn); lb2.textContent = 'Démarrer sur la dernière chaîne : ' + (lastOn ? 'oui' : 'non'); };
    return el('div', { cls: 'panel' }, el('h2', { text: 'Démarrage', style: 'margin-top:0' }), ib, lb2,
      el('p', { cls: 'muted', text: 'Avec « dernière chaîne », le direct démarre tout seul au lancement d\'ADI TV ; Retour ramène à l\'accueil.' }));
  }

  function tmdbPanel() {
    var k = load('tmdbKey', '') || '';
    var inp = el('input', { cls: 'inp f', type: 'text', placeholder: 'Clé API (v3) ou jeton de lecture (v4) TMDB', value: k, 'data-k': 'tmdb' });
    inp._ok = function () { inp.focus(); };
    var msg = el('p', { cls: k ? 'ok' : 'muted', text: k ? 'Clé enregistrée : affiches, logos, Top 10, suggestions et bandes-annonces actifs.' : 'Gratuit : compte sur themoviedb.org → Paramètres → API.' });
    var btn = el('div', { cls: 'btn f', text: 'Enregistrer et tester', ok: function () {
      var v = inp.value.trim();
      if (!v) { save('tmdbKey', null); msg.className = 'muted'; msg.textContent = 'Clé effacée.'; return; }
      msg.className = 'muted'; msg.textContent = 'Test auprès de TMDB…';
      TMDB.test(v).then(function () { save('tmdbKey', v); TMDB.clearCache(); msg.className = 'ok'; msg.textContent = 'Clé valide et enregistrée.'; })
        .catch(function (e) { msg.className = 'err'; msg.textContent = e.message; });
    } });
    var ph2 = phoneBtn('tmdbKey', function (v) { inp.value = (v.value || '').trim(); setFocus(btn); btn._ok(); });
    return el('div', { cls: 'panel' }, el('h2', { text: 'Affiches et informations (TMDB)', style: 'margin-top:0' }), inp, el('div', { style: 'margin-top:18px' }, btn, ph2), msg);
  }

  function omdbPanel() {
    var k = load('omdbKey', '') || '';
    var inp = el('input', { cls: 'inp f', type: 'text', placeholder: 'Clé OMDb (reçue par e-mail)', value: k, 'data-k': 'omdb' });
    inp._ok = function () { inp.focus(); };
    var msg = el('p', { cls: k ? 'ok' : 'muted', text: k ? 'Clé enregistrée : notes IMDb, Rotten Tomatoes et Metacritic sur les fiches.' : 'Pas de clé.' });
    var btn = el('div', { cls: 'btn f', text: 'Enregistrer et tester', ok: function () {
      var v = inp.value.trim();
      if (!v) { save('omdbKey', null); OMDB.clearCache(); msg.className = 'muted'; msg.textContent = 'Clé effacée : les fiches affichent la note TMDB.'; return; }
      msg.className = 'muted'; msg.textContent = 'Test auprès d\'OMDb…';
      OMDB.test(v).then(function () { save('omdbKey', v); OMDB.clearCache(); msg.className = 'ok'; msg.textContent = 'Clé valide et enregistrée : les notes apparaissent sur les fiches.'; })
        .catch(function (e) { msg.className = 'err'; msg.textContent = e.message; });
    } });
    var ph2 = phoneBtn('omdbKey', function (v) { inp.value = (v.value || '').trim(); setFocus(btn); btn._ok(); });
    return el('div', { cls: 'panel' }, el('h2', { text: 'Notes IMDb, Rotten Tomatoes, Metacritic (OMDb)', style: 'margin-top:0' }), inp,
      el('div', { style: 'margin-top:18px' }, btn, ph2), msg,
      el('p', { cls: 'muted', text: 'Gratuit : omdbapi.com → API Key → FREE (1 000 requêtes par jour, largement assez : chaque note est gardée 14 jours sur la TV). La clé arrive par e-mail ; cliquez d\'abord sur le lien d\'activation. Seul l\'identifiant IMDb ou le titre du film est envoyé à OMDb.' }));
  }

  SCREENS.settings = function () {
    return api({}, 10).catch(function (e) { return { error: e.message }; }).then(function (r) {
      var u = r.user_info || {}, exp = num(u.exp_date), now = Date.now() / 1000, health, color;
      if (r.error) { health = r.error; color = 'err'; }
      else if (exp) { var d = Math.floor((exp - now) / 86400); health = d < 0 ? 'Abonnement expiré' : d <= 7 ? 'Expire dans ' + d + ' jour' + (d > 1 ? 's' : '') : 'Actif · ' + d + ' jours restants'; color = d < 0 ? 'err' : d <= 7 ? 'warn' : 'ok'; }
      else { health = str(u.status) || 'non communiqué'; color = 'sub'; }
      var fmtLive = load('liveFormat', 'ts');
      var fmtBtn = el('div', { cls: 'btn f cyc', text: 'Format du direct : ' + (fmtLive === 'ts' ? 'MPEG-TS' : 'HLS (m3u8)') });
      fmtBtn._ok = function () { fmtLive = fmtLive === 'ts' ? 'm3u8' : 'ts'; save('liveFormat', fmtLive); fmtBtn.textContent = 'Format du direct : ' + (fmtLive === 'ts' ? 'MPEG-TS' : 'HLS (m3u8)'); };
      function tr(k, v, c) { return el('tr', {}, el('td', { text: k }), el('td', { cls: c || '', text: v })); }
      // V2 : deux colonnes. À gauche les rubriques, à droite la rubrique choisie (les mêmes panneaux qu'en V1).
      return el('div', { cls: 'scroll', style: 'padding-top:0' }, el('h1', { text: 'Réglages' }), settingsSplit([
        { id: 'abo', label: 'Abonnement', node: el('div', { cls: 'panel' }, el('h2', { text: 'Abonnement', style: 'margin-top:0' }),
          el('table', { cls: 'facts2' }, tr('Santé', health, color), tr('Statut', str(u.status) || '—'),
            tr('Fin', exp ? new Date(exp * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'non communiquée'),
            tr('Connexions', u.max_connections ? u.max_connections + ' simultanée(s) · ' + (u.active_cons || 0) + ' en cours' : 'non communiqué'),
            tr('Serveur', acc.server.replace(/^(https?:\/\/[^/]+).*$/, '$1'))),
          el('div', { cls: 'sacts' },
            el('div', { cls: 'btn f', text: '↻  Recharger le catalogue', ok: function () { mem = {}; save('recent.movie', null); save('recent.series', null); toast('Catalogue rechargé'); } }),
            el('div', { cls: 'btn f', text: 'Changer d\'abonnement', ok: function () { stack = []; go('login'); } })),
          el('p', { cls: 'muted', text: 'ADI TV pour Samsung ' + VERSION + ' · Vos accès, reprises et listes restent sur ce téléviseur.' })) },
        { id: 'prof', label: 'Profils', node: profilesPanel() },
        { id: 'play', label: 'Lecture', node: el('div', { cls: 'panel' }, el('h2', { text: 'Lecture', style: 'margin-top:0' }), fmtBtn,
          el('p', { cls: 'muted', text: 'MPEG-TS convient à la plupart des fournisseurs. Si une chaîne ne démarre pas, essayez HLS. Lecteur : ' + (HAS_AV ? 'lecteur natif Samsung (AVPlay)' : 'lecteur du navigateur (test)') + '.' })) },
        { id: 'start', label: 'Démarrage', node: startPanel() },
        { id: 'look', label: 'Thème et confort', node: comfortPanel() },
        { id: 'tmdb', label: 'Affiches (TMDB)', node: tmdbPanel() },
        { id: 'omdb', label: 'Notes (OMDb)', node: omdbPanel() },
        { id: 'trakt', label: 'Trakt', node: traktPanel() },
        { id: 'foot', label: 'FootAdi', node: footPanel() },
        { id: 'mpx', label: 'Multiplex', node: mpxPanel() }
      ]));
    });
  };
  // Rubrique affichée : gardée si l'écran est redessiné (ex. profil supprimé).
  var setsSec = 0;
  function settingsSplit(secs) {
    var nav = el('div', { cls: 'cats vs vlist snav' }), pane = el('div', { cls: 'spane vs' }), entries = [];
    if (setsSec >= secs.length) setsSec = 0;
    function show(i) {
      setsSec = i;
      secs.forEach(function (sc, j) { sc.node.classList.toggle('hidden', j !== i); entries[j].classList.toggle('on', j === i); });
      setY(pane, 0);
    }
    secs.forEach(function (sc, i) {
      add(pane, sc.node);
      var e = el('div', { cls: 'cat f' + (i === setsSec ? ' first' : ''), 'data-k': 'set' + sc.id, text: sc.label,
        onfocus: function () { if (!entries[i].classList.contains('on')) show(i); },
        // OK (ou ▶) : premier réglage de la rubrique.
        ok: function () { var t = sc.node.querySelector('.f'); if (t && visible(t)) setFocus(t); } });
      entries.push(e); add(nav, e);
    });
    show(setsSec);
    return el('div', { cls: 'split' }, el('div', { cls: 'lpanel lcats' }, el('div', { cls: 'lph', text: 'Rubriques' }), nav), el('div', { cls: 'lpanel lset' }, pane));
  }

  // ---------------- lecteur ----------------
  var vid = $('#vid'), avEl = $('#av');
  var P = null, osdT = null, saveT = null, retryN = 0, bufAt = 0, subT = null;
  function showSub(text, ms) {
    var b = $('#subs');
    if (!text || !P || !P.subsOn) { b.classList.add('hidden'); return; }
    b.textContent = String(text).replace(/<[^>]+>/g, ''); b.classList.remove('hidden');
    clearTimeout(subT); subT = setTimeout(function () { b.classList.add('hidden'); }, Math.max(800, ms || 3000));
  }
  // Pistes audio / sous-titres du flux (lecteur natif Samsung).
  function tracks() {
    if (!HAS_AV) return { audio: [], text: [] };
    var out = { audio: [], text: [] };
    try {
      (webapis.avplay.getTotalTrackInfo() || []).forEach(function (t) {
        var ex = {}; try { ex = JSON.parse(t.extra_info || '{}'); } catch (e) { ex = {}; }
        var lang = ex.language || ex.track_lang || '', codec = ex.fourCC || '';
        var label = ({ fra: 'Français', fre: 'Français', fr: 'Français', eng: 'Anglais', en: 'Anglais', ara: 'Arabe', spa: 'Espagnol', ita: 'Italien', deu: 'Allemand', ger: 'Allemand', por: 'Portugais', und: '' })[lang] ;
        label = (label != null ? label : lang.toUpperCase()) || 'Piste ' + (t.index + 1);
        if (t.type === 'AUDIO') out.audio.push({ index: t.index, label: label + (codec ? '  ·  ' + codec + (ex.channels > 2 ? ' ' + (ex.channels == 6 ? '5.1' : ex.channels + ' canaux') : '') : '') });
        if (t.type === 'TEXT') out.text.push({ index: t.index, label: label });
      });
      var curInfo = webapis.avplay.getCurrentStreamInfo() || [];
      curInfo.forEach(function (c) { if (c.type === 'AUDIO') out.curAudio = c.index; });
    } catch (e) { /* lecteur pas prêt */ }
    return out;
  }
  function optionsPanel() {
    var o = $('#opts'); o.innerHTML = '';
    var tr = tracks(), list = [];
    add(o, el('h2', { text: P.live ? 'Options de la chaîne' : 'Options de lecture' }));
    function opt(label, on, fn) { var e = el('div', { cls: 'opt' + (on ? ' on' : ''), text: label }); e._ok = fn; list.push(e); add(o, e); return e; }
    add(o, el('div', { cls: 'oh', text: 'Langue (audio)' }));
    if (!tr.audio.length) add(o, el('p', { cls: 'muted', text: HAS_AV ? 'Une seule piste.' : 'Disponible sur la TV.' }));
    tr.audio.forEach(function (a) { opt(a.label, a.index === tr.curAudio, function () { try { webapis.avplay.setSelectTrack('AUDIO', a.index); } catch (e) { toast('Piste indisponible'); } closeOpts(); }); });
    add(o, el('div', { cls: 'oh', text: 'Sous-titres' }));
    opt('Désactivés', !P.subsOn, function () { P.subsOn = false; try { webapis.avplay.setSilentSubtitle(true); } catch (e) { } showSub(''); closeOpts(); });
    tr.text.forEach(function (t) { opt(t.label, false, function () { try { webapis.avplay.setSelectTrack('TEXT', t.index); webapis.avplay.setSilentSubtitle(false); P.subsOn = true; } catch (e) { toast('Sous-titres indisponibles'); } closeOpts(); }); });
    // Passer le générique : marqué une fois par série, proposé sur tous ses épisodes.
    if (!P.live && P.o && P.o.seriesId) {
      var iw = load('intro.' + P.o.seriesId, null), posNow = P.pos || 0;
      add(o, el('div', { cls: 'oh', text: 'Générique de la série' + (iw ? '  (' + fmt(iw[0]) + ' → ' + fmt(iw[1]) + ')' : '') }));
      opt('Le générique commence ici (' + fmt(posNow) + ')', !!P.introStart, function () { P.introStart = posNow; closeOpts(); toast('Début noté. À la fin du générique : ▼ puis « se termine ici ».', 5000); });
      opt('Le générique se termine ici (' + fmt(posNow) + ')', false, function () {
        var st0 = P.introStart != null ? P.introStart : (iw ? iw[0] : 0);
        if (posNow <= st0 + 5000) { toast('Placez-vous à la fin du générique.'); return; }
        save('intro.' + P.o.seriesId, [st0, posNow]); P.introStart = null; closeOpts(); toast('Générique enregistré : « Passer le générique » apparaîtra sur tous les épisodes.', 5000);
      });
      if (iw) opt('Effacer le générique marqué', false, function () { save('intro.' + P.o.seriesId, null); closeOpts(); });
    }
    add(o, el('div', { cls: 'oh', text: 'Minuterie de veille' + (P.sleepAt ? '  (arrêt à ' + hhmm(P.sleepAt / 1000) + ')' : '') }));
    [[0, 'Désactivée'], [30, 'Dans 30 min'], [60, 'Dans 1 h'], [90, 'Dans 1 h 30'], [120, 'Dans 2 h']].forEach(function (m) {
      opt(m[1], m[0] === 0 ? !P.sleepAt : false, function () { P.sleepAt = m[0] ? Date.now() + m[0] * 60000 : null; closeOpts(); toast(m[0] ? 'La lecture s\'arrêtera à ' + hhmm(P.sleepAt / 1000) : 'Minuterie désactivée'); });
    });
    if (P.live) {
      add(o, el('div', { cls: 'oh', text: 'Chaîne' }));
      var ch = P.ch;
      opt(favs[ch.id] ? '★ Retirer des favoris' : '☆ Ajouter aux favoris', false, function () { toggle(favs, 'favorites', ch.id, { kind: 'live', id: ch.id, name: ch.display || ch.name, image: ch.image }); closeOpts(); toast(favs[ch.id] ? 'Ajoutée aux favoris' : 'Retirée des favoris'); });
      if (ch.variants && ch.variants.length > 1) opt('Autre version de la chaîne (' + ch.variants.length + ')', false, function () { closeOpts(); nextVariant('Changement de version'); });
      opt('Format : ' + (P.fmt === 'ts' ? 'MPEG-TS → passer en HLS' : 'HLS → passer en MPEG-TS'), false, function () { closeOpts(); P.fmt = P.fmt === 'ts' ? 'm3u8' : 'ts'; retryN = 0; startLive(); });
      opt('▦  Multiplex : 2 chaînes à l\'écran', false, function () {
        var a = P.ch, la = P.list, ka = P.fam;
        closeOpts();
        chanPicker({ title: 'Choisissez la 2e chaîne', sub: 'À côté de « ' + (a.display || a.name) + ' ». Le Multiplex utilise 2 connexions de votre abonnement.', other: a, startKey: ka, startList: la,
          onPick: function (ch, list, key) { if (P && P.ch === a) startMultiplex(a, ch, la, list, ka, key); } });
      });
    }
    o.classList.remove('hidden');
    o._list = list; o._i = 0;
    var on = list.filter(function (x) { return x.classList.contains('on'); })[0];
    o._i = on ? list.indexOf(on) : 0;
    o.scrollTop = 0;
    if (list[o._i]) { list[o._i].classList.add('focus'); optsReveal(o, list[o._i]); }
  }
  function closeOpts() { $('#opts').classList.add('hidden'); document.body.classList.remove('mmenu'); }
  function optsKey(k) {
    var o = $('#opts'), l = o._list || [];
    if (k === K.BACK || k === K.ESC || k === K.BKSP || k === K.LEFT) { closeOpts(); return; }
    if (!l.length) return;
    if (k === K.UP || k === K.DOWN) { l[o._i].classList.remove('focus'); o._i = (o._i + (k === K.UP ? -1 : 1) + l.length) % l.length; l[o._i].classList.add('focus'); optsReveal(o, l[o._i]); }
    else if (k === K.ENTER) l[o._i]._ok();
  }
  // Panneau plus haut que l'écran : il défile pour garder l'option choisie visible (titre de rubrique compris).
  function optsReveal(o, e) {
    if (o._list && e === o._list[0]) { o.scrollTop = 0; return; } // première option : titre du panneau visible
    var H = o.clientHeight, top = e.offsetTop, h = e.offsetHeight, y = o.scrollTop, m = 110;
    var p = e.previousElementSibling; if (p && p.classList.contains('oh')) top = p.offsetTop;
    if (top - m < y) y = top - m; else if (e.offsetTop + h + m > y + H) y = e.offsetTop + h + m - H;
    o.scrollTop = Math.max(0, y);
  }
  // Bandeau de zapping : numéro, logo, nom, programme en cours (barre de progression) et suivant.
  var zapT = null;
  function zapBanner() {
    var z = $('#zap'); if (!z) { z = el('div', { id: 'zap' }); document.body.appendChild(z); }
    if (!P || !P.live) { z.classList.add('hidden'); return; }
    var ch = P.ch, now = el('div', { cls: 'znow', text: '' }), next = el('div', { cls: 'znext', text: '' }), bar = el('div', { cls: 'pbar', style: 'width:600px' }, el('i', { style: 'width:0' }));
    z.innerHTML = '';
    add(z, [el('div', { cls: 'znum', text: P.idx >= 0 ? String(P.idx + 1) : '' }), el('div', { cls: 'zlogo', bg: ch.image }),
      el('div', { style: 'min-width:0' }, el('div', { cls: 'zname', text: ch.display || ch.name }), now, bar, next),
      el('div', { cls: 'zhint', text: '▲ ▼  chaîne\nOK  options\n⏪  chaîne précédente' })]);
    z.classList.remove('hidden');
    epgNow(ch.id).then(function (l) {
      if (!P || P.ch !== ch) return;
      var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0];
      if (!n) { now.textContent = 'Programme non communiqué'; bar.style.display = 'none'; return; }
      now.textContent = hhmm(n.s) + ' – ' + hhmm(n.e) + '   ' + n.t;
      bar.firstChild.style.width = Math.min(100, 100 * (t - n.s) / (n.e - n.s)) + '%';
      var nx = l[l.indexOf(n) + 1]; if (nx) next.textContent = 'Ensuite · ' + hhmm(nx.s) + '  ' + nx.t;
      P.sub = 'En direct · ' + hhmm(n.s) + '–' + hhmm(n.e) + '  ' + n.t;
    });
    clearTimeout(zapT); zapT = setTimeout(function () { z.classList.add('hidden'); }, 6000);
  }
  var engine = {
    open: function (url, startMs, live, onErr, rect, opts) {
      this.close();
      rect = rect || [0, 0, 1920, 1080]; opts = opts || {};
      document.body.classList.add('playing');
      document.documentElement.classList.add('playing');
      spinner(true);
      if (HAS_AV) {
        avEl.classList.add('on');
        var av = webapis.avplay;
        try {
          av.open(url);
          av.setDisplayRect(rect[0], rect[1], rect[2], rect[3]);
          av.setListener({
            onbufferingstart: function () { spinner(true); bufAt = Date.now(); },
            onbufferingcomplete: function () { spinner(false); bufAt = 0; },
            oncurrentplaytime: function (ms) { if (P) P.pos = ms; if (bufAt || spinOn()) { bufAt = 0; spinner(false); } },
            onstreamcompleted: function () { onEnded(); },
            onerror: function (e) { spinner(false); onErr(String(e)); },
            onevent: function () { }, ondrmevent: function () { },
            onsubtitlechange: function (duration, text) { showSub(text, duration); }
          });
          if (live) { try { av.setTimeoutForBuffering(15); } catch (e) { /* ancien firmware */ } }
          // 4K : à signaler au lecteur Samsung avant la préparation, sinon lecture réduite ou refusée.
          if (opts.uhd) { try { av.setStreamingProperty('SET_MODE_4K', 'TRUE'); } catch (e) { /* modèle non 4K */ } }
          // Réserve renforcée (« Turbo ») : plus d'avance au démarrage et après une coupure.
          if (load('turbo', false)) {
            try { av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', live ? 6 : 8); av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', live ? 10 : 12); } catch (e) { /* non pris en charge */ }
          }
          try { av.setSilentSubtitle(true); } catch (e) { /* pas de sous-titres */ }
          av.prepareAsync(function () {
            try { if (P) P.dur = av.getDuration() || 0; } catch (e) { /* direct */ }
            if (startMs > 5000 && !live) av.seekTo(startMs, function () { av.play(); }, function () { av.play(); });
            else av.play();
            spinner(false);
          }, function (e) { spinner(false); onErr(String(e)); });
        } catch (e) { spinner(false); onErr(String(e && e.message || e)); }
      } else {
        vid.classList.add('on');
        vid.style.left = rect[0] + 'px'; vid.style.top = rect[1] + 'px'; vid.style.width = rect[2] + 'px'; vid.style.height = rect[3] + 'px';
        vid.onwaiting = function () { spinner(true); };
        vid.onplaying = function () { spinner(false); };
        vid.ontimeupdate = function () { if (P) { P.pos = vid.currentTime * 1000; P.dur = isFinite(vid.duration) ? vid.duration * 1000 : 0; } };
        vid.onended = function () { onEnded(); };
        vid.onerror = function () { spinner(false); onErr('MEDIA_ERR_' + (vid.error ? vid.error.code : '?')); };
        vid.onloadedmetadata = function () { if (startMs > 5000 && !live) vid.currentTime = startMs / 1000; };
        vid.src = url;
        var pr = vid.play(); if (pr && pr.catch) pr.catch(function () { /* lecture auto refusée */ });
      }
    },
    close: function () {
      if (HAS_AV) { try { webapis.avplay.stop(); webapis.avplay.close(); } catch (e) { /* déjà fermé */ } avEl.classList.remove('on'); }
      vid.onerror = null; vid.removeAttribute('src'); try { vid.load(); } catch (e) { /* rien */ } vid.classList.remove('on');
      spinner(false);
    },
    paused: function () { if (HAS_AV) { try { return webapis.avplay.getState() === 'PAUSED'; } catch (e) { return false; } } return vid.paused; },
    toggle: function () {
      if (HAS_AV) { var av = webapis.avplay; try { if (av.getState() === 'PAUSED') av.play(); else av.pause(); } catch (e) { /* état */ } }
      else if (vid.paused) vid.play(); else vid.pause();
    },
    seek: function (delta) {
      if (!P) return;
      var t = Math.max(0, (P.pos || 0) + delta);
      if (P.dur) t = Math.min(t, P.dur - 3000);
      P.pos = t;
      if (HAS_AV) { try { webapis.avplay.seekTo(t); } catch (e) { /* non seekable */ } } else vid.currentTime = t / 1000;
    }
  };

  function osd(show, ms) {
    var o = $('#osd');
    if (!show) { o.classList.add('hidden'); return; }
    o.classList.remove('hidden');
    o.classList.toggle('live', P && P.live);
    updOsd();
    clearTimeout(osdT);
    osdT = setTimeout(function () { o.classList.add('hidden'); }, ms || 4000);
  }
  function updOsd() {
    if (!P) return;
    $('#osd-title').textContent = P.title;
    $('#osd-sub').textContent = P.sub || '';
    if (!P.live) {
      $('#osd-pos').textContent = fmt(P.pos || 0);
      $('#osd-dur').textContent = P.dur ? '-' + fmt(P.dur - (P.pos || 0)) : '';
      $('#osd-fill').style.width = P.dur ? (100 * (P.pos || 0) / P.dur) + '%' : '0';
      var paused = engine.paused();
      $('#osd-hint').textContent = (paused ? '⏸  En pause' : '') + (paused && P.dur ? '  ·  ' : '') + (P.dur ? 'Fin à ' + hhmm(Date.now() / 1000 + (P.dur - (P.pos || 0)) / 1000) : '');
    } else $('#osd-hint').textContent = P.idx >= 0 ? (P.idx + 1) + ' / ' + P.list.length : '';
    drawCtl();
  }
  // V2 : commandes graphiques du lecteur : repères des touches de la télécommande (◀ ▶ restent le recul / l'avance,
  // OK la pause, ▼ les options) ; la commande utilisée s'allume un instant.
  function drawCtl() {
    var c = $('#osd-ctl'), mode = P.live ? 'live' : 'vod';
    if (c._mode !== mode) {
      c._mode = mode; c.innerHTML = '';
      var pills = P.live ? [['zap', '▲ ▼', 'Changer de chaîne'], ['info', 'OK', 'Infos et options'], ['prev', '◀◀', 'Chaîne précédente']]
        : [['b10', '◀', '10 s'], ['pp', 'OK', 'Pause'], ['f10', '▶', '10 s'], ['r30', '◀◀ ▶▶', '30 s'], ['opt', '▼', 'Audio et sous-titres']];
      pills.forEach(function (x) { add(c, el('div', { cls: 'oc' + (x[0] === 'pp' ? ' main' : ''), 'data-c': x[0] }, el('span', { cls: 'kc', text: x[1] }), el('span', { cls: 'ol', text: x[2] }))); });
    }
    var pp = c.querySelector('[data-c="pp"] .ol');
    if (pp) pp.textContent = engine.paused() ? 'Lecture' : 'Pause';
    var pv = c.querySelector('[data-c="prev"]');
    if (pv) pv.classList.toggle('hidden', !lastLive);
  }
  function ctlHit(id) {
    var e = document.querySelector('#osd-ctl [data-c="' + id + '"]');
    if (!e || document.documentElement.classList.contains('noanim')) return;
    e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit');
    clearTimeout(e._t); e._t = setTimeout(function () { e.classList.remove('hit'); }, 380);
  }

  function isUhd(name) { return /(^|[^a-z0-9])(4k|uhd|2160p?)([^a-z0-9]|$)/i.test(String(name || '')); }
  var lastLive = null;
  function playLive(ch, list, famKey) {
    saveNow();
    if (P && P.live && P.ch && P.ch.id !== ch.id) lastLive = { ch: P.ch, list: P.list, fam: P.fam };
    list = list && list.length ? list : [ch];
    P = { live: true, ch: ch, list: list, fam: famKey || null, idx: list.map(function (x) { return x.id; }).indexOf(ch.id), title: ch.display || ch.name, sub: 'En direct', fmt: load('liveFormat', 'ts'), vi: 0 };
    retryN = 0;
    save(pk('lastLive'), { ch: { id: ch.id, name: ch.name, display: ch.display, image: ch.image, variants: ch.variants }, fam: famKey || null });
    startLive();
  }
  function curStreamId() { return P.ch.variants && P.ch.variants.length ? P.ch.variants[P.vi % P.ch.variants.length] : P.ch.id; }
  // Secours automatique : flux coupé ou bloqué → autre version de la même chaîne (HD, FHD, backup…).
  function nextVariant(reason) {
    var v = P.ch.variants || [];
    if (v.length < 2 || P.vi >= v.length - 1) return false;
    P.vi++; retryN = 0;
    toast(reason + ' : bascule automatique sur une autre version de la chaîne (' + (P.vi + 1) + '/' + v.length + ').', 5000);
    startLive();
    return true;
  }
  function startLive() {
    var ch = P.ch, f = P.fmt, mine = P, sid = curStreamId();
    $('#osd').classList.add('hidden');
    zapBanner();
    bufAt = 0;
    var uhd = isUhd((P.ch.variantNames && P.ch.variantNames[P.vi]) || P.ch.name);
    engine.open(streamUrl('live', sid, f), 0, true, function (err) {
      if (P !== mine || P.fmt !== f || curStreamId() !== sid) return;
      if (retryN < 2) { retryN++; toast('La chaîne ne répond pas : nouvel essai (' + retryN + '/2)…'); setTimeout(function () { if (P === mine && curStreamId() === sid) startLive(); }, 2000 * retryN); return; }
      if (nextVariant('Flux coupé')) return;
      if (retryN === 2) { retryN++; P.fmt = f === 'ts' ? 'm3u8' : 'ts'; toast('Essai au format ' + (P.fmt === 'ts' ? 'MPEG-TS' : 'HLS') + '…'); startLive(); return; }
      toast('Lecture impossible (' + err + '). Trop de connexions simultanées ? Arrêtez la lecture sur un autre appareil.', 7000);
    }, null, { uhd: uhd });
  }
  setInterval(function () {
    if (HAS_AV && (P || M)) { try { if (webapis.avplay.getState() === 'PLAYING' && !bufAt) spinner(false); } catch (e) { } }
  }, 1500);
  setInterval(function () {
    var sk = $('#skip'), show = false;
    if (P && !P.live && P.o && P.o.seriesId && !P.introSkipped) {
      var w = load('intro.' + P.o.seriesId, null);
      show = !!(w && P.pos >= w[0] - 1000 && P.pos < w[1] - 3000);
    }
    sk.classList.toggle('hidden', !show);
    if (P && P.sleepAt && Date.now() > P.sleepAt) { P.sleepAt = null; closePlayer(); toast('Minuterie : lecture arrêtée.'); }
  }, 700);
  // Chargement bloqué plus de 15 s en direct : secours.
  setInterval(function () { if (P && P.live && bufAt && Date.now() - bufAt > 15000) { bufAt = 0; nextVariant('Flux bloqué'); } }, 2000);
  function zap(d) {
    if (!P || !P.live || P.list.length < 2) return;
    var i = (P.idx + d + P.list.length) % P.list.length;
    playLive(P.list[i], P.list, P.fam);
  }
  function playVod(o, startMs) {
    if (stack.length && cur && cur.isConnected && !cur.closest('header')) stack[stack.length - 1].focusPath = pathOf(cur);
    saveNow();
    P = { live: false, o: o, key: o.key || ((o.kind === 'movie' ? 'movie:' : 'episode:') + o.id), title: o.title, sub: o.subtitle || '', pos: startMs || 0, dur: 0 };
    retryN = 0;
    osd(true, 5000);
    var mine = P;
    engine.open(streamUrl(o.kind === 'movie' ? 'movie' : 'series', o.id, o.ext || 'mp4'), startMs || 0, false, function (err) {
      if (P !== mine) return;
      toast('Lecture impossible (' + err + '). Le fournisseur refuse peut-être le flux (connexions simultanées ?).', 7000);
    }, null, { uhd: isUhd(o.title) || isUhd(o.rawName) });
    clearInterval(saveT);
    saveT = setInterval(saveNow, 10000);
  }
  function saveNow() {
    if (!P || P.live || !P.o || P.trailer) return;
    var o = P.o;
    setProgress({ key: P.key, kind: o.kind, id: o.id, ext: o.ext, title: o.title, subtitle: o.subtitle || '', image: o.image || '', seriesId: o.seriesId || '',
      season: o.season, num: o.num, pos: P.pos || 0, dur: P.dur || 0, queue: null });
    if (P.dur > 0 && P.pos / P.dur > 0.95 && !P.tkSeen) { P.tkSeen = true; traktWatched(o); }
  }
  function onEnded() {
    if (!P || P.live) return;
    if (P.trailer) { closePlayer(); return; }
    saveNow();
    var q = P.o.queue;
    if (q) {
      var i = q.map(function (e) { return e.id; }).indexOf(P.o.id), n = q[i + 1];
      if (n) { toast('Épisode suivant : ' + n.subtitle, 4000); var cur0 = P; setTimeout(function () { if (P === cur0) playVod(Object.assign({ queue: q }, n), 0); }, 4000); return; }
    }
    closePlayer();
  }
  function closePlayerQuiet() { saveNow(); clearInterval(saveT); engine.close(); P = null; osd(false); closeOpts(); showSub(''); if ($('#zap')) $('#zap').classList.add('hidden'); }
  function closePlayer() {
    saveNow(); clearInterval(saveT);
    engine.close(); P = null;
    osd(false); $('#toast').classList.add('hidden'); closeOpts(); showSub(''); $('#skip').classList.add('hidden');
    if ($('#zap')) $('#zap').classList.add('hidden');
    document.body.classList.remove('playing');
    document.documentElement.classList.remove('playing');
    render(true);
  }

  function playerKey(k) {
    if (!$('#opts').classList.contains('hidden')) { optsKey(k); return; }
    if (k === K.BACK || k === K.ESC || k === K.BKSP || k === K.STOP) { closePlayer(); return; }
    if (P.live) {
      if (k === K.UP || k === K.CHUP) { ctlHit('zap'); zap(-1); }
      else if (k === K.DOWN || k === K.CHDOWN) { ctlHit('zap'); zap(1); }
      else if (k === K.RW && lastLive) playLive(lastLive.ch, lastLive.list, lastLive.fam);
      else if (k === K.ENTER) { if ($('#zap') && !$('#zap').classList.contains('hidden')) optionsPanel(); else zapBanner(); }
      else if (k === K.INFO) optionsPanel();
      else zapBanner();
      return;
    }
    if (k === K.ENTER && !$('#skip').classList.contains('hidden')) {
      var w2 = load('intro.' + P.o.seriesId, null); if (w2) { engine.seek(w2[1] - (P.pos || 0)); P.introSkipped = true; $('#skip').classList.add('hidden'); } return;
    }
    if (k === K.DOWN || k === K.INFO) { optionsPanel(); return; }
    var hit = null;
    if (k === K.LEFT) { engine.seek(-10000); hit = 'b10'; }
    else if (k === K.RIGHT) { engine.seek(10000); hit = 'f10'; }
    else if (k === K.RW) { engine.seek(-30000); hit = 'r30'; }
    else if (k === K.FF) { engine.seek(30000); hit = 'r30'; }
    else if (k === K.ENTER || k === K.PLAYPAUSE || k === K.PLAY || k === K.PAUSE) { engine.toggle(); hit = 'pp'; }
    osd(true, engine.paused() ? 60000 : 4000);
    if (hit) ctlHit(hit);
  }


  // ---------------- Multiplex (2 chaînes, réalisateur sur les buts) ----------------
  // Choix d'une chaîne pour le Multiplex : toutes les catégories (comme En direct), recherche par nom et chaînes
  // des matchs en cours (FootAdi). Plein écran par-dessus la vidéo ; la liste suit la sélection (vers le bas aussi).
  var PK = null;
  function chanPicker(o) {
    var root = $('#mpick');
    if (!root) { root = el('div', { id: 'mpick', cls: 'hidden' }); document.body.appendChild(root); }
    root.innerHTML = ''; root.classList.remove('hidden', 'col1'); document.body.classList.add('pk');
    var catBox = el('div', { cls: 'pk-cats' }), catTrk = el('div', { cls: 'pk-trk' }), chBox = el('div', { cls: 'pk-chs' }), chTrk = el('div', { cls: 'pk-trk' });
    var head = el('div', { cls: 'lph', text: 'Chaînes' });
    var inp = el('input', { cls: 'pk-inp', type: 'text', placeholder: '🔍  Rechercher une chaîne' });
    catBox.appendChild(catTrk); chBox.appendChild(chTrk);
    add(root, [el('div', { cls: 'pk-k', text: 'Multiplex' }), el('h2', { text: o.title }), el('div', { cls: 'pk-sub', text: o.sub || '' }),
      el('div', { cls: 'pk-cols' }, el('div', { cls: 'pk-left' }, el('div', { cls: 'lph', text: 'Catégories' }), catBox), el('div', { cls: 'pk-right' }, head, chBox)),
      el('div', { cls: 'pk-hint', text: '▲ ▼  choisir   ·   ▶  les chaînes   ·   ◀  les catégories   ·   CH+ / CH−  page suivante   ·   OK  valider   ·   Retour  annuler' })]);
    var st = PK = { o: o, root: root, col: 0, ci: 0, hi: 0, cats: [], rows: [], key: null, inp: inp, loadT: null, nowT: null, gen: 0 };
    add(catTrk, el('div', { cls: 'loading', text: 'Chargement…' }));
    liveIndex().then(function (idx) {
      if (PK !== st) return;
      st.idx = idx; catTrk.innerHTML = '';
      function entry(key, label, count, list) {
        var r = el('div', { cls: 'cat' }, el('span', { cls: 'cnt', text: count != null ? String(count) : '' }), label);
        r._key = key; r._label = label; r._list = list || null; st.cats.push(r); add(catTrk, r); return r;
      }
      var sr = el('div', { cls: 'cat pk-srch' }, inp); sr._key = '__search'; st.cats.push(sr); add(catTrk, sr);
      var mrow = FOOT.hasKey() ? entry('__match', '⚽ Matchs en direct', '…') : null;
      var nf = Object.keys(favs).length;
      if (nf) entry('__fav', '★ Favoris', nf);
      var known = { __fav: 1, __canal: 1 };
      FAMS.forEach(function (f) { known['fam:' + f[0]] = 1; });
      idx.cats.forEach(function (c) { known[c.id] = 1; });
      if (o.startList && o.startList.length && (!o.startKey || !known[o.startKey])) entry('__cur', 'Liste en cours', o.startList.length, o.startList);
      if (idx.canal.length) entry('__canal', 'Canal+ Sport', idx.canal.length);
      FAMS.forEach(function (f) { var n = idx.byFam[f[0]].length; if (n) entry('fam:' + f[0], f[1], n); });
      add(catTrk, el('div', { cls: 'fam-h', text: 'Catégories du fournisseur' }));
      idx.cats.forEach(function (c) { entry(c.id, c.name); });
      // Catégorie de départ : celle de la chaîne regardée, sinon les favoris, sinon la première famille.
      var want = o.startKey && st.cats.filter(function (r) { return r._key === o.startKey; })[0];
      if (!want) want = st.cats.filter(function (r) { return r._key === '__cur'; })[0] || st.cats.filter(function (r) { return r._key === '__fav'; })[0] || st.cats[mrow ? 2 : 1];
      st.ci = Math.max(0, st.cats.indexOf(want));
      pkPaint(); pkLoad(st.cats[st.ci], true);
      if (mrow) pkMatches(st, mrow);
    }).catch(function (e) { if (PK !== st) return; catTrk.innerHTML = ''; add(catTrk, el('p', { cls: 'err', text: e.message })); });
    inp.oninput = function () { clearTimeout(st.loadT); st.loadT = setTimeout(function () { pkSearch(inp.value); }, 300); };
    st.catTrk = catTrk; st.catBox = catBox; st.chTrk = chTrk; st.chBox = chBox; st.head = head;
  }
  // Chaînes des matchs en cours ou qui commencent dans l'heure, avec le score.
  function pkMatches(st, row) {
    FOOT.fixtures(0).then(function (fx) {
      var cand = fx.filter(function (f) { return FOOT.isLive(f) || (f.kickoff > Date.now() - 3 * 3600000 && f.kickoff - Date.now() < 60 * 60000 && !FOOT.isDone(f)); });
      return broadcasts(cand).then(function (bm) {
        var seen = {}, list = [];
        cand.forEach(function (f) {
          (bm[f.id] || []).forEach(function (b) {
            if (seen[b.ch.id]) return; seen[b.ch.id] = 1;
            var live = FOOT.isLive(f);
            list.push(Object.assign({}, b.ch, { _sub: f.home.name + (live ? ' ' + scoreTxt(f) + ' ' : ' – ') + f.away.name + '  ·  ' + (live ? (f.elapsed ? f.elapsed + "'" : 'en direct') : hhmm(f.kickoff / 1000)) }));
          });
        });
        return list;
      });
    }).catch(function () { return []; }).then(function (list) {
      if (PK !== st) return;
      row._list = list; row.firstChild.textContent = String(list.length);
      if (st.key === '__match') pkShow('__match', list, row._label);
    });
  }
  function pkLabel(r) { return r._label || ''; }
  function pkLoad(r, keepCol) {
    var st = PK; if (!st || !r || r._key === '__search') return;
    if (st.key === r._key && st.rows.length) return;
    st.key = r._key;
    st.cats.forEach(function (c) { c.classList.toggle('on', c === r); });
    var idx = st.idx, key = r._key;
    if (key === '__match') { if (r._list) pkShow(key, r._list, pkLabel(r)); else pkShow(key, null, pkLabel(r)); return; }
    var l = r._list || (key === '__fav' ? sorted(favs).map(function (x) { return idx.byId[x.id] || x; }).filter(function (x) { return x && x.id; }) : famList(idx, key));
    if (l) { pkShow(key, l, pkLabel(r)); return; }
    pkShow(key, null, pkLabel(r));
    items('live', key).then(function (raw) {
      return raw.map(function (c) { return idx.byId[c.id] || c; }).filter(function (c, i, a) { return a.indexOf(c) === i; });
    }).then(function (list) { if (PK === st && st.key === key) { r._list = list; pkShow(key, list, pkLabel(r)); } },
      function (e) { if (PK === st && st.key === key) { st.chTrk.innerHTML = ''; add(st.chTrk, el('p', { cls: 'err', text: e.message })); } });
  }
  function pkSearch(q) {
    var st = PK; if (!st || !st.idx) return;
    var n = nrm(q).replace(/[^a-z0-9+]+/g, ' ').trim();
    st.key = '__search';
    st.cats.forEach(function (c) { c.classList.toggle('on', c._key === '__search'); });
    if (n.length < 2) { pkShow('__search', [], 'Recherche', 'Tapez au moins 2 lettres du nom de la chaîne.'); return; }
    var words = n.split(' ');
    function hay(c) { return nrm((c.display || '') + ' ' + c.name + ' ' + (c.variantNames || []).join(' ')).replace(/[^a-z0-9+]+/g, ' '); }
    var hits = st.idx.all.filter(function (c) { var h = hay(c); return words.every(function (w) { return h.indexOf(w) >= 0; }); });
    hits.sort(function (a, b) { var sa = nrm(a.display || a.name).indexOf(words[0]) === 0 ? 0 : 1, sb = nrm(b.display || b.name).indexOf(words[0]) === 0 ? 0 : 1; return sa - sb; });
    pkShow('__search', hits.slice(0, 300), 'Recherche « ' + q.trim() + ' »', 'Aucune chaîne ne correspond.');
  }
  function pkShow(key, list, label, empty) {
    var st = PK; if (!st || st.key !== key) return;
    var o = st.o, keep = st.col === 1 && st.rows[st.hi] ? st.rows[st.hi]._ch.id : null;
    st.chTrk.innerHTML = ''; st.rows = []; st.hi = 0; st.chTrk._y = 0; st.chTrk.style.transform = '';
    st.head.textContent = label + (list ? '  ·  ' + list.length : '');
    if (!list) { add(st.chTrk, el('div', { cls: 'loading', text: 'Chargement…' })); return; }
    list.slice(0, 900).forEach(function (ch, i) {
      var isOther = o.other && (ch.id === o.other.id), isCur = o.current && ch.id === o.current.id;
      var r = el('div', { cls: 'ch' + (isOther ? ' dim' : '') }, el('div', { cls: 'num', text: String(i + 1) }), el('div', { cls: 'logo', bg: ch.image }),
        el('div', { style: 'min-width:0;flex:1' }, el('div', { cls: 'cn', text: ch.display || ch.name }), el('div', { cls: 'cnow', text: ch._sub || '' })),
        isOther ? el('span', { cls: 'pk-tag', text: 'Autre écran' }) : isCur ? el('span', { cls: 'pk-tag', text: 'À l\'écran' }) : (favs[ch.id] ? el('div', { cls: 'star', text: '★' }) : null));
      r._ch = ch; r._fixed = !!ch._sub; st.rows.push(r); add(st.chTrk, r);
    });
    st.list = list;
    if (!list.length) add(st.chTrk, el('p', { cls: 'empty', text: empty || (key === '__match' ? 'Aucun match en cours ou dans l\'heure sur vos chaînes.' : 'Aucune chaîne ici.') }));
    if (keep) { var k = st.rows.map(function (r) { return r._ch.id; }).indexOf(keep); if (k >= 0) st.hi = k; }
    if (st.col === 1 && !st.rows.length) st.col = 0;
    pkPaint();
  }
  // Garde l'élément choisi visible : la piste glisse (carte graphique) quand la sélection approche d'un bord.
  function pkReveal(box, trk, e) {
    if (!e) return;
    var H = box.clientHeight, top = e.offsetTop, h = e.offsetHeight, y = trk._y || 0, m = Math.min(150, H / 4);
    if (top - y < m) y = top - m; else if (top + h - y > H - m) y = top + h - H + m;
    y = Math.max(0, Math.min(y, trk.scrollHeight - H));
    if (y !== trk._y) { trk._y = y; trk.style.transform = 'translate3d(0,' + (-y) + 'px,0)'; }
  }
  function pkPaint() {
    var st = PK; if (!st) return;
    st.root.classList.toggle('col1', st.col === 1);
    st.cats.forEach(function (c, i) { c.classList.toggle('focus', st.col === 0 && i === st.ci); });
    st.rows.forEach(function (r, i) { r.classList.toggle('focus', st.col === 1 && i === st.hi); });
    pkReveal(st.catBox, st.catTrk, st.cats[st.ci]);
    pkReveal(st.chBox, st.chTrk, st.rows[st.hi]);
    // Programme en cours des chaînes proches de la sélection (une à la fois, une fois la sélection posée).
    clearTimeout(st.nowT);
    if (st.col !== 1) return;
    var gen = ++st.gen;
    st.nowT = setTimeout(function () {
      var q = st.rows.slice(Math.max(0, st.hi - 3), st.hi + 9).filter(function (r) { return !r._now && !r._fixed; });
      (function next() {
        if (PK !== st || gen !== st.gen || !q.length) return;
        var r = q.shift(); r._now = 1;
        epgNow(r._ch.id).then(function (l) { var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0]; r.querySelector('.cnow').textContent = n ? n.t : ''; next(); });
      })();
    }, 500);
  }
  function pkClose(cancel) {
    var st = PK; if (!st) return;
    PK = null; clearTimeout(st.loadT); clearTimeout(st.nowT);
    try { st.inp.blur(); } catch (e) { }
    st.root.classList.add('hidden'); st.root.innerHTML = ''; document.body.classList.remove('pk');
    if (cancel && st.o.onClose) st.o.onClose();
  }
  function pickKey(ev) {
    var st = PK, k = ev.keyCode;
    if (document.activeElement === st.inp) {
      // Clavier de la TV : Terminé / OK → résultats ; Annuler / Retour → fermer le clavier.
      if (k === K.DONE || k === K.ENTER || k === K.CANCEL || k === K.BACK || k === K.UP || k === K.DOWN) {
        ev.preventDefault(); st.inp.blur();
        if (k !== K.CANCEL && k !== K.BACK) { clearTimeout(st.loadT); pkSearch(st.inp.value); if (st.rows.length && k !== K.UP) { st.col = 1; st.hi = 0; pkPaint(); } }
      }
      return;
    }
    ev.preventDefault();
    if (k === K.BACK || k === K.ESC || k === K.BKSP) { if (st.col === 1) { st.col = 0; pkPaint(); } else pkClose(true); return; }
    if (!st.cats.length) return;
    if (st.col === 0) {
      if (k === K.UP || k === K.DOWN) {
        st.ci = Math.max(0, Math.min(st.cats.length - 1, st.ci + (k === K.UP ? -1 : 1))); pkPaint();
        var r = st.cats[st.ci]; clearTimeout(st.loadT);
        if (r._key !== '__search') st.loadT = setTimeout(function () { if (PK === st) pkLoad(r); }, 350);
      } else if (k === K.ENTER || k === K.RIGHT) {
        var c = st.cats[st.ci];
        if (c._key === '__search') { if (k === K.ENTER) { st.inp.focus(); return; } if (st.key !== '__search') return; }
        else { clearTimeout(st.loadT); pkLoad(c); }
        if (st.rows.length) { st.col = 1; pkPaint(); }
      }
      return;
    }
    if (k === K.LEFT) { st.col = 0; pkPaint(); return; }
    if (k === K.UP || k === K.DOWN || k === K.CHUP || k === K.CHDOWN) {
      var step = k === K.UP ? -1 : k === K.DOWN ? 1 : k === K.CHUP ? -8 : 8;
      st.hi = Math.max(0, Math.min(st.rows.length - 1, st.hi + step)); pkPaint(); return;
    }
    if (k === K.ENTER) {
      var row = st.rows[st.hi]; if (!row) return;
      var ch = row._ch, o = st.o;
      if (o.other && ch.id === o.other.id) { toast('Cette chaîne est déjà sur l\'autre écran.'); return; }
      if (o.current && ch.id === o.current.id) { pkClose(true); return; }
      var list = (st.list || []).filter(function (x) { return x && x.id; }), key = st.key;
      pkClose(false);
      function idxCh(c) { return c && c._sub && st.idx.byId[c.id] ? st.idx.byId[c.id] : c; }
      o.onPick(idxCh(ch), list.map(idxCh), key === '__search' || key === '__match' || key === '__cur' ? null : key);
    }
  }
  var M = null, mpxT = null, av2 = null;
  // Trois méthodes, dans l'ordre : mosaïque composée par le PC (ADI TV Web, fiable sur toutes les Samsung),
  // 2e lecteur natif de la TV (AVPlayStore, selon les modèles), sinon le score seul à côté de l'image principale.
  function mpxPc() { var u = load('mpxPc', ''), c = load('mpxCode', ''); return u && c ? { url: u.replace(/\/+$/, ''), code: c } : null; }
  function mpxModes() { var m = []; if (mpxPc()) m.push('pc'); if (HAS_AV && webapis.avplaystore) m.push('dual'); m.push('score'); return m; }
  function rects() {
    if (M.focus) return [[0, 0, 1920, 1080], null];
    if (M.mode === 'pc') return [[0, 180, 1280, 720], [1280, 180, 640, 360]];
    return [[40, 190, 1200, 675], [1280, 190, 600, 338]];
  }
  function startMultiplex(a, b, listA, listB, keyA, keyB) {
    closePlayerQuiet();
    M = { ch: [a, b], active: 0, focus: false, director: true, manualAt: 0, lists: [listA || [], listB || listA || []], keys: [keyA || null, keyB || null],
      fx: [null, null], totals: [null, null], flash: [null, null], modes: mpxModes(), mi: 0, zapT: null };
    M.mode = M.modes[0];
    document.body.classList.add('playing', 'mpx'); document.documentElement.classList.add('playing');
    mpxOpen();
    mpxDirector();
  }
  function v2stop() { if (av2) { try { av2.stop(); av2.close(); } catch (e) { } av2 = null; } }
  function nextMode(reason) {
    if (M.mi >= M.modes.length - 1) return;
    M.mi++; M.mode = M.modes[M.mi];
    if (reason) toast(reason, 5000);
    mpxOpen();
  }
  function mpxDraw() {
    var box = $('#mpx'), r = rects();
    box.innerHTML = ''; box.classList.remove('hidden');
    [0, 1].forEach(function (i) {
      var isAct = i === M.active, rc = isAct ? r[0] : r[1];
      if (!rc) return;
      var ch = M.ch[i], f = M.fx[i];
      var w = el('div', { cls: 'win' + (isAct ? ' act' : ''), style: 'left:' + rc[0] + 'px;top:' + rc[1] + 'px;width:' + rc[2] + 'px;height:' + rc[3] + 'px' },
        M.focus ? null : el('div', { cls: 'lab' }, (isAct ? '🔊 ' : '') + (ch.display || ch.name), f ? el('span', { cls: 'msc', text: f.home.name.slice(0, 12) + ' ' + scoreTxt(f) + ' ' + f.away.name.slice(0, 12) }) : null),
        M.flash[i] ? el('div', { cls: 'flash', text: M.flash[i] }) : null);
      if (!isAct && M.mode === 'score') add(w, el('div', { cls: 'noimg', text: 'Votre TV ne peut pas afficher une 2e image.\n' +
        (f ? f.home.name + '  ' + scoreTxt(f) + '  ' + f.away.name + '\n' : '') + 'Pour la voir : Multiplex par le PC (Réglages → Multiplex).' }));
      box.appendChild(w);
    });
    // Coin libre (sous le petit écran) : scores des deux matchs.
    if (!M.focus && M.mode === 'pc') {
      var sc = el('div', { style: 'position:absolute;left:1300px;top:580px;width:600px;font-size:24px;line-height:1.7' });
      [0, 1].forEach(function (i) { var f = M.fx[i]; add(sc, el('div', { text: (M.ch[i].display || M.ch[i].name) + (f ? '  ·  ' + f.home.name + ' ' + scoreTxt(f) + ' ' + f.away.name + (FOOT.isLive(f) ? '  ' + (f.elapsed || '') + "'" : '') : '') })); });
      box.appendChild(sc);
    }
    var modeTxt = { pc: 'image composée par le PC', dual: '2e lecteur de la TV', score: 'score seul' }[M.mode];
    add(box, el('div', { cls: 'mhint', text: M.focus ? '▲ ▼  zapper   ·   OK  revenir aux 2 écrans   ·   Retour  quitter le Multiplex' :
      '◀ ▶  écran avec le son   ·   ▲ ▼  zapper sur cet écran   ·   OK  changer de chaîne, plein écran…   ·   Retour  quitter' }));
  }
  function mpxOpen() {
    var r = rects(), act = M.ch[M.active], other = M.ch[1 - M.active], mine = M;
    var sidA = act.variants ? act.variants[0] : act.id, sidB = other.variants ? other.variants[0] : other.id;
    v2stop();
    mpxDraw();
    if (M.mode === 'pc' && !M.focus) {
      var pc = mpxPc();
      engine.open(pc.url + '/mosaic/' + sidA + '/' + sidB + '.ts?k=' + encodeURIComponent(pc.code), 0, true, function (err) {
        if (M === mine) nextMode('Multiplex par le PC indisponible (PC éteint, ADI TV Web arrêté ou ffmpeg absent) : autre méthode.');
      }, [0, 0, 1920, 1080]);
      return;
    }
    engine.open(streamUrl('live', sidA, load('liveFormat', 'ts')), 0, true, function (err) { if (M === mine) toast('Écran principal : lecture impossible (' + err + ').', 5000); }, r[0]);
    if (M.focus || M.mode !== 'dual') return;
    try {
      av2 = webapis.avplaystore.getPlayer();
      av2.open(streamUrl('live', sidB, load('liveFormat', 'ts')));
      av2.setDisplayRect(r[1][0], r[1][1], r[1][2], r[1][3]);
      av2.setListener({ onerror: function () { if (M === mine) { v2stop(); nextMode('Votre TV refuse un 2e lecteur : autre méthode.'); } }, onbufferingstart: function () { }, onbufferingcomplete: function () { },
        oncurrentplaytime: function () { }, onstreamcompleted: function () { }, onevent: function () { }, onsubtitlechange: function () { }, ondrmevent: function () { } });
      av2.prepareAsync(function () { try { av2.play(); } catch (e) { } }, function () { if (M === mine) { v2stop(); nextMode('Votre TV refuse un 2e lecteur : autre méthode.'); } });
    } catch (e) { v2stop(); nextMode('Votre TV refuse un 2e lecteur : autre méthode.'); }
  }
  function mpxDirector() {
    clearTimeout(mpxT);
    if (!M) return;
    var mine = M;
    if (!FOOT.hasKey()) { mpxT = setTimeout(mpxDirector, 60000); return; }
    FOOT.fixtures(0).then(function (fx) {
      var cand = fx.filter(function (f) { return FOOT.isLive(f) || Math.abs(f.kickoff - Date.now()) < 20 * 60000; });
      return broadcasts(cand).then(function (bm) {
        if (M !== mine) return;
        [0, 1].forEach(function (i) {
          var ch = M.ch[i];
          M.fx[i] = cand.filter(function (f) { return (bm[f.id] || []).some(function (b) { return b.ch.id === ch.id || (b.ch.display || '') === (ch.display || ''); }); })[0] || null;
        });
        var watched = M.fx.filter(Boolean);
        var wait = watched.length ? FOOT.pollInterval(watched) : 120000;
        return FOOT.liveScores(wait - 5000).then(function (l) {
          if (M !== mine) return;
          var byId = {}; l.forEach(function (f) { byId[f.id] = f; });
          var switched = false;
          [0, 1].forEach(function (i) {
            var f = M.fx[i] && byId[M.fx[i].id]; if (!f) return;
            M.fx[i] = f;
            var tot = (f.hg || 0) + (f.ag || 0);
            if (M.totals[i] != null && tot > M.totals[i]) {
              M.flash[i] = '⚽ BUT !  ' + scoreTxt(f);
              (function (k) { setTimeout(function () { if (M === mine) { M.flash[k] = null; mpxDraw(); } }, 10000); })(i);
              if (M.director && i !== M.active && Date.now() - M.manualAt > 180000) { M.active = i; M.focus = true; switched = true; }
            }
            M.totals[i] = tot;
          });
          if (switched) mpxOpen(); else mpxDraw();
          mpxT = setTimeout(mpxDirector, wait);
        });
      });
    }).catch(function () { mpxT = setTimeout(mpxDirector, 120000); });
  }
  function mpxKey(k) {
    if (k === K.BACK || k === K.ESC || k === K.BKSP || k === K.STOP) {
      var ch = M.ch[M.active], list = M.lists[M.active], key = M.keys[M.active];
      clearTimeout(mpxT); clearTimeout(M.zapT); v2stop(); engine.close(); M = null;
      $('#mpx').classList.add('hidden'); $('#mpx').innerHTML = ''; document.body.classList.remove('mpx');
      playLive(ch, list && list.length ? list : [ch], key);
      return;
    }
    if (k === K.LEFT || k === K.RIGHT) { if (M.focus) return; M.active = 1 - M.active; M.manualAt = Date.now(); mpxOpen(); }
    else if (k === K.ENTER) { if (M.focus) { M.focus = false; mpxOpen(); } else mpxMenu(); }
    else if (k === K.INFO) mpxMenu();
    else if (k === K.UP || k === K.CHUP) mpxZap(-1);
    else if (k === K.DOWN || k === K.CHDOWN) mpxZap(1);
  }
  function chName(c) { return c ? (c.display || c.name) : ''; }
  // Zapping sur l'écran qui a le son, dans la liste d'où vient sa chaîne ; la vidéo change quand on s'arrête.
  function mpxZap(d) {
    var i = M.active, list = M.lists[i] || [], other = M.ch[1 - i];
    if (list.length < 2) { toast('Pour changer de chaîne : OK, puis « Changer… »'); return; }
    var pos = list.map(function (x) { return x.id; }).indexOf(M.ch[i].id), n = list.length, nx;
    for (var t = 1; t <= n; t++) { nx = list[((pos < 0 ? (d > 0 ? -1 : 0) : pos) + d * t + n * 2) % n]; if (nx && nx.id !== other.id) break; }
    if (!nx || nx.id === M.ch[i].id) return;
    M.ch[i] = nx; M.fx[i] = null; M.totals[i] = null; M.flash[i] = null; M.manualAt = Date.now();
    mpxDraw(); toast(chName(nx), 1500);
    var mine = M; clearTimeout(M.zapT);
    M.zapT = setTimeout(function () { if (M === mine) { mpxOpen(); mpxDirector(); } }, 800);
  }
  function mpxSet(i, ch, list, key) {
    if (!M) return;
    M.ch[i] = ch; M.lists[i] = list && list.length ? list : [ch]; M.keys[i] = key || null;
    M.fx[i] = null; M.totals[i] = null; M.flash[i] = null; M.manualAt = Date.now();
    clearTimeout(M.zapT); mpxOpen(); mpxDirector();
  }
  function mpxPick(i) {
    var mine = M;
    chanPicker({ title: i === M.active ? 'Changer la chaîne de l\'écran avec le son' : 'Changer l\'autre chaîne',
      sub: 'À la place de « ' + chName(M.ch[i]) + ' ». L\'autre écran garde « ' + chName(M.ch[1 - i]) + ' ».',
      current: M.ch[i], other: M.ch[1 - i], startKey: M.keys[i], startList: M.lists[i],
      onPick: function (ch, list, key) { if (M === mine) mpxSet(i, ch, list, key); } });
  }
  // Menu du Multiplex (OK) : changer l'une ou l'autre chaîne, son, plein écran, réalisateur, méthode, quitter.
  function mpxMenu() {
    var o = $('#opts'), list = [], a = M.ch[M.active], b = M.ch[1 - M.active];
    o.innerHTML = '';
    function opt(label, fn, on) { var e = el('div', { cls: 'opt' + (on ? ' on' : ''), text: label }); e._ok = fn; list.push(e); add(o, e); return e; }
    add(o, el('h2', { text: 'Multiplex' }));
    add(o, el('div', { cls: 'oh', text: 'Chaînes' }));
    opt('Changer « ' + chName(a) + ' »', function () { closeOpts(); mpxPick(M.active); });
    opt('Changer « ' + chName(b) + ' »', function () { closeOpts(); mpxPick(1 - M.active); });
    opt('Mettre le son sur « ' + chName(b) + ' »', function () { closeOpts(); M.active = 1 - M.active; M.manualAt = Date.now(); mpxOpen(); });
    opt('Plein écran sur « ' + chName(a) + ' »', function () { closeOpts(); M.focus = true; M.manualAt = Date.now(); mpxOpen(); });
    add(o, el('div', { cls: 'oh', text: 'Réalisateur (FootAdi)' }));
    opt('Basculer sur l\'écran où il y a un but', function () { M.director = !M.director; closeOpts(); mpxDraw(); toast('Réalisateur ' + (M.director ? 'activé' : 'désactivé')); }, M.director);
    if (M.modes.length > 1) {
      add(o, el('div', { cls: 'oh', text: 'Méthode' }));
      var MT = { pc: 'Image composée par le PC', dual: '2e lecteur de la TV', score: 'Score seul (une image)' };
      M.modes.forEach(function (m, mi) { opt(MT[m], function () { closeOpts(); if (M.mode !== m) { M.mi = mi; M.mode = m; mpxOpen(); } }, m === M.mode); });
    }
    add(o, el('div', { cls: 'oh', text: ' ' }));
    opt('Quitter le Multiplex', function () { closeOpts(); mpxKey(K.BACK); });
    o.classList.remove('hidden');
    o._list = list; o._i = 0; list[0].classList.add('focus'); o.scrollTop = 0;
    document.body.classList.add('mmenu'); // le petit écran, sous le menu, est masqué le temps du menu
  }



  // ---------------- profils ----------------
  function switchProfile(id) {
    activeProfile = id; save('activeProfile', id); loadProfileData(); drawAvatar(); TRAKT.clearMemo();
    stack = []; go('home');
  }
  SCREENS.profiles = function () {
    var box = el('div', { style: 'text-align:center;margin-top:60px' });
    profiles.forEach(function (p0, i) {
      add(box, el('div', { cls: 'prof f' + (p0.id === activeProfile ? ' first' : ''), 'data-k': 'p' + p0.id, ok: function () { switchProfile(p0.id); } },
        el('div', { cls: 'pa', text: (p0.name || '?').charAt(0).toUpperCase(), style: 'background:' + p0.color }), el('div', { cls: 'pn', text: p0.name })));
    });
    if (profiles.length < 6) {
      var inp = el('input', { cls: 'inp', type: 'text', placeholder: 'Prénom', style: 'position:absolute;left:-2000px' });
      inp._done = function () {
        var n = inp.value.trim(); if (!n) return;
        var p1 = { id: 'p' + Date.now().toString(36), name: n.slice(0, 16), color: PCOLORS[profiles.length % PCOLORS.length] };
        profiles.push(p1); save('profiles', profiles); render();
      };
      add(box, [el('div', { cls: 'prof add f', ok: function () { inp.value = ''; inp.focus(); } }, el('div', { cls: 'pa', text: '+' }), el('div', { cls: 'pn', text: 'Ajouter un profil' })), inp]);
    }
    return el('div', { cls: 'scroll' }, el('h1', { text: 'Qui regarde ?', style: 'text-align:center;margin-top:40px' }),
      el('p', { cls: 'muted', style: 'text-align:center', text: 'Chaque profil a ses reprises, sa liste et ses chaînes favorites. Réglages → Profils pour renommer ou supprimer.' }), box);
  };
  function profilesPanel() {
    var box = el('div');
    profiles.forEach(function (p0) {
      var inp = el('input', { cls: 'inp f', type: 'text', value: p0.name, style: 'width:360px;display:inline-block;margin-right:14px', 'data-k': 'pn' + p0.id });
      inp._ok = function () { inp.focus(); };
      inp._done = function () { var n = inp.value.trim(); if (n) { p0.name = n.slice(0, 16); save('profiles', profiles); drawAvatar(); toast('Profil renommé'); } };
      add(box, el('div', { style: 'margin-bottom:12px' }, inp, p0.id === 'main' ? el('span', { cls: 'muted', text: 'profil principal' }) :
        el('div', { cls: 'btn f', text: 'Supprimer', ok: function () {
          profiles = profiles.filter(function (x) { return x.id !== p0.id; }); save('profiles', profiles);
          ['progress', 'watchlist', 'favorites', 'lastLive', 'trakt', 'traktSync', 'traktQueue'].forEach(function (k) { try { localStorage.removeItem('aditv.' + k + '~' + p0.id); } catch (e) { } });
          if (activeProfile === p0.id) { activeProfile = 'main'; save('activeProfile', 'main'); loadProfileData(); drawAvatar(); }
          render(true);
        } })));
    });
    return el('div', { cls: 'panel' }, el('h2', { text: 'Profils', style: 'margin-top:0' }), box,
      el('div', { cls: 'btn f', text: '👤  Changer de profil / en ajouter', ok: function () { go('profiles'); } }));
  }

  // ---------------- thème Nuit OLED ----------------
  function applyTheme() {
    var m = load('theme', 'cinema'), h = new Date().getHours();
    var oled = m === 'oled' || (m === 'auto' && (h >= 20 || h < 7));
    document.documentElement.classList.toggle('oled', oled);
    var g = m === 'glass', was = document.documentElement.classList.contains('glass');
    document.documentElement.classList.toggle('glass', g);
    if (g && !was && bdUrl) { frostUrl = null; makeFrost(bdUrl); }
    if (!g && was) { var top = $('#top'); if (top) top.classList.remove('away'); setFrost(null); }
  }
  // Animations : Équilibrées (par défaut), Turbo (aucune), Ultra cinéma (fond qui avance lentement, fondus plus longs).
  function applyAnim() { var m = load('anim', 'smooth'), h = document.documentElement; h.classList.toggle('noanim', m === 'off'); h.classList.toggle('ultra', m === 'ultra'); }
  applyTheme(); applyAnim(); setInterval(applyTheme, 60000);

  // ---------------- écran de veille (affiches, heure, météo, prochain match) ----------------
  var lastArrow = 0, lastArrowAt = 0;
  var lastInput = Date.now(), saverOn = false, saverT = null, saverFlip = false;
  function wx() {
    var city = load('weatherCity', '');
    if (!city) return Promise.resolve(null);
    var c = load('wxCache', null);
    if (c && c.city === city && Date.now() - c.at < 30 * 60000) return Promise.resolve(c.v);
    function g(u) { return new Promise(function (res, rej) { var x = new XMLHttpRequest(); x.open('GET', u, true); x.timeout = 15000; x.onload = function () { try { res(JSON.parse(x.responseText)); } catch (e) { rej(e); } }; x.onerror = x.ontimeout = function () { rej(new Error('météo')); }; x.send(); }); }
    return g('https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=' + encodeURIComponent(city)).then(function (gj) {
      var r = (gj.results || [])[0]; if (!r) return null;
      return g('https://api.open-meteo.com/v1/forecast?latitude=' + r.latitude + '&longitude=' + r.longitude + '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1').then(function (w) {
        var code = w.current.weather_code, day = w.current.is_day !== 0;
        var d = code === 0 ? ['Ciel dégagé', day ? '☀️' : '🌙'] : code <= 2 ? ['Éclaircies', day ? '🌤️' : '☁️'] : code === 3 ? ['Couvert', '☁️'] : code <= 48 ? ['Brouillard', '🌫️'] : code <= 57 ? ['Bruine', '🌦️'] : code <= 67 || (code >= 80 && code <= 82) ? ['Pluie', '🌧️'] : code <= 86 ? ['Neige', '🌨️'] : ['Orage', '⛈️'];
        var v = { city: r.name, t: Math.round(w.current.temperature_2m), lab: d[0], ic: d[1], min: Math.round(w.daily.temperature_2m_min[0]), max: Math.round(w.daily.temperature_2m_max[0]) };
        save('wxCache', { city: city, at: Date.now(), v: v });
        return v;
      });
    }).catch(function () { return null; });
  }
  function showSaver() {
    var imgs = TMDB.backdrops().sort(function () { return Math.random() - 0.5; }).slice(0, 30);
    saverOn = true;
    var sv = $('#saver'); sv.classList.remove('hidden');
    var i = 0;
    function tick() {
      var d = new Date();
      sv.querySelector('.sv-h').textContent = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
      sv.querySelector('.sv-d').textContent = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    }
    function next() {
      if (!saverOn) return;
      tick();
      if (imgs.length) {
        var im = imgs[i++ % imgs.length], a = $('#sv1'), b = $('#sv2'), show = saverFlip ? a : b, hide = saverFlip ? b : a; saverFlip = !saverFlip;
        show.style.backgroundImage = 'url("' + TMDB.img(im.b, 'w1280') + '")'; show.classList.remove('on'); void show.offsetWidth; show.classList.add('on'); hide.classList.remove('on');
        sv.querySelector('.sv-title').textContent = im.t || '';
      }
      saverT = setTimeout(next, 9000);
    }
    next();
    wx().then(function (v) { var e = sv.querySelector('.sv-wx'); e.innerHTML = ''; if (v && saverOn) add(e, [el('b', { text: v.ic + '  ' + v.t + '°' }), v.city + ' · ' + v.lab + ' · ' + v.min + '° / ' + v.max + '°']); });
    var m = sv.querySelector('.sv-match'); m.textContent = '';
    if (FOOT.hasKey()) FOOT.fixtures(0).then(function (fx) {
      var f = fx.filter(function (x) { return FOOT.followed(x) && !FOOT.isDone(x) && (FOOT.isLive(x) || x.kickoff > Date.now()); }).sort(function (a, b) { return a.kickoff - b.kickoff; })[0];
      if (f && saverOn) m.textContent = (FOOT.isLive(f) ? '● EN DIRECT  ' + f.home.name + ' ' + scoreTxt(f) + ' ' + f.away.name : '⚽  ' + f.home.name + ' – ' + f.away.name + '  ·  ' + hhmm(f.kickoff / 1000));
    }).catch(function () { });
  }
  function hideSaver() { saverOn = false; clearTimeout(saverT); $('#saver').classList.add('hidden'); }
  setInterval(function () {
    var mins = load('saverMin', 5);
    if (!saverOn && mins > 0 && !P && !M && !introOn && acc && Date.now() - lastInput > mins * 60000 && $('#yt').classList.contains('hidden')) showSaver();
  }, 15000);

  // ---------------- « Toujours là ? » ----------------
  var stillOn = false, stillT = null;
  function stillThere() {
    stillOn = true;
    try { if (HAS_AV) webapis.avplay.pause(); else vid.pause(); } catch (e) { }
    var st = $('#still'); st.innerHTML = '';
    var a = el('div', { cls: 'btn primary', text: '▶  Reprendre' }), b = el('div', { cls: 'btn', text: '⏻  Arrêter' });
    st._btns = [a, b]; st._i = 0; a.classList.add('focus');
    add(st, el('div', { cls: 'box' }, el('h1', { text: 'Toujours là ?' }),
      el('p', { cls: 'sub', text: 'La lecture est en pause. Sans réponse, elle s\'arrête dans 2 minutes pour libérer votre abonnement et laisser la TV se mettre en veille.' }), a, b));
    st.classList.remove('hidden');
    clearTimeout(stillT); stillT = setTimeout(function () { if (stillOn) { endStill(); if (M) mpxKey(K.BACK); if (P) closePlayer(); } }, 120000);
  }
  function endStill() { stillOn = false; clearTimeout(stillT); $('#still').classList.add('hidden'); }
  function stillKey(k) {
    var st = $('#still');
    if (k === K.LEFT || k === K.RIGHT) { st._btns[st._i].classList.remove('focus'); st._i = 1 - st._i; st._btns[st._i].classList.add('focus'); return; }
    if (k === K.ENTER) {
      var resume = st._i === 0; endStill();
      if (resume) { try { if (HAS_AV) webapis.avplay.play(); else vid.play(); } catch (e) { } } else if (P) closePlayer();
      return;
    }
    if (k === K.BACK || k === K.ESC) { endStill(); if (P) closePlayer(); }
  }
  setInterval(function () {
    var h = load('stillHours', 3);
    if (!stillOn && h > 0 && (P || M) && Date.now() - lastInput > h * 3600000) stillThere();
  }, 30000);

  // ---------------- santé de l'abonnement ----------------
  function checkHealth() {
    if (!acc) return;
    api({}, 0).then(function (r) {
      var u = r.user_info || {}, exp = num(u.exp_date), st = String(u.status || '').toLowerCase(), now = Date.now() / 1000, title = null, sub = null;
      if (st && ['active', 'actif', 'enabled'].indexOf(st) < 0) title = 'Abonnement « ' + u.status + ' » selon le fournisseur';
      else if (exp) {
        var d = Math.ceil((exp - now) / 86400), date = new Date(exp * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
        if (exp < now) title = 'Abonnement expiré depuis le ' + date;
        else if (d <= 7) { title = d <= 1 ? 'Votre abonnement expire d\'ici demain' : 'Votre abonnement expire dans ' + d + ' jour' + (d > 1 ? 's' : ''); sub = 'Fin le ' + date + ' · renouvelez auprès de votre fournisseur'; }
      }
      var today = new Date().toDateString();
      if (title && load('healthDay', '') !== today) { save('healthDay', today); banner('rem', 'ABONNEMENT', title, sub || 'Renouvelez auprès de votre fournisseur', null, 15000); }
    }).catch(function () { });
  }


  // ---------------- tuiles de la barre d'accueil Samsung (Smart Hub Preview) ----------------
  var previewT = null;
  function updatePreview() {
    clearTimeout(previewT);
    previewT = setTimeout(function () {
      var res = resumeList().filter(function (r) { return safeUrl(r.image); }).slice(0, 6);
      var fv = sorted(favs).filter(function (c) { return safeUrl(c.image); }).slice(0, 8);
      var sections = [];
      if (res.length) sections.push({ title: 'Reprendre', tiles: res.map(function (r) {
        return { title: TMDB.clean(r.title).title, subtitle: r.subtitle || ('reste ' + fmt(r.dur - r.pos)), image_ratio: '2by3', image_url: r.image,
          action_data: JSON.stringify({ t: 'vod', key: r.key }), is_playable: true };
      }) });
      if (fv.length) sections.push({ title: 'Vos chaînes', tiles: fv.map(function (c) {
        return { title: c.name, image_ratio: '16by9', image_url: c.image, action_data: JSON.stringify({ t: 'live', id: c.id }), is_playable: true };
      }) });
      var data = JSON.stringify({ sections: sections });
      try { if (ON_TV) tizen.preference.setValue('preview', data); } catch (e) { }
      try { if (HAS_AV && webapis.preview) webapis.preview.setPreviewData(data, function () { }, function () { }); } catch (e) { }
    }, 3000);
  }
  // Ouverture depuis une tuile : reprise d'un film / épisode ou chaîne favorite.
  function tileAction() {
    if (!ON_TV) return null;
    try {
      var ac = tizen.application.getCurrentApplication().getRequestedAppControl();
      var d = ac && ac.appControl && ac.appControl.data || [];
      for (var i = 0; i < d.length; i++) if (d[i].key === 'PAYLOAD') { var v = JSON.parse(d[i].value[0]); return JSON.parse(v.values); }
    } catch (e) { }
    return null;
  }
  function runTile(a) {
    if (!a) return false;
    if (a.t === 'vod' && progress[a.key]) { playVod(progress[a.key], progress[a.key].pos); return true; }
    if (a.t === 'live' && favs[a.id]) {
      var c = favs[a.id];
      liveIndex().then(function (idx) { playLive(idx.byId[a.id] || c, famList(idx, '__fav'), '__fav'); }).catch(function () { playLive(c, [c], '__fav'); });
      return true;
    }
    return false;
  }
  window.addEventListener('appcontrol', function () { var a = tileAction(); if (a) { if (P) closePlayerQuiet(); runTile(a); } });

  // ---------------- clavier / télécommande ----------------
  document.addEventListener('keydown', function (ev) {
    var k = ev.keyCode;
    lastInput = Date.now();
    if (saverOn) { ev.preventDefault(); hideSaver(); return; }
    if (stillOn) { ev.preventDefault(); stillKey(k); return; }
    if (introOn) { ev.preventDefault(); endIntro(); return; }
    if (bannerOk && k === K.ENTER && !$('#banner').classList.contains('hidden')) { ev.preventDefault(); var fn = bannerOk; bannerOk = null; $('#banner').classList.add('hidden'); if (P) closePlayerQuiet(); fn(); return; }
    if (!$('#yt').classList.contains('hidden')) { if (k === K.BACK || k === K.ESC || k === K.BKSP) { ev.preventDefault(); closeTrailer(); } return; }
    if (modal) { ev.preventDefault(); modalKey(k); return; }
    if (PK) { pickKey(ev); return; }
    if (M) { ev.preventDefault(); if (!$('#opts').classList.contains('hidden')) optsKey(k); else mpxKey(k); return; }
    if (P) { ev.preventDefault(); playerKey(k); return; }
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') {
      // Clavier de la TV ouvert : Terminé / Annuler / ↑ ↓ referment la saisie.
      if (k === K.DONE || k === K.ENTER || k === K.CANCEL || k === K.BACK || k === K.UP || k === K.DOWN) {
        ev.preventDefault(); ae.blur();
        if (ae._done && k !== K.CANCEL && k !== K.BACK) ae._done();
        if (k === K.UP) move('up'); else if (k === K.DOWN || k === K.DONE || k === K.ENTER) move('down');
      }
      return;
    }
    if (k === K.LEFT || k === K.RIGHT || k === K.UP || k === K.DOWN) {
      // Touche maintenue sur une TV qui ne suit pas : les répétitions arrivées en retard sont sautées,
      // la sélection s'arrête dès qu'on relâche (au lieu de continuer sur sa lancée).
      var nowT = performance.now(), age = ev.timeStamp > 0 && ev.timeStamp < nowT + 1000 ? nowT - ev.timeStamp : 0;
      if (k === lastArrow && nowT - lastArrowAt < 350 && age > 140) { ev.preventDefault(); return; }
      lastArrow = k; lastArrowAt = nowT; navMoves++;
    }
    if (k === K.LEFT) move('left');
    else if (k === K.RIGHT) move('right');
    else if (k === K.UP) move('up');
    else if (k === K.DOWN) move('down');
    else if (k === K.ENTER) { if (cur && cur._ok) cur._ok(); }
    else if (k === K.BACK || k === K.ESC) { if (!localBack()) back(); }
    else return;
    ev.preventDefault();
  });
  // Application mise en arrière-plan : lecture arrêtée (connexion libérée), reprise au retour.
  document.addEventListener('visibilitychange', function () {
    // Appli en arrière-plan : la saisie depuis le téléphone est fermée (un nouveau QR code se demande au retour).
    if (document.hidden && phoneActive) phoneActive.stop('Saisie fermée pendant que l\'appli était en arrière-plan.');
    if (document.hidden && P) {
      var was = P; saveNow(); engine.close();
      document.addEventListener('visibilitychange', function again() {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', again);
        if (P !== was) return;
        if (was.live) startLive(); else playVod(was.o, was.pos);
      });
    }
  });

  function tick() { var d = new Date(); $('#clock').textContent = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  tick(); setInterval(tick, 15000);
  window.ADITV = { go: go, state: function () { return { screen: stack.length ? stack[stack.length - 1].name : null, playing: !!P, mpx: !!M, focus: cur ? cur.textContent : null }; } };
  // ---------------- ouverture (mêmes calques, même son et même rythme que sur Fire TV) ----------------
  var introOn = false, introDone = null, introAudio = null;
  function seg(p, a, b) { return Math.max(0, Math.min(1, (p - a) / (b - a))); }
  function easeIO(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function endIntro() {
    if (!introOn) return;
    introOn = false;
    if (introAudio) { try { introAudio.pause(); } catch (e) { } introAudio = null; }
    $('#intro').classList.add('hidden');
    if (introDone) introDone();
  }
  function runIntro(done) {
    var mode = load('introMode', 'full');
    if (mode === 'off') { done(); return; }
    introOn = true; introDone = done;
    var box = $('#intro'); box.classList.remove('hidden');
    var q = function (c) { return box.querySelector(c); };
    var glow = q('.i-glow'), floor = q('.i-floor'), logo = q('.i-logo'), adi = q('.i-adi'), play = q('.i-play'), tv = q('.i-tv'), bars = q('.i-bars');
    var DUR = 4390, BREATH = 0.057, HIT = 0.285, TV_END = 0.40, BARS_START = 0.37, BARS_END = 0.48, OUTRO = 0.865;
    if (mode === 'full') { try { introAudio = new Audio('img/intro.m4a'); introAudio.play().catch(function () { }); } catch (e) { introAudio = null; } }
    var t0 = null;
    function frame(ts) {
      if (!introOn) return;
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / DUR);
      var outro = easeIO(seg(p, OUTRO, 1)), breath = seg(p, 0, BREATH), settled = seg(p, BARS_END, BARS_END + 0.1);
      glow.style.opacity = (0.5 * breath + 0.3 * settled) * (1 - outro);
      floor.style.opacity = settled * (1 - outro);
      var push = 0.97 + 0.03 * easeIO(seg(p, BREATH, OUTRO)) + 0.015 * outro;
      logo.style.transform = 'scale(' + push + ')'; logo.style.opacity = 1 - outro;
      var a = easeIO(seg(p, BREATH, HIT));
      adi.style.opacity = 0.35 + 0.65 * a; adi.style.clipPath = 'inset(0 ' + (100 - 74 * a) + '% 0 0)'; adi.style.webkitClipPath = adi.style.clipPath;
      var pin = easeOut(seg(p, HIT - 0.07, HIT)), pop = seg(p, HIT, HIT + 0.06);
      var ps = p < HIT ? 0.6 + 0.5 * pin : 1.1 - 0.1 * easeOut(pop);
      play.style.opacity = pin; play.style.transform = 'scale(' + ps + ')';
      var tvp = easeOut(seg(p, HIT, TV_END));
      tv.style.opacity = tvp; tv.style.transform = 'translateX(' + ((1 - tvp) * 80) + 'px)';
      var bp = easeOut(seg(p, BARS_START, BARS_END));
      bars.style.opacity = bp; bars.style.clipPath = 'inset(0 ' + (100 - (74 + 20 * bp)) + '% 0 74%)'; bars.style.webkitClipPath = bars.style.clipPath;
      if (p >= 1) { endIntro(); return; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function start() {
    if (!acc) { go('login'); return; }
    go(profiles.length > 1 ? 'profiles' : 'home');
    setTimeout(footWatch, 15000);
    setTimeout(checkHealth, 20000); setInterval(checkHealth, 12 * 3600000);
    updatePreview();
    if (runTile(tileAction())) return;
    var last = load(pk('lastLive'), null);
    if (load('startLast', false) && last && last.ch) {
      // Dernière chaîne : la liste de sa famille sert au zapping.
      liveIndex().then(function (idx) { var l = famList(idx, last.fam || '__fav') || [last.ch]; var ch = idx.byId[last.ch.id] || last.ch; playLive(ch, l.length ? l : [ch], last.fam); })
        .catch(function () { playLive(last.ch, [last.ch], last.fam); });
    }
  }
  runIntro(start);
})();
