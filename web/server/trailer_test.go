package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestYtdlpReason(t *testing.T) {
	cases := map[string]string{
		"WARNING: x\nERROR: [youtube] abc: Sign in to confirm you're not a bot": "anti-robot",
		"ERROR: [youtube] abc: Requested format is not available":               "aucun format",
		"WARNING: No supported JavaScript runtime could be found":               "Deno",
		"ERROR: [youtube] abc: Video unavailable":                               "retirée",
		"ERROR: boom at https://secret.example/stream?token=1":                  "yt-dlp : boom at",
	}
	for in, want := range cases {
		got := ytdlpReason(in)
		if !strings.Contains(got, want) || strings.Contains(got, "secret") {
			t.Errorf("%q -> %q (attendu %q)", in, got, want)
		}
	}
}

func TestTrailerErrorIsExplained(t *testing.T) {
	dir := t.TempDir()
	fake := filepath.Join(dir, "yt-dlp")
	if err := os.WriteFile(fake, []byte("#!/bin/sh\necho 'ERROR: [youtube] k: Sign in to confirm you are not a bot' >&2\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	s := &Server{}
	w := httptest.NewRecorder()
	s.trailer(w, httptest.NewRequest("GET", "/trailer/abcdefghijk.mp4", nil), "abcdefghijk")
	if w.Code != 502 || !strings.Contains(w.Body.String(), "anti-robot") {
		t.Fatalf("code %d, corps %q", w.Code, w.Body.String())
	}
}

func TestTrailerProbeOK(t *testing.T) {
	dir := t.TempDir()
	fake := filepath.Join(dir, "yt-dlp")
	js := `{"url":"https://example.invalid/v.mp4","protocol":"https","http_headers":{"User-Agent":"UA-yt","Cookie":"x"}}`
	if err := os.WriteFile(fake, []byte("#!/bin/sh\necho '"+js+"'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	s := &Server{}
	w := httptest.NewRecorder()
	s.trailer(w, httptest.NewRequest("GET", "/trailer/zzzzzzzzzzz.mp4?probe=1", nil), "zzzzzzzzzzz")
	if w.Code != 204 {
		t.Fatalf("code %d, corps %q", w.Code, w.Body.String())
	}
	c := trailers.m["zzzzzzzzzzz"]
	if c.hdr["User-Agent"] != "UA-yt" || c.hdr["Cookie"] != "" {
		t.Fatalf("en-têtes %v", c.hdr)
	}
}
