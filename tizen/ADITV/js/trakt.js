/* Trakt pour ADI TV Samsung : connexion par code (sans clavier), liste de suivi, historique, recommandations.
 * L'application Trakt (Client ID seul : Trakt ne délivre plus de Client Secret aux applications) est créée une fois par
 * l'utilisateur sur developer.trakt.tv/apps et saisie sur la TV ou depuis le téléphone ; chaque profil ADI TV relie son
 * propre compte Trakt. Connexion (codes, jetons, révocation) sur auth.trakt.tv, données sur api.trakt.tv, rien d'autre. */
'use strict';
var TRAKT = (function () {
  var BASE = 'https://api.trakt.tv', AUTH = 'https://auth.trakt.tv'; // documentation Trakt du 27/11/2026
  // Clés par profil : pkf('trakt') → 'trakt' (profil principal) ou 'trakt~<profil>'.
  var pkf = function (n) { return n; };
  function profileKey() { return pkf('trakt'); }
  function rd(k, d) { try { var v = localStorage.getItem('aditv.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function wr(k, v) { try { if (v == null) localStorage.removeItem('aditv.' + k); else localStorage.setItem('aditv.' + k, JSON.stringify(v)); } catch (e) { } }
  function app() { var a = rd('traktApp', null); return a && a.id ? a : null; }
  function auth() { return rd(profileKey(), null); }

  function err(status, j) {
    var m = status === 401 ? 'Connexion Trakt refusée : reconnectez ce profil'
      : status === 403 ? 'Client ID Trakt refusé : vérifiez l\'application Trakt'
      : status === 420 ? 'Limite du compte Trakt gratuit atteinte'
      : status === 423 ? 'Compte Trakt verrouillé'
      : status === 429 ? 'Trakt demande de patienter (trop de requêtes)'
      : status >= 500 ? 'Trakt est indisponible pour le moment'
      : 'Trakt HTTP ' + status;
    var e = new Error(m); e.status = status; e.body = j; return e;
  }
  // Requêtes : 3 lectures à la fois ; écritures espacées d'au moins 1,1 s (limite Trakt : 1 par seconde).
  var queue = [], running = 0, lastWrite = 0, writeT = null;
  function pump() {
    while (running < 3 && queue.length) {
      var i = 0;
      while (i < queue.length && queue[i].method !== 'GET' && Date.now() - lastWrite < 1100) i++;
      if (i >= queue.length) {
        clearTimeout(writeT); writeT = setTimeout(pump, 1100 - (Date.now() - lastWrite));
        return;
      }
      var job = queue.splice(i, 1)[0]; running++;
      if (job.method !== 'GET') lastWrite = Date.now();
      send(job);
    }
  }
  function send(job) {
    var x = new XMLHttpRequest(), a = app();
    x.open(job.method, (job.host || BASE) + job.path, true);
    x.setRequestHeader('Content-Type', 'application/json');
    x.setRequestHeader('trakt-api-version', '2');
    if (a) x.setRequestHeader('trakt-api-key', a.id);
    if (job.token) x.setRequestHeader('Authorization', 'Bearer ' + job.token);
    x.timeout = 20000;
    x.onload = function () {
      running--; pump();
      var j = null; try { j = x.responseText ? JSON.parse(x.responseText) : null; } catch (e) { }
      if (x.status >= 200 && x.status < 300) job.res(job.paged ? { data: j, pages: parseInt(x.getResponseHeader('X-Pagination-Page-Count'), 10) || 0 } : j);
      else job.rej(err(x.status, j));
    };
    x.onerror = x.ontimeout = function () { running--; pump(); var e = new Error('Trakt injoignable'); e.status = 0; job.rej(e); };
    x.send(job.body ? JSON.stringify(job.body) : null);
  }
  function raw(method, path, body, token, opt) {
    opt = opt || {};
    return new Promise(function (res, rej) { queue.push({ method: method, path: path, body: body, token: token, host: opt.host, paged: opt.paged, res: res, rej: rej }); pump(); });
  }
  function authPost(path, body) { return raw('POST', path, body, null, { host: AUTH }); }

  // ---------- jetons : valables 7 jours, renouvelés la veille de la fin ou après un refus ----------
  // Un jeton de renouvellement ne sert qu'une fois : le nouveau est enregistré aussitôt, une seule demande à la fois.
  var refreshing = null;
  function refresh() {
    var a = app(), t = auth();
    if (!a || !t || !t.rt) return Promise.reject(err(401));
    if (refreshing) return refreshing;
    var key = profileKey();
    refreshing = authPost('/oauth/token', { refresh_token: t.rt, client_id: a.id, redirect_uri: 'urn:ietf:wg:oauth:2.0:oob', grant_type: 'refresh_token' })
      .then(function (r) {
        var n = { at: r.access_token, rt: r.refresh_token || t.rt, exp: ((r.created_at || Date.now() / 1000) + (r.expires_in || 604800)) * 1000, user: t.user, name: t.name };
        wr(key, n);
        return n;
      }, function (e) {
        if (e.status === 400 || e.status === 401) { // renouvellement refusé (ex. « session not found ») : profil à reconnecter
          wr(key, null);
          var x = new Error('Connexion Trakt expirée : reconnectez ce profil (Réglages → Trakt)'); x.status = 401; throw x;
        }
        throw e;
      }).then(function (n) { refreshing = null; return n; }, function (e) { refreshing = null; throw e; });
    return refreshing;
  }
  function token() {
    var t = auth();
    if (!t || !t.at) return Promise.reject(new Error('Profil non connecté à Trakt'));
    if (t.exp && t.exp - Date.now() < 86400000) return refresh().then(function (n) { return n.at; });
    return Promise.resolve(t.at);
  }
  function call(method, path, body, opt) {
    if (!app()) return Promise.reject(new Error('Application Trakt non configurée'));
    return token().then(function (tk) {
      return raw(method, path, body, tk, opt).catch(function (e) {
        if (e.status !== 401) throw e;
        return refresh().then(function (n) { return raw(method, path, body, n.at, opt); });
      });
    });
  }

  // ---------- connexion par code ----------
  // start() → { code, url, expiresIn, interval } ; poll(device) → 'pending' | 'slow' | jetons enregistrés | erreur.
  function start() {
    var a = app();
    if (!a) return Promise.reject(new Error('Application Trakt non configurée'));
    return authPost('/oauth/device/code', { client_id: a.id }).then(function (r) {
      return { device: r.device_code, code: r.user_code, url: r.verification_url || 'https://auth.trakt.tv/activate', expiresIn: r.expires_in || 600, interval: r.interval || 5 };
    }, function (e) { if (e.status === 403 || e.status === 401) throw new Error('Client ID Trakt refusé : vérifiez l\'application Trakt'); throw e; });
  }
  function poll(device) {
    var a = app(), key = profileKey();
    return authPost('/oauth/device/token', { code: device, client_id: a.id }).then(function (r) {
      var n = { at: r.access_token, rt: r.refresh_token, exp: ((r.created_at || Date.now() / 1000) + (r.expires_in || 604800)) * 1000 };
      wr(key, n);
      return raw('GET', '/users/settings', null, n.at).then(function (s) {
        var u = (s && s.user) || {};
        n.user = u.username || (u.ids && u.ids.slug) || ''; n.name = u.name || '';
        wr(key, n);
        return n;
      }, function () { return n; });
    }, function (e) {
      if (e.status === 400) return 'pending';
      if (e.status === 429) return 'slow';
      var m = e.status === 404 ? 'Code inconnu de Trakt' : e.status === 409 ? 'Ce code a déjà été utilisé'
        : e.status === 410 ? 'Code expiré : recommencez' : e.status === 418 ? 'Connexion refusée sur Trakt'
        : e.status === 401 || e.status === 403 ? 'Trakt refuse la connexion : vérifiez le Client ID. Un compte Trakt autre que le vôtre doit être invité dans l\'application (developer.trakt.tv/apps).' : e.message;
      var x = new Error(m); x.status = e.status; throw x;
    });
  }
  function disconnect() {
    var a = app(), t = auth(), key = profileKey();
    wr(key, null); wr(pkf('traktSync'), null); wr(pkf('traktQueue'), null);
    if (a && t && t.at) authPost('/oauth/revoke', { token: t.at, client_id: a.id }).catch(function () { });
  }

  // ---------- données ----------
  var mem = {};
  function memo(k, ttlMin, fn) {
    var full = profileKey() + ':' + k, m = mem[full];
    if (m && Date.now() - m.at < ttlMin * 60000) return m.p;
    var p = fn();
    mem[full] = { at: Date.now(), p: p };
    p.catch(function () { delete mem[full]; });
    return p;
  }
  // Liste de suivi complète : Trakt la renvoie par pages (sans page demandée, seulement les 10 premiers titres).
  function watchlist(type) {
    var all = [], first = 0;
    function page(p) {
      return call('GET', '/sync/watchlist/' + type + '/rank/asc?page=' + p + '&limit=250', null, { paged: true }).then(function (r) {
        var l = Array.isArray(r.data) ? r.data : [];
        all = all.concat(l);
        if (p === 1) first = l.length;
        // Nombre de pages donné par Trakt ; sinon on continue tant que les pages sont pleines.
        var more = r.pages ? p < r.pages : l.length > 0 && l.length >= first;
        return more && p < 20 ? page(p + 1) : all;
      });
    }
    return page(1);
  }
  function recommendations(type) {
    return memo('rec:' + type, 360, function () {
      return call('GET', '/recommendations/' + type + '?limit=40&ignore_collected=true&ignore_watchlisted=true').then(function (r) {
        return (Array.isArray(r) ? r : []).map(function (x) { return x.movie || x.show || x; }).filter(function (x) { return x && x.ids; });
      });
    });
  }
  function search(type, title, year) {
    return memo('s:' + type + ':' + title + ':' + (year || ''), 1440, function () {
      return raw('GET', '/search/' + type + '?query=' + encodeURIComponent(title) + (year ? '&years=' + year : '') + '&limit=5').then(function (r) {
        var x = (Array.isArray(r) ? r : [])[0];
        x = x && (x.movie || x.show);
        return x && x.ids ? x.ids : null;
      });
    });
  }
  function clearMemo() { mem = {}; }

  return {
    setProfileKey: function (f) { pkf = f; mem = {}; },
    hasApp: function () { return !!app(); }, app: app,
    connected: function () { var t = auth(); return !!(app() && t && t.at); },
    user: function () { var t = auth(); return t ? (t.name || t.user || '') : ''; },
    start: start, poll: poll, disconnect: disconnect,
    watchlist: watchlist,
    addWatchlist: function (body) { clearMemo(); return call('POST', '/sync/watchlist', body); },
    removeWatchlist: function (body) { clearMemo(); return call('POST', '/sync/watchlist/remove', body); },
    history: function (body) { clearMemo(); return call('POST', '/sync/history', body); },
    recommendations: recommendations, search: search, clearMemo: clearMemo,
    syncInfo: function () { return rd(pkf('traktSync'), null); },
    setSyncInfo: function (v) { wr(pkf('traktSync'), v); },
    // Historique en attente (TV hors ligne) : renvoyé à la prochaine synchronisation, 50 au plus.
    pending: function () { return rd(pkf('traktQueue'), []); },
    setPending: function (l) { wr(pkf('traktQueue'), l && l.length ? l.slice(-50) : null); }
  };
})();
