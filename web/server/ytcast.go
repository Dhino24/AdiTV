package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Bandes-annonces dans l'appli YouTube de la TV Samsung.
// La TV ouvre YouTube elle-même, mais YouTube ignore la vidéo demandée au lancement.
// Le PC fait alors comme un téléphone qui « caste » : il lit l'identifiant d'écran
// de YouTube sur la TV (DIAL, port 8080), se jumelle (Lounge) et envoie la vidéo.

var (
	ytHTTP     = &http.Client{Timeout: 10 * time.Second}
	ytDialPort = "8080"
	ytBase     = "https://www.youtube.com/api/lounge"
	reScreenID = regexp.MustCompile(`<screenId>([^<]+)</screenId>`)
	reSID      = regexp.MustCompile(`"c","([^"]+)"`)
	reGSession = regexp.MustCompile(`"S","([^"]+)"`)
	ytTick     = 250 * time.Millisecond
	// Jeton de jumelage gardé par TV : les fois suivantes, on n'attend plus que YouTube réponde en DIAL.
	ytTokens = struct {
		sync.Mutex
		m map[string]string
	}{m: map[string]string{}}
)

// ytScreenID lit l'identifiant d'écran de l'appli YouTube sur la TV (vide tant qu'elle n'est pas prête).
func ytScreenID(ctx context.Context, tv string) string {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+net.JoinHostPort(tv, ytDialPort)+"/ws/apps/YouTube", nil)
	req.Header.Set("Origin", "https://www.youtube.com")
	resp, err := ytHTTP.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if m := reScreenID.FindSubmatch(b); m != nil && strings.Contains(string(b), "running") {
		return strings.TrimSpace(string(m[1]))
	}
	return ""
}

func ytPost(ctx context.Context, u string, form url.Values, token string) (string, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if token != "" {
		req.Header.Set("X-YouTube-LoungeId-Token", token)
	}
	resp, err := ytHTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("YouTube HTTP %d", resp.StatusCode)
	}
	return string(b), nil
}

// ytToken obtient le jeton de jumelage : identifiant d'écran lu sur la TV (DIAL), puis jeton YouTube.
func ytToken(ctx context.Context, tv string) (string, error) {
	screen := ""
	for screen == "" {
		if screen = ytScreenID(ctx, tv); screen != "" {
			break
		}
		select {
		case <-ctx.Done():
			return "", fmt.Errorf("YouTube ne répond pas sur la TV %s (port %s)", tv, ytDialPort)
		case <-time.After(ytTick):
		}
	}
	body, err := ytPost(ctx, ytBase+"/pairing/get_lounge_token_batch", url.Values{"screen_ids": {screen}}, "")
	if err != nil {
		return "", err
	}
	var tok struct {
		Screens []struct {
			LoungeToken string `json:"loungeToken"`
		} `json:"screens"`
	}
	if json.Unmarshal([]byte(body), &tok) != nil || len(tok.Screens) == 0 || tok.Screens[0].LoungeToken == "" {
		return "", fmt.Errorf("jumelage YouTube refusé")
	}
	return tok.Screens[0].LoungeToken, nil
}

// ytCast envoie la vidéo à l'appli YouTube de la TV. Attend jusqu'à 45 s que YouTube soit prêt.
func ytCast(tv, videoID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	ytTokens.Lock()
	token := ytTokens.m[tv]
	ytTokens.Unlock()
	if token != "" {
		err := ytSend(ctx, token, videoID)
		if err == nil || ctx.Err() != nil {
			return err
		}
		// Jeton périmé (YouTube réinitialisé) : on refait le jumelage.
	}
	token, err := ytToken(ctx, tv)
	if err != nil {
		return err
	}
	ytTokens.Lock()
	ytTokens.m[tv] = token
	ytTokens.Unlock()
	return ytSend(ctx, token, videoID)
}

func ytSend(ctx context.Context, token, videoID string) error {
	idb := make([]byte, 12)
	_, _ = rand.Read(idb)
	id := hex.EncodeToString(idb)
	params := func(extra url.Values) string {
		q := url.Values{"device": {"REMOTE_CONTROL"}, "id": {id}, "name": {"ADI TV"}, "mdx-version": {"3"},
			"pairing_type": {"cast"}, "app": {"android-phone-13.14.55"}, "VER": {"8"}, "CVER": {"1"}}
		for k, v := range extra {
			q[k] = v
		}
		return ytBase + "/bc/bind?" + q.Encode()
	}
	// Se connecter, en attendant que l'écran YouTube de la TV soit en ligne.
	var sid, gs string
	for i := 0; ; i++ {
		b, err := ytPost(ctx, params(url.Values{"RID": {"0"}}), url.Values{"count": {"0"}}, token)
		if err != nil && strings.Contains(err.Error(), "HTTP 4") {
			return err // jeton refusé
		}
		if err == nil {
			if m := reSID.FindStringSubmatch(b); m != nil {
				sid = m[1]
			}
			if m := reGSession.FindStringSubmatch(b); m != nil {
				gs = m[1]
			}
			if sid != "" && gs != "" && strings.Contains(b, "LOUNGE_SCREEN") {
				break
			}
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("l'écran YouTube de la TV n'est pas en ligne")
		case <-time.After(ytTick):
		}
	}
	_, err := ytPost(ctx, params(url.Values{"RID": {"1"}, "SID": {sid}, "gsessionid": {gs}}), url.Values{
		"count": {"1"}, "ofs": {"0"}, "req0__sc": {"setPlaylist"}, "req0_videoId": {videoID}, "req0_videoIds": {videoID},
		"req0_currentTime": {"0"}, "req0_currentIndex": {"-1"}, "req0_audioOnly": {"false"}, "req0_listId": {""},
	}, token)
	return err
}

func (s *Server) ytCastHandler(w http.ResponseWriter, r *http.Request, key string) {
	tv := clientIP(r)
	ip := net.ParseIP(tv)
	if ip == nil || !(ip.IsPrivate() || ip.IsLoopback()) {
		http.Error(w, "La TV doit être sur le même réseau que le PC (adresse 192.168…).", http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusAccepted)
	go func() {
		if err := ytCast(tv, key); err != nil {
			log.Printf("Bande-annonce YouTube %s : %v", key, err)
		} else {
			log.Printf("Bande-annonce YouTube %s envoyée à la TV", key)
		}
	}()
}
