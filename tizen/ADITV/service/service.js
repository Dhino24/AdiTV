/* Service d'ADI TV : remet à jour les tuiles de la barre d'accueil Samsung (Smart Hub Preview) à partir des
 * données préparées par l'appli (reprises, chaînes favorites), puis se ferme. Aucun accès réseau. */
var webapis = null;
try { webapis = require('$WEBAPIS/webapis/webapis.js'); } catch (e) { /* ancien firmware */ }
function done() { try { tizen.application.getCurrentApplication().exit(); } catch (e) { } }
function refresh() {
  try {
    var data = tizen.preference.exists('preview') ? tizen.preference.getValue('preview') : null;
    if (!data || !webapis || !webapis.preview) { done(); return; }
    webapis.preview.setPreviewData(data, done, done);
  } catch (e) { done(); }
}
module.exports.onStart = refresh;
module.exports.onRequest = refresh;
module.exports.onExit = function () { };
