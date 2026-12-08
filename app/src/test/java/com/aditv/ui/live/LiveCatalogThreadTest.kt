package com.aditv.ui.live

import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.aditv.AditvApp
import com.aditv.data.Session
import com.aditv.data.football.Competition
import com.aditv.data.football.Fixture
import com.aditv.data.football.Team
import com.aditv.ui.foot.Broadcasts
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * Rapport du 08/12 (Stick, Dakar) : l'encart « Soir de match » de l'accueil rangeait toutes les chaînes sur le fil
 * de l'écran ; l'interface se figeait plus de 5 s et Fire OS fermait ADI TV. Le rangement doit toujours se faire
 * ailleurs, même demandé depuis le fil de l'écran (ici le fil du test, qui est celui de l'écran sous Robolectric).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [25])
class LiveCatalogThreadTest {
    private val app: AditvApp = ApplicationProvider.getApplicationContext()

    private fun <T> assertNotNullAndGet(v: T?): T { assertNotNull("chaîne de démo sans logo attendue", v); return v!! }

    private fun demoAccount(): String = runBlocking {
        app.container.accounts.startDemo()
        (app.container.accounts.session.value as Session.Active).account.id
    }

    @Test fun channelIndexIsNeverBuiltOnTheScreenThread() {
        val id = demoAccount()
        val main = Looper.getMainLooper().thread
        assertTrue("le test doit appeler depuis le fil de l'écran", Thread.currentThread() === main)
        LiveCatalog.invalidate(); LiveCatalog.lastBuildThread = null
        runBlocking { LiveCatalog.placed(app.container, id) }
        assertNotNull(LiveCatalog.lastBuildThread)
        assertNotSame("rangement des chaînes sur le fil de l'écran", main, LiveCatalog.lastBuildThread)
    }

    @Test fun matchBroadcastLookupFromHomeDoesNotBuildOnTheScreenThread() {
        val id = demoAccount()
        val main = Looper.getMainLooper().thread
        LiveCatalog.invalidate(); LiveCatalog.lastBuildThread = null
        val f = Fixture(1, Competition(2, "Ligue des champions", "World", null, null), "J6", System.currentTimeMillis() + 3_600_000L, "NS", null,
            Team(1, "Paris Saint Germain", null), Team(2, "Bayern München", null), null, null)
        runBlocking { Broadcasts.find(app.container, id, f) }
        assertNotNull(LiveCatalog.lastBuildThread)
        assertNotSame(main, LiveCatalog.lastBuildThread)
    }

    /** Guide téléchargé après le premier rangement : ses logos doivent apparaître sans redémarrer l'appli. */
    @Test fun guideLogosArrivingLaterShowUp() {
        val id = demoAccount()
        val c = app.container
        runBlocking { c.sync.run(id, (c.accounts.session.value as Session.Active).adapter, listOf(com.aditv.data.provider.MediaType.LIVE)) }
        LiveCatalog.invalidate()
        val before = runBlocking { LiveCatalog.placed(c, id) }
        val ch = assertNotNullAndGet(before.map { it.first }.firstOrNull { it.imageUrl == null && it.epgChannelId != null })
        runBlocking {
            val src = c.db.live().insertSource(com.aditv.data.db.EpgSourceEntity(accountId = id, kind = "url", url = "https://guide.example/epg.xml", label = "test", priority = 1))
            c.db.live().upsertEpgChannels(listOf(com.aditv.data.db.EpgChannelEntity(src, id, ch.epgChannelId!!, "Chaîne", "chaine", "https://logos.example/tf1.png")))
        }
        val after = runBlocking { LiveCatalog.placed(c, id) }
        assertTrue("logo du guide repris : ${after.first { it.first.id == ch.id }.first.imageUrl}",
            after.first { it.first.id == ch.id }.first.imageUrl == "https://logos.example/tf1.png")
        val guideRow = runBlocking { LiveCatalog.withGuideLogos(c, id, listOf(ch)) }.single()
        assertTrue(guideRow.imageUrl == "https://logos.example/tf1.png")
    }
}
