package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

var contentTypes = map[string]string{
	"ts": "video/mp2t", "mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/mp4",
	// Chrome / Edge lisent souvent le Matroska (H.264) annoncé comme WebM.
	"mkv": "video/webm", "webm": "video/webm", "avi": "video/x-msvideo", "m3u8": "application/vnd.apple.mpegurl",
}

func safeExt(e string) string {
	e = strings.ToLower(e)
	for _, c := range e {
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9') {
			return ""
		}
	}
	if len(e) == 0 || len(e) > 5 {
		return ""
	}
	return e
}

func safeID(id string) bool {
	if id == "" || len(id) > 20 {
		return false
	}
	for _, c := range id {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

// proxyStream relaie un flux du fournisseur (Range transmis : avance/retour rapides possibles en VOD).
func (s *Server) proxyStream(w http.ResponseWriter, r *http.Request, upstream, ext string) {
	s.proxyStreamH(w, r, upstream, ext, nil)
}

// proxyStreamH relaie un flux en ajoutant des en-têtes imposés par la source (bandes-annonces YouTube).
func (s *Server) proxyStreamH(w http.ResponseWriter, r *http.Request, upstream, ext string, hdr map[string]string) int {
	req, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, upstream, nil)
	req.Header.Set("User-Agent", userAgent)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	if rg := r.Header.Get("Range"); rg != "" {
		req.Header.Set("Range", rg)
	}
	resp, err := s.x.client.Do(req)
	if err != nil {
		http.Error(w, "Flux injoignable ("+errKind(err)+")", http.StatusBadGateway)
		return http.StatusBadGateway
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		http.Error(w, "Le fournisseur refuse le flux (HTTP "+strconv.Itoa(resp.StatusCode)+busyHint(resp.StatusCode)+")", http.StatusBadGateway)
		return resp.StatusCode
	}
	h := w.Header()
	ct := contentTypes[ext]
	if ct == "" {
		ct = resp.Header.Get("Content-Type")
	}
	h.Set("Content-Type", ct)
	for _, k := range []string{"Content-Length", "Content-Range", "Accept-Ranges"} {
		if v := resp.Header.Get(k); v != "" {
			h.Set(k, v)
		}
	}
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(resp.StatusCode)
	buf := make([]byte, 256<<10)
	_, _ = io.CopyBuffer(flushWriter{w}, resp.Body, buf)
	return resp.StatusCode
}

func busyHint(code int) string {
	if code == 458 || code == 429 || code == 509 || code == 503 || code == 403 {
		return " : trop de connexions simultanées ? Arrêtez la lecture sur un autre appareil"
	}
	return ""
}

type flushWriter struct{ w http.ResponseWriter }

func (f flushWriter) Write(p []byte) (int, error) {
	n, err := f.w.Write(p)
	if fl, ok := f.w.(http.Flusher); ok {
		fl.Flush()
	}
	return n, err
}

// ---------- HLS (Safari, iPhone, iPad) : listes réécrites, segments relayés via des jetons ----------

type hlsTokens struct {
	mu sync.Mutex
	m  map[string]hlsTok
}
type hlsTok struct {
	url string
	at  time.Time
}

func (t *hlsTokens) put(u string) string {
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.m) > 5000 {
		for k, v := range t.m {
			if time.Since(v.at) > 10*time.Minute {
				delete(t.m, k)
			}
		}
	}
	tok := randomHex(12)
	t.m[tok] = hlsTok{u, time.Now()}
	return tok
}

func (t *hlsTokens) get(tok string) (string, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	v, ok := t.m[tok]
	if !ok || time.Since(v.at) > 30*time.Minute {
		return "", false
	}
	return v.url, true
}

func (s *Server) serveHLS(w http.ResponseWriter, r *http.Request, upstream string) {
	req, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, upstream, nil)
	req.Header.Set("User-Agent", userAgent)
	resp, err := s.x.client.Do(req)
	if err != nil {
		http.Error(w, "Flux injoignable ("+errKind(err)+")", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		http.Error(w, "Le fournisseur refuse le flux (HTTP "+strconv.Itoa(resp.StatusCode)+busyHint(resp.StatusCode)+")", http.StatusBadGateway)
		return
	}
	final := resp.Request.URL
	isPlaylist := strings.Contains(strings.ToLower(resp.Header.Get("Content-Type")), "mpegurl") || strings.HasSuffix(strings.ToLower(final.Path), ".m3u8")
	if !isPlaylist {
		w.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.Copy(flushWriter{w}, resp.Body)
		return
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.rewritePlaylist(body, final))
}

func (s *Server) rewritePlaylist(body []byte, base *url.URL) []byte {
	var out bytes.Buffer
	sc := bufio.NewScanner(bytes.NewReader(body))
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	tokURL := func(ref string) string {
		u, err := base.Parse(strings.TrimSpace(ref))
		if err != nil {
			return ref
		}
		return "/hls/seg/" + s.hls.put(u.String())
	}
	for sc.Scan() {
		line := sc.Text()
		t := strings.TrimSpace(line)
		switch {
		case t == "":
		case strings.HasPrefix(t, "#"):
			if i := strings.Index(line, `URI="`); i >= 0 {
				j := strings.Index(line[i+5:], `"`)
				if j >= 0 {
					line = line[:i+5] + tokURL(line[i+5:i+5+j]) + line[i+5+j:]
				}
			}
		default:
			line = tokURL(t)
		}
		out.WriteString(line)
		out.WriteByte('\n')
	}
	return out.Bytes()
}

// ---------- mode compatible : ffmpeg (son AC3/EAC3 → AAC, conteneur lisible par le navigateur) ----------

func ffmpegPath() string {
	if exe, err := os.Executable(); err == nil {
		for _, n := range []string{"ffmpeg.exe", "ffmpeg"} {
			p := filepath.Join(filepath.Dir(exe), n)
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return p
			}
		}
	}
	if p, err := exec.LookPath("ffmpeg"); err == nil {
		return p
	}
	return ""
}

func (s *Server) remux(w http.ResponseWriter, r *http.Request, upstream string, live bool, startSec float64) {
	ff := ffmpegPath()
	if ff == "" {
		http.Error(w, "Mode compatible indisponible : installez ffmpeg sur le PC (voir le guide).", http.StatusNotImplemented)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	args := []string{"-hide_banner", "-loglevel", "error", "-user_agent", userAgent, "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "4"}
	if !live && startSec > 0 {
		args = append(args, "-ss", strconv.FormatFloat(startSec, 'f', 1, 64))
	}
	args = append(args, "-i", upstream, "-map", "0:v:0?", "-map", "0:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2")
	if live {
		args = append(args, "-f", "mpegts", "pipe:1")
		w.Header().Set("Content-Type", "video/mp2t")
	} else {
		args = append(args, "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1")
		w.Header().Set("Content-Type", "video/mp4")
	}
	cmd := exec.CommandContext(ctx, ff, args...)
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		http.Error(w, "ffmpeg indisponible", http.StatusInternalServerError)
		return
	}
	if err := cmd.Start(); err != nil {
		http.Error(w, "ffmpeg ne démarre pas", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(200)
	_, _ = io.CopyBuffer(flushWriter{w}, stdout, make([]byte, 256<<10))
	cancel()
	_ = cmd.Wait()
}

// mosaic : deux chaînes du direct en une seule image (grand écran à gauche, petit à droite) et deux pistes audio
// (1re = chaîne principale). Pour les TV qui ne lisent qu'une vidéo à la fois (Samsung) : le PC compose, la TV lit.
func (s *Server) mosaic(w http.ResponseWriter, r *http.Request, upA, upB string, hd bool) {
	ff := ffmpegPath()
	if ff == "" {
		http.Error(w, "Multiplex indisponible : installez ffmpeg sur le PC (voir le guide).", http.StatusNotImplemented)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	W, H, mw, mh, sw, sh := 1920, 1080, 1280, 720, 640, 360
	bitrate := "6M"
	if !hd {
		W, H, mw, mh, sw, sh = 1280, 720, 854, 480, 426, 240
		bitrate = "3M"
	}
	top := (H - mh) / 2
	filter := "[0:v]scale=" + strconv.Itoa(mw) + ":" + strconv.Itoa(mh) + ":force_original_aspect_ratio=decrease,pad=" + strconv.Itoa(mw) + ":" + strconv.Itoa(mh) + ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,pad=" +
		strconv.Itoa(W) + ":" + strconv.Itoa(H) + ":0:" + strconv.Itoa(top) + ":black[m];" +
		"[1:v]scale=" + strconv.Itoa(sw) + ":" + strconv.Itoa(sh) + ":force_original_aspect_ratio=decrease,pad=" + strconv.Itoa(sw) + ":" + strconv.Itoa(sh) + ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25[s];" +
		"[m][s]overlay=" + strconv.Itoa(mw) + ":" + strconv.Itoa(top) + ":eof_action=pass[v]"
	in := func(u string) []string {
		return []string{"-user_agent", userAgent, "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "4", "-thread_queue_size", "1024", "-i", u}
	}
	args := []string{"-hide_banner", "-loglevel", "error", "-fflags", "+genpts+discardcorrupt"}
	args = append(args, in(upA)...)
	args = append(args, in(upB)...)
	args = append(args, "-filter_complex", filter, "-map", "[v]", "-map", "0:a:0?", "-map", "1:a:0?",
		"-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-b:v", bitrate, "-maxrate", bitrate, "-bufsize", "4M", "-g", "50", "-pix_fmt", "yuv420p",
		"-c:a", "aac", "-b:a", "128k", "-ac", "2", "-f", "mpegts", "pipe:1")
	cmd := exec.CommandContext(ctx, ff, args...)
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		http.Error(w, "ffmpeg indisponible", http.StatusInternalServerError)
		return
	}
	if err := cmd.Start(); err != nil {
		http.Error(w, "ffmpeg ne démarre pas", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "video/mp2t")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(200)
	_, _ = io.CopyBuffer(flushWriter{w}, stdout, make([]byte, 256<<10))
	cancel()
	_ = cmd.Wait()
}

// ---------- bandes-annonces pour la TV : adresse vidéo directe obtenue par yt-dlp, relayée par le PC ----------

func ytdlpPath() string {
	if exe, err := os.Executable(); err == nil {
		for _, n := range []string{"yt-dlp.exe", "yt-dlp"} {
			p := filepath.Join(filepath.Dir(exe), n)
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return p
			}
		}
	}
	if p, err := exec.LookPath("yt-dlp"); err == nil {
		return p
	}
	return ""
}

type trailerInfo struct {
	url string
	hdr map[string]string
	at  time.Time
}

type trailerCache struct {
	mu sync.Mutex
	m  map[string]trailerInfo
}

var trailers = &trailerCache{m: map[string]trailerInfo{}}

// Formats lisibles par la TV : un seul fichier MP4 avec image et son, en HTTPS direct (pas de HLS ni DASH).
const trailerFormat = "best[ext=mp4][protocol=https][vcodec!=none][acodec!=none][height<=1080]/18/best[protocol=https][vcodec!=none][acodec!=none]"

// ytdlpReason traduit la dernière erreur de yt-dlp en message court (jamais d'adresse de flux).
func ytdlpReason(stderr string) string {
	low := strings.ToLower(stderr)
	switch {
	case strings.Contains(low, "javascript runtime") || strings.Contains(low, "js runtime") || strings.Contains(low, "deno"):
		return "yt-dlp a besoin de Deno : sur le PC, winget install DenoLand.Deno puis relancez ADI TV Web"
	case strings.Contains(low, "sign in to confirm") || strings.Contains(low, "not a bot"):
		return "YouTube bloque temporairement le PC (vérification anti-robot). Réessayez plus tard"
	case strings.Contains(low, "requested format is not available"):
		return "aucun format compatible TV pour cette vidéo. Sur le PC : pip install -U yt-dlp"
	case strings.Contains(low, "video unavailable") || strings.Contains(low, "private video") || strings.Contains(low, "removed"):
		return "vidéo retirée de YouTube"
	case strings.Contains(low, "confirm your age"):
		return "vidéo réservée aux adultes connectés"
	}
	last := ""
	for _, l := range strings.Split(stderr, "\n") {
		if strings.HasPrefix(strings.TrimSpace(l), "ERROR:") {
			last = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(l), "ERROR:"))
		}
	}
	if i := strings.Index(last, "http"); i >= 0 {
		last = strings.TrimSpace(last[:i])
	}
	if len(last) > 140 {
		last = last[:140]
	}
	if last == "" {
		last = "erreur inconnue"
	}
	return "yt-dlp : " + last + ". Sur le PC : pip install -U yt-dlp"
}

func (s *Server) trailer(w http.ResponseWriter, r *http.Request, key string) {
	yt := ytdlpPath()
	if yt == "" {
		http.Error(w, "Bandes-annonces : installez yt-dlp sur le PC (winget install yt-dlp).", http.StatusNotImplemented)
		return
	}
	trailers.mu.Lock()
	c, ok := trailers.m[key]
	trailers.mu.Unlock()
	if !ok || time.Since(c.at) > 90*time.Minute {
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, yt, "-f", trailerFormat, "-j", "--no-playlist", "--no-progress",
			"https://www.youtube.com/watch?v="+key)
		hideWindow(cmd)
		var errb bytes.Buffer
		cmd.Stderr = &errb
		outb, err := cmd.Output()
		var j struct {
			URL      string            `json:"url"`
			Protocol string            `json:"protocol"`
			Headers  map[string]string `json:"http_headers"`
		}
		if err == nil {
			err = json.Unmarshal(outb, &j)
		}
		if err != nil || !strings.HasPrefix(j.URL, "https://") || (j.Protocol != "" && j.Protocol != "https") {
			why := ytdlpReason(errb.String())
			if err == nil {
				why = "format non lisible par la TV. Sur le PC : pip install -U yt-dlp"
			}
			log.Printf("Bande-annonce %s : %s", key, why)
			http.Error(w, "Bande-annonce indisponible : "+why+".", http.StatusBadGateway)
			return
		}
		hdr := map[string]string{}
		for k, v := range j.Headers {
			if k == "User-Agent" || k == "Accept" || k == "Accept-Language" {
				hdr[k] = v
			}
		}
		c = trailerInfo{j.URL, hdr, time.Now()}
		trailers.mu.Lock()
		trailers.m[key] = c
		trailers.mu.Unlock()
	}
	if r.URL.Query().Get("probe") == "1" { // la TV demande seulement si la vidéo est prête
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if code := s.proxyStreamH(w, r, c.url, "mp4", c.hdr); code >= 400 {
		trailers.mu.Lock()
		delete(trailers.m, key)
		trailers.mu.Unlock()
		log.Printf("Bande-annonce %s : YouTube refuse la vidéo (HTTP %d)", key, code)
	}
}
