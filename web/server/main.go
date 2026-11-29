// ADI TV Web : ADI TV dans le navigateur, servi par un PC de la maison.
// Un seul programme : il garde vos accès, relaie les flux de votre abonnement vers les navigateurs de la maison
// (le fournisseur n'autorise pas les navigateurs à le joindre directement) et sert l'interface.
package main

import (
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

var version = "1.0.0"

const userAgent = "ADITV-Web/1.0"

//go:embed ui
var uiFiles embed.FS

func dataDir() string {
	if d, err := os.UserConfigDir(); err == nil {
		return filepath.Join(d, "ADITV-Web")
	}
	return "ADITV-Web-data"
}

func lanAddresses() []string {
	var out []string
	ifaces, _ := net.Interfaces()
	for _, i := range ifaces {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() != nil && (ipn.IP.IsPrivate() || ipn.IP.To4()[0] == 100) {
				out = append(out, ipn.IP.String())
			}
		}
	}
	return out
}

func securityHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hd := w.Header()
		hd.Set("X-Content-Type-Options", "nosniff")
		hd.Set("X-Frame-Options", "DENY")
		hd.Set("Referrer-Policy", "no-referrer")
		hd.Set("Content-Security-Policy", "default-src 'self'; img-src * data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'self'")
		h.ServeHTTP(w, r)
	})
}

func openBrowser(u string) {
	switch runtime.GOOS {
	case "windows":
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
	case "darwin":
		_ = exec.Command("open", u).Start()
	}
}

func main() {
	port := flag.Int("port", 8790, "port d'écoute")
	dir := flag.String("data", dataDir(), "dossier des données (accès, reprises)")
	noBrowser := flag.Bool("no-browser", false, "ne pas ouvrir le navigateur au démarrage")
	flag.Parse()

	store, err := NewStore(*dir)
	if err != nil {
		log.Printf("Configuration illisible (%v) : elle sera refaite.", err)
		store = &Store{dir: *dir}
		_ = os.MkdirAll(*dir, 0o700)
	}
	s := &Server{store: store, auth: NewAuth(), x: NewXtream(store), prog: NewProgress(*dir), hls: &hlsTokens{m: map[string]hlsTok{}}}
	mux := http.NewServeMux()
	s.routes(mux)
	sub, _ := fs.Sub(uiFiles, "ui")
	mux.Handle("GET /", http.FileServerFS(sub))

	addr := fmt.Sprintf(":%d", *port)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("Port %d déjà utilisé : ADI TV Web tourne peut-être déjà (ou lancez avec -port 8791).", *port)
	}
	fmt.Printf("\n  ADI TV Web %s\n\n  Sur ce PC :            http://localhost:%d\n", version, *port)
	for _, a := range lanAddresses() {
		fmt.Printf("  Autres appareils :     http://%s:%d\n", a, *port)
	}
	fmt.Printf("\n  Données : %s\n  ffmpeg (mode compatible) : %v\n\n  Laissez cette fenêtre ouverte (ou réduisez-la). Ctrl+C pour arrêter.\n\n", *dir, ffmpegPath() != "")
	if !store.Configured() && !*noBrowser {
		go func() { time.Sleep(700 * time.Millisecond); openBrowser(fmt.Sprintf("http://localhost:%d", *port)) }()
	}
	srv := &http.Server{Handler: securityHeaders(mux), ReadHeaderTimeout: 15 * time.Second, IdleTimeout: 120 * time.Second}
	log.Fatal(srv.Serve(ln))
}
