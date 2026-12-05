/* TMDB pour ADI TV Samsung : nettoyage des titres fournisseur (mêmes règles que Fire TV), correspondance titre/année,
 * visuels (affiche, fond, logo-titre), bande-annonce, distribution, tendances, recommandations. Cache sur la TV. */
'use strict';
var TMDB = (function () {
  var IMG = 'https://image.tmdb.org/t/p/';
  var PREFIX = /^\s*(?:[|\[(]?\s*[A-Z]{2,4}(?:-[A-Z]{2,4})?\s*[|\])▎:]\s*|[A-Z]{2,3}\s+-\s+)+/;
  var TECH = /(^|[^0-9A-Za-zÀ-ÿ])(vostfr|vost|vf|vff|vfq|multi|truefrench|french|4k|uhd|fhd|hd|sd|hevc|h\.?26[45]|x26[45]|hdr10\+?|hdr|dolby\s*vision|dv|1080p|720p|2160p|480p|web-?dl|webrip|bluray|remux)(?=$|[^0-9A-Za-zÀ-ÿ])/gi;
  var BYEAR = /[(\[]\s*((?:19|20)\d{2})\s*[)\]]/, TYEAR = /[\s\-–]+((?:19|20)\d{2})\s*$/;

  function searchKey(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function clean(raw) {
    var t = String(raw || '').trim(), m = t.match(BYEAR) || t.match(TYEAR), year = m ? parseInt(m[1], 10) : null;
    t = t.replace(PREFIX, '').replace(BYEAR, ' ').replace(TECH, '$1 ').replace(/[(\[]\s*[)\]]/g, ' ');
    if (year) t = t.replace(TYEAR, '');
    t = t.replace(/\s{2,}/g, ' ').replace(/^[\s|\-–:·•_]+|[\s|\-–:·•_]+$/g, '');
    if (!t) t = String(raw || '').trim();
    return { title: t, year: year, key: searchKey(t) };
  }
  function similarity(a, b) {
    var ka = searchKey(a), kb = searchKey(b);
    if (!ka || !kb) return 0;
    if (ka === kb) return 1;
    var ta = ka.split(' '), tb = kb.split(' '), sa = {}, inter = 0, nb = 0, seen = {};
    ta.forEach(function (w) { sa[w] = 1; });
    tb.forEach(function (w) { if (seen[w]) return; seen[w] = 1; nb++; if (sa[w]) inter++; });
    var dice = 2 * inter / (Object.keys(sa).length + nb);
    var prefix = (ta.length >= 2 && tb.length >= 2 && (kb.indexOf(ka + ' ') === 0 || ka.indexOf(kb + ' ') === 0)) ? 0.8 : 0;
    return Math.max(dice, prefix);
  }
  function score(title, year, c) {
    var s = Math.max(similarity(title, c.title || c.name), similarity(title, c.original_title || c.original_name)) * 0.75;
    var cy = parseInt(String(c.release_date || c.first_air_date || '').slice(0, 4), 10);
    if (!year || !cy) s += 0.08; else if (year === cy) s += 0.25; else if (Math.abs(year - cy) === 1) s += 0.15; else s -= 0.25;
    return Math.max(0, Math.min(1, s));
  }

  // ---------- accès ----------
  function key() { try { return JSON.parse(localStorage.getItem('aditv.tmdbKey') || 'null'); } catch (e) { return null; } }
  var queue = [], running = 0;
  function pump() {
    while (running < 3 && queue.length) {
      var job = queue.shift(); running++;
      (function (job) {
        var x = new XMLHttpRequest(), k = key(), bearer = k && k.length > 40;
        var q = Object.keys(job.params || {}).map(function (p) { return p + '=' + encodeURIComponent(job.params[p]); });
        if (!bearer) q.push('api_key=' + encodeURIComponent(k || ''));
        x.open('GET', 'https://api.themoviedb.org/3/' + job.path + '?' + q.join('&'), true);
        if (bearer) x.setRequestHeader('Authorization', 'Bearer ' + k);
        x.timeout = 20000;
        x.onload = function () { running--; pump(); if (x.status === 200) { try { job.res(JSON.parse(x.responseText)); } catch (e) { job.rej(e); } } else job.rej(new Error(x.status === 401 ? 'Clé TMDB refusée' : 'TMDB HTTP ' + x.status)); };
        x.onerror = x.ontimeout = function () { running--; pump(); job.rej(new Error('TMDB injoignable')); };
        x.send();
      })(job);
    }
  }
  function get(path, params) {
    if (!key()) return Promise.reject(new Error('Pas de clé TMDB'));
    return new Promise(function (res, rej) { queue.push({ path: path, params: params, res: res, rej: rej }); pump(); });
  }

  // ---------- cache des correspondances (au plus 2 500 titres) ----------
  var cache = {};
  try { cache = JSON.parse(localStorage.getItem('aditv.tmdbCache') || '{}'); } catch (e) { cache = {}; }
  var saveT = null;
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      var ks = Object.keys(cache);
      if (ks.length > 2500) ks.sort(function (a, b) { return (cache[a].at || 0) - (cache[b].at || 0); }).slice(0, ks.length - 2500).forEach(function (k) { delete cache[k]; });
      try { localStorage.setItem('aditv.tmdbCache', JSON.stringify(cache)); } catch (e) { cache = {}; }
    }, 1500);
  }
  var pending = {};
  function pickLogo(imgs) {
    var l = (imgs && imgs.logos) || [];
    var fr = l.filter(function (x) { return x.iso_639_1 === 'fr'; })[0] || l.filter(function (x) { return x.iso_639_1 === 'en'; })[0] || l[0];
    return fr ? fr.file_path : null;
  }
  function pickTrailer(v) {
    var l = ((v && v.results) || []).filter(function (x) { return x.site === 'YouTube' && (x.type === 'Trailer' || x.type === 'Teaser'); });
    var fr = l.filter(function (x) { return x.iso_639_1 === 'fr'; })[0] || l[0];
    return fr ? fr.key : null;
  }
  function details(type, id) {
    return get(type + '/' + id, { language: 'fr-FR', append_to_response: 'images,videos,external_ids', include_image_language: 'fr,en,null', include_video_language: 'fr,en' }).then(function (d) {
      return { id: d.id, type: type, title: d.title || d.name, b: d.backdrop_path, p: d.poster_path, l: pickLogo(d.images), o: (d.overview || '').length > 900 ? d.overview.slice(0, 897) + '…' : (d.overview || ''),
        r: d.vote_average || 0, y: String(d.release_date || d.first_air_date || '').slice(0, 4), g: (d.genres || []).slice(0, 2).map(function (g) { return g.name; }).join(', '),
        d: d.runtime || (d.episode_run_time && d.episode_run_time[0]) || 0, tr: pickTrailer(d.videos), at: Date.now(),
        im: d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || '', ot: d.original_title || d.original_name || '' };
    });
  }
  // Correspondance d'un élément du catalogue (kind = movie | series).
  function match(item) {
    var ck = item.kind + ':' + item.id;
    if (cache[ck] !== undefined && (cache[ck] === null ? Date.now() - (cache['~' + ck] || 0) < 7 * 864e5 : true)) return Promise.resolve(cache[ck]);
    if (pending[ck]) return pending[ck];
    var type = item.kind === 'movie' ? 'movie' : 'tv', c = clean(item.name), y = c.year || parseInt(item.year, 10) || null;
    var p = get('search/' + type, { query: c.title, language: 'fr-FR', include_adult: 'false' }).then(function (r) {
      var best = null, bs = 0;
      (r.results || []).slice(0, 10).forEach(function (cand) { var s = score(c.title, y, cand); if (s > bs) { bs = s; best = cand; } });
      if (!best || bs < 0.7) { cache[ck] = null; cache['~' + ck] = Date.now(); persist(); return null; }
      return details(type, best.id).then(function (d) { cache[ck] = d; persist(); return d; });
    }).catch(function () { return null; }).then(function (v) { delete pending[ck]; return v; });
    pending[ck] = p;
    return p;
  }
  // Identifiant IMDb (pour les notes OMDb) : déjà connu, sinon demandé une fois et gardé dans le cache.
  function imdb(d) {
    if (!d) return Promise.resolve('');
    if (typeof d.im === 'string') return Promise.resolve(d.im);
    return get(d.type + '/' + d.id + '/external_ids', {}).then(function (r) { d.im = (r && r.imdb_id) || ''; persist(); return d.im; }).catch(function () { return ''; });
  }
  function cached(item) { var v = cache[item.kind + ':' + item.id]; return v || null; }
  // Titre français d'un identifiant TMDB (pour retrouver dans le catalogue un titre venu de Trakt). Gardé 30 jours, 1 500 au plus.
  var frc = {};
  try { frc = JSON.parse(localStorage.getItem('aditv.tmdbFr') || '{}'); } catch (e) { frc = {}; }
  var frT = null;
  function frTitle(type, id) {
    var k = type + id, c = frc[k];
    if (c && Date.now() - c.at < 30 * 864e5) return Promise.resolve(c);
    return get(type + '/' + id, { language: 'fr-FR' }).then(function (d) {
      var v = { title: d.title || d.name || '', original_title: d.original_title || d.original_name || '', release_date: d.release_date || d.first_air_date || '', at: Date.now() };
      frc[k] = v;
      clearTimeout(frT);
      frT = setTimeout(function () {
        var ks = Object.keys(frc);
        if (ks.length > 1500) ks.sort(function (x, y) { return frc[x].at - frc[y].at; }).slice(0, ks.length - 1500).forEach(function (x) { delete frc[x]; });
        try { localStorage.setItem('aditv.tmdbFr', JSON.stringify(frc)); } catch (e) { frc = {}; }
      }, 1500);
      return v;
    });
  }
  function credits(type, id) {
    return get(type + '/' + id + (type === 'tv' ? '/aggregate_credits' : '/credits'), { language: 'fr-FR' }).then(function (c) {
      var list = (c.cast || []).slice(0, 14).map(function (p) { return { name: p.name, role: p.character || (p.roles && p.roles[0] && p.roles[0].character) || '', photo: p.profile_path }; });
      var dir = (c.crew || []).filter(function (p) { return p.job === 'Director'; }).map(function (p) { return p.name; }).slice(0, 2).join(', ');
      list.director = dir;
      return list;
    });
  }
  var mem = {};
  function memo(k, ttlMin, fn) {
    var m = mem[k];
    if (m && Date.now() - m.at < ttlMin * 60000) return m.p;
    var p = fn();
    mem[k] = { at: Date.now(), p: p };
    p.catch(function () { delete mem[k]; });
    return p;
  }
  function trending(type) {
    return memo('tr:' + type, 360, function () {
      return Promise.all([1, 2, 3].map(function (pg) { return get('trending/' + type + '/week', { language: 'fr-FR', page: pg }).then(function (r) { return r.results || []; }).catch(function () { return []; }); }))
        .then(function (a) { return a[0].concat(a[1], a[2]); });
    });
  }
  function recommendations(type, id) {
    return memo('rec:' + type + id, 720, function () { return get(type + '/' + id + '/recommendations', { language: 'fr-FR' }).then(function (r) { return r.results || []; }); });
  }
  function img(path, size) { return path ? IMG + (size || 'w500') + path : ''; }
  function test(k) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest(), bearer = k.length > 40;
      x.open('GET', 'https://api.themoviedb.org/3/configuration' + (bearer ? '' : '?api_key=' + encodeURIComponent(k)), true);
      if (bearer) x.setRequestHeader('Authorization', 'Bearer ' + k);
      x.onload = function () { x.status === 200 ? res(true) : rej(new Error(x.status === 401 ? 'Clé refusée par TMDB' : 'TMDB HTTP ' + x.status)); };
      x.onerror = function () { rej(new Error('TMDB injoignable')); };
      x.send();
    });
  }
  return { clean: clean, searchKey: searchKey, similarity: similarity, match: match, cached: cached, imdb: imdb, frTitle: frTitle, credits: credits, trending: trending,
    recommendations: recommendations, img: img,
    backdrops: function () { return Object.keys(cache).map(function (k) { return cache[k]; }).filter(function (v) { return v && v.b; }).map(function (v) { return { b: v.b, t: v.title }; }); }, hasKey: function () { return !!key(); }, test: test, clearCache: function () { cache = {}; persist(); } };
})();
