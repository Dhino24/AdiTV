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
}
