package main

import (
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestPlaylistRewriteHidesProviderURLs(t *testing.T) {
	s := &Server{hls: &hlsTokens{m: map[string]hlsTok{}}}
	base, _ := url.Parse("http://prov.example:8080/live/user/pass/1.m3u8")
	out := string(s.rewritePlaylist([]byte("#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:6,\nseg1.ts\nhttp://cdn.example/x/seg2.ts\n"), base))
	if strings.Contains(out, "user") || strings.Contains(out, "pass") || strings.Contains(out, "cdn.example") {
		t.Fatalf("adresse du fournisseur visible : %s", out)
	}
	if strings.Count(out, "/hls/seg/") != 3 {
		t.Fatalf("3 réécritures attendues : %s", out)
	}
	for _, l := range strings.Split(out, "\n") {
		if strings.HasPrefix(l, "/hls/seg/") {
			u, ok := s.hls.get(strings.TrimPrefix(l, "/hls/seg/"))
			if !ok || !strings.HasPrefix(u, "http") {
				t.Fatalf("jeton invalide")
			}
		}
	}
}

func TestInputValidation(t *testing.T) {
	for _, id := range []string{"", "12a", "../1", "123456789012345678901"} {
		if safeID(id) {
			t.Errorf("id accepté : %q", id)
		}
	}
	if !safeID("4512") || safeExt("mkv") != "mkv" || safeExt("m/../x") != "" || !validKey("movie:12") || validKey("file:12") {
		t.Error("validation incorrecte")
	}
}

func TestLoginLockout(t *testing.T) {
	a := NewAuth()
	h, _ := HashPassword("maison123")
	for i := 0; i < 5; i++ {
		r := httptest.NewRequest("POST", "/api/login", nil)
		r.RemoteAddr = "192.168.1.50:1234"
		if ok, _ := a.Login(httptest.NewRecorder(), r, h, "faux"); ok {
			t.Fatal("mauvais mot de passe accepté")
		}
	}
	r := httptest.NewRequest("POST", "/api/login", nil)
	r.RemoteAddr = "192.168.1.50:1234"
	if ok, locked := a.Login(httptest.NewRecorder(), r, h, "maison123"); ok || !locked {
		t.Fatal("blocage après 5 essais attendu")
	}
}

func TestProgressKeepsOnlyMeaningfulResume(t *testing.T) {
	p := NewProgress(t.TempDir())
	p.Update(ProgressItem{Key: "movie:1", Pos: 10, Dur: 100})
	p.Update(ProgressItem{Key: "movie:2", Pos: 50, Dur: 100})
	p.Update(ProgressItem{Key: "movie:3", Pos: 97, Dur: 100})
	if r := p.Resume(); len(r) != 1 || r[0].Key != "movie:2" {
		t.Fatalf("reprise inattendue : %+v", r)
	}
}
