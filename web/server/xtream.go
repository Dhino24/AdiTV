package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Xtream : client de l'API « player_api.php » du fournisseur, avec cache mémoire.
// Les adresses contenant identifiant et mot de passe ne sont jamais renvoyées au navigateur ni journalisées.
type Xtream struct {
	store  *Store
	client *http.Client
	mu     sync.Mutex
	cache  map[string]cacheEntry
}

type cacheEntry struct {
	at   time.Time
	body json.RawMessage
}

var errNotConfigured = errors.New("ADI TV Web n'est pas encore configuré")

func NewXtream(s *Store) *Xtream {
	return &Xtream{store: s, cache: map[string]cacheEntry{}, client: &http.Client{
		Timeout: 0, // flux longs : délais gérés par contexte
		Transport: &http.Transport{
			Proxy:                 http.ProxyFromEnvironment,
			ResponseHeaderTimeout: 60 * time.Second,
			MaxIdleConnsPerHost:   4,
			IdleConnTimeout:       60 * time.Second,
		},
	}}
}

func (x *Xtream) base() (Config, string, error) {
	c, p, ok := x.store.Get()
	if !ok {
		return c, "", errNotConfigured
	}
	return c, p, nil
}

func (x *Xtream) apiURL(params url.Values) (string, error) {
	c, p, err := x.base()
	if err != nil {
		return "", err
	}
	params.Set("username", c.Username)
	params.Set("password", p)
	return strings.TrimRight(c.Server, "/") + "/player_api.php?" + params.Encode(), nil
}

// API appelle player_api.php ; résultat gardé [ttl].
func (x *Xtream) API(ctx context.Context, ttl time.Duration, kv ...string) (json.RawMessage, error) {
	params := url.Values{}
	for i := 0; i+1 < len(kv); i += 2 {
		params.Set(kv[i], kv[i+1])
	}
	key := params.Encode()
	if ttl > 0 {
		x.mu.Lock()
		e, ok := x.cache[key]
		x.mu.Unlock()
		if ok && time.Since(e.at) < ttl {
			return e.body, nil
		}
	}
	u, err := x.apiURL(params)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	req.Header.Set("User-Agent", userAgent)
	resp, err := x.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fournisseur injoignable (%s)", errKind(err))
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("le fournisseur a répondu HTTP %d", resp.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, 200<<20))
	if err != nil {
		return nil, fmt.Errorf("réponse incomplète du fournisseur")
	}
	if !json.Valid(b) {
		return nil, fmt.Errorf("réponse inattendue du fournisseur (identifiants refusés ?)")
	}
	if ttl > 0 {
		x.mu.Lock()
		x.cache[key] = cacheEntry{time.Now(), b}
		x.mu.Unlock()
	}
	return b, nil
}

func (x *Xtream) ClearCache() { x.mu.Lock(); x.cache = map[string]cacheEntry{}; x.mu.Unlock() }

// StreamURL : adresse du flux chez le fournisseur (côté serveur seulement).
func (x *Xtream) StreamURL(kind, id, ext string) (string, error) {
	c, p, err := x.base()
	if err != nil {
		return "", err
	}
	seg := map[string]string{"live": "live", "movie": "movie", "series": "series"}[kind]
	if seg == "" {
		return "", errors.New("type inconnu")
	}
	return fmt.Sprintf("%s/%s/%s/%s/%s.%s", strings.TrimRight(c.Server, "/"), seg, url.PathEscape(c.Username), url.PathEscape(p), url.PathEscape(id), ext), nil
}

// errKind : message d'erreur réseau sans l'adresse (qui contient les identifiants).
func errKind(err error) string {
	var ue *url.Error
	if errors.As(err, &ue) {
		err = ue.Err
	}
	s := err.Error()
	switch {
	case strings.Contains(s, "timeout") || strings.Contains(s, "deadline"):
		return "délai dépassé"
	case strings.Contains(s, "no such host"):
		return "adresse introuvable"
	case strings.Contains(s, "refused"):
		return "connexion refusée"
	case strings.Contains(s, "certificate"):
		return "certificat refusé"
	}
	return "erreur réseau"
}
