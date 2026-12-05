/* ADI TV : saisie depuis le téléphone (QR code), comme sur la Fire TV.
 *
 * L'appli lance ce service avec « start » : il ouvre une petite page sur le réseau local de la TV, où l'on tape ou colle
 * ses accès depuis le téléphone, puis renvoie les valeurs reçues à l'appli (message port) et se ferme. Rien ne passe
 * par Internet.
 *
 * Sécurité (mêmes règles que la Fire TV) :
 * - écoute uniquement sur l'adresse locale de la TV (jamais 0.0.0.0), port choisi au hasard ;
 * - le QR code contient un jeton aléatoire de 128 bits ; sans lui, la page demande le code à 4 chiffres affiché à l'écran ;
 * - 5 essais faux au total (jeton ou code) ferment la saisie ;
 * - usage unique : fermé dès la première saisie reçue, et au bout de 10 minutes dans tous les cas ;
 * - corps de requête limité à 8 Ko, aucune valeur reçue n'est journalisée.
 *
 * Écrit en ES5 : les services web des TV Samsung tournent sur un ancien Node.js. */
'use strict';
var http = require('http');
var os = require('os');
var crypto = require('crypto');
var qs = require('querystring');

var MAX_FAILURES = 5, MAX_BYTES = 8192, LIFETIME = 10 * 60000;

function isPrivate(ip) {
  return /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

/** Adresse IPv4 privée de la TV (Wi-Fi ou Ethernet), ou null hors réseau local. */
function localAddress() {
  var ifs = {};
  try { ifs = os.networkInterfaces() || {}; } catch (e) { return null; }
  function rank(n) { return /^(wlan|eth)/.test(n) ? 0 : 1; }
  var names = Object.keys(ifs).sort(function (a, b) { return rank(a) - rank(b); });
  for (var i = 0; i < names.length; i++) {
    var l = ifs[names[i]] || [];
    for (var j = 0; j < l.length; j++) {
      var a = l[j];
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && isPrivate(a.address)) return a.address;
    }
  }
  return null;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Comparaison à temps constant (le jeton et le code ne se devinent pas caractère par caractère).
function same(a, b) {
  if (typeof a !== 'string') return false;
  var d = a.length ^ b.length;
  for (var i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return d === 0;
}

function one(v) { return Array.isArray(v) ? (typeof v[0] === 'string' ? v[0] : null) : (typeof v === 'string' ? v : null); }

/** Pages servies au téléphone : autonomes, sans script ni ressource externe. */
function page(title, body) {
  return '<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="referrer" content="no-referrer"><title>ADI TV · ' + esc(title) + '</title><style>' +
    '*{box-sizing:border-box}body{margin:0;background:#080D16;color:#F4F7FA;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:28px 20px}' +
    'main{max-width:460px;margin:0 auto}.brand{font-weight:700;letter-spacing:.14em;color:#2DD4BF;font-size:13px}' +
    'h1{font-size:24px;margin:8px 0 6px}p{color:#A9B4C2;margin:6px 0 16px}' +
    'label{display:block;font-size:14px;color:#A9B4C2;margin:16px 0 6px}' +
    'input{width:100%;padding:14px;border-radius:10px;border:1px solid #1E2836;background:#0F1622;color:#F4F7FA;font-size:17px}' +
    'input:focus{outline:none;border-color:#2DD4BF;box-shadow:0 0 0 3px rgba(45,212,191,.25)}' +
    'button{width:100%;margin-top:22px;padding:15px;border:0;border-radius:999px;background:#F4F7FA;color:#080D16;font-size:17px;font-weight:600}' +
    '.pin{letter-spacing:.5em;text-align:center;font-size:26px}.err{color:#FF4D5E}.ok{color:#2DD4BF;font-size:20px;font-weight:600}' +
    '.note{font-size:13px;color:#7D8896;margin-top:22px}' +
    '</style></head><body><main><div class="brand">ADI TV</div><h1>' + esc(title) + '</h1>' + body +
    '<p class="note">Page servie par votre TV sur votre réseau local, sans passer par Internet. Elle se ferme après l\'envoi.</p>' +
    '</main></body></html>';
}

function pinPage(error) {
  return page('Code de la TV', (error ? '<p class="err">' + esc(error) + '</p>' : '<p>Saisissez le code à 4 chiffres affiché sur la TV.</p>') +
    '<form method="get" action="/"><label for="pin">Code</label>' +
    '<input id="pin" class="pin" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required autofocus>' +
    '<button type="submit">Continuer</button></form>');
}

function formPage(form, token, error) {
  var f = '<form method="post" action="/" autocomplete="off" novalidate><input type="hidden" name="t" value="' + esc(token) + '">';
  form.fields.forEach(function (x) {
    // Pas de type="url" : le téléphone refuserait « 192.168.1.2:8080 » sans http://. Le clavier d'adresse suffit.
    var type = x.secret ? 'password' : 'text', mode = x.type === 'url' ? ' inputmode="url"' : '';
    f += '<label for="' + esc(x.name) + '">' + esc(x.label) + '</label><input id="' + esc(x.name) + '" name="' + esc(x.name) + '" type="' + type + '"' + mode +
      ' placeholder="' + esc(x.placeholder || '') + '" autocapitalize="none" autocorrect="off" spellcheck="false">';
  });
  return page(form.title, (error ? '<p class="err">' + esc(error) + '</p>' : '') + '<p>' + esc(form.intro) + '</p>' + f +
    '<button type="submit">Envoyer à la TV</button></form>');
}

/** Formulaire demandé par l'appli : vérifié avant usage (noms simples, 6 champs au plus). */
function checkForm(f) {
  if (!f || typeof f.title !== 'string' || !Array.isArray(f.fields) || !f.fields.length || f.fields.length > 6) return null;
  var ok = f.fields.every(function (x) { return x && /^[a-z]{1,20}$/.test(x.name) && typeof x.label === 'string'; });
  return ok ? { title: f.title, intro: String(f.intro || ''), fields: f.fields } : null;
}

/**
 * Une saisie : serveur à usage unique sur [opts.host].
 * opts.ready(url, shortUrl, pin) · opts.received(values) · opts.closed(reason)
 */
function createSession(form, opts) {
  var token = crypto.randomBytes(16).toString('hex');
  var pin = ('000' + (crypto.randomBytes(4).readUInt32BE(0) % 10000)).slice(-4);
  var failures = 0, closed = false, server = null, timer = null;
  var lifetime = opts.lifetime || LIFETIME;

  function close(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    try { if (server) server.close(); } catch (e) { }
    if (opts.closed) opts.closed(reason);
  }

  function send(res, code, html) {
    res.writeHead(code, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(html, 'utf8'),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
      'Connection': 'close'
    });
    res.end(html, 'utf8');
  }

  function fail(res, pageFor) {
    failures++;
    var left = MAX_FAILURES - failures;
    // Fermeture avant la réponse : le téléphone ne peut plus rien tenter une fois la réponse reçue.
    if (left <= 0) {
      close('Trop d\'essais faux : la saisie depuis le téléphone est fermée.');
      send(res, 403, page('Saisie fermée', '<p>Trop d\'essais. Relancez la saisie depuis la TV.</p>'));
    } else send(res, 403, pageFor(left));
  }

  function handle(req, res) {
    if (closed) return send(res, 403, page('Saisie fermée', '<p>Cette saisie est fermée. Relancez-la depuis la TV.</p>'));
    var u = req.url || '/', qi = u.indexOf('?');
    var path = qi < 0 ? u : u.slice(0, qi), query = qi < 0 ? {} : qs.parse(u.slice(qi + 1));
    if (path !== '/') return send(res, 404, page('Introuvable', '<p>Page introuvable.</p>'));
    if (req.method === 'GET') {
      var t = one(query.t), p = one(query.pin);
      if (t === null && p === null) return send(res, 200, pinPage(null));
      if (same(t, token) || same(p, pin)) return send(res, 200, formPage(form, token));
      return fail(res, function (left) { return pinPage('Code incorrect. Encore ' + left + ' essai(s).'); });
    }
    if (req.method !== 'POST') return send(res, 405, page('Méthode refusée', '<p>Méthode refusée.</p>'));
    var body = '', size = 0, over = false;
    req.setEncoding('utf8');
    req.on('data', function (c) {
      if (over) return;
      size += Buffer.byteLength(c, 'utf8');
      if (size > MAX_BYTES) { over = true; send(res, 413, page('Trop long', '<p>Saisie trop longue.</p>')); req.destroy(); return; }
      body += c;
    });
    req.on('end', function () {
      if (over || closed) { if (!over) send(res, 403, page('Saisie fermée', '<p>Cette saisie est fermée.</p>')); return; }
      var ct = String(req.headers['content-type'] || '');
      var f = ct.indexOf('application/x-www-form-urlencoded') === 0 ? qs.parse(body) : {};
      if (!same(one(f.t), token)) return fail(res, function (left) { return pinPage('Lien expiré ou incorrect. Encore ' + left + ' essai(s).'); });
      var values = {}, any = false;
      form.fields.forEach(function (x) {
        var v = one(f[x.name]) || '';
        values[x.name] = x.secret ? v : v.trim();
        if (/\S/.test(values[x.name])) any = true;
      });
      if (!any) return send(res, 200, formPage(form, token, 'Rien n\'a été saisi.'));
      if (opts.received) opts.received(values);
      close('Saisie reçue.');
      send(res, 200, page('Reçu', '<p class="ok">C\'est reçu. Regardez la TV.</p><p>Cette page ne sert plus : vous pouvez la fermer.</p>'));
    });
  }

  function start() {
    try {
      server = http.createServer(function (req, res) {
        try { handle(req, res); } catch (e) { try { send(res, 400, page('Requête invalide', '<p>Requête invalide.</p>')); } catch (e2) { } }
      });
      server.setTimeout(10000);
      server.on('error', function (e) { close('Impossible d\'ouvrir la saisie sur le réseau local (' + (e && e.code || 'erreur') + ').'); });
      server.listen(0, opts.host, function () {
        if (closed) return;
        var base = 'http://' + opts.host + ':' + server.address().port + '/';
        if (opts.ready) opts.ready(base + '?t=' + token, base, pin);
        timer = setTimeout(function () { close('Délai dépassé : la saisie depuis le téléphone est fermée.'); }, lifetime);
      });
    } catch (e) {
      close('Impossible d\'ouvrir la saisie sur le réseau local.');
    }
  }

  return { start: start, close: close, isClosed: function () { return closed; } };
}

// ---------------- liaison avec l'appli (Tizen) ----------------
var cur = null;
var addressProvider = localAddress; // remplacée par la boucle locale dans les tests

function me() { return tizen.application.getCurrentApplication(); }
function exitSoon() { setTimeout(function () { if (!cur) { try { me().exit(); } catch (e) { } } }, 500); }

function reply(to, port, items) {
  try {
    var r;
    try { r = tizen.messageport.requestTrustedRemoteMessagePort(to, port); } catch (e) { r = tizen.messageport.requestRemoteMessagePort(to, port); }
    r.sendMessage(items);
  } catch (e) { /* appli fermée : rien à faire */ }
}

function request() {
  var d = {};
  try {
    var rac = me().getRequestedAppControl(), data = rac && rac.appControl && rac.appControl.data || [];
    data.forEach(function (x) { d[x.key] = x.value && x.value[0]; });
  } catch (e) { }
  if (d.cmd === 'stop') {
    if (cur && (!d.sid || cur.sid === d.sid)) cur.close('Saisie fermée.');
    else if (!cur) exitSoon();
    return;
  }
  if (d.cmd !== 'start' || !d.reply) { if (!cur) exitSoon(); return; }
  var to = d.reply, port = d.port || 'aditv.phone', sid = d.sid || '';
  var form = null;
  try { form = checkForm(JSON.parse(d.form)); } catch (e) { }
  function head(state) { return [{ key: 'sid', value: sid }, { key: 'state', value: state }]; }
  if (!form) { reply(to, port, head('closed').concat([{ key: 'reason', value: 'Saisie impossible (formulaire invalide).' }])); exitSoon(); return; }
  if (cur) { var old = cur; cur = null; old.close('Remplacée par une nouvelle saisie.'); }
  var host = addressProvider() || (d.ip && isPrivate(d.ip) ? d.ip : null);
  if (!host) {
    reply(to, port, head('closed').concat([{ key: 'reason', value: 'La TV n\'est pas connectée à un réseau local (Wi-Fi ou Ethernet) : la saisie depuis le téléphone est impossible.' }]));
    exitSoon();
    return;
  }
  var s = createSession(form, {
    host: host,
    ready: function (url, short, pin) {
      reply(to, port, head('ready').concat([{ key: 'url', value: url }, { key: 'short', value: short }, { key: 'pin', value: pin }]));
    },
    received: function (values) {
      reply(to, port, head('received').concat(Object.keys(values).map(function (k) { return { key: 'v_' + k, value: values[k] }; })));
    },
    closed: function (reason) {
      if (cur === s) cur = null;
      if (reason !== 'Saisie reçue.') reply(to, port, head('closed').concat([{ key: 'reason', value: reason }]));
      exitSoon();
    }
  });
  s.sid = sid;
  cur = s;
  s.start();
}

module.exports.onStart = function () { };
module.exports.onRequest = request;
module.exports.onExit = function () { if (cur) { var s = cur; cur = null; s.close('Saisie fermée.'); } };
// Pour les tests (sans effet sur la TV).
module.exports._createSession = createSession;
module.exports._localAddress = localAddress;
module.exports._isPrivate = isPrivate;
module.exports._setAddressProvider = function (f) { addressProvider = f; };
