package com.aditv.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import com.aditv.ui.theme.Aditv
import com.aditv.core.CrashReporter
import com.aditv.ui.theme.Outfit

/**
 * Découpage d'un rapport de plantage en pages lisibles sur la TV : un résumé (erreur, lignes d'ADI TV en cause,
 * derniers événements, signaux du système), puis le rapport complet. Sert quand le téléphone n'atteint pas la TV
 * (données mobiles, box qui isole les appareils) : on photographie les pages.
 */
internal object CrashPages {
    /** Ligne d'état « ADI TV 0.24.0 · appareil · Android … » (pas les phrases qui commencent par « ADI TV »). */
    private val version = Regex("""^ADI TV \d+\.\d+""")
    private val error = Regex("""^(Caused by: )?[\w.$]+(Exception|Error)\b""")
    private val system = Regex("""(?i)sigsegv|sigabrt|fatal signal|lowmemorykiller|\blmk\b|killing|has died|outofmemory|anr in|interface bloquée""")
    /** Lignes du système Android sans intérêt pour trouver la cause (boucle de messages, démarrage du processus). */
    private val framework = Regex("""^at (android\.os\.(Handler|Looper)|android\.app\.ActivityThread\.main|java\.lang\.reflect|com\.android\.internal\.os\.Zygote)""")

    /** Les lignes utiles d'abord : une seule photo suffit souvent. */
    fun summary(text: String): List<String> {
        val all = text.lines()
        val out = mutableListOf<String>()
        all.firstOrNull()?.let { out += it }
        all.firstOrNull { version.containsMatchIn(it.trim()) }?.let { out += it.trim() }
        all.firstOrNull { it.trim().startsWith("Mémoire") }?.let { out += it.trim() }
        all.firstOrNull { it.startsWith(CrashReporter.BUILD_LINE) }?.let { out += it }
        val errors = all.map { it.trim() }.filter { error.containsMatchIn(it) }.distinct().take(5)
        if (errors.isNotEmpty()) { out += ""; out += "Erreur :"; out += errors.map { "  $it" } }
        // Écran figé (Fire OS ferme alors l'appli) : où le fil de l'écran était bloqué, sur la même photo.
        val blockedAt = all.indexOfFirst { it.startsWith("Interface bloquée avant la fermeture") }
        val blocked = if (blockedAt < 0) emptyList() else all.drop(blockedAt + 1).dropWhile { !it.trim().startsWith("at ") }
            .takeWhile { it.trim().startsWith("at ") }.map { it.trim() }.filterNot { framework.containsMatchIn(it) }.take(14)
        if (blocked.isNotEmpty()) { out += ""; out += "Écran bloqué dans :"; out += blocked.map { "  $it" } }
        // Version de test : noms en clair ; version « rapide » : noms raccourcis par R8 (traduits avec la ligne « Compilation »).
        val inErrors = all.map { it.trim() }.dropWhile { !error.containsMatchIn(it) }.takeWhile { blockedAt < 0 || !it.startsWith("Interface bloquée") }
        val frames = inErrors.filter { it.startsWith("at com.aditv") }.distinct().take(8)
            .ifEmpty { inErrors.filter { it.startsWith("at ") && !framework.containsMatchIn(it) }.distinct().take(10) }
        if (frames.isNotEmpty()) { out += ""; out += "Dans ADI TV :"; out += frames.map { "  $it" } }
        val sys = all.filter { system.containsMatchIn(it) && !it.trim().startsWith("at ") }.map { it.trim() }.distinct().takeLast(6)
        if (sys.isNotEmpty()) { out += ""; out += "Système :"; out += sys.map { "  $it" } }
        val ev = all.indexOfFirst { it.trim().startsWith("Derniers événements") }
        if (ev >= 0) {
            val events = all.drop(ev + 1).takeWhile { it.startsWith("  ") }.takeLast(8)
            if (events.isNotEmpty()) { out += ""; out += "Derniers événements :"; out += events }
        }
        return out
    }

    /** Lignes coupées à [width] caractères (les tabulations deviennent deux espaces). */
    fun wrap(lines: List<String>, width: Int): List<String> = lines.flatMap { raw ->
        val l = raw.replace("\t", "  ").trimEnd()
        if (l.length <= width) listOf(l) else l.chunked(width)
    }

    /** Pages (titre, lignes) : le résumé, puis le rapport complet. */
    fun pages(text: String, width: Int, perPage: Int): List<Pair<String, List<String>>> {
        val n = perPage.coerceAtLeast(5)
        val sum = wrap(summary(text), width).chunked(n).map { "Résumé" to it }
        val full = wrap(text.lines(), width).chunked(n).map { "Rapport complet" to it }
        return sum + full
    }
}

/**
 * Rapport de plantage en plein écran, page par page : ↓ / → / OK page suivante, ↑ / ← page précédente, Retour ferme.
 * Aucune adresse de flux ni accès n'y figure (retirés à l'écriture du rapport).
 */
@Composable
fun CrashReportViewer(text: String, onClose: () -> Unit) {
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) { CrashReportPages(text, onClose) }
}

/** Contenu de la fenêtre du rapport (séparé pour les captures de test). */
@Composable
internal fun CrashReportPages(text: String, onClose: () -> Unit) {
        val focus = remember { FocusRequester() }
        var page by remember { mutableIntStateOf(0) }
        BoxWithConstraints(Modifier.fillMaxSize().background(Color(0xFF07090D)).padding(horizontal = 36.dp, vertical = 22.dp)) {
            val density = LocalDensity.current
            val fontSize = 11.sp
            val lineHeight = 15.sp
            // Place disponible pour le texte (en-tête et pied déduits), en tenant compte de la taille du texte choisie.
            val lineDp = with(density) { lineHeight.toDp() }
            val charDp = with(density) { (fontSize * 0.61f).toDp() }
            val perPage = ((maxHeight - 96.dp) / lineDp).toInt()
            val width = (maxWidth / charDp).toInt().coerceIn(40, 160)
            val pages = remember(text, width, perPage) { CrashPages.pages(text, width, perPage) }
            val last = pages.lastIndex
            if (page > last) page = last
            LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
            Column(
                Modifier.fillMaxSize().focusRequester(focus).focusable().onPreviewKeyEvent { ev ->
                    if (ev.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                    when (ev.key) {
                        Key.DirectionDown, Key.DirectionRight, Key.DirectionCenter, Key.Enter, Key.PageDown -> { if (page < last) page++; true }
                        Key.DirectionUp, Key.DirectionLeft, Key.PageUp -> { if (page > 0) page--; true }
                        // Retour : fermé tout de suite (sans attendre le relâchement de la touche).
                        Key.Back, Key.Escape -> { onClose(); true }
                        else -> false
                    }
                },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Rapport de plantage · ${pages[page].first}", fontFamily = Outfit, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, color = Aditv.Text, modifier = Modifier.weight(1f))
                    Text("Page ${page + 1} / ${pages.size}", fontFamily = Outfit, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, color = Aditv.Accent)
                }
                Text("Photographiez chaque page avec votre téléphone et envoyez les photos. Aucun accès ni adresse de flux n'y figure.",
                    style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
                Spacer(Modifier.height(8.dp))
                Column(Modifier.weight(1f).fillMaxWidth().background(Color(0xFF0E131A)).padding(horizontal = 10.dp, vertical = 6.dp)) {
                    pages[page].second.forEach { l ->
                        Text(l.ifEmpty { " " }, fontFamily = FontFamily.Monospace, fontSize = fontSize, lineHeight = lineHeight, color = Aditv.Text, maxLines = 1, softWrap = false)
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    Text(if (page < last) "↓ page suivante" else "Dernière page", style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
                    if (page > 0) Text("↑ page précédente", style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
                    Text("Retour : fermer", style = MaterialTheme.typography.bodySmall, color = Aditv.TextSecondary)
                }
            }
        }
}
