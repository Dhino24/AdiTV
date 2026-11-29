/* ADI TV pour Samsung (Tizen 5.0+). JavaScript ES2017 sans syntaxe récente (pas de ?. ni ?? ni catch sans paramètre)
 * pour le moteur Chromium 63 des TV 2019. Aucune donnée du fournisseur n'est insérée comme HTML (textContent seulement). */
'use strict';
(function () {
  var VERSION = '1.1.0';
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
  function spinner(on) { $('#spinner').classList.toggle('hidden', !on); }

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
  var progress = load('progress', {}), wlist = load('watchlist', {}), favs = load('favorites', {});
  function setProgress(o) {
    if (o.dur > 0 && o.pos / o.dur > 0.95) delete progress[o.key];
    else if (o.pos > 30000) { o.at = Date.now(); progress[o.key] = o; }
    save('progress', progress);
  }
  function resumeList() { return Object.keys(progress).map(function (k) { return progress[k]; }).sort(function (a, b) { return b.at - a.at; }).slice(0, 20); }
  function toggle(map, name, key, val) { if (map[key]) delete map[key]; else { val.at = Date.now(); map[key] = val; } save(name, map); return !!map[key]; }
  function sorted(map) { return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.at - a.at; }); }

  // ---------------- navigation à la télécommande ----------------
  var cur = null;
  function visible(e) { return e.offsetParent !== null && !e.closest('.hidden'); }
  function focusables() { return Array.prototype.filter.call(document.querySelectorAll('#shell .f'), visible); }
  function setFocus(e, noScroll) {
    if (cur) cur.classList.remove('focus');
    cur = e;
    if (!e) return;
    e.classList.add('focus');
    var row = e.closest('.row, .vlist');
    if (row) row._last = e;
    if (!noScroll) reveal(e);
    if (e._focus) e._focus(e);
  }
  // Fait défiler les rangées (horizontal) et l'écran ou la liste (vertical) pour montrer l'élément.
  function reveal(e) {
    var row = e.closest('.row');
    if (row) {
      var l = e.offsetLeft - row.offsetLeft, r = l + e.offsetWidth;
      if (l - 40 < row.scrollLeft) row.scrollLeft = Math.max(0, l - 40);
      else if (r + 60 > row.scrollLeft + row.clientWidth) row.scrollLeft = r + 60 - row.clientWidth;
    }
    var v = e.closest('.vs');
    if (v) {
      var top = 0, n = e;
      while (n && n !== v) { top += n.offsetTop; n = n.offsetParent; if (n && !v.contains(n)) break; }
      var rect = e.getBoundingClientRect(), vr = v.getBoundingClientRect();
      var rel = rect.top - vr.top + v.scrollTop;
      var margin = v.classList.contains('scroll') ? 150 : 60;
      if (rel - margin < v.scrollTop) v.scrollTop = Math.max(0, rel - margin);
      else if (rel + rect.height + margin > v.scrollTop + v.clientHeight) v.scrollTop = rel + rect.height + margin - v.clientHeight;
    }
  }
  function move(dir) {
    if (!cur || !visible(cur)) { var f = focusables(); setFocus(f[0]); return; }
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = 1e9;
    focusables().forEach(function (c) {
      if (c === cur) return;
      var b = c.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var p, s;
      if (dir === 'right') { if (b.left < a.right - 8) return; p = b.left - a.right; s = (b.bottom > a.top && b.top < a.bottom) ? 0 : Math.abs(by - ay); }
      else if (dir === 'left') { if (b.right > a.left + 8) return; p = a.left - b.right; s = (b.bottom > a.top && b.top < a.bottom) ? 0 : Math.abs(by - ay); }
      else if (dir === 'down') { if (b.top < a.bottom - 8) return; p = b.top - a.bottom; s = Math.abs(bx - ax); }
      else { if (b.bottom > a.top + 8) return; p = a.top - b.bottom; s = Math.abs(bx - ax); }
      var score = (dir === 'left' || dir === 'right') ? p + s * 4 : p * 2 + s;
      if (score < bestScore) { bestScore = score; best = c; }
    });
    if (best && (dir === 'up' || dir === 'down')) {
      var row = best.closest('.row');
      if (row && row._last && visible(row._last) && !row.contains(cur)) best = row._last;
    }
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
  function pathOf(e) { return e.getAttribute('data-k') || null; }
  var exitAt = 0;
  function exitAsk() {
    if (Date.now() - exitAt < 2500) { try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* navigateur */ } return; }
    exitAt = Date.now(); toast('Appuyez encore sur Retour pour quitter ADI TV', 2500);
  }
  var renderId = 0;
  function render(restoring) {
    var s = stack[stack.length - 1], my = ++renderId;
    var topNav = { home: 1, movies: 1, series: 1, live: 1, search: 1, list: 1, settings: 1 };
    $('#top').classList.toggle('hidden', s.name === 'login');
    Array.prototype.forEach.call(document.querySelectorAll('.nv'), function (n) { n.classList.toggle('sel', n.getAttribute('data-go') === s.name); });
    cur = null;
    setBackdrop(null);
    show(el('div', { cls: 'loading', text: 'Chargement…' }));
    var fn = SCREENS[s.name];
    Promise.resolve(fn(s.arg)).then(function (nodes) {
      if (my !== renderId) return;
      show(nodes);
      var want = restoring && s.focusPath ? app.querySelector('[data-k="' + s.focusPath + '"]') : null;
      setFocus(want || app.querySelector('.f.first') || (topNav[s.name] ? app.querySelector('.f') : null) || focusables()[0]);
    }).catch(function (e) {
      if (my !== renderId) return;
      show(el('div', { cls: 'scroll' }, el('h1', { text: 'Oups' }), el('p', { cls: 'err', text: e.message || String(e) }),
        el('div', { cls: 'btn primary f first', text: 'Réessayer', ok: function () { render(); } })));
      setFocus(app.querySelector('.f'));
    });
  }
  // Menu du haut : icônes (mêmes dessins que sur Fire TV), nom affiché sous l'icône sélectionnée.
  [['search', 'Rechercher', 'search'], ['home', 'Accueil', 'home'], ['movies', 'Films', 'movies'], ['series', 'Séries', 'tv'], ['live', 'En direct', 'live'],
    ['list', 'Ma liste', 'bookmark'], ['settings', 'Réglages', 'settings']].forEach(function (t) {
    var n = el('div', { cls: 'nv f', 'data-go': t[0] }, el('span', { cls: 'ic' }), el('span', { cls: 'lb', text: t[1] }));
    n.firstChild.innerHTML = ICONS[t[2]] || '';
    n._ok = function () { stack = []; go(t[0]); };
    $('#nav').appendChild(n);
  });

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
      if (!url) { a.classList.remove('on'); b.classList.remove('on'); return; }
      var im = new Image();
      im.onload = function () { if (bdUrl !== url) return; show.style.backgroundImage = 'url("' + url + '")'; show.classList.add('on'); hide.classList.remove('on'); };
      im.src = url;
    }, 180);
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
  // Panneau d'informations de l'accueil / des catalogues (titre ou logo, année, genre, note, résumé).
  function infoPanel() {
    var box = el('div', { cls: 'home-info' }), cur0 = null;
    box.show = function (it, extra) {
      cur0 = it;
      var draw = function (d) {
        if (cur0 !== it) return;
        box.innerHTML = '';
        if (d && d.l) add(box, el('img', { cls: 'logo', src: TMDB.img(d.l, 'w500') }));
        else add(box, el('h1', { text: d && d.title ? d.title : TMDB.clean(it.name).title }));
        var meta = [d && d.y || it.year, d && d.g, d && d.d ? Math.floor(d.d / 60) + ' h ' + (d.d % 60 < 10 ? '0' : '') + (d.d % 60) : '', d && d.r ? '★ ' + d.r.toFixed(1) : ''].filter(Boolean).join('  ·  ');
        add(box, el('div', { cls: 'meta' }, extra ? el('b', { text: extra + (meta ? '   ' : '') }) : null, meta));
        if (d && d.o) add(box, el('div', { cls: 'plot', text: d.o }));
        setBackdrop(d && d.b ? TMDB.img(d.b, 'w1280') : null);
      };
      var c = (it.kind === 'movie' || it.kind === 'series') ? TMDB.cached(it) : null;
      draw(c);
      if (!c && TMDB.hasKey() && (it.kind === 'movie' || it.kind === 'series')) TMDB.match(it).then(draw);
    };
    return box;
  }

  // Bande-annonce : appli YouTube de la TV, sinon lecteur YouTube intégré (Retour pour fermer).
  function openTrailer(key) {
    var inApp = function () {
      var yt = $('#yt'); yt.innerHTML = '';
      yt.appendChild(el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(key) + '?autoplay=1&rel=0', allow: 'autoplay; fullscreen' }));
      yt.classList.remove('hidden');
    };
    if (ON_TV) {
      try {
        var data = new tizen.ApplicationControlData('PAYLOAD', [JSON.stringify({ values: 'v=' + key })]);
        var ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', null, null, null, [data]);
        tizen.application.launchAppControl(ctl, '111299001912', function () { }, function () { inApp(); });
        return;
      } catch (e) { /* appli YouTube absente */ }
    }
    inApp();
  }
  function closeTrailer() { var yt = $('#yt'); if (yt.classList.contains('hidden')) return false; yt.innerHTML = ''; yt.classList.add('hidden'); return true; }

  function card(it, o) {
    o = o || {};
    var land = !!o.land;
    var meta = o.sub != null ? o.sub : [it.year, it.rating ? '★ ' + Number(it.rating).toFixed(1) : ''].filter(Boolean).join(' · ');
    var c = el('div', { cls: 'card f' + (land ? ' land' : ''), 'data-k': (o.keyPrefix || '') + it.kind + it.id, ok: o.ok || function () { go(it.kind === 'movie' ? 'movie' : 'serie', it.id); },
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
    return el('div', { cls: 'form' }, el('img', { src: 'img/logo.png', style: 'height:52px' }),
      el('h1', { text: 'Connectez votre abonnement' }),
      el('p', { cls: 'sub', text: 'ADI TV ne fournit aucun contenu. Saisissez les accès de votre fournisseur : ils restent sur ce téléviseur.' }),
      el('div', { cls: 'field', text: 'Adresse du serveur' }), sv, el('div', { cls: 'field', text: 'Identifiant' }), us,
      el('div', { cls: 'field', text: 'Mot de passe' }), pw, el('div', { style: 'margin-top:34px' }, go1), msg);
  };

  SCREENS.home = function () {
    return Promise.all([recent('movie').catch(function () { return []; }), recent('series').catch(function () { return []; })]).then(function (r) {
      var movies = r[0], series = r[1], res = resumeList(), fv = sorted(favs), wl = sorted(wlist);
      var info = infoPanel();
      var rows = el('div', { cls: 'home-rows vs' });
      var slot = {};
      function place(name, nodes) { var s0 = slot[name]; if (!s0) return; s0.innerHTML = ''; add(s0, nodes); }
      ['resume', 'top-movie', 'news', 'favs', 'because', 'top-series', 'recent-movie', 'recent-series', 'list', 'hint'].forEach(function (n) { slot[n] = el('div'); rows.appendChild(slot[n]); });
      var feat = movies.filter(function (m) { return m.image; })[0] || series[0];
      place('resume', rowOf('Reprendre la lecture', res, function (p) {
        return card({ kind: 'r', id: p.key, name: p.title, image: p.image }, { land: true, progress: p.dur ? p.pos / p.dur : 0,
          sub: (p.subtitle ? p.subtitle + ' · ' : '') + 'reste ' + fmt(p.dur - p.pos), ok: function () { playVod(p, p.pos); },
          info: { show: function () { var it = { kind: p.kind === 'movie' ? 'movie' : 'series', id: p.kind === 'movie' ? p.id : p.seriesId, name: p.title }; info.show(it, 'Reprendre'); } } });
      }));
      place('favs', rowOf('Vos chaînes favorites', fv, function (c) {
        return card({ kind: 'f', id: c.id, name: c.name, image: c.image }, { land: true, sub: 'En direct', ok: function () { playLive(c, fv); },
          info: { show: function () { info.innerHTML = ''; add(info, [el('h1', { text: c.name }), el('div', { cls: 'meta' }, el('span', { cls: 'tag', text: 'EN DIRECT' }))]); setBackdrop(null); } } });
      }));
      place('recent-movie', rowOf('Films ajoutés récemment', movies, function (m) { return card(m, { info: info, extra: 'Film' }); }));
      place('recent-series', rowOf('Séries à suivre', series, function (m) { return card(m, { info: info, extra: 'Série' }); }));
      place('list', rowOf('Ma liste', wl, function (w) { return card(w, { info: info }); }));
      if (!TMDB.hasKey()) place('hint', el('div', { cls: 'hintcard f', text: 'Ajoutez votre clé TMDB (Réglages) pour les affiches, les logos, le Top 10 et les suggestions.', ok: function () { stack = []; go('settings'); } }));
      if (feat) info.show(feat, 'À l\'affiche');
      // Calculs plus longs (catalogue complet, TMDB) : rangées ajoutées dès qu'elles sont prêtes.
      catalogIndex().then(function (idx) {
        var week = Date.now() / 1000 - 7 * 86400;
        var news = idx.all[0].concat(idx.all[1]).filter(function (i) { return i.added >= week; }).sort(function (x, y) { return y.added - x.added; });
        var seen = {}, uniq = news.filter(function (i) { var k = i.kind + i._key; if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 30);
        var nf = news.filter(function (i) { return i.kind === 'movie'; }).length, ns = news.length - nf;
        place('news', rowOf('Nouveautés de la semaine' + (news.length ? '  ·  ' + [nf ? nf + ' film' + (nf > 1 ? 's' : '') : '', ns ? ns + ' série' + (ns > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') : ''), uniq,
          function (m) { return card(m, { info: info, extra: 'Nouveau' }); }));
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
      return el('div', { cls: 'scroll vs' }, title, el('p', { cls: 'muted', text: 'Choisissez une catégorie puis OK.' }), chips, grid);
    });
  }
  SCREENS.movies = function () { return browse('movie'); };
  SCREENS.series = function () { return browse('series'); };

  // Fiche : fond, logo-titre, résumé et note TMDB, bande-annonce, distribution avec photos.
  function enrichDetail(it, parts) {
    if (!TMDB.hasKey()) return;
    var tries = 0;
    function whenShown(fn) { if (parts.title.isConnected) fn(); else if (tries++ < 60) setTimeout(function () { whenShown(fn); }, 50); }
    TMDB.match(it).then(function (d) { whenShown(function () { apply(d); }); });
    function apply(d) {
      if (!d || !parts.title.isConnected) return;
      setBackdrop(d.b ? TMDB.img(d.b, 'w1280') : null);
      if (d.p) parts.poster.style.backgroundImage = 'url("' + TMDB.img(d.p, 'w500') + '")';
      if (d.l) { var lg = el('img', { cls: 'dlogo', src: TMDB.img(d.l, 'w500') }); parts.title.parentNode.replaceChild(lg, parts.title); parts.title = lg; }
      if (d.o && (!parts.plot.textContent || parts.plot.textContent.length < 40)) parts.plot.textContent = d.o;
      if (d.r) add(parts.facts, el('span', { text: '★ ' + d.r.toFixed(1) + ' TMDB' }));
      if (d.tr) add(parts.actions, el('div', { cls: 'btn f', text: '🎞  Bande-annonce', ok: function () { openTrailer(d.tr); } }));
      TMDB.credits(d.type, d.id).then(function (cast) {
        if (!cast.length || !parts.title.isConnected) return;
        add(parts.after, [el('h2', { text: 'Distribution' }), el('div', { cls: 'row cast' }, cast.map(function (c, i) {
          var ini = c.name.split(' ').map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
          return el('div', { cls: 'pc f', 'data-k': 'cast' + i }, el('div', { cls: 'ph', bg: c.photo ? TMDB.img(c.photo, 'w185') : '' }, c.photo ? '' : ini),
            el('div', { cls: 'pn', text: c.name }), el('div', { cls: 'pr', text: c.role }));
        }))]);
      }).catch(function () { });
    }
  }

  SCREENS.movie = function (id) {
    return api({ action: 'get_vod_info', vod_id: id }, 1440).then(function (r) {
      var i = r.info || {}, md = r.movie_data || {};
      var name = str(i.name || md.name), ext = str(md.container_extension) || 'mp4', image = str(i.movie_image || i.cover_big);
      var bd = Array.isArray(i.backdrop_path) ? str(i.backdrop_path[0]) : str(i.backdrop_path);
      var key = 'movie:' + id, p = progress[key];
      var base = { key: key, kind: 'movie', id: id, ext: ext, title: name, image: image };
      var inL = !!wlist['movie' + id];
      var lb = el('div', { cls: 'btn f', text: inL ? '✓ Dans Ma liste' : '+ Ma liste' });
      lb._ok = function () { var on = toggle(wlist, 'watchlist', 'movie' + id, { kind: 'movie', id: id, name: name, image: image }); lb.textContent = on ? '✓ Dans Ma liste' : '+ Ma liste'; };
      var parts = { poster: el('div', { cls: 'poster', bg: image }), title: el('h1', { text: name }), plot: el('div', { cls: 'plot', text: str(i.plot || i.description) }),
        facts: el('div', { cls: 'facts' }, [str(i.releasedate || i.release_date).slice(0, 4), str(i.genre), str(i.duration), i.rating ? '★ ' + num(i.rating).toFixed(1) : '']
          .filter(Boolean).map(function (t) { return el('span', { text: t }); })),
        actions: el('div', { cls: 'actions' },
          p ? el('div', { cls: 'btn primary f first', text: '▶  Reprendre à ' + fmt(p.pos), ok: function () { playVod(base, p.pos); } })
            : el('div', { cls: 'btn primary f first', text: '▶  Lecture', ok: function () { playVod(base, 0); } }),
          p ? el('div', { cls: 'btn f', text: '↺  Depuis le début', ok: function () { playVod(base, 0); } }) : null, lb),
        after: el('div') };
      if (bd && !TMDB.hasKey()) setBackdrop(bd);
      enrichDetail({ kind: 'movie', id: id, name: name }, parts);
      return el('div', { cls: 'scroll vs' },
        el('div', { cls: 'detail', style: 'margin-top:30px' }, parts.poster,
          el('div', {}, el('div', { cls: 'kicker', text: 'Film' }), parts.title, parts.facts, parts.plot, parts.actions,
            i.cast ? el('p', { cls: 'muted', text: 'Avec : ' + str(i.cast) }) : null,
            i.director ? el('p', { cls: 'muted', text: 'Réalisation : ' + str(i.director) }) : null)),
        parts.after);
    });
  };

  SCREENS.serie = function (id) {
    return api({ action: 'get_series_info', series_id: id }, 60).then(function (r) {
      var i = r.info || {}, name = str(i.name), image = str(i.cover);
      var eps = [];
      Object.keys(r.episodes || {}).forEach(function (s) {
        (r.episodes[s] || []).forEach(function (e) {
          var inf = e.info || {};
          eps.push({ key: 'episode:' + str(e.id), kind: 'series', id: str(e.id), ext: str(e.container_extension) || 'mp4', season: parseInt(s, 10) || 0, num: num(e.episode_num),
            ep: str(e.title), image: str(inf.movie_image) || image, plot: str(inf.plot), duration: str(inf.duration), seriesId: id, title: name });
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
      var inL = !!wlist['series' + id];
      var lb = el('div', { cls: 'btn f', text: inL ? '✓ Dans Ma liste' : '+ Ma liste' });
      lb._ok = function () { var on = toggle(wlist, 'watchlist', 'series' + id, { kind: 'series', id: id, name: name, image: image }); lb.textContent = on ? '✓ Dans Ma liste' : '+ Ma liste'; };
      var parts = { poster: el('div', { cls: 'poster', bg: image }), title: el('h1', { text: name }), plot: el('div', { cls: 'plot', text: str(i.plot) }),
        facts: el('div', { cls: 'facts' }, [str(i.releaseDate).slice(0, 4), str(i.genre), seasons.length + ' saison' + (seasons.length > 1 ? 's' : '')].filter(Boolean).map(function (t) { return el('span', { text: t }); })),
        actions: el('div', { cls: 'actions' }, resume ? el('div', { cls: 'btn primary f first', text: (progress[resume.key] ? '▶  Reprendre ' : '▶  Lecture ') + 'S' + resume.season + ' É' + resume.num,
          ok: function () { var p = progress[resume.key]; playVod(Object.assign({ queue: eps }, resume), p ? p.pos : 0); } }) : null, lb),
        after: el('div') };
      enrichDetail({ kind: 'series', id: id, name: name }, parts);
      return el('div', { cls: 'scroll vs' },
        el('div', { cls: 'detail', style: 'margin-top:30px' }, parts.poster,
          el('div', {}, el('div', { cls: 'kicker', text: 'Série' }), parts.title, parts.facts, parts.plot, parts.actions)),
        tabs, list, parts.after);
    });
  };

  SCREENS.live = function () {
    return categories('live').then(function (cats) {
      var catBox = el('div', { cls: 'cats vs vlist' }), chBox = el('div', { cls: 'chs vs vlist' }), pv = el('div', { cls: 'preview' });
      var channels = [], loadT, epgT, shown = null;
      function preview(ch) {
        pv.innerHTML = '';
        var now = el('div', { cls: 'now', text: '' }), time = el('div', { cls: 'time' }), next = el('div', { cls: 'next' });
        var star = el('div', { cls: 'btn f', text: favs[ch.id] ? '★ Retirer des favoris' : '☆ Ajouter aux favoris' });
        star._ok = function () { var on = toggle(favs, 'favorites', ch.id, { kind: 'live', id: ch.id, name: ch.name, image: ch.image }); star.textContent = on ? '★ Retirer des favoris' : '☆ Ajouter aux favoris'; drawList(); };
        add(pv, [el('div', { cls: 'plogo', bg: ch.image }), el('div', { cls: 'kicker', text: ch.name }), el('div', { style: 'height:14px' }), time, now, next,
          el('div', { style: 'margin-top:34px' }, el('div', { cls: 'btn primary f', text: '▶  Regarder', ok: function () { playLive(ch, channels); } }), star)]);
        clearTimeout(epgT);
        epgT = setTimeout(function () {
          api({ action: 'get_short_epg', stream_id: ch.id, limit: 3 }, 5).then(function (r) {
            var l = (r.epg_listings || []).map(function (e) { return { t: b64(str(e.title)), s: num(e.start_timestamp), e: num(e.stop_timestamp) }; });
            var t = Date.now() / 1000, n = l.filter(function (x) { return x.s <= t && x.e > t; })[0] || l[0];
            if (!n) { now.textContent = 'Programme non communiqué'; return; }
            time.appendChild(el('span', { cls: 'tag', text: 'EN DIRECT' })); time.appendChild(document.createTextNode('  ' + hhmm(n.s) + ' – ' + hhmm(n.e)));
            now.textContent = n.t;
            var nx = l[l.indexOf(n) + 1]; if (nx) next.textContent = 'Ensuite · ' + hhmm(nx.s) + '  ' + nx.t;
          }).catch(function () { now.textContent = 'Programme non communiqué'; });
        }, 350);
      }
      function drawList() {
        var keep = cur && chBox.contains(cur) ? cur.getAttribute('data-k') : null;
        chBox.innerHTML = '';
        channels.slice(0, 800).forEach(function (ch) {
          add(chBox, el('div', { cls: 'ch f', 'data-k': 'ch' + ch.id, ok: function () { playLive(ch, channels); }, onfocus: function () { preview(ch); } },
            el('div', { cls: 'logo', bg: ch.image }), el('div', { cls: 'cn', text: ch.name }), favs[ch.id] ? el('div', { cls: 'star', text: '★' }) : null));
        });
        if (!channels.length) add(chBox, el('p', { cls: 'empty', text: 'Aucune chaîne ici.' }));
        if (keep) { var k = chBox.querySelector('[data-k="' + keep + '"]'); if (k) setFocus(k, true); }
      }
      function pick(cat, row) {
        Array.prototype.forEach.call(catBox.children, function (c) { c.classList.toggle('on', c === row); });
        if (shown === cat) return;
        shown = cat;
        var p = cat === '__fav' ? Promise.resolve(sorted(favs)) : items('live', cat);
        chBox.innerHTML = ''; add(chBox, el('div', { cls: 'loading', text: 'Chargement…' }));
        p.then(function (l) { if (shown !== cat) return; channels = l; drawList(); if (l[0]) preview(l[0]); })
          .catch(function (e) { chBox.innerHTML = ''; add(chBox, el('p', { cls: 'err', text: e.message })); });
      }
      var all = [{ id: '__fav', name: '★ Favoris' }].concat(cats);
      all.forEach(function (c, k) {
        var row = el('div', { cls: 'cat f' + (k === 0 ? (Object.keys(favs).length ? ' first' : '') : (k === 1 && !Object.keys(favs).length ? ' first' : '')), text: c.name, 'data-k': 'cat' + c.id });
        // La liste se charge quand on s'arrête sur une catégorie (comme sur Fire TV).
        row._focus = function () { clearTimeout(loadT); loadT = setTimeout(function () { pick(c.id, row); }, 450); };
        row._ok = function () { pick(c.id, row); var f = chBox.querySelector('.f'); if (f) setFocus(f); };
        add(catBox, row);
      });
      return el('div', { cls: 'scroll', style: 'padding-top:0' }, el('h1', { text: 'En direct' }), el('div', { cls: 'live' }, catBox, chBox, pv));
    });
  };

  SCREENS.search = function () {
    var input = el('input', { cls: 'inp f first', type: 'search', placeholder: 'Un film, une série, une chaîne… (OK pour écrire)', 'data-k': 'q' });
    var out = el('div');
    input._ok = function () { input.focus(); };
    input._done = function () {
      var q = norm(input.value);
      out.innerHTML = '';
      if (q.length < 2) return;
      add(out, el('div', { cls: 'loading', text: 'Recherche…' }));
      Promise.all(['movie', 'series', 'live'].map(function (k) { return items(k, '').catch(function () { return []; }); })).then(function (r) {
        out.innerHTML = '';
        var labels = ['Films', 'Séries', 'Chaînes'], found = 0;
        r.forEach(function (list, k) {
          var hits = list.filter(function (i) { return norm(i.name).indexOf(q) >= 0; }).slice(0, 40);
          found += hits.length;
          var kids = rowOf(labels[k], hits, function (i) { return k === 2 ? card(i, { land: true, sub: 'En direct', ok: function () { playLive(i, hits); } }) : card(i); });
          if (kids) add(out, kids);
        });
        if (!found) add(out, el('p', { cls: 'empty', text: 'Aucun résultat.' }));
      });
    };
    return el('div', { cls: 'scroll vs' }, el('h1', { text: 'Rechercher' }), input, out);
  };

  SCREENS.list = function () {
    var wl = sorted(wlist), fv = sorted(favs);
    var nodes = [el('h1', { text: 'Ma liste' })];
    nodes.push(rowOf('Films et séries', wl, function (w) { return card(w); }) || el('p', { cls: 'empty', text: 'Ajoutez des films et des séries avec « + Ma liste » sur leur fiche.' }));
    nodes.push(rowOf('Chaînes favorites', fv, function (c) { return card({ kind: 'f', id: c.id, name: c.name, image: c.image }, { land: true, sub: 'En direct', ok: function () { playLive(c, fv); } }); })
      || el('p', { cls: 'empty', text: 'Dans Direct : « Ajouter aux favoris » à droite de la chaîne.' }));
    return el('div', { cls: 'scroll vs' }, nodes);
  };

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
    return el('div', { cls: 'panel' }, el('h2', { text: 'Affiches et informations (TMDB)', style: 'margin-top:0' }), inp, el('div', { style: 'margin-top:18px' }, btn), msg);
  }

  SCREENS.settings = function () {
    return api({}, 10).catch(function (e) { return { error: e.message }; }).then(function (r) {
      var u = r.user_info || {}, exp = num(u.exp_date), now = Date.now() / 1000, health, color;
      if (r.error) { health = r.error; color = 'err'; }
      else if (exp) { var d = Math.floor((exp - now) / 86400); health = d < 0 ? 'Abonnement expiré' : d <= 7 ? 'Expire dans ' + d + ' jour' + (d > 1 ? 's' : '') : 'Actif · ' + d + ' jours restants'; color = d < 0 ? 'err' : d <= 7 ? 'warn' : 'ok'; }
      else { health = str(u.status) || 'non communiqué'; color = 'sub'; }
      var fmtLive = load('liveFormat', 'ts');
      var fmtBtn = el('div', { cls: 'btn f first', text: 'Format du direct : ' + (fmtLive === 'ts' ? 'MPEG-TS' : 'HLS (m3u8)') });
      fmtBtn._ok = function () { fmtLive = fmtLive === 'ts' ? 'm3u8' : 'ts'; save('liveFormat', fmtLive); fmtBtn.textContent = 'Format du direct : ' + (fmtLive === 'ts' ? 'MPEG-TS' : 'HLS (m3u8)'); };
      function tr(k, v, c) { return el('tr', {}, el('td', { text: k }), el('td', { cls: c || '', text: v })); }
      return el('div', { cls: 'scroll vs' }, el('h1', { text: 'Réglages' }),
        el('div', { cls: 'panel' }, el('h2', { text: 'Abonnement', style: 'margin-top:0' }),
          el('table', { cls: 'facts2' }, tr('Santé', health, color), tr('Statut', str(u.status) || '—'),
            tr('Fin', exp ? new Date(exp * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'non communiquée'),
            tr('Connexions', u.max_connections ? u.max_connections + ' simultanée(s) · ' + (u.active_cons || 0) + ' en cours' : 'non communiqué'),
            tr('Serveur', acc.server.replace(/^(https?:\/\/[^/]+).*$/, '$1')))),
        tmdbPanel(),
        el('div', { cls: 'panel' }, el('h2', { text: 'Lecture', style: 'margin-top:0' }), fmtBtn,
          el('p', { cls: 'muted', text: 'MPEG-TS convient à la plupart des fournisseurs. Si une chaîne ne démarre pas, essayez HLS. Lecteur : ' + (HAS_AV ? 'lecteur natif Samsung (AVPlay)' : 'lecteur du navigateur (test)') + '.' })),
        el('div', { cls: 'panel' }, el('h2', { text: 'Catalogue et compte', style: 'margin-top:0' }),
          el('div', { cls: 'btn f', text: '↻  Recharger le catalogue', ok: function () { mem = {}; save('recent.movie', null); save('recent.series', null); toast('Catalogue rechargé'); } }),
          el('div', { cls: 'btn f', text: 'Changer d\'abonnement', ok: function () { stack = []; go('login'); } }),
          el('p', { cls: 'muted', text: 'ADI TV pour Samsung ' + VERSION + ' · Vos accès, reprises et listes restent sur ce téléviseur.' })));
    });
  };

  // ---------------- lecteur ----------------
  var vid = $('#vid'), avEl = $('#av');
  var P = null, osdT = null, saveT = null, retryN = 0;
  var engine = {
    open: function (url, startMs, live, onErr) {
      this.close();
      document.body.classList.add('playing');
      document.documentElement.classList.add('playing');
      spinner(true);
      if (HAS_AV) {
        avEl.classList.add('on');
        var av = webapis.avplay;
        try {
          av.open(url);
          av.setDisplayRect(0, 0, 1920, 1080);
          av.setListener({
            onbufferingstart: function () { spinner(true); },
            onbufferingcomplete: function () { spinner(false); },
            oncurrentplaytime: function (ms) { if (P) P.pos = ms; },
            onstreamcompleted: function () { onEnded(); },
            onerror: function (e) { spinner(false); onErr(String(e)); },
            onevent: function () { }, onsubtitlechange: function () { }, ondrmevent: function () { }
          });
          if (live) { try { av.setTimeoutForBuffering(15); } catch (e) { /* ancien firmware */ } }
          av.prepareAsync(function () {
            try { if (P) P.dur = av.getDuration() || 0; } catch (e) { /* direct */ }
            if (startMs > 5000 && !live) av.seekTo(startMs, function () { av.play(); }, function () { av.play(); });
            else av.play();
            spinner(false);
          }, function (e) { spinner(false); onErr(String(e)); });
        } catch (e) { spinner(false); onErr(String(e && e.message || e)); }
      } else {
        vid.classList.add('on');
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
      $('#osd-hint').textContent = (engine.paused() ? '⏸  En pause · ' : '') + '◀ ▶ 10 s  ·  ⏪ ⏩ 30 s  ·  OK pause';
    } else $('#osd-hint').textContent = (P.idx >= 0 ? (P.idx + 1) + ' / ' + P.list.length + '  ·  ' : '') + '▲ ▼ changer de chaîne  ·  ⏪ chaîne précédente';
  }

  var lastLive = null;
  function playLive(ch, list) {
    saveNow();
    if (P && P.live && P.ch && P.ch.id !== ch.id) lastLive = P.ch;
    list = list && list.length ? list : [ch];
    P = { live: true, ch: ch, list: list, idx: list.map(function (x) { return x.id; }).indexOf(ch.id), title: ch.name, sub: 'En direct', fmt: load('liveFormat', 'ts') };
    retryN = 0;
    startLive();
    api({ action: 'get_short_epg', stream_id: ch.id, limit: 2 }, 5).then(function (r) {
      var t = Date.now() / 1000;
      var n = (r.epg_listings || []).filter(function (e) { return num(e.start_timestamp) <= t && num(e.stop_timestamp) > t; })[0];
      if (n && P && P.ch === ch) { P.sub = 'En direct · ' + hhmm(num(n.start_timestamp)) + '–' + hhmm(num(n.stop_timestamp)) + '  ' + b64(str(n.title)); updOsd(); }
    }).catch(function () { /* sans guide */ });
  }
  function startLive() {
    var ch = P.ch, f = P.fmt;
    osd(true, 5000);
    engine.open(streamUrl('live', ch.id, f), 0, true, function (err) {
      if (!P || P.ch !== ch || P.fmt !== f) return;
      // Serveur saturé / format : quelques essais, puis l'autre format (TS ↔ HLS).
      if (retryN < 2) { retryN++; toast('La chaîne ne répond pas : nouvel essai (' + retryN + '/2)…'); setTimeout(function () { if (P && P.ch === ch) startLive(); }, 2000 * retryN); return; }
      if (retryN === 2) { retryN++; P.fmt = f === 'ts' ? 'm3u8' : 'ts'; toast('Essai au format ' + (P.fmt === 'ts' ? 'MPEG-TS' : 'HLS') + '…'); startLive(); return; }
      toast('Lecture impossible (' + err + '). Trop de connexions simultanées ? Arrêtez la lecture sur un autre appareil.', 7000);
    });
  }
  function zap(d) {
    if (!P || !P.live || P.list.length < 2) return;
    var i = (P.idx + d + P.list.length) % P.list.length;
    playLive(P.list[i], P.list);
  }
  function playVod(o, startMs) {
    saveNow();
    P = { live: false, o: o, key: o.key || ((o.kind === 'movie' ? 'movie:' : 'episode:') + o.id), title: o.title, sub: o.subtitle || '', pos: startMs || 0, dur: 0 };
    retryN = 0;
    osd(true, 5000);
    var mine = P;
    engine.open(streamUrl(o.kind === 'movie' ? 'movie' : 'series', o.id, o.ext || 'mp4'), startMs || 0, false, function (err) {
      if (P !== mine) return;
      toast('Lecture impossible (' + err + '). Le fournisseur refuse peut-être le flux (connexions simultanées ?).', 7000);
    });
    clearInterval(saveT);
    saveT = setInterval(saveNow, 10000);
  }
  function saveNow() {
    if (!P || P.live || !P.o) return;
    var o = P.o;
    setProgress({ key: P.key, kind: o.kind, id: o.id, ext: o.ext, title: o.title, subtitle: o.subtitle || '', image: o.image || '', seriesId: o.seriesId || '', pos: P.pos || 0, dur: P.dur || 0, queue: null });
  }
  function onEnded() {
    if (!P || P.live) return;
    saveNow();
    var q = P.o.queue;
    if (q) {
      var i = q.map(function (e) { return e.id; }).indexOf(P.o.id), n = q[i + 1];
      if (n) { toast('Épisode suivant : ' + n.subtitle, 4000); var cur0 = P; setTimeout(function () { if (P === cur0) playVod(Object.assign({ queue: q }, n), 0); }, 4000); return; }
    }
    closePlayer();
  }
  function closePlayer() {
    saveNow(); clearInterval(saveT);
    engine.close(); P = null;
    osd(false); $('#toast').classList.add('hidden');
    document.body.classList.remove('playing');
    document.documentElement.classList.remove('playing');
    render(true);
  }

  function playerKey(k) {
    if (k === K.BACK || k === K.ESC || k === K.BKSP || k === K.STOP) { closePlayer(); return; }
    if (P.live) {
      if (k === K.UP || k === K.CHUP) zap(-1);
      else if (k === K.DOWN || k === K.CHDOWN) zap(1);
      else if (k === K.RW && lastLive) playLive(lastLive, P.list);
      else osd(true, 5000);
      return;
    }
    if (k === K.LEFT) engine.seek(-10000);
    else if (k === K.RIGHT) engine.seek(10000);
    else if (k === K.RW) engine.seek(-30000);
    else if (k === K.FF) engine.seek(30000);
    else if (k === K.ENTER || k === K.PLAYPAUSE || k === K.PLAY || k === K.PAUSE) engine.toggle();
    osd(true, engine.paused() ? 60000 : 4000);
  }

  // ---------------- clavier / télécommande ----------------
  document.addEventListener('keydown', function (ev) {
    var k = ev.keyCode;
    if (!$('#yt').classList.contains('hidden')) { if (k === K.BACK || k === K.ESC || k === K.BKSP) { ev.preventDefault(); closeTrailer(); } return; }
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
    if (k === K.LEFT) move('left');
    else if (k === K.RIGHT) move('right');
    else if (k === K.UP) move('up');
    else if (k === K.DOWN) move('down');
    else if (k === K.ENTER) { if (cur && cur._ok) cur._ok(); }
    else if (k === K.BACK || k === K.ESC) back();
    else return;
    ev.preventDefault();
  });
  // Application mise en arrière-plan : lecture arrêtée (connexion libérée), reprise au retour.
  document.addEventListener('visibilitychange', function () {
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
  window.ADITV = { go: go, state: function () { return { screen: stack.length ? stack[stack.length - 1].name : null, playing: !!P, focus: cur ? cur.textContent : null }; } };
  go(acc ? 'home' : 'login');
})();
