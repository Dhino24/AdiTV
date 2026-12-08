package com.aditv.data

import com.aditv.data.live.ChannelFamilies
import com.aditv.data.live.Family
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChannelFamiliesTest {
    private fun fam(t: String, cat: String? = null) = ChannelFamilies.place(t, cat, null).family

    @Test fun frenchAndSenegalFirst() {
        assertEquals(Family.SPORT_FR, fam("FR| beIN SPORTS 1 FHD"))
        assertEquals(Family.SPORT_FR, fam("FR| RMC Sport 2 HD"))
        assertEquals(Family.SPORT_FR, fam("FR: Canal+ Foot"))
        assertEquals(Family.CINEMA_FR, fam("FR| Ciné+ Frisson"))
        assertEquals(Family.CINEMA_FR, fam("FR| OCS Max"))
        assertEquals(Family.DIVERTISSEMENT_FR, fam("FR| TF1 FHD"))
        assertEquals(Family.DIVERTISSEMENT_FR, fam("FR| M6"))
        assertEquals(Family.INFO_FR, fam("FR| BFM TV"))
        assertEquals(Family.JEUNESSE_FR, fam("FR| Gulli"))
        assertEquals(Family.DOCS_FR, fam("FR| National Geographic"))
        assertEquals(Family.SENEGAL, fam("SN| RTS 1"))
        assertEquals(Family.SENEGAL, fam("2STV", "AFRIQUE | Sénégal"))
        // Seule la catégorie Sénégal du fournisseur compte : une « RTS » suisse ou une chaîne d'Afrique n'y vont pas.
        assertEquals(Family.AFRIQUE, fam("TFM HD", "Afrique"))
        assertEquals(Family.SENEGAL, fam("FR: 2STV", "SENEGAL"))
        assertEquals(Family.MONDE, fam("CH| RTS Un"))
        assertEquals(Family.AFRIQUE, fam("CI| RTI 1"))
        assertEquals(Family.MONDE, fam("UK| Sky Sports Main Event"))
        assertEquals(Family.SPORT_FR, fam("Eurosport 1", "France | Sport"))
    }

    /** Demande d'Adama : dans « Sénégal », RTS puis TFM, SEN TV, Walf TV, 7TV, puis les autres par ordre alphabétique. */
    @Test fun senegalOrder() {
        val names = listOf("SN: 2STV", "SN: 7TV", "SN: Walf TV", "SN: SEN TV HD", "SN: iTV", "SN: TFM", "SN: RTS 2", "SN: Dakaractu TV",
            "SN: RTS 1 HD", "SN: Walfadjri", "SN: SENTV", "SN: 7 TV HD", "SN: TFM Religion", "SN: RTS 3")
        val placed = names.mapIndexed { i, t -> com.aditv.data.db.CatalogCard("c$i", "LIVE", t, null, null, null) to ChannelFamilies.place(t, "SENEGAL", null) }
        assertTrue(placed.all { it.second.family == Family.SENEGAL })
        val order = com.aditv.ui.live.LiveCatalog.sorted(placed)
        assertEquals(
            listOf("RTS", "RTS", "RTS", "TFM", "TFM", "SEN TV", "SEN TV", "Walf TV", "Walf TV", "7TV", "7TV", "2STV", "Dakaractu TV", "iTV"),
            order.map { it.second.broadcaster },
        )
        assertEquals(listOf("SN: RTS 1 HD", "SN: RTS 2", "SN: RTS 3"), order.take(3).map { it.first.title })
        // Hors Sénégal, rien ne change : la RTS suisse reste dans « Autres pays ».
        assertEquals(Family.MONDE, fam("CH| RTS Un"))
        assertEquals("beIN SPORTS", ChannelFamilies.place("FR| beIN SPORTS 1", null, null).broadcaster)
    }

    @Test fun broadcastersAndNumbers() {
        val p = ChannelFamilies.place("FR| beIN SPORTS 3 HD", null, null)
        assertEquals("beIN SPORTS", p.broadcaster); assertEquals(3, p.number)
        assertEquals("Canal+", ChannelFamilies.place("FR| Canal+ Sport 360", null, null).broadcaster)
        assertEquals("beIN SPORTS 1", ChannelFamilies.cleanName("FR| beIN SPORTS 1 FHD"))
    }

    @Test fun championsLeague() {
        assertTrue(ChannelFamilies.isChampionsLeague("Ligue des champions : PSG - Real Madrid", null))
        assertTrue(ChannelFamilies.isChampionsLeague("Football", "UEFA Champions League"))
        assertFalse(ChannelFamilies.isChampionsLeague("Ligue 1 : PSG - Lens", "Football"))
        assertTrue(ChannelFamilies.isChampionsLeagueBroadcaster("FR| Canal+ Foot FHD"))
        assertTrue(ChannelFamilies.isChampionsLeagueBroadcaster("AF| Canal+ Sport 1 Afrique"))
        assertFalse(ChannelFamilies.isChampionsLeagueBroadcaster("FR| beIN SPORTS 1"))
    }

    @Test fun canalSportIncludesLiveChannels() {
        listOf("FR| CANAL+ SPORT HD", "CANAL+ FOOT", "FR: Canal+ Live 3", "C+ RÉU| CANAL+ SPORT", "FR| CANAL+ SPORT 360", "Canal+ Premier League")
            .forEach { assertTrue(it, ChannelFamilies.isCanalSport(it)) }
        listOf("FR| CANAL+ HD", "FR| Canal+ Cinéma(s)", "FR| CANAL+ SÉRIES", "beIN SPORTS 1").forEach { assertFalse(it, ChannelFamilies.isCanalSport(it)) }
    }
}
