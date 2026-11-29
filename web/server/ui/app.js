'use strict';
// ADI TV Web : interface (aucune donnée du fournisseur n'est insérée comme HTML : tout passe par textContent).
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const show = (...kids) => app.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
const state = { st: null, prefs: JSON.parse(localStorage.getItem('aditv') || '{}') };
const savePrefs = () => localStorage.setItem('aditv', JSON.stringify(state.prefs));

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'bg') { const u = safeUrl(v); if (u) e.style.backgroundImage = `url("${u}")`; }
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function safeUrl(u) { if (!u || typeof u !== 'string') return ''; if (!/^https?:\/\//i.test(u)) return ''; return u.replace(/["\\\n\r]/g, ''); }

async function api(path, opts = {}) {
  const o = { credentials: 'same-origin', ...opts };
  if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers = { 'Content-Type': 'application/json' }; }
  const r = await fetch(path, o);
  if (r.status === 401 && !path.includes('/login')) { state.st.authed = false; route(); throw new Error('Connexion requise.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('Erreur ' + r.status));
  return j;
}
const fmtTime = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const hhmm = t => new Date(t * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const errBox = e => el('p', { class: 'err', text: e.message || String(e) });

// ---------------- routage ----------------
const routes = { '': home, films: () => browse('movie'), series: () => browse('series'), direct: live, recherche: search, liste: myList, reglages: settings, film: movieDetail, serie: seriesDetail };
async function route() {
  if (!state.st) state.st = await api('/api/state').catch(() => ({}));
  const st = state.st;
  $('#top').hidden = !(st.configured && st.authed);
  if (!st.configured) return setup();
  if (!st.authed) return login();
  const [r, arg] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (r || 'home')));
  show(el('div', { class: 'loading', text: 'Chargement…' }));
  window.scrollTo(0, 0);
  try { await (routes[r] || home)(decodeURIComponent(arg || '')); } catch (e) { show(errBox(e)); }
}
window.addEventListener('hashchange', route);

// ---------------- première configuration / connexion ----------------
function setup() {
  if (!state.st.local) {
    show(el('div', { class: 'form panel' }, el('img', { src: 'logo.png', alt: 'ADI TV', style: 'height:34px' }), el('h1', { text: 'Configuration à faire sur le PC' }),
      el('p', { class: 'sub', text: 'Pour votre sécurité, la première configuration se fait sur le PC qui fait tourner ADI TV Web, à l\'adresse http://localhost:8790.' })));
    return;
  }
  const msg = el('p');
  const f = el('form', { class: 'form panel' },
    el('img', { src: 'logo.png', alt: 'ADI TV', style: 'height:34px' }),
    el('h1', { text: 'Bienvenue dans ADI TV Web' }),
    el('p', { class: 'sub', text: 'Saisissez les accès donnés par votre fournisseur. Ils restent sur ce PC (protégés par Windows) et ne sont jamais envoyés aux autres appareils.' }),
    el('label', { for: 'sv', text: 'Adresse du serveur' }), el('input', { id: 'sv', placeholder: 'http://exemple.fournisseur:8080', required: true, autocomplete: 'off' }),
    el('label', { for: 'us', text: 'Identifiant' }), el('input', { id: 'us', required: true, autocomplete: 'off' }),
    el('label', { for: 'pw', text: 'Mot de passe' }), el('input', { id: 'pw', type: 'password', required: true, autocomplete: 'off' }),
    el('label', { for: 'wp', text: 'Choisissez un mot de passe pour ADI TV Web (6 caractères min.)' }), el('input', { id: 'wp', type: 'password', required: true, minlength: 6, autocomplete: 'new-password' }),
    el('p', { class: 'muted', text: 'Il sera demandé une fois sur chaque téléphone, tablette ou ordinateur de la maison.' }),
    el('button', { class: 'btn', type: 'submit', text: 'Se connecter' }), msg);
  f.onsubmit = async ev => {
    ev.preventDefault(); msg.className = 'muted'; msg.textContent = 'Vérification auprès du fournisseur…';
    try {
      await api('/api/setup', { method: 'POST', body: { server: $('#sv').value, username: $('#us').value, password: $('#pw').value, webPassword: $('#wp').value } });
      state.st = null; location.hash = '#/'; route();
    } catch (e) { msg.className = 'err'; msg.textContent = e.message; }
  };
  show(f);
}
function login() {
  const msg = el('p');
  const f = el('form', { class: 'form panel' }, el('img', { src: 'logo.png', alt: 'ADI TV', style: 'height:34px' }), el('h1', { text: 'Connexion' }),
    el('label', { for: 'lp', text: 'Mot de passe ADI TV Web' }), el('input', { id: 'lp', type: 'password', required: true, autofocus: true, autocomplete: 'current-password' }),
    el('button', { class: 'btn', type: 'submit', text: 'Entrer' }), msg);
  f.onsubmit = async ev => {
    ev.preventDefault();
    try { await api('/api/login', { method: 'POST', body: { password: $('#lp').value } }); state.st = null; route(); }
    catch (e) { msg.className = 'err'; msg.textContent = e.message; }
  };
  show(f);
}

// ---------------- cartes ----------------
function card(it, opts = {}) {
  const href = it.kind === 'movie' ? '#/film/' + it.id : it.kind === 'series' ? '#/serie/' + it.id : null;
  const sub = [it.year, it.rating ? '★ ' + Number(it.rating).toFixed(1) : null].filter(Boolean).join(' · ');
  const inner = [el('div', { class: 'img', bg: it.image }, it.image ? '' : it.name), opts.progress != null ? el('div', { class: 'bar' }, el('i', { style: `width:${Math.min(100, opts.progress * 100)}%` })) : null,
    el('div', { class: 'meta' }, el('div', { class: 't', text: it.name, title: it.name }), el('div', { class: 's', text: opts.sub ?? sub }))];
  if (href) return el('a', { class: 'card' + (opts.land ? ' land' : ''), href }, inner);
  return el('button', { class: 'card' + (opts.land ? ' land' : ''), onclick: opts.onclick }, inner);
}
function rowSection(title, items, mk = card, wide = false) {
  if (!items || !items.length) return null;
  return el('section', {}, el('h2', { text: title }), el('div', { class: 'row' + (wide ? ' wide' : '') }, items.map(mk)));
}

// ---------------- accueil ----------------
async function home() {
  const [resume, movies, series, favs, wl] = await Promise.all([
    api('/api/resume').catch(() => []), api('/api/items?type=movie&sort=recent&limit=40').catch(() => []),
    api('/api/items?type=series&sort=recent&limit=40').catch(() => []), api('/api/list/favorites').catch(() => []), api('/api/list/watchlist').catch(() => [])]);
  const hero = movies.find(m => m.image) || series.find(s => s.image);
  const parts = [];
  if (hero) parts.push(el('section', { class: 'hero' }, el('div', { class: 'bgimg', bg: hero.image }), el('div', { class: 'kicker', text: 'Ajouté récemment' }), el('h1', { text: hero.name }),
    el('div', { class: 'actions' }, el('a', { class: 'btn', href: (hero.kind === 'movie' ? '#/film/' : '#/serie/') + hero.id, text: '▶  Voir la fiche' }))));
  parts.push(rowSection('Reprendre la lecture', resume, r => card({ name: r.title, image: r.image }, {
    land: true, progress: r.dur ? r.pos / r.dur : 0, sub: (r.subtitle ? r.subtitle + ' · ' : '') + 'reste ' + fmtTime(r.dur - r.pos),
    onclick: () => r.key.startsWith('movie:') ? playVod({ kind: 'movie', id: r.key.slice(6), ext: r.ext, title: r.title, image: r.image, start: r.pos })
      : playVod({ kind: 'series', id: r.key.slice(8), ext: r.ext, title: r.title, subtitle: r.subtitle, image: r.image, seriesId: r.seriesId, start: r.pos }),
  }), true));
  parts.push(rowSection('Vos chaînes favorites', favs, f => card({ name: f.title, image: f.image }, { land: true, sub: 'En direct', onclick: () => playLive({ id: f.key.slice(5), name: f.title, image: f.image }, favs.map(x => ({ id: x.key.slice(5), name: x.title, image: x.image }))) }), true));
  parts.push(rowSection('Films ajoutés récemment', movies));
  parts.push(rowSection('Séries à suivre', series));
  parts.push(rowSection('Ma liste', wl.filter(w => !w.key.startsWith('live:')), w => card({ kind: w.key.startsWith('movie:') ? 'movie' : 'series', id: w.key.split(':')[1], name: w.title, image: w.image })));
  if (!movies.length && !series.length && !resume.length) parts.push(el('p', { class: 'muted', text: 'Votre fournisseur ne date pas ses ajouts : ouvrez Films ou Séries.' }));
  show(...parts.filter(Boolean));
}

// ---------------- films / séries ----------------
async function browse(kind) {
  const cats = await api('/api/categories?type=' + kind);
  const label = kind === 'movie' ? 'Films' : 'Séries';
  const grid = el('div', { class: 'grid' });
  const chips = el('div', { class: 'chips' });
  const filter = el('input', { class: 'search', placeholder: 'Filtrer dans la liste…', style: 'max-width:380px;margin-bottom:14px' });
  let current = [];
  const draw = () => { const q = filter.value.trim().toLowerCase(); grid.replaceChildren(...current.filter(i => !q || i.name.toLowerCase().includes(q)).slice(0, 400).map(i => card(i))); };
  filter.oninput = draw;
  const load = async (cat, chip) => {
    chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
    grid.replaceChildren(el('div', { class: 'loading', text: 'Chargement…' }));
    try { current = await api(`/api/items?type=${kind}` + (cat ? '&cat=' + encodeURIComponent(cat) : '&sort=recent&limit=300')); draw(); }
    catch (e) { grid.replaceChildren(errBox(e)); }
  };
  const first = el('button', { class: 'chip on', text: 'Ajouts récents' }); first.onclick = () => load('', first); chips.append(first);
  for (const c of cats) { const b = el('button', { class: 'chip', text: c.name }); b.onclick = () => load(c.id, b); chips.append(b); }
  show(el('h1', { text: label }), chips, filter, grid);
  load('', first);
}

async function toggleList(name, item, on, btn) {
  await api('/api/list/' + name, { method: 'POST', body: { ...item, on } });
  if (btn) btn.dispatchEvent(new CustomEvent('toggled', { detail: on }));
}

async function movieDetail(id) {
  const [m, wl] = await Promise.all([api('/api/movie/' + id), api('/api/list/watchlist')]);
  let inList = wl.some(w => w.key === 'movie:' + id);
  const key = { key: 'movie:' + id, title: m.name, image: m.image, ext: m.ext };
  const listBtn = el('button', { class: 'btn ghost', text: inList ? '✓ Dans Ma liste' : '+ Ma liste' });
  listBtn.onclick = async () => { inList = !inList; await toggleList('watchlist', key, inList); listBtn.textContent = inList ? '✓ Dans Ma liste' : '+ Ma liste'; };
  const play = start => playVod({ kind: 'movie', id, ext: m.ext || 'mp4', title: m.name, image: m.image, start });
  const actions = el('div', { class: 'actions' },
    m.pos > 30 ? el('button', { class: 'btn', onclick: () => play(m.pos), text: '▶  Reprendre à ' + fmtTime(m.pos) }) : el('button', { class: 'btn', onclick: () => play(0), text: '▶  Lecture' }),
    m.pos > 30 ? el('button', { class: 'btn ghost', onclick: () => play(0), text: '↺ Depuis le début' }) : null,
    listBtn, m.trailer ? el('button', { class: 'btn ghost', onclick: () => trailer(m.trailer), text: '🎞 Bande-annonce' }) : null);
  show(
    m.backdrop ? el('section', { class: 'hero', style: 'min-height:34vh' }, el('div', { class: 'bgimg', bg: m.backdrop })) : null,
    el('div', { class: 'detail' }, m.image ? el('img', { class: 'poster', src: safeUrl(m.image), alt: '' }) : el('div'),
      el('div', {}, el('div', { class: 'kicker', text: 'Film' }), el('h1', { text: m.name }),
        el('div', { class: 'facts' }, [String(m.year || '').slice(0, 4), m.genre, m.duration, m.rating ? '★ ' + Number(m.rating).toFixed(1) : ''].filter(Boolean).map(t => el('span', { text: t }))),
        el('p', { class: 'sub', text: m.plot || '' }), actions,
        m.cast ? el('p', { class: 'muted' }, el('b', { text: 'Avec : ' }), m.cast) : null, m.director ? el('p', { class: 'muted' }, el('b', { text: 'Réalisation : ' }), m.director) : null)));
}

async function seriesDetail(id) {
  const [s, wl] = await Promise.all([api('/api/series/' + id), api('/api/list/watchlist')]);
  let inList = wl.some(w => w.key === 'series:' + id);
  const listBtn = el('button', { class: 'btn ghost', text: inList ? '✓ Dans Ma liste' : '+ Ma liste' });
  listBtn.onclick = async () => { inList = !inList; await toggleList('watchlist', { key: 'series:' + id, title: s.name, image: s.image }, inList); listBtn.textContent = inList ? '✓ Dans Ma liste' : '+ Ma liste'; };
  const seasons = [...new Set(s.episodes.map(e => e.season))];
  const list = el('div');
  const tabs = el('div', { class: 'seasons' });
  const eps = s.episodes;
  const playEp = (e, start) => playVod({ kind: 'series', id: e.id, ext: e.ext || 'mp4', title: s.name, subtitle: `S${e.season} É${e.num} · ${e.title}`, image: e.image || s.image, seriesId: id, start, queue: eps, series: s });
  const showSeason = (n, chip) => {
    tabs.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
    list.replaceChildren(...eps.filter(e => e.season === n).map(e => el('button', { class: 'ep', onclick: () => playEp(e, e.pos > 30 ? e.pos : 0) },
      el('div', { class: 'th', bg: e.image || s.image }, e.pos > 30 ? el('div', { class: 'bar' }, el('i', { style: 'width:50%' })) : null),
      el('div', {}, el('div', { style: 'font-weight:700', text: `${e.num}. ${e.title}` }), el('div', { class: 'muted', text: [e.duration, e.pos > 30 ? 'reprendre à ' + fmtTime(e.pos) : ''].filter(Boolean).join(' · ') }),
        el('div', { class: 'sub', style: 'font-size:14px', text: (e.plot || '').slice(0, 220) })))));
  };
  seasons.forEach((n, i) => { const c = el('button', { class: 'chip' + (i ? '' : ' on'), text: 'Saison ' + n }); c.onclick = () => showSeason(n, c); tabs.append(c); });
  const resumeEp = eps.find(e => e.pos > 30) || eps[0];
  show(
    s.backdrop ? el('section', { class: 'hero', style: 'min-height:34vh' }, el('div', { class: 'bgimg', bg: s.backdrop })) : null,
    el('div', { class: 'detail' }, s.image ? el('img', { class: 'poster', src: safeUrl(s.image), alt: '' }) : el('div'),
      el('div', {}, el('div', { class: 'kicker', text: 'Série' }), el('h1', { text: s.name }),
        el('div', { class: 'facts' }, [String(s.year || '').slice(0, 4), s.genre, seasons.length + ' saison' + (seasons.length > 1 ? 's' : ''), s.rating ? '★ ' + Number(s.rating).toFixed(1) : ''].filter(Boolean).map(t => el('span', { text: t }))),
        el('p', { class: 'sub', text: s.plot || '' }),
        el('div', { class: 'actions' }, resumeEp ? el('button', { class: 'btn', onclick: () => playEp(resumeEp, resumeEp.pos > 30 ? resumeEp.pos : 0), text: (resumeEp.pos > 30 ? '▶  Reprendre ' : '▶  Lecture ') + `S${resumeEp.season} É${resumeEp.num}` }) : null, listBtn),
        s.cast ? el('p', { class: 'muted' }, el('b', { text: 'Avec : ' }), s.cast) : null)),
    tabs, list);
  if (seasons.length) showSeason(seasons[0], tabs.firstChild);
}

function trailer(key) {
  if (!/^[\w-]{6,20}$/.test(key)) return;
  $('#m-body').replaceChildren(el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + key + '?autoplay=1', allow: 'autoplay; fullscreen', allowfullscreen: true }));
  $('#modal').hidden = false;
}
$('#m-close').onclick = () => { $('#modal').hidden = true; $('#m-body').replaceChildren(); };

// ---------------- direct ----------------
async function live() {
  const [cats, favs] = await Promise.all([api('/api/categories?type=live'), api('/api/list/favorites')]);
  const favSet = new Set(favs.map(f => f.key));
  const catBox = el('div', { class: 'cats' });
  const listBox = el('div');
  let channels = [];
  const showCat = async (cat, chip) => {
    catBox.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
    listBox.replaceChildren(el('div', { class: 'loading', text: 'Chargement…' }));
    try {
      channels = cat === '__fav' ? favs.map(f => ({ id: f.key.slice(5), name: f.title, image: f.image, kind: 'live' })) : await api('/api/items?type=live&cat=' + encodeURIComponent(cat));
      listBox.replaceChildren(...channels.slice(0, 500).map(ch => {
        const now = el('div', { class: 'now', text: '' });
        const star = el('button', { class: 'star' + (favSet.has('live:' + ch.id) ? ' on' : ''), title: 'Favori', text: '★' });
        star.onclick = async ev => { ev.stopPropagation(); const on = !favSet.has('live:' + ch.id); on ? favSet.add('live:' + ch.id) : favSet.delete('live:' + ch.id); star.classList.toggle('on', on); await toggleList('favorites', { key: 'live:' + ch.id, title: ch.name, image: ch.image }, on); };
        const row = el('button', { class: 'ch', onclick: () => playLive(ch, channels) }, el('div', { class: 'logo', bg: ch.image }), el('div', {}, el('div', { style: 'font-weight:600', text: ch.name }), now), star);
        row.dataset.id = ch.id; row._now = now;
        return row;
      }));
      // « Maintenant » pour les premières chaînes visibles (requêtes espacées).
      for (const row of [...listBox.children].slice(0, 25)) {
        api('/api/epg/' + row.dataset.id).then(p => { const n = p.find(x => x.start <= Date.now() / 1000 && x.end > Date.now() / 1000) || p[0]; if (n) row._now.textContent = hhmm(n.start) + '  ' + n.title; }).catch(() => {});
        await new Promise(r => setTimeout(r, 60));
      }
    } catch (e) { listBox.replaceChildren(errBox(e)); }
  };
  const favChip = el('button', { class: 'chip', text: '★ Favoris' }); favChip.onclick = () => showCat('__fav', favChip);
  catBox.append(favChip);
  cats.forEach(c => { const b = el('button', { class: 'chip', text: c.name }); b.onclick = () => showCat(c.id, b); catBox.append(b); });
  show(el('h1', { text: 'En direct' }), el('div', { class: 'live' }, catBox, listBox));
  if (favs.length) showCat('__fav', favChip); else if (cats[0]) showCat(cats[0].id, catBox.children[1]);
}

// ---------------- recherche / ma liste / réglages ----------------
async function search() {
  const input = el('input', { class: 'search', placeholder: 'Un film, une série, une chaîne…', autofocus: true });
  const out = el('div');
  let t;
  input.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const q = input.value.trim(); if (q.length < 2) { out.replaceChildren(); return; }
    out.replaceChildren(el('div', { class: 'loading', text: 'Recherche…' }));
    try {
      const res = await api('/api/search?q=' + encodeURIComponent(q));
      const by = k => res.filter(r => r.kind === k);
      out.replaceChildren(...[
        by('movie').length ? el('section', {}, el('h2', { text: 'Films' }), el('div', { class: 'grid' }, by('movie').map(i => card(i)))) : null,
        by('series').length ? el('section', {}, el('h2', { text: 'Séries' }), el('div', { class: 'grid' }, by('series').map(i => card(i)))) : null,
        by('live').length ? el('section', {}, el('h2', { text: 'Chaînes' }), el('div', {}, by('live').map(ch => el('button', { class: 'ch', onclick: () => playLive(ch, by('live')) }, el('div', { class: 'logo', bg: ch.image }), el('div', { text: ch.name }), el('span'))))) : null,
        res.length ? null : el('p', { class: 'muted', text: 'Aucun résultat.' }),
      ].filter(Boolean));
    } catch (e) { out.replaceChildren(errBox(e)); }
  }, 350); };
  show(el('h1', { text: 'Rechercher' }), input, out);
  input.focus();
}
async function myList() {
  const [wl, favs] = await Promise.all([api('/api/list/watchlist'), api('/api/list/favorites')]);
  const items = wl.map(w => ({ kind: w.key.split(':')[0], id: w.key.split(':')[1], name: w.title, image: w.image }));
  show(el('h1', { text: 'Ma liste' }),
    items.length ? el('div', { class: 'grid' }, items.map(i => card(i))) : el('p', { class: 'muted', text: 'Ajoutez des films et des séries avec « + Ma liste » sur leur fiche.' }),
    el('h2', { text: 'Chaînes favorites' }),
    favs.length ? el('div', {}, favs.map(f => { const ch = { id: f.key.slice(5), name: f.title, image: f.image }; return el('button', { class: 'ch', onclick: () => playLive(ch, favs.map(x => ({ id: x.key.slice(5), name: x.title, image: x.image }))) }, el('div', { class: 'logo', bg: f.image }), el('div', { text: f.title }), el('span')); }))
      : el('p', { class: 'muted', text: 'Touchez ★ à côté d\'une chaîne dans « Direct ».' }));
}
async function settings() {
  const acc = await api('/api/account').catch(e => ({ error: e.message }));
  const now = Date.now() / 1000;
  let health = ['var(--t3)', 'État non communiqué'];
  if (acc.exp) { const d = Math.floor((acc.exp - now) / 86400); health = d < 0 ? ['var(--err)', 'Abonnement expiré'] : d <= 7 ? ['var(--warn)', `Expire dans ${d} jour${d > 1 ? 's' : ''}`] : ['var(--ok)', `Actif · ${d} jours restants`]; }
  else if (acc.status && acc.status.toLowerCase() === 'active') health = ['var(--ok)', 'Actif'];
  let tvc;
  api('/api/tvcode').then(r => { tvc.textContent = 'Code TV : ' + r.code + '   ·   Adresse : ' + ((r.addrs || [])[0] || 'http://<adresse du PC>:8790') + (r.ffmpeg ? '' : '   ·   ⚠ installez ffmpeg sur le PC'); }).catch(e => { tvc.textContent = e.message; });
  const compat = el('input', { type: 'checkbox', id: 'cp' }); compat.checked = !!state.prefs.compat;
  compat.onchange = () => { state.prefs.compat = compat.checked; savePrefs(); };
  show(el('h1', { text: 'Réglages' }),
    el('div', { class: 'panel' }, el('h2', { style: 'margin-top:0', text: 'Abonnement' }),
      acc.error ? errBox(acc.error) : el('table', { class: 'facts2' },
        el('tr', {}, el('td', { text: 'Santé' }), el('td', {}, el('span', { class: 'health', style: 'background:' + health[0] }), health[1])),
        el('tr', {}, el('td', { text: 'Statut' }), el('td', { text: acc.status || '—' })),
        el('tr', {}, el('td', { text: 'Fin' }), el('td', { text: acc.exp ? new Date(acc.exp * 1000).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : 'non communiquée' })),
        el('tr', {}, el('td', { text: 'Connexions' }), el('td', { text: acc.max ? `${acc.max} simultanée(s) · ${acc.active ?? '?'} en cours` : 'non communiqué' })))),
    el('div', { class: 'panel', style: 'margin-top:16px' }, el('h2', { style: 'margin-top:0', text: 'Sur vos autres appareils' }),
      (state.st.addrs || []).length ? el('p', {}, 'Ouvrez dans le navigateur (même Wi-Fi) : ', ...state.st.addrs.map(a => el('b', { style: 'margin-right:12px', text: a })))
        : el('p', { class: 'muted', text: 'Adresse du PC sur le réseau local introuvable.' }),
      el('p', { class: 'muted', text: 'Astuce téléphone / iPad : « Ajouter à l\'écran d\'accueil » pour l\'avoir comme une appli. Hors de la maison : voir le guide (Tailscale).' }),
      state.st.autostartSupported ? el('label', { style: 'display:flex;gap:10px;align-items:center' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = !!state.st.autostart;
        c.onchange = async () => { try { const r = await api('/api/autostart', { method: 'POST', body: { on: c.checked } }); state.st.autostart = r.on; } catch (e) { c.checked = !c.checked; alert(e.message); } }; return c; })(),
        'Lancer ADI TV Web au démarrage de Windows (sans fenêtre)') : null),
    el('div', { class: 'panel', style: 'margin-top:16px' }, el('h2', { style: 'margin-top:0', text: 'Multiplex sur la TV Samsung' }),
      el('p', { class: 'muted', text: 'Le PC assemble deux chaînes en une seule image pour l\'appli ADI TV de la Samsung (qui ne lit qu\'une vidéo à la fois). Sur la TV : Réglages → Multiplex, saisissez l\'adresse et le code ci-dessous.' }),
      tvc = el('p', { class: 'sub', text: 'Chargement…' }),
      el('button', { class: 'btn ghost small', text: 'Nouveau code', onclick: async () => { const r = await api('/api/tvcode', { method: 'POST' }); tvc.textContent = 'Code TV : ' + r.code; } })),
    el('div', { class: 'panel', style: 'margin-top:16px' }, el('h2', { style: 'margin-top:0', text: 'Lecture' }),
      el('label', { style: 'display:flex;gap:10px;align-items:center' }, compat, 'Toujours utiliser le mode compatible (conversion ffmpeg sur le PC)'),
      el('p', { class: state.st.ffmpeg ? 'ok' : 'warn', text: state.st.ffmpeg ? 'ffmpeg est installé sur le PC : le mode compatible est disponible (son Dolby/AC3, formats MKV/AVI).' : 'ffmpeg n\'est pas installé sur le PC : sans lui, certains films peuvent être muets (son Dolby) ou illisibles. Voir le guide.' }),
      el('p', { class: 'muted', text: 'Chaque appareil qui regarde utilise une connexion de votre abonnement.' })),
    el('div', { class: 'panel', style: 'margin-top:16px' }, el('h2', { style: 'margin-top:0', text: 'Catalogue et session' }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: '↻ Recharger le catalogue', onclick: async ev => { await api('/api/refresh', { method: 'POST' }); ev.target.textContent = '✓ Catalogue rechargé'; } }),
        el('button', { class: 'btn ghost', text: 'Se déconnecter de cet appareil', onclick: async () => { await api('/api/logout', { method: 'POST' }); state.st = null; route(); } }),
        state.st.local ? el('button', { class: 'btn ghost', text: 'Changer d\'abonnement (effacer les accès)', onclick: async ev => { if (!confirm('Effacer les accès enregistrés sur ce PC ?')) return; await api('/api/reset', { method: 'POST' }); state.st = null; route(); } }) : null),
      el('p', { class: 'muted', text: 'ADI TV Web ' + (state.st.version || '') })));
}

// ---------------- lecteur ----------------
const player = $('#player'), video = $('#video');
const P = { mp: null, hls: null, cur: null, saveTimer: null, offset: 0, idleT: null };
function msg(text, ms = 4000) { const m = $('#p-msg'); m.textContent = text; m.hidden = !text; clearTimeout(m._t); if (text && ms) m._t = setTimeout(() => m.hidden = true, ms); }
function teardown() {
  if (P.mp) { try { P.mp.pause(); P.mp.unload(); P.mp.detachMediaElement(); P.mp.destroy(); } catch (e) {} P.mp = null; }
  if (P.hls) { P.hls.destroy(); P.hls = null; }
  video.removeAttribute('src'); video.load();
}
function openPlayer(title, subtitle, isLive) {
  player.hidden = false; $('#p-t').textContent = title; $('#p-s').textContent = subtitle || '';
  $('#p-prev').hidden = $('#p-next').hidden = !isLive; $('#p-back').hidden = $('#p-fwd').hidden = isLive;
  $('#p-compat').hidden = !state.st.ffmpeg; $('#p-nextup').hidden = true;
  document.body.style.overflow = 'hidden';
  if (player.requestFullscreen && matchMedia('(max-width:820px)').matches) player.requestFullscreen().catch(() => {});
}
function closePlayer() {
  saveProgress(); clearInterval(P.saveTimer); teardown(); P.cur = null; player.hidden = true; document.body.style.overflow = '';
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
const canMSE = () => !!(window.MediaSource || window.ManagedMediaSource) && window.mpegts && mpegts.isSupported();
const nativeHLS = () => video.canPlayType('application/vnd.apple.mpegurl') !== '';

function playLive(ch, list, compat = !!state.prefs.compat) {
  teardown(); clearInterval(P.saveTimer);
  P.cur = { live: true, ch, list: list || [ch], compat };
  openPlayer(ch.name, 'En direct', true);
  api('/api/epg/' + ch.id).then(p => { const n = p.find(x => x.start <= Date.now() / 1000 && x.end > Date.now() / 1000); if (n && P.cur && P.cur.ch === ch) $('#p-s').textContent = `En direct · ${hhmm(n.start)}–${hhmm(n.end)}  ${n.title}`; }).catch(() => {});
  if (canMSE() && !(nativeHLS() && !window.MediaSource)) {
    P.mp = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: location.origin + `/stream/live/${ch.id}.ts` + (compat ? "?compat=1" : "") },
      { enableWorker: true, liveBufferLatencyChasing: true, liveBufferLatencyMaxLatency: 6, liveBufferLatencyMinRemain: 1.5, lazyLoad: false, autoCleanupSourceBuffer: true });
    P.mp.attachMediaElement(video); P.mp.load();
    P.mp.on(mpegts.Events.ERROR, (type, detail, info) => {
      const code = info && info.code;
      if (!compat && state.st.ffmpeg && type === mpegts.ErrorTypes.MEDIA_ERROR) { msg('Format non lu par le navigateur : passage en mode compatible…'); return playLive(ch, list, true); }
      if (type === mpegts.ErrorTypes.NETWORK_ERROR) msg(code === 502 || code === 403 ? 'La chaîne ne répond pas (trop de connexions simultanées ?). Réessayez dans quelques secondes.' : 'Flux interrompu : nouvelle tentative…', 6000);
      else msg('Lecture impossible dans ce navigateur (codec non pris en charge).' + (state.st.ffmpeg ? '' : ' Installez ffmpeg sur le PC pour le mode compatible.'), 8000);
    });
    video.play().catch(() => {});
  } else if (nativeHLS()) {
    video.src = `/stream/live/${ch.id}.m3u8`; video.play().catch(() => {});
  } else if (window.Hls && Hls.isSupported()) {
    P.hls = new Hls({ lowLatencyMode: false }); P.hls.loadSource(`/stream/live/${ch.id}.m3u8`); P.hls.attachMedia(video); video.play().catch(() => {});
  } else msg('Ce navigateur ne sait pas lire le direct.', 0);
}
function zap(d) {
  const c = P.cur; if (!c || !c.live) return;
  const i = c.list.findIndex(x => x.id === c.ch.id);
  const n = c.list[(i + d + c.list.length) % c.list.length];
  if (n && n !== c.ch) { P.prevCh = c.ch; playLive(n, c.list, c.compat); }
}

function playVod(o, compat = !!state.prefs.compat) {
  teardown(); clearInterval(P.saveTimer);
  const ext = (o.ext || 'mp4').toLowerCase();
  // MKV / AVI : souvent illisibles ou muets dans le navigateur → mode compatible d'emblée si ffmpeg est là.
  const useCompat = compat || (state.st.ffmpeg && ['mkv', 'avi', 'flv', 'wmv'].includes(ext) && !o.forceDirect);
  P.cur = { ...o, live: false, compat: useCompat };
  P.offset = useCompat ? (o.start || 0) : 0;
  openPlayer(o.title, o.subtitle, false);
  const base = `/stream/${o.kind}/${o.id}.${ext}`;
  video.src = useCompat ? `${base}?compat=1&t=${Math.floor(o.start || 0)}` : base;
  video.onloadedmetadata = () => { if (!useCompat && o.start > 5) video.currentTime = o.start; };
  video.onerror = () => {
    if (!useCompat && state.st.ffmpeg) { msg('Format non lu par le navigateur : passage en mode compatible…'); playVod({ ...o, start: curPos() || o.start }, true); }
    else msg('Lecture impossible dans ce navigateur.' + (state.st.ffmpeg ? ' Le fournisseur refuse peut-être le flux (trop de connexions ?).' : ' Installez ffmpeg sur le PC pour le mode compatible.'), 0);
  };
  video.onended = () => nextEpisode();
  video.play().catch(() => {});
  P.saveTimer = setInterval(saveProgress, 10000);
}
const curPos = () => (P.cur && P.cur.compat ? P.offset : 0) + (video.currentTime || 0);
function seekBy(d) {
  const c = P.cur; if (!c || c.live) return;
  if (c.compat) { const t = Math.max(0, curPos() + d); playVod({ ...c, start: t }, true); }
  else video.currentTime = Math.max(0, video.currentTime + d);
}
function saveProgress() {
  const c = P.cur; if (!c || c.live) return;
  const pos = curPos(); let dur = isFinite(video.duration) ? video.duration + (c.compat ? P.offset : 0) : 0;
  if (!dur && c.durHint) dur = c.durHint;
  if (pos < 5) return;
  api('/api/progress', { method: 'POST', body: { key: (c.kind === 'movie' ? 'movie:' : 'episode:') + c.id, title: c.title, subtitle: c.subtitle || '', image: c.image || '', ext: c.ext, seriesId: c.seriesId || '', pos, dur } }).catch(() => {});
}
function nextEpisode() {
  const c = P.cur; if (!c || !c.queue) return;
  const i = c.queue.findIndex(e => e.id === c.id); const n = c.queue[i + 1]; if (!n) return;
  const box = $('#p-nextup'); let left = 10;
  box.hidden = false; box.textContent = `Épisode suivant dans ${left} s  ▶`;
  const go = () => { clearInterval(t); box.hidden = true; playVod({ ...c, id: n.id, ext: n.ext || 'mp4', subtitle: `S${n.season} É${n.num} · ${n.title}`, image: n.image || c.image, start: 0 }); };
  box.onclick = go;
  const t = setInterval(() => { left--; if (left <= 0) go(); else box.textContent = `Épisode suivant dans ${left} s  ▶`; }, 1000);
}
$('#p-close').onclick = closePlayer;
$('#p-prev').onclick = () => zap(-1); $('#p-next').onclick = () => zap(1);
$('#p-back').onclick = () => seekBy(-30); $('#p-fwd').onclick = () => seekBy(30);
$('#p-compat').onclick = () => { const c = P.cur; if (!c) return; if (c.live) playLive(c.ch, c.list, !c.compat); else playVod({ ...c, start: curPos() }, !c.compat); msg(c.compat ? 'Lecture directe' : 'Mode compatible : conversion du son par ffmpeg sur le PC'); };
document.addEventListener('keydown', e => {
  if (player.hidden) { if (e.key === 'Escape' && !$('#modal').hidden) $('#m-close').click(); return; }
  if (e.target.tagName === 'INPUT') return;
  const c = P.cur;
  if (e.key === 'Escape') closePlayer();
  else if (e.key === ' ') { e.preventDefault(); video.paused ? video.play() : video.pause(); }
  else if (e.key === 'f') player.requestFullscreen ? (document.fullscreenElement ? document.exitFullscreen() : player.requestFullscreen()) : null;
  else if (c && c.live && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); zap(e.key === 'ArrowUp' ? -1 : 1); }
  else if (c && c.live && e.key === 'Backspace' && P.prevCh) { e.preventDefault(); const p = P.prevCh; P.prevCh = c.ch; playLive(p, c.list, c.compat); }
  else if (c && !c.live && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); seekBy(e.key === 'ArrowLeft' ? -10 : 10); }
});
// Barre du haut masquée après 3 s sans mouvement.
const wake = () => { player.classList.remove('idle'); clearTimeout(P.idleT); P.idleT = setTimeout(() => player.classList.add('idle'), 3000); };
['mousemove', 'touchstart', 'keydown'].forEach(ev => player.addEventListener(ev, wake, { passive: true }));
window.addEventListener('beforeunload', saveProgress);

route();
