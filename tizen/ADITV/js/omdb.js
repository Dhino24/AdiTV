/* OMDb pour ADI TV Samsung : notes IMDb, Rotten Tomatoes et Metacritic des films et séries.
 * Clé gratuite personnelle (omdbapi.com, environ 1 000 requêtes par jour) : chaque titre n'est demandé qu'une fois
 * puis gardé 14 jours sur la TV. Seuls l'identifiant IMDb ou le titre et l'année sont envoyés. */
'use strict';
var OMDB = (function () {
  var BASE = 'https://www.omdbapi.com/';
  function key() { try { return JSON.parse(localStorage.getItem('aditv.omdbKey') || 'null'); } catch (e) { return null; } }
  function sk(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }

  // File d'attente : 2 requêtes à la fois au plus.
  var queue = [], running = 0;
  function pump() {
    while (running < 2 && queue.length) {
      var job = queue.shift(); running++;
      (function (job) {
        var q = Object.keys(job.params).map(function (p) { return p + '=' + encodeURIComponent(job.params[p]); });
        var x = new XMLHttpRequest();
        x.open('GET', BASE + '?' + q.join('&'), true);
        x.timeout = 15000;
        x.onload = function () {
          running--; pump();
          var j = null; try { j = JSON.parse(x.responseText); } catch (e) { }
          if (x.status === 401 || (j && /invalid api key/i.test(j.Error || ''))) job.rej(new Error('Clé refusée par OMDb'));
          else if (j && /limit reached/i.test(j.Error || '')) job.rej(new Error('Limite du jour atteinte chez OMDb'));
          else if (x.status === 200 && j) job.res(j);
          else job.rej(new Error('OMDb HTTP ' + x.status));
        };
        x.onerror = x.ontimeout = function () { running--; pump(); job.rej(new Error('OMDb injoignable')); };
        x.send();
      })(job);
    }
  }
  function get(params, k) {
    k = k || key();
    if (!k) return Promise.reject(new Error('Pas de clé OMDb'));
    params.apikey = k;
    return new Promise(function (res, rej) { queue.push({ params: params, res: res, rej: rej }); pump(); });
  }

  // ---------- cache (au plus 2 000 titres, 14 jours ; « introuvable » gardé 3 jours) ----------
  var cache = {};
  try { cache = JSON.parse(localStorage.getItem('aditv.omdbCache') || '{}'); } catch (e) { cache = {}; }
  var saveT = null;
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      var ks = Object.keys(cache);
      if (ks.length > 2000) ks.sort(function (a, b) { return cache[a].at - cache[b].at; }).slice(0, ks.length - 2000).forEach(function (k) { delete cache[k]; });
      try { localStorage.setItem('aditv.omdbCache', JSON.stringify(cache)); } catch (e) { cache = {}; }
    }, 1500);
  }
  function fresh(c) { return c && Date.now() - c.at < (c.v ? 14 : 3) * 864e5; }
  function val(s) { s = String(s == null ? '' : s).trim(); return s && s !== 'N/A' ? s : ''; }
  function parse(j) {
    if (!j || j.Response === 'False') return null;
    var rt = ((j.Ratings || []).filter(function (r) { return r.Source === 'Rotten Tomatoes'; })[0] || {}).Value;
    var v = { id: val(j.imdbID), imdb: val(j.imdbRating), votes: val(j.imdbVotes), rt: val(rt), mc: val(j.Metascore) };
    return v.imdb || v.rt || v.mc ? v : null;
  }
  function ckey(o) { return o.imdb ? o.imdb : (o.kind === 'movie' ? 'm' : 's') + ':' + sk(o.title) + ':' + (o.year || ''); }
  var pending = {};
  /** o = { imdb: 'tt…' (de préférence), title, year, kind: 'movie' | 'series' } → notes ou null. */
  function ratings(o) {
    if (!key() || (!o.imdb && !o.title)) return Promise.resolve(null);
    var ck = ckey(o), c = cache[ck];
    if (fresh(c)) return Promise.resolve(c.v);
    if (pending[ck]) return pending[ck];
    var params = o.imdb ? { i: o.imdb } : { t: o.title, type: o.kind === 'movie' ? 'movie' : 'series' };
    if (!o.imdb && o.year) params.y = o.year;
    var p = get(params).then(function (j) {
      var v = parse(j);
      cache[ck] = { v: v, at: Date.now() }; persist();
      return v;
    }).catch(function () { return null; }).then(function (v) { delete pending[ck]; return v; });
    pending[ck] = p;
    return p;
  }
  function cached(o) { var c = cache[ckey(o)]; return c && c.v ? c.v : null; }
  function test(k) {
    return get({ i: 'tt0111161' }, k).then(function (j) {
      if (j.Response === 'False') throw new Error(/invalid api key/i.test(j.Error || '') ? 'Clé refusée par OMDb' : (j.Error || 'Réponse inattendue d\'OMDb'));
      return true;
    });
  }
  // Affichage français : « 7,8 », « 1,2 M votes ».
  function fr(n) { return String(n).replace('.', ','); }
  function votesFr(s) {
    var n = parseInt(String(s || '').replace(/[^0-9]/g, ''), 10);
    if (!(n > 0)) return '';
    return n >= 1e6 ? fr((n / 1e6).toFixed(1)) + ' M votes' : n >= 1e3 ? Math.round(n / 1e3) + ' k votes' : n + ' votes';
  }
  return { hasKey: function () { return !!key(); }, ratings: ratings, cached: cached, test: test, fr: fr, votesFr: votesFr,
    clearCache: function () { cache = {}; persist(); } };
})();
