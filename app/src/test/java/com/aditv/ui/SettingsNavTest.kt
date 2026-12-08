package com.aditv.ui

import android.os.Looper
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.pressKey
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.aditv.MainActivity
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Réglages rangés comme sur la Samsung : rubriques à gauche, rubrique choisie à droite.
 * Le focus sur une rubrique l'affiche ; OK ou → entre dans le panneau ; ← ou Retour revient sur la rubrique.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [25], qualifiers = "w960dp-h540dp-xhdpi")
class SettingsNavTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()

    /** Rubrique → titre affiché en tête du panneau (en capitales) et un texte propre à ce panneau. */
    private val rubrics = listOf(
        Triple("Abonnement", "ABONNEMENT", "Compte fournisseur"),
        Triple("Profils", "PROFILS", "Ajouter un profil"),
        Triple("Lecture", "LECTURE : LANGUE, QUALITÉ ET MOTEUR", "Moteur de lecture, Turbo et diagnostic"),
        Triple("Démarrage", "DÉMARRAGE", "Au lancement d'ADI TV"),
        Triple("Thème et confort", "THÈME ET CONFORT", "Taille du texte"),
        Triple("Affiches (TMDB)", "AFFICHES ET INFORMATIONS (TMDB)", "Clé ou jeton TMDB"),
        Triple("Guide TV", "GUIDE TV", "Actualiser le guide"),
        Triple("FootAdi", "FOOTADI : MATCHS, SCORES ET ÉQUIPES SUIVIES", "Équipes suivies et rappels"),
        Triple("Télécommande", "TÉLÉCOMMANDE SUR LE TÉLÉPHONE", "Pilotez ADI TV depuis votre téléphone"),
        Triple("Application", "APPLICATION", "Rechercher une mise à jour"),
    )

    @Before fun setUp() {
        com.aditv.ui.intro.IntroGate.enabled = false
        kotlinx.coroutines.runBlocking { AppPrefsReset.reset() }
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        rule.activityRule.scenario.recreate()
    }

    private fun idle(ms: Long = 50) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
    private fun waitText(t: String) = rule.waitUntil(20_000) { idle(); rule.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun shown(t: String) = rule.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isNotEmpty()
    private fun key(k: Key, times: Int = 1) = repeat(times) {
        rule.onRoot().performKeyInput { pressKey(k) }
        idle(400); rule.waitForIdle()
    }
    private fun back() {
        rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        idle(400); rule.waitForIdle()
    }
    private fun focusedText(): String = rule.onAllNodes(isFocused()).fetchSemanticsNodes().joinToString(" | ") { n ->
        (n.config.getOrElse(SemanticsProperties.Text) { emptyList() }.map { it.text } + n.config.getOrElse(SemanticsProperties.ContentDescription) { emptyList() })
            .joinToString(" ")
    }

    private fun openSettings() {
        waitText("Connectez votre abonnement")
        rule.onNode(hasText("Essayer le mode démo")).performSemanticsAction(SemanticsActions.OnClick)
        waitText("Regarder")
        key(Key.DirectionUp)
        var g = 0
        while (g++ < 10 && !focusedText().contains("Réglages")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("RUBRIQUES")
    }

    /** ↓ / ↑ dans la colonne de gauche : chaque rubrique affiche son panneau, et seulement le sien. */
    @Test fun eachRubricShowsItsPanel() {
        openSettings()
        assertEquals("focus à l'ouverture", "Abonnement", focusedText())
        assertTrue(shown("Compte fournisseur")); assertTrue(shown("éléments"))
        rubrics.forEachIndexed { i, (label, title, marker) ->
            if (i > 0) key(Key.DirectionDown)
            assertEquals("rubrique n° ${i + 1}", label, focusedText())
            waitText(title); waitText(marker)
            rubrics.filter { it.first != label }.forEach { (other, _, otherMarker) ->
                assertTrue("« $otherMarker » ($other) ne doit pas être affiché avec $label", !shown(otherMarker))
            }
        }
        // ↓ sur la dernière rubrique : on y reste (pas de saut dans le panneau).
        key(Key.DirectionDown)
        assertEquals("Application", focusedText())
        // ↑ jusqu'à la première, puis la barre du haut.
        for (i in rubrics.size - 2 downTo 0) { key(Key.DirectionUp); assertEquals(rubrics[i].first, focusedText()) }
        key(Key.DirectionUp)
        assertTrue("↑ sur la première rubrique : barre du haut (focus : ${focusedText()})", focusedText().contains("Réglages"))
    }

    /** OK / → entrent dans le panneau ; Retour et ← reviennent sur la rubrique en cours, jamais sur une voisine. */
    @Test fun enterPaneAndComeBack() {
        openSettings()
        key(Key.DirectionDown, 3)
        assertEquals("Démarrage", focusedText())
        key(Key.DirectionCenter)
        assertEquals("OK : premier réglage du panneau", "Accueil", focusedText())
        key(Key.DirectionDown)
        assertTrue("↓ dans le panneau (focus : ${focusedText()})", focusedText().contains("Ouverture animée"))
        back()
        assertEquals("Retour depuis le panneau : la rubrique", "Démarrage", focusedText())
        assertTrue(shown("Au lancement d'ADI TV"))
        key(Key.DirectionRight)
        assertEquals("→ : premier réglage du panneau", "Accueil", focusedText())
        key(Key.DirectionLeft)
        assertEquals("← depuis le bord du panneau : la rubrique", "Démarrage", focusedText())

        // Dernière rubrique : son premier réglage est en face de « Abonnement » ; ← doit revenir sur « Application ».
        key(Key.DirectionDown, 6)
        assertEquals("Application", focusedText())
        key(Key.DirectionRight)
        assertTrue("→ : premier réglage d'Application (focus : ${focusedText()})", focusedText().contains("Rechercher une mise à jour"))
        key(Key.DirectionLeft)
        assertEquals("← : retour sur Application, pas sur la rubrique d'en face", "Application", focusedText())
        assertTrue(shown("Rechercher une mise à jour"))

        // Retour depuis la rubrique : la barre du haut ; ↓ : la même rubrique.
        back()
        assertTrue("Retour depuis la rubrique : barre du haut (focus : ${focusedText()})", focusedText().contains("Réglages"))
        key(Key.DirectionDown)
        assertEquals("↓ depuis la barre : la rubrique quittée", "Application", focusedText())
    }

    /** Long panneau (Lecture) : ↓ descend jusqu'au bas sans se bloquer, Retour revient sur la rubrique. */
    @Test fun longPaneScrollsDown() {
        openSettings()
        key(Key.DirectionDown, 2)
        assertEquals("Lecture", focusedText())
        key(Key.DirectionCenter)
        assertTrue("premier réglage (focus : ${focusedText()})", focusedText().contains("Français (VF)"))
        val seen = mutableListOf<String>()
        var n = 0
        while (n++ < 15 && !focusedText().contains("Turbo activé par défaut")) { key(Key.DirectionDown); seen += focusedText() }
        assertTrue("↓ jusqu'aux réglages Turbo (parcours : $seen)", focusedText().contains("Turbo activé par défaut"))
        back()
        assertEquals("Lecture", focusedText())
    }

    /** FootAdi : clés et équipes suivies dans la même rubrique (les équipes demandées sont cochées d'office). */
    @Test fun footAdiRubricHasKeysAndTeams() {
        openSettings()
        key(Key.DirectionDown, 7)
        assertEquals("FootAdi", focusedText())
        waitText("Clé API-Football"); waitText("Clé football-data.org"); waitText("✓ FC Barcelone"); waitText("✓ Aston Villa")
        key(Key.DirectionRight)
        // ↓ : champs et boutons des deux clés, puis la rangée des équipes suivies.
        val path = mutableListOf(focusedText())
        var n = 0
        while (n++ < 20 && !focusedText().startsWith("✓ ")) { key(Key.DirectionDown); path += focusedText() }
        assertTrue("↓ jusqu'aux équipes suivies (parcours : $path)", focusedText().startsWith("✓ "))
        // → le long de la rangée : les équipes demandées sont cochées ; ← jusqu'à la première (FC Barcelone).
        n = 0
        while (n++ < 8 && !focusedText().contains("Sénégal")) { key(Key.DirectionRight); path += focusedText() }
        assertEquals("→ jusqu'au Sénégal, coché (parcours : $path)", "✓ Sénégal", focusedText())
        n = 0
        while (n++ < 8 && !focusedText().contains("FC Barcelone")) { key(Key.DirectionLeft); path += focusedText() }
        assertEquals("← jusqu'à FC Barcelone, cochée (parcours : $path)", "✓ FC Barcelone", focusedText())
        // ↓ : le délai des rappels, en bas du panneau.
        key(Key.DirectionDown)
        assertTrue("↓ : délai des rappels (focus : ${focusedText()})", focusedText().contains("min avant"))
        back()
        assertEquals("FootAdi", focusedText())
    }

    /** La rubrique choisie est gardée en revenant dans les Réglages ; FootAdi (« Ouvrir les réglages ») demande la sienne. */
    @Test fun rubricIsRememberedAndCanBeRequested() {
        openSettings()
        key(Key.DirectionDown, 6)
        assertEquals("Guide TV", focusedText())
        // Accueil, puis retour dans les Réglages : « Guide TV » toujours affichée et sélectionnée.
        back(); back()
        waitText("Regarder")
        key(Key.DirectionUp)
        var g = 0
        while (g++ < 10 && !focusedText().contains("Réglages")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("Actualiser le guide")
        assertEquals("Guide TV", focusedText())
        // Demande d'une rubrique précise (comme le bouton de FootAdi sans clé).
        back(); back()
        waitText("Regarder")
        com.aditv.ui.settings.SettingsMemory.rubric = "foot"
        key(Key.DirectionUp)
        g = 0
        while (g++ < 10 && !focusedText().contains("Réglages")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("Clé API-Football")
        assertEquals("FootAdi", focusedText())
    }

    /** Plantages : le rapport s'affiche sur la TV, page par page (à photographier), sans passer par le téléphone. */
    @Test fun crashReportShownOnTv() {
        com.aditv.core.CrashReporter.clear()
        runCatching { error("essai d'affichage") }.exceptionOrNull()!!.let { com.aditv.core.CrashReporter.record(Thread.currentThread(), it) }
        try {
            openSettings()
            key(Key.DirectionDown, 9)
            assertEquals("Application", focusedText())
            key(Key.DirectionRight)
            var n = 0
            while (n++ < 20 && !focusedText().contains("Afficher sur la TV")) key(Key.DirectionDown)
            assertTrue("↓ jusqu'au rapport (focus : ${focusedText()})", focusedText().contains("IllegalStateException"))
            key(Key.DirectionCenter)
            waitText("Rapport de plantage · Résumé")
            waitText("Page 1 / ")
            waitText("java.lang.IllegalStateException: essai d'affichage")
            // ↓ dans la fenêtre du rapport : page suivante (rapport complet).
            fun dialogKey(k: Key) {
                rule.onAllNodes(androidx.compose.ui.test.isRoot()).let { r -> r[r.fetchSemanticsNodes().size - 1] }.performKeyInput { pressKey(k) }
                idle(400); rule.waitForIdle()
            }
            dialogKey(Key.DirectionDown)
            waitText("Page 2 / ")
            dialogKey(Key.DirectionUp)
            waitText("Page 1 / ")
            dialogKey(Key.Back)
            rule.waitUntil(5_000) { idle(); !shown("Rapport de plantage ·") }
            assertTrue("Retour : de nouveau sur le rapport (focus : ${focusedText()})", focusedText().contains("Afficher sur la TV"))
        } finally {
            com.aditv.core.CrashReporter.clear()
        }
    }
}
