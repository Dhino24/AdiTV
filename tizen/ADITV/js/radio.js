/* Radios pour ADI TV Samsung : annuaire libre Radio Browser (radio-browser.info, sans clé ni compte).
 * Listes par pays, les plus écoutées dans le monde, recherche par nom. Seuls le pays, le nom cherché et la radio
 * choisie (compteur d'écoutes de l'annuaire) sont envoyés à l'annuaire ; le son vient directement de la radio. */
'use strict';
var RADIO = (function () {
  var FALLBACK = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info', 'de2.api.radio-browser.info', 'nl1.api.radio-browser.info'];
  var servers = null, si = 0;
  function xhr(url, timeout) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = timeout || 12000;
      x.onload = function () {
        if (x.status !== 200) { rej(new Error('HTTP ' + x.status)); return; }
        try { res(JSON.parse(x.responseText)); } catch (e) { rej(e); }
      };
      x.onerror = x.ontimeout = function () { rej(new Error('injoignable')); };
      x.send();
    });
  }
  // Serveurs miroirs de l'annuaire : liste officielle (mélangée pour répartir la charge), sinon liste connue.
  function pickServers() {
    if (servers) return Promise.resolve(servers);
    return xhr('https://all.api.radio-browser.info/json/servers', 6000).then(function (l) {
      var seen = {}, names = (Array.isArray(l) ? l : []).map(function (x) { return String(x && x.name || '').toLowerCase(); })
        .filter(function (n) { if (seen[n] || !/^[a-z0-9-]+\.api\.radio-browser\.info$/.test(n)) return false; seen[n] = 1; return true; });
      for (var i = names.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = names[i]; names[i] = names[j]; names[j] = t; }
      servers = names.length ? names : FALLBACK.slice();
      return servers;
    }, function () { servers = FALLBACK.slice(); return servers; });
  }
  function get(path) {
    return pickServers().then(function (list) {
      var tries = 0;
      function attempt() {
        return xhr('https://' + list[si % list.length] + '/json/' + path).catch(function () {
          si++;
          if (++tries >= Math.min(3, list.length)) throw new Error('Annuaire des radios injoignable. Réessayez dans un instant.');
          return attempt();
        });
      }
      return attempt();
    });
  }

  function key(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function station(s) {
    if (!s) return null;
    var url = String(s.url_resolved || s.url || '').trim(), logo = String(s.favicon || '').trim();
    if (!/^https?:\/\//i.test(url) || !s.stationuuid) return null;
    var name = String(s.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) return null;
    return { id: String(s.stationuuid), name: name, url: url, logo: /^https?:\/\//i.test(logo) ? logo : '',
      tags: String(s.tags || '').split(',').map(function (t) { return t.trim(); }).filter(function (t) { return t && t.length < 24; }).slice(0, 4),
      cc: String(s.countrycode || '').toUpperCase().slice(0, 2), country: String(s.country || ''),
      codec: String(s.codec || '').toUpperCase().slice(0, 8), br: parseInt(s.bitrate, 10) || 0, hls: String(s.hls) === '1' || s.hls === true,
      clicks: parseInt(s.clickcount, 10) || 0 };
  }
  // Doublons (même nom) : la version la plus écoutée est gardée.
  function tidy(list, max) {
    var best = {}, order = [];
    (Array.isArray(list) ? list : []).map(station).filter(Boolean).forEach(function (st) {
      var k = key(st.name);
      if (!best[k]) { best[k] = st; order.push(k); } else if (st.clicks > best[k].clicks) best[k] = st;
    });
    return order.map(function (k) { return best[k]; }).sort(function (a, b) { return b.clicks - a.clicks; }).slice(0, max || 150);
  }
  var mem = {};
  function memo(k, fn) {
    var m = mem[k];
    if (m && Date.now() - m.at < 30 * 60000) return m.p;
    var p = fn();
    mem[k] = { at: Date.now(), p: p };
    p.catch(function () { delete mem[k]; });
    return p;
  }
  var Q = 'order=clickcount&reverse=true&hidebroken=true';
  function country(cc, limit) {
    cc = String(cc).toUpperCase();
    return memo('c:' + cc, function () { return get('stations/bycountrycodeexact/' + encodeURIComponent(cc) + '?' + Q + '&limit=' + (limit || 200)).then(function (l) { return tidy(l, 150); }); });
  }
  function countries(list) {
    return memo('cs:' + list.join(','), function () {
      return Promise.all(list.map(function (cc) { return get('stations/bycountrycodeexact/' + cc + '?' + Q + '&limit=25').catch(function () { return []; }); }))
        .then(function (r) { return tidy([].concat.apply([], r), 150); });
    });
  }
  function top() { return memo('top', function () { return get('stations/topclick/150?hidebroken=true').then(function (l) { return tidy(l, 120); }); }); }
  function search(q) {
    q = String(q || '').trim().slice(0, 60);
    if (q.length < 2) return Promise.resolve([]);
    return memo('s:' + key(q), function () { return get('stations/search?name=' + encodeURIComponent(q) + '&' + Q + '&limit=120').then(function (l) { return tidy(l, 80); }); });
  }
  // Compteur d'écoutes de l'annuaire (demandé par Radio Browser à chaque écoute).
  function click(id) { if (id) get('url/' + encodeURIComponent(id)).catch(function () { }); }
  return { country: country, countries: countries, top: top, search: search, click: click, station: station, tidy: tidy };
})();
