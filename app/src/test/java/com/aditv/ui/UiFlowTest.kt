package com.aditv.ui

import android.graphics.Bitmap
import android.os.Looper
import java.time.Duration
import org.robolectric.Shadows.shadowOf
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Before
import org.junit.Assert.assertEquals
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.aditv.MainActivity
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Parcours réel de l'interface (Compose exécuté par Robolectric) à 1920×1080 :
 * connexion → mode démo → accueil → menu (mémoire de sélection) → films → fiche → retour → paramètres.
 * Ne remplace pas la validation sur Fire TV (performances, télécommande physique, IME Amazon).
 */
@OptIn(ExperimentalTestApi::class)
abstract class UiFlowBase(private val screenshots: Boolean) {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()

    private val outDir = File(System.getProperty("aditv.screens", "build/screens")).apply { mkdirs() }

    private fun shot(name: String) {
        rule.waitForIdle()
        if (!screenshots) return
        val bmp = rule.onRoot().captureToImage().asAndroidBitmap()
        File(outDir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** Le looper principal Robolectric est en pause : on avance son horloge pendant l'attente (delay, debounce). */
    private fun waitText(text: String, timeoutMs: Long = 20_000) = try {
        rule.waitUntil(timeoutMs) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
            rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    } catch (e: Throwable) { shot("echec_attente"); throw AssertionError("Texte attendu absent : « $text »", e) }

    /** Touche Retour de la télécommande : passe par le gestionnaire Retour de l'activité, comme sur l'appareil. */
    private fun back() {
        rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(300))
        rule.waitForIdle()
    }

    private fun key(k: Key, times: Int = 1) = repeat(times) {
        rule.onRoot().performKeyInput { pressKey(k) }
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(800))
        rule.waitForIdle()
    }

    /** Une Fire TV démarre hors mode tactile : on reproduit cet état avant de relancer l'activité. */
    @Before fun remoteMode() {
        com.aditv.ui.intro.IntroGate.enabled = false
        kotlinx.coroutines.runBlocking { AppPrefsReset.reset() }
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        rule.activityRule.scenario.recreate()
    }

    private fun press(text: String) { node(text).performSemanticsAction(SemanticsActions.OnClick); rule.waitForIdle() }

    private fun node(text: String): SemanticsNodeInteraction = rule.onNode(hasText(text), useUnmergedTree = false)

    private fun focusedDump(): String = rule.onAllNodes(androidx.compose.ui.test.isFocused(), useUnmergedTree = true)
        .fetchSemanticsNodes().joinToString { it.config.toString().take(160) + " @" + it.boundsInRoot }

    /** Au moins un nœud portant ce texte a le focus (un même libellé peut apparaître dans le menu et l'écran). */
    private fun assertFocused(text: String): Unit = try {
        val focused = rule.onAllNodes((hasText(text) or androidx.compose.ui.test.hasContentDescription(text)) and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes()
        if (focused.isEmpty()) throw AssertionError("« $text » n'a pas le focus") else Unit
    } catch (e: AssertionError) { shot("echec_focus_" + text.take(12)); throw AssertionError("Focus actuel : " + focusedDump(), e) }

    /** ↑ jusqu'à ce que l'élément portant ce texte ait le focus (8 essais au plus). */
    private fun upUntil(text: String) {
        var n = 0
        while (n++ < 8 && rule.onAllNodes((hasText(text) or androidx.compose.ui.test.hasContentDescription(text)) and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().isEmpty()) key(Key.DirectionUp)
        assertFocused(text)
    }

    private fun waitGone(text: String) = rule.waitUntil(5_000) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
        rule.onAllNodesWithText(text).fetchSemanticsNodes().isEmpty()
    }

    @Test fun demoJourneyWithRemote() {
        waitText("Connectez votre abonnement")
        // Focus initial sur le premier champ, visible sans toucher l'écran.
        rule.waitUntil(5_000) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
            rule.onAllNodes(androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().any { n -> n.boundsInRoot.top in 150f..400f }
        }
        shot("01_connexion")

        // HTTP sans consentement : avertissement explicite avant toute requête.
        press("Tester la connexion")
        waitText("Renseignez l'identifiant")

        press("Essayer le mode démo")
        waitText("Regarder")
        // Focus initial sur l'action principale du carrousel.
        assertFocused("Regarder")
        shot("02_accueil")

        // ↑ : la barre de navigation, sur la rubrique active ; ↓ : retour exact sur l'élément quitté.
        key(Key.DirectionUp)
        assertFocused("Accueil")
        shot("03_menu")
        key(Key.DirectionDown)
        assertFocused("Regarder")
        // Rangées : ↓ descend dans les vignettes, Retour remonte sur la barre (rubrique active).
        key(Key.DirectionDown, 2)
        shot("03b_accueil_rangees")
        back()
        assertFocused("Accueil")

        // Films : puces de catégories, grille alignée (barre : Accueil · Films · Séries · En direct).
        key(Key.DirectionRight)
        assertFocused("Films")
        key(Key.DirectionCenter)
        // Direction cinéma : vedette en haut, une rangée par catégorie ; ↑ « Tout parcourir » ouvre la grille.
        waitText("Ajouts récents")
        shot("04_films")
        upUntil("Tout parcourir")
        key(Key.DirectionCenter)
        waitText("Tous les films")
        assertFocused("Tous les films")
        waitText("Les Grands Fleuves") // le plus récent en premier
        key(Key.DirectionRight)
        assertFocused("Thrillers")
        key(Key.DirectionCenter)
        waitText("Fjord noir")
        shot("04b_films_grille")

        // Grille → fiche.
        key(Key.DirectionDown)
        key(Key.DirectionCenter)
        waitText("Lecture indisponible (démo)")
        assertFocused("Lecture indisponible (démo)")
        waitText("Ajoutez votre clé TMDB")
        shot("05_fiche")

        // → puis OK : ajout à Ma liste (bouton rond, libellé affiché au focus).
        key(Key.DirectionRight)
        waitText("Ajouter à Ma liste")
        key(Key.DirectionCenter)
        waitText("Dans Ma liste")

        // Retour système : la fiche se ferme, retour sur la grille Films.
        back()
        waitGone("Lecture indisponible (démo)")
        waitText("Fjord noir")

        // Retour : grille → Films ; ↑ jusqu'à la barre (sur Films) ; → Séries, En direct, FootAdi, Ma liste (signet).
        back()
        waitText("Ajouts récents")
        upUntil("Films")
        key(Key.DirectionRight, 4)
        // Icône « signet » : libellé porté par la description (pas de texte affiché).
        assertEquals(1, rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("Ma liste") and androidx.compose.ui.test.isFocused(), useUnmergedTree = false).fetchSemanticsNodes().size
            + rule.onAllNodes(androidx.compose.ui.test.isFocused() and androidx.compose.ui.test.hasAnyDescendant(androidx.compose.ui.test.hasContentDescription("Ma liste"))).fetchSemanticsNodes().size)
        key(Key.DirectionCenter)
        waitText("Chaînes favorites")
        shot("06_ma_liste")

        // En direct : liste des chaînes + aperçu (programmes fictifs de la démo) ; → Regarder → Guide TV.
        key(Key.DirectionUp)
        key(Key.DirectionLeft, 2)
        assertFocused("En direct")
        key(Key.DirectionCenter)
        // Familles à gauche (Ligue des champions, Sport France…), chaînes au centre, programme à droite.
        waitText("Ligue des champions")
        // Démo : chaînes fictives sans pays → « Autres pays ».
        var k = 0
        while (k++ < 6 && rule.onAllNodes(hasText("Autres pays") and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().isEmpty()) key(Key.DirectionDown)
        key(Key.DirectionCenter)
        waitText("fictif n°")
        waitText("Guide TV")
        shot("07_direct")
        key(Key.DirectionRight)
        key(Key.DirectionRight)
        assertFocused("Regarder")
        key(Key.DirectionRight)
        assertFocused("Guide TV")
        key(Key.DirectionCenter)
        waitText("Couverture")
        waitText("Parcourir")
        shot("07b_guide")
        key(Key.DirectionCenter)
        waitText("Fiche de la chaîne")
        shot("08_programme")
        back()
        waitGone("Fiche de la chaîne")
        back()
        waitGone("Parcourir")

        // Recherche : clavier à l'écran ; une seule carte par chaîne (variantes regroupées).
        back()
        assertFocused("En direct")
        // FootAdi (démo : matchs fictifs) : jours, matchs par compétition, chaîne qui diffuse.
        key(Key.DirectionRight)
        assertFocused("FootAdi")
        key(Key.DirectionCenter)
        waitText("Aujourd'hui")
        waitText("Lions de Paris")
        waitText("OÙ REGARDER DANS VOTRE ABONNEMENT")
        key(Key.DirectionDown)
        assertFocused("Lions de Paris")
        key(Key.DirectionUp)
        assertFocused("Aujourd'hui")
        key(Key.DirectionDown)
        waitText("Voir les compositions")
        shot("17_footadi")
        // Compositions (démo) : → vers le panneau, ↓ jusqu'au bouton, OK ; Retour ferme.
        key(Key.DirectionRight)
        var c = 0
        while (c++ < 8 && rule.onAllNodes(hasText("Voir les compositions") and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().isEmpty()) key(Key.DirectionDown)
        key(Key.DirectionCenter)
        waitText("Joueur 11")
        waitText("Entr. Coach Paris")
        shot("17b_compositions")
        back()
        waitGone("Fermer")
        // Fermeture : retour sur la ligne du match.
        assertFocused("Lions de Paris")
        // Classements : ↑ vers les jours, → jusqu'à « Classements », OK.
        key(Key.DirectionUp)
        var k2 = 0
        while (k2++ < 10 && rule.onAllNodes(hasText("🏆 Classements") and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().isEmpty()) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("PTS")
        waitText("Étoile de l'Est")
        shot("17c_classements")
        key(Key.DirectionUp, 2)
        upUntil("FootAdi")
        key(Key.DirectionLeft, 5)
        key(Key.DirectionCenter)
        waitText("Saisissez au moins 2 caractères")
        listOf("i", "n", "f", "o").forEach { press(it) }
        waitText("Info 24 (démo)")
        assertEquals("variantes regroupées", 1, rule.onAllNodes(hasText("Info 24 (démo)", substring = true) and androidx.compose.ui.test.hasClickAction()).fetchSemanticsNodes().size)
        shot("09_recherche")

        // Réglages : ↑ vers la barre (Recherche, à gauche), puis → jusqu'à Réglages (dernière icône).
        key(Key.DirectionUp, 2)
        key(Key.DirectionRight, 7)
        key(Key.DirectionCenter)
        // Réglages en deux colonnes (comme sur la Samsung) : rubriques à gauche, « Abonnement » affichée à droite.
        waitText("RUBRIQUES")
        waitText("Compte fournisseur")
        waitText("éléments")
        assertFocused("Abonnement")
        shot("10_reglages")

        // Retour : barre → Accueil → barre → « Quitter ADITV ? » ; Retour referme la question.
        back(); back()
        // Retour jusqu'à la question (contenu → barre → « Quitter ADI TV ? »).
        var tries = 0
        while (tries++ < 4 && rule.onAllNodesWithText("Quitter ADI TV ?").fetchSemanticsNodes().isEmpty()) back()
        waitText("Quitter ADI TV ?")
        shot("11_quitter")
        back()
        waitGone("Quitter ADI TV ?")
    }

    /** Ouverture : logo animé au démarrage à froid, puis l'application (sans attendre le réseau). */
    @Test fun introThenApp() {
        com.aditv.ui.intro.IntroGate.played = false
        com.aditv.ui.intro.IntroGate.enabled = true
        rule.mainClock.autoAdvance = false
        rule.activityRule.scenario.recreate()
        // Horloge de composition pilotée : étapes de l'ouverture (montée, impact, reflet, fin) calées sur le son de 4,36 s.
        var t = 0
        listOf(250 to "00_ouverture_1_montee", 850 to "00_ouverture", 1_700 to "00_ouverture_3_reflet", 3_700 to "00_ouverture_4_fin").forEach { (at, name) ->
            while (t < at) { rule.mainClock.advanceTimeBy(50); shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); t += 50 }
            if (screenshots) {
                val bmp = rule.onRoot().captureToImage().asAndroidBitmap()
                File(outDir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
        rule.mainClock.autoAdvance = true
        waitText("Connectez votre abonnement")
        rule.waitUntil(5_000) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); com.aditv.ui.intro.IntroGate.played }
        com.aditv.ui.intro.IntroGate.enabled = false
    }


    /** Connexion : saisie depuis le téléphone (QR code), accès reçus dans les champs, focus sur « Tester la connexion ». */
    @Test fun phoneEntryFillsLogin() {
        com.aditv.net.RemoteEntryServer.addressProvider = { java.net.InetAddress.getLoopbackAddress() }
        try {
            waitText("Connectez votre abonnement")
            press("Saisir depuis mon téléphone (QR code)")
            waitText("puis tapez le code")
            shot("16_saisie_telephone")
            val texts = rule.onAllNodes(androidx.compose.ui.test.SemanticsMatcher("tout") { true }, useUnmergedTree = true)
                .fetchSemanticsNodes().flatMap { it.config.getOrElse(androidx.compose.ui.semantics.SemanticsProperties.Text) { emptyList() } }.map { it.text }
            val base = texts.first { it.startsWith("http://127.0.0.1:") }
            val pin = texts.first { it.matches(Regex("\\d{4}")) }
            val http = okhttp3.OkHttpClient()
            val form = http.newCall(okhttp3.Request.Builder().url(base + "?pin=" + pin).build()).execute().use { it.body.string() }
            val token = Regex("name=\"t\" value=\"([0-9a-f]+)\"").find(form)!!.groupValues[1]
            val body = okhttp3.FormBody.Builder().add("t", token).add("server", "http://exemple.test:8080").add("username", "depuis-le-tel").add("password", "secret").build()
            http.newCall(okhttp3.Request.Builder().url(base).post(body).build()).execute().use { assertEquals(200, it.code) }
            waitGone("puis tapez le code")
            waitText("depuis-le-tel")
            assertFocused("Tester la connexion")
        } finally {
            com.aditv.net.RemoteEntryServer.addressProvider = com.aditv.net.RemoteEntryServer::localAddress
        }
    }

    /** Réglages → Sport : équipes demandées suivies d'office, délai, rappels. */
    @Test fun sportSettings() {
        waitText("Connectez votre abonnement")
        press("Essayer le mode démo")
        waitText("Regarder")
        key(Key.DirectionUp)
        key(Key.DirectionRight, 6)
        key(Key.DirectionCenter)
        waitText("RUBRIQUES")
        // Rubrique FootAdi (8e) : clés, puis équipes suivies et rappels.
        key(Key.DirectionDown, 7)
        assertFocused("FootAdi")
        // Les équipes demandées sont suivies d'office (coche).
        waitText("✓ FC Barcelone"); waitText("✓ Aston Villa")
        // → dans le panneau, ↓ jusqu'à la rangée des équipes, → jusqu'au Sénégal (coché), puis ← jusqu'à FC Barcelone.
        key(Key.DirectionRight)
        fun focusedHas(t: String) = rule.onAllNodes(hasText(t, substring = true) and androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().isNotEmpty()
        var n = 0
        while (n++ < 20 && !focusedHas("✓ ")) key(Key.DirectionDown)
        n = 0
        while (n++ < 8 && !focusedHas("Sénégal")) key(Key.DirectionRight)
        assertFocused("✓ Sénégal")
        n = 0
        while (n++ < 8 && !focusedHas("FC Barcelone")) key(Key.DirectionLeft)
        assertFocused("✓ FC Barcelone")
        shot("14_reglages_sport")
    }

    /** Thème Nuit OLED : le fond de l'appli doit devenir noir pur (demande d'Adama : « je ne vois pas de noir pur »). */
    @Test fun oledThemeIsPureBlack() {
        org.junit.Assume.assumeTrue(screenshots) // capture pixel indisponible sous API 25 (Robolectric)
        waitText("Connectez votre abonnement")
        press("Essayer le mode démo")
        waitText("Regarder")
        val app = rule.activity.application as com.aditv.AditvApp
        kotlinx.coroutines.runBlocking { app.container.prefs.setThemeMode("oled") }
        rule.waitUntil(5_000) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100)); com.aditv.ui.theme.Aditv.theme == com.aditv.ui.theme.ThemeKind.OLED }
        rule.waitForIdle()
        shot("18_theme_oled")
        val bmp = rule.onRoot().captureToImage().asAndroidBitmap()
        // Coin bas droit (fond, hors visuels) : noir pur attendu.
        val px = bmp.getPixel(bmp.width - 10, bmp.height - 10)
        val rgb = Triple(android.graphics.Color.red(px), android.graphics.Color.green(px), android.graphics.Color.blue(px))
        System.err.println("OLED pixel = $rgb")
        kotlinx.coroutines.runBlocking { app.container.prefs.setThemeMode("cinema") }
        org.junit.Assert.assertTrue("fond non noir : $rgb", rgb.first <= 6 && rgb.second <= 6 && rgb.third <= 6)
    }

    /** Fiche série (saisons, épisodes) depuis l'onglet Séries. */
    @Test fun seriesDetailWithEpisodes() {
        waitText("Connectez votre abonnement")
        press("Essayer le mode démo")
        waitText("Regarder")
        key(Key.DirectionUp)
        key(Key.DirectionRight, 2)
        assertFocused("Séries")
        key(Key.DirectionCenter)
        waitText("Ajouts récents")
        rule.waitUntil(5_000) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50)); rule.onAllNodes(androidx.compose.ui.test.isFocused()).fetchSemanticsNodes().any { it.boundsInRoot.top > 500f } }
        key(Key.DirectionCenter)
        waitText("SÉRIE")
        waitText("Saison 1")
        shot("12_fiche_serie")
        key(Key.DirectionDown)
        shot("13_episodes")
    }

}

/** Android 15 avec rendu natif : génère les captures de design/captures-app/. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class UiFlowTest : UiFlowBase(screenshots = true)

/** Android 7.1 (API 25) = Fire OS 6 de la Fire TV Stick 4K 1re génération. Même parcours, sans capture. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [25], qualifiers = "w960dp-h540dp-land-xhdpi")
class UiFlowFireOs6Test : UiFlowBase(screenshots = false)

/** Les préférences DataStore survivent d'un test à l'autre dans le même processus : valeurs par défaut avant chaque parcours. */
object AppPrefsReset {
    suspend fun reset() {
        val p = com.aditv.data.prefs.AppPrefs(androidx.test.core.app.ApplicationProvider.getApplicationContext())
        p.setTextScale(100); p.setReduceMotion(false); p.setReminderLead(5); p.clearSportSeeded()
        com.aditv.ui.settings.SettingsMemory.rubric = "abo" // rubrique des Réglages gardée en mémoire d'un test à l'autre
    }
}
