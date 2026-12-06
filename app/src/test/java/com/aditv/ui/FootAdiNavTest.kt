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
import com.aditv.data.football.Competition
import com.aditv.data.football.Fixture
import com.aditv.data.football.FootballRepository
import com.aditv.data.football.Team
import java.time.Duration
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * FootAdi à la télécommande sur une vraie journée (une trentaine de matchs, plusieurs compétitions) :
 * ↓ doit passer d'un match au suivant jusqu'au dernier, ↑ remonter jusqu'aux jours, → / ← aller au panneau et revenir.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [25], qualifiers = "w960dp-h540dp-xhdpi")
class FootAdiNavTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()

    private val comps = listOf(
        Competition(2, "Ligue des champions", "World", null, null), Competition(61, "Ligue 1", "France", null, null),
        Competition(39, "Premier League", "England", null, null), Competition(140, "La Liga", "Spain", null, null),
        Competition(135, "Serie A", "Italy", null, null), Competition(9001, "Ligue 1 Sénégal", "Senegal", null, null),
    )
    /** 30 matchs : 5 par compétition, dans l'ordre de la liste. */
    private val day: List<Fixture> by lazy {
        val base = System.currentTimeMillis() - 3_600_000L
        comps.flatMapIndexed { ci, c -> (0 until 5).map { i ->
            val n = ci * 5 + i + 1
            Fixture(n.toLong(), c, "Journée 14", base + n * 600_000L, if (n % 7 == 0) "2H" else "NS", if (n % 7 == 0) 60 else null,
                Team(1000L + n, "Domicile$n", null), Team(2000L + n, "Exterieur$n", null), if (n % 7 == 0) 1 else null, if (n % 7 == 0) 0 else null)
        } }
    }

    @Before fun setUp() {
        FootballRepository.demoOverride = { off -> if (off == 0) day else emptyList() }
        com.aditv.ui.intro.IntroGate.enabled = false
        kotlinx.coroutines.runBlocking { AppPrefsReset.reset() }
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        rule.activityRule.scenario.recreate()
    }
    @After fun tearDown() { FootballRepository.demoOverride = null }

    private fun idle(ms: Long = 50) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
    private fun waitText(t: String) = rule.waitUntil(20_000) { idle(); rule.onAllNodesWithText(t, substring = true).fetchSemanticsNodes().isNotEmpty() }
    private fun key(k: Key, times: Int = 1, pauseMs: Long = 400) = repeat(times) {
        rule.onRoot().performKeyInput { pressKey(k) }
        idle(pauseMs); rule.waitForIdle()
    }
    /** Texte du nœud qui a le focus (lignes de match : « DomicileN … ExterieurN »). */
    private fun focusedText(): String = rule.onAllNodes(isFocused()).fetchSemanticsNodes().joinToString(" | ") { n ->
        (n.config.getOrElse(SemanticsProperties.Text) { emptyList() } + n.config.getOrElse(SemanticsProperties.ContentDescription) { emptyList() }.map { androidx.compose.ui.text.AnnotatedString(it) })
            .joinToString(" ") { it.text }
    }
    private fun focusedMatch(): Int? = Regex("Domicile(\\d+)").find(focusedText())?.groupValues?.get(1)?.toInt()

    @Test fun downGoesThroughEveryMatchAndBack() {
        waitText("Connectez votre abonnement")
        rule.onNode(hasText("Essayer le mode démo")).performSemanticsAction(SemanticsActions.OnClick)
        waitText("Regarder")
        key(Key.DirectionUp)
        var g = 0
        while (g++ < 8 && !focusedText().contains("FootAdi")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("Domicile1")
        key(Key.DirectionDown)
        assertEquals("↓ depuis les jours : premier match (focus : ${focusedText()})", 1, focusedMatch())
        val path = mutableListOf(1)
        for (i in 2..day.size) {
            key(Key.DirectionDown)
            path += focusedMatch() ?: -1
        }
        assertEquals("↓ match après match jusqu'au dernier (parcours : $path, focus final : ${focusedText()})", (1..day.size).toList(), path)
        // Le panneau montre le match sélectionné.
        rule.waitUntil(5_000) { idle(); rule.onAllNodesWithText("Exterieur${day.size}").fetchSemanticsNodes().size >= 2 }
        // ↓ sur le dernier : on reste dessus (pas de saut dans le panneau de droite).
        key(Key.DirectionDown)
        assertEquals("↓ sur le dernier match (focus : ${focusedText()})", day.size, focusedMatch())
        // → panneau (Regarder…), ← retour sur le même match.
        key(Key.DirectionRight)
        val inPanel = focusedText()
        key(Key.DirectionLeft)
        assertEquals("→ puis ← : retour sur le même match (panneau : $inPanel, focus : ${focusedText()})", day.size, focusedMatch())
        // ↑ jusqu'en haut, puis les jours.
        val up = mutableListOf<Int>()
        for (i in day.size - 1 downTo 1) { key(Key.DirectionUp); up += focusedMatch() ?: -1 }
        assertEquals("↑ match après match jusqu'au premier (parcours : $up)", (day.size - 1 downTo 1).toList(), up)
        key(Key.DirectionUp)
        assertEquals("↑ sur le premier match : les jours (focus : ${focusedText()})", true, focusedText().contains("Aujourd'hui"))
    }

    private fun openFoot() {
        waitText("Connectez votre abonnement")
        rule.onNode(hasText("Essayer le mode démo")).performSemanticsAction(SemanticsActions.OnClick)
        waitText("Regarder")
        key(Key.DirectionUp)
        var g = 0
        while (g++ < 8 && !focusedText().contains("FootAdi")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("Domicile1")
    }
    private fun back() {
        rule.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        idle(400); rule.waitForIdle()
    }

    /** Bas de liste → Retour (barre du haut) → ↓ jours → ↓ : un match doit reprendre le focus (pas de blocage). */
    @Test fun backToBarThenDownAgain() {
        openFoot()
        key(Key.DirectionDown, 24)
        assertEquals(24, focusedMatch())
        back()
        val afterBack = focusedText()
        key(Key.DirectionDown)
        val afterDown1 = focusedText()
        key(Key.DirectionDown)
        val m = focusedMatch()
        assertEquals("Retour puis ↓ ↓ : retour sur le match choisi (après Retour : $afterBack ; puis : $afterDown1 ; focus : ${focusedText()})", 24, m)
        key(Key.DirectionDown)
        assertEquals("puis ↓ : match suivant", 25, focusedMatch())
    }

    /** Regarder un match du bas de la liste, revenir : ↓ depuis les jours retrouve la liste (pas de blocage). */
    @Test fun watchThenBackThenDown() {
        openFoot()
        key(Key.DirectionDown, 22)
        assertEquals(22, focusedMatch())
        key(Key.DirectionCenter)
        idle(1_500); rule.waitForIdle()
        back()
        idle(800); rule.waitForIdle()
        var g = 0
        while (g++ < 4 && focusedMatch() == null) key(Key.DirectionDown)
        assertEquals("après le direct, ↓ retrouve un match (focus : ${focusedText()})", true, focusedMatch() != null)
    }

    /** Télécommande gardée appuyée : touches rapprochées (Fire TV ~ 10 par seconde). */
    @Test fun heldDownKeyKeepsMoving() {
        waitText("Connectez votre abonnement")
        rule.onNode(hasText("Essayer le mode démo")).performSemanticsAction(SemanticsActions.OnClick)
        waitText("Regarder")
        key(Key.DirectionUp)
        var g = 0
        while (g++ < 8 && !focusedText().contains("FootAdi")) key(Key.DirectionRight)
        key(Key.DirectionCenter)
        waitText("Domicile1")
        key(Key.DirectionDown)
        key(Key.DirectionDown, times = 20, pauseMs = 100)
        idle(1_000); rule.waitForIdle()
        assertEquals("20 × ↓ rapides depuis le 1er match (focus : ${focusedText()})", 21, focusedMatch())
    }
}
