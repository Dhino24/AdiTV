package main

import (
	"bufio"
	"bytes"
	"context"
	"io"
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
	req, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, upstream, nil)
	req.Header.Set("User-Agent", userAgent)
	if rg := r.Header.Get("Range"); rg != "" {
		req.Header.Set("Range", rg)
	}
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

type trailerCache struct {
	mu sync.Mutex
	m  map[string]hlsTok
}

var trailers = &trailerCache{m: map[string]hlsTok{}}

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
		ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, yt, "-f", "best[ext=mp4][height<=1080][acodec!=none]/best[ext=mp4][acodec!=none]/best", "-g", "--no-warnings", "--no-playlist",
			"https://www.youtube.com/watch?v="+key)
		hideWindow(cmd)
		outb, err := cmd.Output()
		u := strings.TrimSpace(strings.SplitN(string(outb), "\n", 2)[0])
		if err != nil || !strings.HasPrefix(u, "https://") {
			http.Error(w, "Bande-annonce introuvable (yt-dlp à mettre à jour : yt-dlp -U).", http.StatusBadGateway)
			return
		}
		c = hlsTok{u, time.Now()}
		trailers.mu.Lock()
		trailers.m[key] = c
		trailers.mu.Unlock()
	}
	s.proxyStream(w, r, c.url, "mp4")
}
