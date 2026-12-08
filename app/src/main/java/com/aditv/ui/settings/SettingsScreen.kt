package com.aditv.ui.settings

import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.runtime.collectAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import com.aditv.ui.common.navSound
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import com.aditv.BuildConfig
import com.aditv.data.Session
import com.aditv.data.provider.ProviderError
import com.aditv.data.sync.SyncProgress
import com.aditv.ui.LocalContainer
import com.aditv.ui.common.AditvButton
import com.aditv.ui.formatEpochDate
import com.aditv.ui.formatMillisDateTime
import com.aditv.ui.home.typeLabel
import com.aditv.ui.theme.Aditv
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** Rubrique affichée : gardée en revenant dans les Réglages ; un écran peut en demander une (FootAdi → « FootAdi »). */
object SettingsMemory { var rubric = "abo" }

/** Une rubrique des réglages : son nom dans la colonne de gauche, son contenu dans le panneau de droite. */
private class Rubric(val id: String, val label: String, val title: String, val content: @Composable () -> Unit)

/**
 * Réglages rangés comme sur la Samsung : à gauche la liste des rubriques, à droite la rubrique choisie.
 * Le focus sur une rubrique l'affiche ; OK ou → entre dans son panneau (premier réglage) ; ← (depuis le bord
 * gauche du panneau) ou Retour revient sur la rubrique ; Retour depuis la liste remonte à la barre du haut.
 */
@Composable
fun SettingsScreen(session: Session.Active) {
    val rubrics = listOf(
        Rubric("abo", "Abonnement", "Abonnement") { AccountSection(session) },
        Rubric("prof", "Profils", "Profils") { ProfilesSection() },
        Rubric("play", "Lecture", "Lecture : langue, qualité et moteur") {
            PlaybackPrefsSection()
            SubHeading("Moteur de lecture, Turbo et diagnostic")
            EngineSection()
        },
        Rubric("start", "Démarrage", "Démarrage") { StartupSection() },
        Rubric("look", "Thème et confort", "Thème et confort") { ComfortSection() },
        Rubric("tmdb", "Affiches (TMDB)", "Affiches et informations (TMDB)") { TmdbSection() },
        Rubric("guide", "Guide TV", "Guide TV") { GuideSection(session) },
        Rubric("foot", "FootAdi", "FootAdi : matchs, scores et équipes suivies") {
            FootballSection()
            SubHeading("Équipes suivies et rappels")
            SportSection(session)
        },
        Rubric("remote", "Télécommande", "Télécommande sur le téléphone") { PhoneRemoteSection() },
        Rubric("app", "Application", "Application") { AppSection(session) },
    )
    var selId by remember { mutableStateOf(SettingsMemory.rubric) }
    LaunchedEffect(selId) { SettingsMemory.rubric = selId }
    val current = rubrics.firstOrNull { it.id == selId } ?: rubrics.first()
    val itemFocus = remember { mutableMapOf<String, FocusRequester>() }
    fun focusOf(id: String) = itemFocus.getOrPut(id) { FocusRequester() }
    val pane = remember { FocusRequester() }
    var inPane by remember { mutableStateOf(false) }
    val paneScroll = rememberScrollState()
    LaunchedEffect(current.id) { paneScroll.scrollTo(0) }
    // Disposition fixe : la barre du haut reste affichée.
    val chrome = com.aditv.ui.shell.LocalNavChrome.current
    LaunchedEffect(Unit) { chrome.scrolled = false }
    // Retour depuis le panneau : la rubrique en cours (Retour de nouveau : la barre du haut).
    androidx.activity.compose.BackHandler(enabled = inPane) { runCatching { focusOf(current.id).requestFocus() } }
    val entry = com.aditv.ui.LocalScreenEntry.current
    val panel = Color.White.copy(alpha = 0.035f)

    Column(Modifier.fillMaxSize().padding(start = 48.dp, top = 84.dp, end = 48.dp, bottom = 20.dp)) {
        // Titre au format de l'écran En direct : les 10 rubriques tiennent sans défiler.
        Text("Réglages", fontFamily = com.aditv.ui.theme.Outfit, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, fontSize = 24.sp, color = Aditv.Text)
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            // ---------- rubriques ----------
            Column(Modifier.width(210.dp).fillMaxHeight().background(panel, RoundedCornerShape(9.dp)).padding(horizontal = 8.dp, vertical = 10.dp)) {
                com.aditv.ui.design.Kicker("Rubriques", Modifier.padding(start = 6.dp))
                Spacer(Modifier.height(6.dp))
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 3.dp, vertical = 3.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    rubrics.forEach { r ->
                        val on = r.id == current.id
                        RubricItem(
                            r.label, on,
                            onFocus = { if (selId != r.id) selId = r.id },
                            onClick = { runCatching { pane.requestFocus() } },
                            modifier = Modifier.focusRequester(focusOf(r.id))
                                .then(if (on) Modifier.focusRequester(entry) else Modifier)
                                .focusProperties { right = pane },
                        )
                    }
                }
            }
            // ---------- rubrique choisie ----------
            Column(
                Modifier.weight(1f).fillMaxHeight().background(panel, RoundedCornerShape(9.dp))
                    .onFocusChanged { inPane = it.hasFocus }
                    .focusRequester(pane)
                    // ← depuis le bord gauche du panneau : la rubrique en cours, jamais une rubrique voisine.
                    .focusProperties { onExit = { if (requestedFocusDirection == FocusDirection.Left) focusOf(current.id).requestFocus() } }
                    .focusGroup()
                    .verticalScroll(paneScroll)
                    .padding(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                com.aditv.ui.design.Kicker(current.title, color = Aditv.Text)
                Spacer(Modifier.height(3.dp))
                androidx.compose.runtime.key(current.id) { current.content() }
            }
        }
    }
}

/** Une rubrique de la colonne de gauche : surlignée quand elle est affichée, blanche quand elle a le focus. */
@Composable
private fun RubricItem(label: String, on: Boolean, onFocus: () -> Unit, onClick: () -> Unit, modifier: Modifier) {
    val shape = RoundedCornerShape(9.dp)
    androidx.tv.material3.Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().heightIn(min = 30.dp).onFocusChanged { if (it.isFocused) onFocus() }.navSound(),
        shape = androidx.tv.material3.ClickableSurfaceDefaults.shape(shape),
        scale = androidx.tv.material3.ClickableSurfaceDefaults.scale(focusedScale = 1.04f),
        colors = androidx.tv.material3.ClickableSurfaceDefaults.colors(
            containerColor = if (on) Color.White.copy(alpha = 0.12f) else Color.Transparent,
            contentColor = if (on) Aditv.Text else Aditv.TextSecondary,
            focusedContainerColor = Aditv.Text, focusedContentColor = Aditv.OnLight,
        ),
        border = androidx.tv.material3.ClickableSurfaceDefaults.border(
            focusedBorder = androidx.tv.material3.Border(androidx.compose.foundation.BorderStroke(1.5.dp, Aditv.Accent), shape = shape, inset = (-2).dp),
        ),
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
            if (on) Box(Modifier.size(3.dp, 14.dp).background(Aditv.Accent, RoundedCornerShape(2.dp)))
            if (on) Spacer(Modifier.width(8.dp))
            Text(label, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium), maxLines = 1,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
        }
    }
}

/** Sous-titre à l'intérieur d'une rubrique. */
@Composable
private fun SubHeading(text: String) {
    Spacer(Modifier.height(8.dp))
    Text(text, style = MaterialTheme.typography.titleMedium, color = Aditv.Text)
}

/** Abonnement : compte fournisseur, catalogue local, copie vers une autre TV de la maison. */
@Composable
private fun AccountSection(session: Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val a = session.account
    val states by remember(a.id) { c.db.catalog().observeSyncStates(a.id) }.collectAsStateWithLifecycle(emptyList())
    val running by c.sync.running.collectAsStateWithLifecycle()
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var confirmSignOut by remember { mutableStateOf(false) }
    LaunchedEffect(confirmSignOut) { if (confirmSignOut) { delay(5_000); confirmSignOut = false } }

    Text("Compte fournisseur", style = MaterialTheme.typography.titleMedium, color = Aditv.Text)
    Fact("Type", if (session.isDemo) "Démo (contenu fictif, sans lecture)" else "API compatible Xtream (vérifiée à la connexion)")
    if (!session.isDemo) {
        val url = a.endpoint.toHttpUrlOrNull()
        Fact("Serveur", url?.let { "${it.scheme}://${it.host}:${it.port}" } ?: a.endpoint)
        if (url?.isHttps == false) Fact("Sécurité", "HTTP en clair accepté pour cet hôte uniquement", Aditv.Warn)
        val h = com.aditv.data.account.SubscriptionHealth.assess(a)
        Fact("Santé", h.title, when (h.level) {
            com.aditv.data.account.SubscriptionHealth.Level.OK -> Aditv.Ok
            com.aditv.data.account.SubscriptionHealth.Level.UNKNOWN -> Aditv.TextSecondary
            com.aditv.data.account.SubscriptionHealth.Level.SOON -> Aditv.Warn
            else -> Aditv.Error
        })
    }
    Fact("Statut déclaré", a.status ?: "non communiqué")
    Fact("Expiration", a.expiresAtEpochSec?.let { formatEpochDate(it) } ?: "non communiquée")
    Fact("Connexions", a.maxConnections?.let { "$it max · ${a.activeConnections ?: "?"} en cours (au dernier contrôle)" } ?: "non communiqué")
    a.statusCheckedAt?.let { Fact("Dernier contrôle", formatMillisDateTime(it)) }
    statusMessage?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary) }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton("Vérifier le statut", {
            scope.launch {
                statusMessage = try { c.accounts.refreshStatus(); "Statut mis à jour." } catch (e: ProviderError) { e.message } catch (e: Exception) { "Erreur : ${e.javaClass.simpleName}" }
            }
        })
        AditvButton(
            if (confirmSignOut) "Confirmer : effacer compte et catalogue local" else "Se déconnecter",
            { if (confirmSignOut) scope.launch { c.playback.release(); c.accounts.signOut() } else confirmSignOut = true },
        )
    }

    SubHeading("Catalogue local")
    // Deux synchronisations indépendantes : chaînes d'un côté, films et séries de l'autre.
    listOf("LIVE", "MOVIE", "SERIES").forEach { t ->
        val s = states.firstOrNull { it.type == t }
        val run = running[com.aditv.data.provider.MediaType.valueOf(t)]
        Fact(typeLabel(t), when {
            run != null -> "en cours · ${run.stage} · ${run.count} reçus"
            s == null -> "jamais synchronisé"
            s.lastError != null -> "${s.itemCount} en cache · échec le ${s.lastAttemptAt?.let(::formatMillisDateTime)} : ${s.lastError}"
            s.lastSuccessAt == null -> "aucun import terminé"
            else -> "${s.itemCount} éléments · ${s.categoryCount} catégories · ${formatMillisDateTime(s.lastSuccessAt)}"
        }, when {
            run != null -> Aditv.Accent
            s?.lastError != null || s?.itemCount == 0 || s?.lastSuccessAt == null -> Aditv.Warn
            else -> Aditv.Text
        })
        if (run == null) s?.detail?.let { d -> Text("   import : $d", style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary) }
    }
    Text("Chaînes : actualisation automatique toutes les 12 h environ (réseau requis). Films et séries : importés automatiquement une seule fois. Les titres retirés par le fournisseur sont masqués, pas supprimés. Gardez ADI TV ouvert pendant un premier import volumineux.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    val liveRunning = com.aditv.data.provider.MediaType.LIVE in running
    val vodRunning = com.aditv.data.provider.MediaType.MOVIE in running || com.aditv.data.provider.MediaType.SERIES in running
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton(if (liveRunning) "Chaînes : en cours…" else "Synchroniser les chaînes", { c.syncLiveNow() }, enabled = !liveRunning)
        AditvButton(if (vodRunning) "Films et séries : en cours…" else "Synchroniser films et séries", { c.syncVodNow() }, enabled = !vodRunning)
    }
    Text("Films et séries : jamais rechargés à chaque ouverture. Une mise à jour est proposée sur l'accueil toutes les 3 semaines (« Plus tard » la repousse de 3 jours). Les chaînes, plus légères, restent mises à jour automatiquement.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)

    if (!session.isDemo) {
        SubHeading("Copier vers une autre TV de la maison")
        TransferSection(session)
    }
}

/** Application : mise à jour, version, sauvegarde des préférences, rapports de plantage. */
@Composable
private fun AppSection(session: Session.Active) {
    UpdateCheck()
    Fact("Version", BuildConfig.VERSION_NAME + if (BuildConfig.DEBUG) " (build de test)" else "")
    Fact("Appareil", com.aditv.core.DeviceProfile.label + " · Android " + android.os.Build.VERSION.RELEASE)
    Fact("Confidentialité", "Aucune télémétrie. Accès chiffrés (Android Keystore), exclus des sauvegardes et des journaux.")
    Fact("Lecture", "Moteurs Media3 et VLC (LibVLC 3), choix Auto par défaut")
    Fact("Licences", "Polices Outfit et Inter (OFL), LibVLC (LGPL 2.1), Media3 et ZXing (Apache 2.0) : détail dans docs/VERSIONS_ET_LICENCES.md")
    SubHeading("Sauvegarde")
    BackupSection(session)
    SubHeading("Plantages")
    CrashSection()
    SubHeading("Logos des chaînes")
    LogoSection(session)
}

@Composable
private fun Fact(k: String, v: String, color: androidx.compose.ui.graphics.Color = Aditv.Text) = Row {
    Text(k, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary, modifier = Modifier.width(150.dp))
    Text(v, style = MaterialTheme.typography.bodyMedium, color = color)
}

/** Clé TMDB personnelle : chiffrée sur l'appareil, testée avant enregistrement, jamais affichée en clair. */
@Composable
private fun TmdbSection() {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    var configured by remember { mutableStateOf(c.tmdbKey.get() != null) }
    var input by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var phoneEntry by remember { mutableStateOf(false) }
    if (phoneEntry) androidx.compose.ui.window.Dialog(
        onDismissRequest = { phoneEntry = false },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
    ) {
        com.aditv.ui.common.RemoteEntryPanel(
            com.aditv.net.RemoteEntryServer.Form.TMDB,
            onReceived = { v -> v["value"]?.trim()?.takeIf { it.isNotEmpty() }?.let { input = it; message = "Clé reçue du téléphone : choisissez « Enregistrer et tester »." } },
            onClose = { phoneEntry = false },
        )
    }
    Fact("État", if (configured) "Clé configurée (chiffrée sur l'appareil)" else "Aucune clé : fiches limitées aux informations du fournisseur", if (configured) Aditv.Text else Aditv.Warn)
    Text(
        "Créez gratuitement une clé sur themoviedb.org (Paramètres du compte → API), puis saisissez la clé API (v3) ou le jeton d'accès en lecture (v4).",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary,
    )
    com.aditv.ui.common.TvTextField("Clé ou jeton TMDB", input, { input = it; message = null }, Modifier.widthIn(max = 640.dp), password = true, placeholder = if (configured) "•••••• (laisser vide pour conserver)" else "OK pour saisir")
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton(if (busy) "Vérification…" else "Enregistrer et tester", {
            val key = input.trim()
            if (key.isEmpty()) { message = "Saisissez une clé."; return@AditvButton }
            busy = true
            scope.launch {
                val test = com.aditv.data.tmdb.TmdbClient(c.http.tmdb, { key })
                message = try {
                    test.imageBaseUrl() // appel /configuration : vérifie la clé
                    c.tmdbKey.set(key); configured = true; input = ""
                    c.enrichInBackground()
                    "Clé valide et enregistrée. Enrichissement des ajouts récents en arrière-plan."
                } catch (e: com.aditv.data.tmdb.TmdbError) { e.message } catch (e: Exception) { "Erreur : ${e.javaClass.simpleName}" }
                busy = false
            }
        }, enabled = !busy)
        AditvButton("Depuis mon téléphone", { phoneEntry = true }, enabled = !busy)
        if (configured) AditvButton("Supprimer la clé", { c.tmdbKey.clear(); configured = false; message = "Clé supprimée." })
        AditvButton("Vider le cache TMDB", {
            scope.launch {
                (c.accounts.session.value as? Session.Active)?.let { c.db.metadata().deleteAutomaticMatches(it.account.id) }
                c.db.metadata().clearMetadataCache()
                message = "Cache vidé. Les choix manuels sont conservés ; leurs fiches seront rechargées à l'ouverture."
            }
        })
    }
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary) }
    Text(com.aditv.data.tmdb.TmdbClient.ATTRIBUTION, style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
}

/** Version française et qualité : pour regrouper les variantes et choisir les pistes du lecteur. */
@Composable
private fun PlaybackPrefsSection() {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val preset by c.prefs.languagePresetKey.collectAsStateWithLifecycle("vf")
    val prefs by c.prefs.variantPrefs.collectAsStateWithLifecycle(com.aditv.data.variants.VariantPrefs())
    val force by c.prefs.forceHighestBitrate.collectAsStateWithLifecycle(true)
    Text("Quand un film, une série ou une chaîne existe en plusieurs versions chez le fournisseur, ADI TV affiche et lit d'abord :",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf("vf" to "Français (VF)", "vostfr" to "VOSTFR", "vo" to "Version originale").forEach { (k, l) ->
            AditvButton(l, { scope.launch { c.prefs.setLanguagePreset(k) } }, secondaryText = if (preset == k) "●" else null)
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf(4 to "Qualité max (4K)", 3 to "1080p max", 2 to "720p max").forEach { (q, l) ->
            AditvButton(l, { scope.launch { c.prefs.setMaxQuality(q) } }, secondaryText = if (prefs.maxQuality == q) "●" else null)
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        AditvButton("Flux adaptatifs : débit max", { scope.launch { c.prefs.setForceHighestBitrate(true) } }, secondaryText = if (force) "●" else null)
        AditvButton("Adapté au réseau", { scope.launch { c.prefs.setForceHighestBitrate(false) } }, secondaryText = if (!force) "●" else null)
    }
    val matchRate by c.prefs.matchFrameRate.collectAsStateWithLifecycle(true)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        AditvButton("Fréquence de l'écran : adaptée au flux", { scope.launch { c.prefs.setMatchFrameRate(true) } }, secondaryText = if (matchRate) "●" else null)
        AditvButton("Fréquence fixe", { scope.launch { c.prefs.setMatchFrameRate(false) } }, secondaryText = if (!matchRate) "●" else null)
    }
    Text("Fréquence adaptée : l'écran passe en 50 Hz pour un match européen et en 24 Hz pour un film (mouvements plus fluides) ; un écran noir d'1 à 2 s est normal au changement. Sur Samsung, activez aussi « Signal d'entrée plus » pour la prise HDMI de la Fire TV.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    Text("La langue et la qualité sont celles annoncées dans les titres du fournisseur ; le flux réel peut différer. En cas de coupures en qualité max, essayez « Adapté au réseau » ou une limite plus basse. Le lecteur sélectionne aussi l'audio français quand le flux en contient.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
}

/** Sources du guide, actualisation, couverture et décalages. */
@Composable
private fun GuideSection(session: Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val sources by remember(session.account.id) { c.db.live().observeSources(session.account.id) }.collectAsStateWithLifecycle(emptyList())
    val status by c.epg.status.collectAsStateWithLifecycle()
    var coverage by remember { mutableStateOf<com.aditv.data.epg.Coverage?>(null) }
    var newUrl by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(sources) { coverage = c.epg.coverage(session.account.id) }
    coverage?.let { Fact("Couverture", "${it.covered} / ${it.channels} chaînes avec programmes à venir (${it.withGuideId} avec un identifiant de guide)") }
    Fact("Fuseau d'affichage", java.util.TimeZone.getDefault().id + " (appareil) · horaires stockés en UTC, changements d'heure gérés")
    if (sources.isEmpty()) Text("Aucune source : elle sera créée à la première actualisation.", style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    sources.forEach { src ->
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Fact(if (src.kind == "provider") "Fournisseur" else "Source XMLTV", buildString {
                append(src.label)
                append(if (src.enabled) "" else " (désactivée)")
                src.lastFetchAt?.let { append(" · ${src.programmeCount} programmes, ${src.channelCount} chaînes · ${formatMillisDateTime(it)}") }
                if (src.ambiguousTimes > 0) append(" · ${src.ambiguousTimes} horaires sans fuseau (fuseau du serveur appliqué)")
            }, if (src.lastError != null) Aditv.Warn else Aditv.Text)
            src.lastError?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Aditv.Warn) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AditvButton("− 30 min", { scope.launch { c.epg.setSourceOffset(src, src.offsetMinutes - 30) } })
                AditvButton("+ 30 min", { scope.launch { c.epg.setSourceOffset(src, src.offsetMinutes + 30) } }, secondaryText = if (src.offsetMinutes != 0) "décalage ${src.offsetMinutes} min" else null)
                AditvButton(if (src.enabled) "Désactiver" else "Activer", { scope.launch { c.epg.setSourceEnabled(src, !src.enabled) } })
                if (src.kind == "url") AditvButton("Retirer", { scope.launch { c.epg.removeSource(src.id) } })
            }
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        AditvButton(status ?: "Actualiser le guide", {
            scope.launch { c.refreshEpg(force = true); coverage = c.epg.coverage(session.account.id); message = "Guide actualisé." }
        }, enabled = status == null)
    }
    com.aditv.ui.common.TvTextField("Ajouter une source XMLTV (https://…)", newUrl, { newUrl = it; message = null }, Modifier.widthIn(max = 640.dp),
        keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri, placeholder = "OK pour saisir")
    AditvButton("Ajouter la source", {
        val u = newUrl.trim()
        message = when {
            !u.startsWith("https://", true) -> "Seules les adresses https:// sont acceptées pour une source ajoutée."
            else -> { scope.launch { c.epg.addUrlSource(session.account.id, u) }; newUrl = ""; "Source ajoutée : lancez « Actualiser le guide »." }
        }
    })
    Text("Le guide du fournisseur est prioritaire ; une chaîne n'utilise qu'une seule source (pas de grilles mélangées). Les chaînes sans données restent « sans guide » : rien n'est inventé. Association manuelle : fiche de la chaîne → Guide.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary) }
}

/** Équipes et compétitions suivies, délai des rappels, rappels programmés (depuis le guide uniquement). */
@Composable
private fun SportSection(session: Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val accountId = session.account.id
    val follows by remember(accountId) { c.sport.follows(accountId) }.collectAsStateWithLifecycle(emptyList())
    val reminders by remember(accountId) { c.sport.upcomingReminders(accountId) }.collectAsStateWithLifecycle(emptyList())
    val matches by c.sport.matches.collectAsStateWithLifecycle()
    val lead by c.prefs.reminderLeadMinutes.collectAsStateWithLifecycle(5)
    val followed = follows.map { it.key }.toSet()
    Text("Les matchs sont trouvés dans le guide TV (titres, catégories, chaînes de sport) sur 7 jours ; un rappel automatique est créé pour chacun. " +
        "Horaires du guide : le coup d'envoi réel peut différer. ${matches.size} programme(s) trouvé(s).",
        style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(5.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 4.dp, horizontal = 2.dp)) {
        items(com.aditv.data.sport.SportMatcher.PRESETS.size) { i ->
            val p = com.aditv.data.sport.SportMatcher.PRESETS[i]
            val on = p.key in followed
            com.aditv.ui.design.FilterChip((if (on) "✓ " else "") + p.name, on, {
                c.appScope.launch { if (on) c.sport.unfollow(accountId, p.key) else c.sport.follow(accountId, p); c.refreshSport() }
            })
        }
    }
    Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text("Rappel", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary, modifier = Modifier.width(80.dp))
        listOf(5, 10, 15, 30).forEach { m ->
            com.aditv.ui.design.FilterChip("$m min avant", lead == m, { scope.launch { c.prefs.setReminderLead(m) } })
        }
    }
    if (reminders.isEmpty()) Text("Aucun rappel programmé pour l'instant (le guide doit contenir les matchs à venir).", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextTertiary)
    reminders.take(12).forEach { r ->
        Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            Text(com.aditv.ui.sport.matchWhen(r.startUtc), style = MaterialTheme.typography.bodyMedium, color = Aditv.Accent, modifier = Modifier.width(150.dp))
            Text(r.title + " · " + r.channelName + if (r.auto) " (auto)" else "", style = MaterialTheme.typography.bodyMedium, color = Aditv.Text, maxLines = 1, modifier = Modifier.weight(1f))
            AditvButton("Supprimer", { scope.launch { c.sport.deleteReminder(r.id) } })
        }
    }
}

/** Moteur par défaut, Turbo par défaut et journal des dernières sessions (comparaison des moteurs sur la Stick). */
@Composable
private fun EngineSection() {
    val c = LocalContainer.current
    var engineDefault by remember { mutableStateOf(c.engineStore.defaultChoice) }
    var turbo by remember { mutableStateOf(c.engineStore.turboDefault) }
    var log by remember { mutableStateOf(c.engineStore.sessions()) }
    Text("Auto : Media3 d'abord, puis VLC une seule fois si Media3 refuse le format (jamais pour une panne réseau). Le choix fait dans le lecteur est mémorisé par contenu.",
        style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        com.aditv.playback.engine.EngineChoice.entries.forEach { e ->
            com.aditv.ui.design.FilterChip(e.label, engineDefault == e, { c.engineStore.defaultChoice = e; engineDefault = e })
        }
    }
    Text("Turbo : réserve de lecture étendue (60 à ${com.aditv.core.DeviceProfile.turboMaxBufferMs / 1000} s, ${com.aditv.core.DeviceProfile.turboTargetBytes / 1048576} Mo au plus)${if (com.aditv.core.DeviceProfile.backgroundDuringPlayback) "" else ", synchronisation et enrichissement en pause pendant la lecture"}. Aucun gain de débit n'est promis : comparez les interruptions ci-dessous.",
        style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        com.aditv.ui.design.FilterChip("Turbo désactivé", !turbo, { c.engineStore.turboDefault = false; turbo = false })
        com.aditv.ui.design.FilterChip("Turbo activé par défaut", turbo, { c.engineStore.turboDefault = true; turbo = true })
    }
    Text("Dernières sessions (mesures du moteur utilisé)", style = MaterialTheme.typography.labelLarge, color = Aditv.Text, modifier = Modifier.padding(top = 6.dp))
    if (log.isEmpty()) Text("Aucune session enregistrée : lisez un même contenu avec Media3 puis VLC pour comparer.", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextTertiary)
    val fmt = remember { java.text.SimpleDateFormat("d MMM HH:mm", java.util.Locale.FRANCE) }
    log.take(10).forEach { l ->
        Row {
            Text(fmt.format(java.util.Date(l.at)), style = MaterialTheme.typography.bodyMedium, color = Aditv.TextTertiary, modifier = Modifier.width(110.dp))
            Text(l.engine + if (l.turbo) " + Turbo" else "", style = MaterialTheme.typography.bodyMedium, color = Aditv.Accent, modifier = Modifier.width(110.dp))
            Text(
                listOfNotNull(
                    l.title,
                    l.startupMs?.let { "démarrage $it ms" },
                    "${l.stalls} interruption${if (l.stalls > 1) "s" else ""}",
                    l.dropped?.let { "$it images perdues" },
                    "${l.watchedSec / 60} min",
                    if (l.fallback) "bascule Auto" else null,
                    l.error?.let { "erreur : $it" },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium, color = Aditv.Text, maxLines = 1,
            )
        }
    }
    if (log.isNotEmpty()) AditvButton("Effacer le journal", { c.engineStore.clearLog(); log = emptyList() })
}

/** Export / import des préférences (sans aucun secret). */
@Composable
private fun BackupSection(session: Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    var message by remember { mutableStateOf<String?>(null) }
    Text("Sauvegarde : préférences, équipes suivies, chaînes favorites et Ma liste (jamais vos accès ni la clé TMDB), dans ${c.backup.file.path}. Récupérable avec « adb pull ».",
        style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        AditvButton("Exporter", { scope.launch { message = runCatching { "Exporté : " + c.backup.export(session.account.id).name }.getOrElse { "Export impossible : ${it.message}" } } })
        AditvButton("Importer", { scope.launch { message = runCatching { c.backup.import(session.account.id) }.getOrElse { "Import impossible : ${it.message}" }; c.refreshSport() } })
    }
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.Accent) }
}

/** Rapports de plantage enregistrés sur la Stick, lisibles sur le téléphone (QR code) pour les transmettre. */
@Composable
private fun CrashSection() {
    var reports by remember { mutableStateOf(com.aditv.core.CrashReporter.reports()) }
    var shown by remember { mutableStateOf<String?>(null) }
    shown?.let { text ->
        androidx.compose.ui.window.Dialog(
            onDismissRequest = { shown = null },
            properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
        ) {
            com.aditv.ui.common.RemoteEntryPanel(
                com.aditv.net.RemoteEntryServer.Form.report(text), onReceived = {}, onClose = { shown = null },
                heading = "Lire le rapport sur mon téléphone",
            )
        }
    }
    var viewing by remember { mutableStateOf<String?>(null) }
    viewing?.let { CrashReportViewer(it, onClose = { viewing = null }) }
    if (reports.isEmpty()) {
        Fact("État", "Aucun plantage enregistré.")
        return
    }
    Fact("Enregistrés", "${reports.size} (les 5 derniers sont conservés)", Aditv.Warn)
    Text(
        "Le plus simple : choisissez un rapport pour l'afficher sur la TV, puis photographiez chaque page avec votre téléphone (la 1re page résume l'essentiel). " +
            "Ou ouvrez-les sur le téléphone pour copier le texte (même Wi-Fi que la TV). Aucun accès ni adresse de flux n'y figure.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary,
    )
    // Le plus récent d'abord : un bouton par rapport, affiché en plein écran sur la TV.
    reports.take(3).forEach { r -> AditvButton(r.title, { viewing = r.text }, secondaryText = "Afficher sur la TV") }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton("Voir sur mon téléphone (QR code)", { shown = reports.joinToString("\n\n==========\n\n") { it.text } })
        AditvButton("Effacer les rapports", { com.aditv.core.CrashReporter.clear(); reports = emptyList() })
    }
}


/** FootAdi : clé API-Football (matchs, 100 requêtes/jour) et clé football-data.org (classements), chiffrées, testées, saisissables par QR code. */
@Composable
private fun FootballSection() {
    val c = LocalContainer.current
    KeyBlock(
        store = c.footballKey, form = com.aditv.net.RemoteEntryServer.Form.FOOTBALL, fieldLabel = "Clé API-Football",
        missing = "Aucune clé : FootAdi n'affiche pas de matchs",
        help = "Créez un compte gratuit sur api-football.com et copiez votre clé (« API Key »). Matchs, écussons, scores, buteurs et compositions viennent de ce service ; les chaînes qui diffusent sont retrouvées dans votre guide TV.",
        check = { key -> com.aditv.data.football.FootballClient(c.http.tmdb, { key }).check() },
    )
    Spacer(Modifier.height(10.dp))
    Text("Classements", style = MaterialTheme.typography.titleMedium, color = Aditv.Text)
    KeyBlock(
        store = c.footballDataKey, form = com.aditv.net.RemoteEntryServer.Form.FOOTBALL_DATA, fieldLabel = "Clé football-data.org",
        missing = "Aucune clé : classements indisponibles avec l'offre gratuite d'API-Football",
        help = "L'offre gratuite d'API-Football ne donne pas les classements de la saison en cours. Inscrivez-vous gratuitement sur football-data.org : la clé (« API Token ») arrive par e-mail. Couvre Ligue 1, Premier League, LaLiga, Serie A, Bundesliga et Ligue des champions.",
        check = { key -> com.aditv.data.football.FootballDataClient(c.http.tmdb, { key }).check() },
    )
}

/** Clé d'un service (chiffrée) : saisie à la télécommande ou par QR code, test à l'enregistrement, suppression. */
@Composable
private fun KeyBlock(
    store: com.aditv.data.football.FootballKeyStore, form: com.aditv.net.RemoteEntryServer.Form, fieldLabel: String,
    missing: String, help: String, check: suspend (String) -> String,
) {
    val scope = rememberCoroutineScope()
    var configured by remember { mutableStateOf(store.get() != null) }
    var input by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var phoneEntry by remember { mutableStateOf(false) }
    if (phoneEntry) androidx.compose.ui.window.Dialog(
        onDismissRequest = { phoneEntry = false },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
    ) {
        com.aditv.ui.common.RemoteEntryPanel(form,
            onReceived = { v -> v["value"]?.trim()?.takeIf { it.isNotEmpty() }?.let { input = it; message = "Clé reçue du téléphone : choisissez « Enregistrer et tester »." } },
            onClose = { phoneEntry = false })
    }
    Fact("État", if (configured) "Clé configurée (chiffrée sur l'appareil)" else missing, if (configured) Aditv.Text else Aditv.Warn)
    Text(help, style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    com.aditv.ui.common.TvTextField(fieldLabel, input, { input = it; message = null }, Modifier.widthIn(max = 640.dp), password = true, placeholder = if (configured) "•••••• (laisser vide pour conserver)" else "OK pour saisir")
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton(if (busy) "Vérification…" else "Enregistrer et tester", {
            val key = input.trim()
            if (key.isEmpty()) { message = "Saisissez une clé."; return@AditvButton }
            busy = true
            scope.launch {
                message = try {
                    val status = check(key)
                    store.set(key); configured = true; input = ""
                    status
                } catch (e: com.aditv.data.football.FootballError) { e.message } catch (e: Exception) { "Erreur : ${e.javaClass.simpleName}" }
                busy = false
            }
        }, enabled = !busy)
        AditvButton("Depuis mon téléphone", { phoneEntry = true }, enabled = !busy)
        if (configured) AditvButton("Supprimer la clé", { store.clear(); configured = false; message = "Clé supprimée." })
    }
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary) }
}

/** Profils : chacun sa liste, sa progression, ses favoris et sa dernière chaîne. Le catalogue et l'abonnement sont communs. */
@Composable
private fun ProfilesSection() {
    val profiles by com.aditv.data.profile.Profiles.list.collectAsState()
    val active by com.aditv.data.profile.Profiles.active.collectAsState()
    var name by remember { mutableStateOf("") }
    var renaming by remember { mutableStateOf<String?>(null) }
    Text("Chaque profil a sa propre liste, sa progression (« Reprendre ») et ses chaînes favorites. Avec plusieurs profils, ADI TV demande « Qui regarde ? » au démarrage.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    profiles.forEach { p ->
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            com.aditv.ui.profile.Avatar(p, 30.dp)
            Text(p.name + if (p.id == active) "  · actif" else "", style = MaterialTheme.typography.bodyLarge, color = if (p.id == active) Aditv.Text else Aditv.TextSecondary, modifier = Modifier.widthIn(min = 160.dp))
            if (p.id != active) AditvButton("Utiliser", { com.aditv.data.profile.Profiles.select(p.id) })
            AditvButton("Renommer", { renaming = p.id; name = p.name })
            if (p.id != com.aditv.data.profile.Profiles.MAIN) AditvButton("Supprimer", { com.aditv.data.profile.Profiles.remove(p.id) })
        }
    }
    com.aditv.ui.common.TvTextField(if (renaming != null) "Nouveau nom" else "Nom du nouveau profil", name, { name = it }, Modifier.widthIn(max = 420.dp), placeholder = "OK pour saisir")
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AditvButton(if (renaming != null) "Renommer" else "Ajouter un profil", {
            val n = name.trim(); if (n.isEmpty()) return@AditvButton
            renaming?.let { com.aditv.data.profile.Profiles.rename(it, n) } ?: com.aditv.data.profile.Profiles.add(n)
            name = ""; renaming = null
        })
        if (renaming != null) AditvButton("Annuler", { name = ""; renaming = null })
    }
}

/** Au lancement : l'accueil, ou directement la dernière chaîne regardée (comme une box TV) ; logo animé d'ouverture. */
@Composable
private fun StartupSection() {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val onLast by c.prefs.startOnLastChannel.collectAsState(false)
    Text("Au lancement d'ADI TV :", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        com.aditv.ui.design.FilterChip("Accueil", !onLast, { scope.launch { c.prefs.setStartOnLastChannel(false) } })
        com.aditv.ui.design.FilterChip("Dernière chaîne regardée", onLast, { scope.launch { c.prefs.setStartOnLastChannel(true) } })
    }
    Text("Avec « Dernière chaîne », le direct démarre tout seul sur la dernière chaîne du profil ; Retour ramène à l'accueil.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextTertiary)
    SubHeading("Ouverture")
    val introImage by c.prefs.introImageEnabled.collectAsStateWithLifecycle(true)
    val introSound by c.prefs.introSoundEnabled.collectAsStateWithLifecycle(true)
    Text("Logo animé de 2,4 s au démarrage à froid ; n'attend jamais le réseau, toute touche le passe. Animations réduites du système : version courte.",
        style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        AditvButton("Ouverture animée", { scope.launch { c.prefs.setIntroImage(!introImage) } }, secondaryText = if (introImage) "Activée" else "Désactivée")
        AditvButton("Son de l'ouverture", { scope.launch { c.prefs.setIntroSound(!introSound) } }, secondaryText = if (introSound) "Activé" else "Désactivé")
    }
}

/** Thème, « Toujours là ? », écran de veille et météo, taille du texte, animations, son de navigation. */
@Composable
private fun ComfortSection() {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    val themeMode by c.prefs.themeMode.collectAsState("cinema")
    Text("Thème :", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf("cinema" to "Cinéma (noir bleuté)", "oled" to "Nuit OLED (noir pur)", "auto" to "Automatique : OLED le soir (20 h – 7 h)").forEach { (k, l) ->
            com.aditv.ui.design.FilterChip(l, themeMode == k, { scope.launch { c.prefs.setThemeMode(k) } })
        }
    }
    val pauseH by c.prefs.autoPauseHours.collectAsState(3)
    Text("« Toujours là ? » : pause automatique d'un film ou d'une chaîne après, sans toucher la télécommande :", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf(0 to "Jamais", 2 to "2 h", 3 to "3 h", 4 to "4 h").forEach { (h, l) ->
            com.aditv.ui.design.FilterChip(l, pauseH == h, { scope.launch { c.prefs.setAutoPauseHours(h) } })
        }
    }
    val saverMin by c.prefs.screensaverMinutes.collectAsState(3)
    Text("Écran de veille cinéma (grands visuels du catalogue, heure) après :", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf(0 to "Jamais", 3 to "3 min", 5 to "5 min", 10 to "10 min").forEach { (m, l) ->
            com.aditv.ui.design.FilterChip(l, saverMin == m, { scope.launch { c.prefs.setScreensaverMinutes(m) } })
        }
    }
    val city by c.prefs.weatherCity.collectAsState("")
    com.aditv.ui.common.TvTextField("Ville pour la météo de l'écran de veille (vide = sans météo)", city, { v -> scope.launch { c.prefs.setWeatherCity(v) } },
        Modifier.widthIn(max = 420.dp), placeholder = "ex. Paris, Dakar…")
    Text("Météo Open-Meteo (gratuit, sans compte) : seul le nom de la ville est envoyé. Le prochain match de vos équipes s'affiche aussi sur l'écran de veille.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextTertiary)
    val scale by c.prefs.textScalePercent.collectAsStateWithLifecycle(100)
    val reduce by c.prefs.reduceMotionPref.collectAsStateWithLifecycle(false)
    val navSound by c.prefs.navSoundEnabled.collectAsStateWithLifecycle(true)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text("Taille du texte", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary, modifier = Modifier.width(120.dp))
        listOf(100 to "Normale", 115 to "Grande", 130 to "Très grande").forEach { (v, l) ->
            com.aditv.ui.design.FilterChip(l, scale == v, { scope.launch { c.prefs.setTextScale(v) } })
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text("Animations", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary, modifier = Modifier.width(120.dp))
        com.aditv.ui.design.FilterChip("Normales", !reduce, { scope.launch { c.prefs.setReduceMotion(false) } })
        com.aditv.ui.design.FilterChip("Réduites", reduce, { scope.launch { c.prefs.setReduceMotion(true) } })
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text("Son de navigation", style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary, modifier = Modifier.width(120.dp))
        com.aditv.ui.design.FilterChip("Activé", navSound, { scope.launch { c.prefs.setNavSound(true) } })
        com.aditv.ui.design.FilterChip("Désactivé", !navSound, { scope.launch { c.prefs.setNavSound(false) } })
    }
}

/** Recherche manuelle d'une mise à jour (Réglages → Application). */
@Composable
private fun UpdateCheck() {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<String?>(null) }
    var found by remember { mutableStateOf<com.aditv.data.update.UpdateInfo?>(null) }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        AditvButton("Rechercher une mise à jour", {
            status = "Recherche…"
            scope.launch {
                val r = runCatching { c.updater.check() }
                found = r.getOrNull()
                status = when {
                    r.isFailure -> "Impossible de vérifier (réseau)."
                    found == null -> "ADI TV est à jour (${com.aditv.BuildConfig.VERSION_NAME})."
                    else -> null
                }
            }
        })
        status?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.TextSecondary) }
    }
    found?.let { com.aditv.ui.update.UpdateDialog(it, onClose = { found = null }) }
}

/** Envoie abonnement + clés à une autre TV de la maison (qui affiche « Recevoir d'une autre TV » sur son écran de connexion). */
@Composable
private fun TransferSection(session: com.aditv.data.Session.Active) {
    val c = LocalContainer.current
    val scope = rememberCoroutineScope()
    var address by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    Text("Pour vos propres TV uniquement (ce sont VOS accès). Sur l'autre Fire TV : installez ADI TV, puis sur l'écran de connexion choisissez « Recevoir d'une autre TV » : elle affiche une adresse et un code. Saisissez-les ici. Les deux TV doivent être sur le même Wi-Fi.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        com.aditv.ui.common.TvTextField("Adresse affichée (ex. 192.168.1.20:41234)", address, { address = it; message = null }, Modifier.widthIn(max = 360.dp), placeholder = "OK pour saisir")
        com.aditv.ui.common.TvTextField("Code", pin, { pin = it.filter(Char::isDigit).take(4); message = null }, Modifier.widthIn(max = 140.dp), placeholder = "4 chiffres")
    }
    AditvButton(if (busy) "Envoi…" else "Envoyer abonnement et clés", {
        if (pin.length != 4) { message = "Saisissez le code à 4 chiffres affiché sur l'autre TV."; return@AditvButton }
        busy = true
        scope.launch {
            message = try {
                val secret = session.account.secretRef?.let { c.secrets.get(it) }
                com.aditv.net.ConfigTransfer.send(address, pin, com.aditv.net.ConfigTransfer.Payload(
                    session.account.endpoint, secret?.username, secret?.password, c.tmdbKey.get(), c.footballKey.get(), c.footballDataKey.get(),
                ))
            } catch (e: Exception) { "Autre TV injoignable (même Wi-Fi ? écran « Recevoir » toujours ouvert ?)." }
            busy = false
        }
    }, enabled = !busy)
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.Text) }
}

/** Télécommande sur le téléphone : QR code + adresse + code ; reste active jusqu'à l'arrêt (ou 3 h sans usage). */
@Composable
private fun PhoneRemoteSection() {
    val scope = rememberCoroutineScope()
    val ready by com.aditv.ui.remote.PhoneRemote.ready.collectAsState()
    val note by com.aditv.ui.remote.PhoneRemote.note.collectAsState()
    Text("Pilotez ADI TV depuis votre téléphone (même Wi-Fi) : flèches, OK, retour, lecture, chaînes, volume, et recherche au clavier. Rien ne passe par Internet ; aucune application à installer.",
        style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
    val r = ready
    if (r == null) {
        AditvButton("Activer la télécommande", { scope.launch(kotlinx.coroutines.Dispatchers.IO) { com.aditv.ui.remote.PhoneRemote.start() } })
        note?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Aditv.Warn) }
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(24.dp), verticalAlignment = Alignment.CenterVertically) {
            com.aditv.ui.common.QrCode(r.url, Modifier.size(170.dp))
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("1. Scannez le QR code avec l'appareil photo du téléphone.", style = MaterialTheme.typography.bodyMedium, color = Aditv.Text)
                Text("2. Astuce : « Ajouter à l'écran d'accueil » pour l'avoir comme une appli.", style = MaterialTheme.typography.bodyMedium, color = Aditv.Text)
                Text("Sans QR code : ${r.shortUrl}  puis le code  ${r.pin}", style = MaterialTheme.typography.bodyMedium, color = Aditv.Accent)
                Text("Reste active jusqu'à l'arrêt, ou 3 h sans utilisation. 5 codes faux l'arrêtent.", style = MaterialTheme.typography.bodySmall, color = Aditv.TextTertiary)
                AditvButton("Arrêter la télécommande", { com.aditv.ui.remote.PhoneRemote.stop() })
            }
        }
    }
}
