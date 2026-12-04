package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestYtCastSendsVideoToTV(t *testing.T) {
	var mu sync.Mutex
	dialCalls, binds, before := 0, 0, 0
	var sent string
	dial := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		dialCalls++
		if dialCalls < 3 { // YouTube pas encore prêt
			w.Write([]byte(`<service><state>stopped</state></service>`))
			return
		}
		w.Write([]byte(`<service><state>running</state><additionalData><screenId>scr123</screenId></additionalData></service>`))
	}))
	defer dial.Close()
	lounge := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		mu.Lock()
		defer mu.Unlock()
		switch {
		case strings.HasSuffix(r.URL.Path, "/get_lounge_token_batch"):
			if r.PostForm.Get("screen_ids") != "scr123" {
				w.WriteHeader(400)
				return
			}
			w.Write([]byte(`{"screens":[{"screenId":"scr123","loungeToken":"tok"}]}`))
		case strings.HasSuffix(r.URL.Path, "/bc/bind"):
			if r.Header.Get("X-YouTube-LoungeId-Token") != "tok" {
				w.WriteHeader(401)
				return
			}
			if r.URL.Query().Get("SID") == "" {
				binds++
				screen := ""
				if binds >= 2 {
					screen = `,"devices":"[{\"type\":\"LOUNGE_SCREEN\"}]"`
				}
				w.Write([]byte(`[[0,["c","sid1","",8]],[1,["S","gs1"]],[2,["loungeStatus",{}` + screen + `]]]`))
				return
			}
			if r.URL.Query().Get("gsessionid") == "gs1" && r.PostForm.Get("req0__sc") == "setPlaylist" {
				sent = r.PostForm.Get("req0_videoId")
			}
		}
	}))
	defer lounge.Close()
	_, port, _ := net.SplitHostPort(strings.TrimPrefix(dial.URL, "http://"))
	oldPort, oldBase := ytDialPort, ytBase
	ytDialPort, ytBase = port, lounge.URL
	defer func() { ytDialPort, ytBase = oldPort, oldBase }()
	if err := ytCast("127.0.0.1", "abcDEF12345"); err != nil {
		t.Fatal(err)
	}
	if sent != "abcDEF12345" || binds < 2 {
		t.Fatalf("vidéo envoyée %q, connexions %d", sent, binds)
	}
	// 2e fois : jeton gardé, pas besoin d'interroger la TV.
	mu.Lock()
	before, sent = dialCalls, ""
	mu.Unlock()
	if err := ytCast("127.0.0.1", "zyx987654321"); err != nil {
		t.Fatal(err)
	}
	if sent != "zyx987654321" || dialCalls != before {
		t.Fatalf("2e envoi %q, appels DIAL %d -> %d", sent, before, dialCalls)
	}
}
