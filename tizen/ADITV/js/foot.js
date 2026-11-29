/* FootAdi pour ADI TV Samsung : API-Football (votre clé, 100 requêtes/jour gratuites) et football-data.org (classements).
 * Mêmes compétitions, équipes suivies et règles d'économie que sur Fire TV. Cache sur la TV. */
'use strict';
var FOOT = (function () {
  var COMPETITIONS = [[2, 'Ligue des champions'], [61, 'Ligue 1'], [39, 'Premier League'], [140, 'LaLiga'], [135, 'Serie A'], [78, 'Bundesliga'],
    [3, 'Ligue Europa'], [848, 'Ligue Europa Conférence'], [62, 'Ligue 2'], [6, "Coupe d'Afrique des nations"], [29, 'Qualif. Coupe du monde (Afrique)'],
    [32, 'Qualif. Coupe du monde (Europe)'], [5, 'Ligue des nations'], [10, 'Matchs amicaux']];
  var COMP = {}; COMPETITIONS.forEach(function (c, i) { COMP[c[0]] = { name: c[1], rank: i }; });
  var FD = { 61: 'FL1', 39: 'PL', 140: 'PD', 135: 'SA', 78: 'BL1', 2: 'CL' };
  var DEFAULT_TEAMS = ['barcelona', 'real madrid', 'paris saint germain', 'manchester city', 'aston villa', 'senegal'];
  var LIVE = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT'], DONE = ['FT', 'AET', 'PEN'];
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim(); }
  function ls(k, d) { try { var v = localStorage.getItem('aditv.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem('aditv.' + k, JSON.stringify(v)); } catch (e) { /* plein */ } }
  function key() { return ls('footKey', null); }
  function fdKey() { return ls('fdKey', null); }
  function teams() { var t = ls('footTeams', null); return (t && t.length ? t : DEFAULT_TEAMS).map(norm); }
  var remaining = ls('footRemaining', null), limit = null;
  function saving() { return remaining != null && remaining < 10; }

  function req(url, headers) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      Object.keys(headers).forEach(function (h) { x.setRequestHeader(h, headers[h]); });
      x.timeout = 25000;
      x.onload = function () {
        var r = x.getResponseHeader('x-ratelimit-requests-remaining');
        if (r != null && r !== '') { remaining = parseInt(r, 10); lsSet('footRemaining', remaining); }
        var l = x.getResponseHeader('x-ratelimit-requests-limit'); if (l) limit = parseInt(l, 10);
        if (x.status === 429) return rej(new Error('Trop de requêtes : réessayez dans une minute.'));
        if (x.status !== 200) return rej(new Error('Service football indisponible (HTTP ' + x.status + ')'));
        try { res(JSON.parse(x.responseText)); } catch (e) { rej(new Error('Réponse illisible')); }
      };
      x.onerror = x.ontimeout = function () { rej(new Error('Service football injoignable')); };
      x.send();
    });
  }
  function af(path) {
    if (!key()) return Promise.reject(new Error('Ajoutez votre clé API-Football dans Réglages.'));
    return req('https://v3.football.api-sports.io' + path, { 'x-apisports-key': key() }).then(function (j) {
      if (j && j.errors && !Array.isArray(j.errors) && Object.keys(j.errors).length) throw new Error(String(j.errors[Object.keys(j.errors)[0]]));
      return j;
    });
  }
  function parseFixture(o) {
    var f = o.fixture || {}, l = o.league || {}, t = o.teams || {}, g = o.goals || {};
    if (!f.id || !t.home || !t.away) return null;
    return { id: f.id, comp: { id: l.id, name: l.name || '', country: l.country || '', logo: l.logo, season: l.season }, round: l.round || '',
      kickoff: (f.timestamp || 0) * 1000, status: (f.status && f.status.short) || 'NS', elapsed: f.status ? f.status.elapsed : null,
      home: { id: t.home.id, name: t.home.name, logo: t.home.logo }, away: { id: t.away.id, name: t.away.name, logo: t.away.logo },
      hg: g.home, ag: g.away };
  }
  function isLive(f) { return LIVE.indexOf(f.status) >= 0; }
  function isDone(f) { return DONE.indexOf(f.status) >= 0; }
  function followed(f) { var ts = teams(); return [f.home.name, f.away.name].some(function (n) { var k = norm(n); return ts.some(function (t) { return k.indexOf(t) === 0 || k === t; }); }); }
  function national(f) { return [f.home.name, f.away.name].some(function (n) { var k = norm(n); return k === 'france' || k === 'senegal'; }); }
  function keep(f) { return !!COMP[f.comp.id] || /senegal/i.test(f.comp.country) || national(f) || followed(f); }
  function rankOf(f) { return COMP[f.comp.id] ? COMP[f.comp.id].rank : 50; }
  function compName(f) { return COMP[f.comp.id] ? COMP[f.comp.id].name : f.comp.name; }
  function dateStr(offset) {
    var d = new Date(Date.now() + offset * 86400000);
    // Date de Paris approchée par l'heure locale de la TV (réglée sur la France).
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  var mem = {};
  // Matchs d'une date. Une requête par date au plus : passé terminé = définitif ; direct = 5 min (ou relevé « live ») ;
  // aujourd'hui = 30 min ; à venir = 6 h. Quota presque épuisé : on garde ce qu'on a.
  function fixtures(offset, force) {
    var d = dateStr(offset), c = mem[d] || ls('fx.' + d, null), now = Date.now();
    if (c) {
      mem[d] = c;
      var anyLive = c.list.some(isLive);
      var ttl = anyLive ? (now - liveAt < 5 * 60000 ? 30 * 60000 : 5 * 60000)
        : offset < 0 && c.list.every(function (f) { return isDone(f) || ['PST', 'CANC', 'ABD'].indexOf(f.status) >= 0; }) ? 1e15 : offset <= 0 ? 30 * 60000 : 6 * 3600000;
      if ((!force && now - c.at < ttl) || saving()) return Promise.resolve(c.list);
    }
    return af('/fixtures?date=' + d + '&timezone=Europe/Paris').then(function (j) {
      var list = (j.response || []).map(parseFixture).filter(function (f) { return f && keep(f); })
        .sort(function (a, b) { return (followed(b) ? 1 : 0) - (followed(a) ? 1 : 0) || rankOf(a) - rankOf(b) || a.kickoff - b.kickoff; });
      var e = { at: now, list: list };
      mem[d] = e; lsSet('fx.' + d, e);
      return list;
    }).catch(function (e) { if (c) return c.list; throw e; });
  }
  // Scores en direct : une requête légère « live=all » fusionnée dans la liste du jour, rythme adapté au quota.
  var liveAt = 0;
  function liveScores(maxAgeMs) {
    var d = dateStr(0);
    return fixtures(0).then(function (base) {
      if (saving() || Date.now() - liveAt < maxAgeMs) return base;
      return af('/fixtures?live=all&timezone=Europe/Paris').then(function (j) {
        liveAt = Date.now();
        var live = {}; (j.response || []).forEach(function (o) { var f = parseFixture(o); if (f) live[f.id] = f; });
        var merged = base.map(function (f) { return live[f.id] || (isLive(f) && (f.elapsed || 0) >= 85 ? Object.assign({}, f, { status: 'FT' }) : f); });
        var e = { at: (mem[d] && mem[d].at) || Date.now(), list: merged }; mem[d] = e; lsSet('fx.' + d, e);
        return merged;
      }).catch(function () { return base; });
    });
  }
  function minutesLeft(l) { return l.filter(function (f) { return !isDone(f); }).reduce(function (s, f) { return s + (isLive(f) ? Math.max(10, 110 - (f.elapsed || 0)) : 115); }, 0); }
  function pollInterval(watched) {
    var m = minutesLeft(watched); if (m <= 0) return 300000;
    var budget = (remaining == null ? 60 : remaining) - 18; if (budget <= 0) return 300000;
    return Math.max(60000, Math.min(300000, m * 60000 / budget));
  }
  // Buts et compositions d'un match (/fixtures?ids=… : une requête pour 20 matchs).
  var details = ls('fxDetails', {});
  function matchDetails(f) {
    var c = details[f.id];
    var fresh = c && (isDone(f) ? c.done : Date.now() - c.at < (isLive(f) ? 5 * 60000 : 10 * 60000));
    var due = isLive(f) || isDone(f) || (f.kickoff - Date.now() < 70 * 60000);
    if (fresh || !due || saving()) return Promise.resolve(c || { goals: [], lineups: [] });
    return af('/fixtures?ids=' + f.id + '&timezone=Europe/Paris').then(function (j) {
      var o = (j.response || [])[0] || {};
      var goals = (o.events || []).filter(function (e) { return e.type === 'Goal'; }).map(function (e) { return { min: e.time ? e.time.elapsed : null, player: e.player ? e.player.name : '?', team: e.team ? e.team.id : 0, detail: e.detail || '' }; });
      var lineups = (o.lineups || []).map(function (l) {
        var pl = function (k) { return (l[k] || []).map(function (x) { var p = x.player || {}; return { n: p.number, name: p.name, pos: p.pos, grid: p.grid }; }); };
        var col = (l.team && l.team.colors && l.team.colors.player) || {};
        return { team: l.team ? l.team.name : '?', formation: l.formation, coach: l.coach ? l.coach.name : '', xi: pl('startXI'), subs: pl('substitutes'), shirt: col.primary, num: col.number };
      }).filter(function (l) { return l.xi.length; });
      var v = { at: Date.now(), done: isDone(f), goals: goals, lineups: lineups };
      details[f.id] = v;
      var ks = Object.keys(details); if (ks.length > 60) ks.sort(function (a, b) { return details[a].at - details[b].at; }).slice(0, ks.length - 60).forEach(function (k) { delete details[k]; });
      lsSet('fxDetails', details);
      return v;
    }).catch(function () { return c || { goals: [], lineups: [] }; });
  }
  // Classements : football-data.org (gratuit) pour les grandes ligues.
  function standings(league) {
    var code = FD[league];
    if (!code) return Promise.reject(new Error('Classement non disponible pour cette compétition.'));
    if (!fdKey()) return Promise.reject(new Error('Ajoutez votre clé football-data.org dans Réglages.'));
    var c = ls('st2.' + league, null);
    if (c && Date.now() - c.at < 6 * 3600000) return Promise.resolve(c.rows);
    var H = { 'X-Auth-Token': fdKey() }, base = 'https://api.football-data.org/v4/competitions/' + code;
    return req(base + '/standings', H).then(function (j) {
      var rows = [];
      (j.standings || []).filter(function (t) { return (t.type || 'TOTAL') === 'TOTAL'; }).forEach(function (t) {
        (t.table || []).forEach(function (o) { rows.push({ rank: o.position, id: o.team ? o.team.id : 0, team: (o.team && (o.team.shortName || o.team.name)) || '?', logo: o.team ? o.team.crest : '', pts: o.points, pl: o.playedGames,
          w: o.won, d: o.draw, l: o.lost, gd: o.goalDifference, form: '', group: t.group ? String(t.group).replace('GROUP_', 'Groupe ') : '' }); });
      });
      // Forme (5 derniers matchs, du plus ancien au plus récent) calculée sur les résultats : l'offre gratuite ne la donne pas.
      return req(base + '/matches?status=FINISHED', H).then(function (m) {
        var by = {};
        (m.matches || []).slice().sort(function (a, b) { return a.utcDate < b.utcDate ? -1 : 1; }).forEach(function (x) {
          var ft = x.score && x.score.fullTime, h = x.homeTeam && x.homeTeam.id, a = x.awayTeam && x.awayTeam.id;
          if (!ft || ft.home == null || ft.away == null || !h || !a) return;
          var r = ft.home > ft.away ? 'WL' : ft.home < ft.away ? 'LW' : 'DD';
          (by[h] = by[h] || []).push({ r: r[0], vs: x.awayTeam.shortName || x.awayTeam.name || '', s: ft.home + '-' + ft.away, home: true });
          (by[a] = by[a] || []).push({ r: r[1], vs: x.homeTeam.shortName || x.homeTeam.name || '', s: ft.home + '-' + ft.away, home: false });
        });
        rows.forEach(function (o) { var f = (by[o.id] || []).slice(-5); o.form = f.map(function (e) { return e.r; }).join(''); o.last = f; });
        return rows;
      }, function () { return rows; });
    }).then(function (rows) {
      lsSet('st2.' + league, { at: Date.now(), rows: rows });
      return rows;
    }).catch(function (e) { if (c) return c.rows; throw e; });
  }
  // ---------- chaînes qui diffusent (guide du fournisseur, sinon diffuseur habituel) ----------
  var STOP = ['fc', 'cf', 'ac', 'as', 'sc', 'afc', 'club', 'de', 'la', 'le', 'des', 'city', 'united', 'sporting', 'olympique', 'stade', 'real', 'saint', 'athletic', 'sport', 'football'];
  var ALIASES = { 'paris saint germain': ['psg', 'paris'], 'manchester city': ['man city', 'manchester city'], 'manchester united': ['man united', 'manchester united', 'man utd'],
    'barcelona': ['barcelone', 'barca', 'barcelona'], 'bayern munchen': ['bayern'], 'bayern munich': ['bayern'], 'inter': ['inter'], 'real madrid': ['real madrid'],
    'atletico madrid': ['atletico'], 'olympique marseille': ['marseille', 'om'], 'olympique lyonnais': ['lyon', 'ol'], 'senegal': ['senegal'], 'aston villa': ['aston villa', 'villa'] };
  function tokens(team) {
    var n = norm(team);
    var a = Object.keys(ALIASES).filter(function (k) { return n.indexOf(k) === 0; })[0];
    if (a) return ALIASES[a];
    var w = n.split(' ').filter(function (x) { return x.length >= 4 && STOP.indexOf(x) < 0; });
    return w.length ? w : [n];
  }
  function mentions(t, toks) { return toks.some(function (k) { return t.indexOf(' ' + k + ' ') >= 0 || (k.length >= 5 && t.indexOf(k) >= 0); }); }
  var USUAL = { 2: /canal/, 3: /canal/, 848: /canal/, 39: /canal/, 140: /bein/, 135: /bein/, 78: /bein/, 62: /bein/, 6: /bein/, 61: /ligue ?1|bein|dazn/ };
  return { COMPETITIONS: COMPETITIONS, FD: FD, DEFAULT_TEAMS: DEFAULT_TEAMS, norm: norm, hasKey: function () { return !!key(); }, hasFdKey: function () { return !!fdKey(); },
    teams: teams, fixtures: fixtures, liveScores: liveScores, pollInterval: pollInterval, matchDetails: matchDetails, standings: standings, isLive: isLive, isDone: isDone,
    followed: followed, compName: compName, tokens: tokens, mentions: mentions, USUAL: USUAL, dateStr: dateStr,
    quota: function () { return { remaining: remaining, limit: limit }; }, saving: saving,
    test: function (k) { return req('https://v3.football.api-sports.io/status', { 'x-apisports-key': k }).then(function (j) { var r = j.response || {}; if (!r.account && j.errors && Object.keys(j.errors).length) throw new Error('Clé refusée'); var q = r.requests || {}; return 'Clé valide' + (q.limit_day ? ' · ' + q.current + ' / ' + q.limit_day + ' requêtes aujourd\'hui' : ''); }); },
    testFd: function (k) { return req('https://api.football-data.org/v4/competitions/FL1/standings', { 'X-Auth-Token': k }).then(function () { return 'Clé valide'; }); } };
})();
