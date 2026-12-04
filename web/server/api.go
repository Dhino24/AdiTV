package main

import (
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

type Server struct {
	store *Store
	auth  *Auth
	x     *Xtream
	prog  *Progress
	hls   *hlsTokens
}

// Item : élément compact renvoyé au navigateur (sans adresse de flux).
type Item struct {
	ID     string  `json:"id"`
	Kind   string  `json:"kind"` // live, movie, series
	Name   string  `json:"name"`
	Image  string  `json:"image,omitempty"`
	Cat    string  `json:"cat,omitempty"`
	Added  int64   `json:"added,omitempty"`
	Rating float64 `json:"rating,omitempty"`
	Ext    string  `json:"ext,omitempty"`
	EPG    string  `json:"epg,omitempty"`
	Genre  string  `json:"genre,omitempty"`
	Year   string  `json:"year,omitempty"`
}

func str(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case bool:
		if t {
			return "1"
		}
		return "0"
	}
	return ""
}

func num(v any) float64 { f, _ := strconv.ParseFloat(str(v), 64); return f }

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func jsonErr(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

var actions = map[string][2]string{ // type → (catégories, éléments)
	"live":   {"get_live_categories", "get_live_streams"},
	"movie":  {"get_vod_categories", "get_vod_streams"},
	"series": {"get_series_categories", "get_series"},
}

func (s *Server) items(r *http.Request, kind, cat string) ([]Item, error) {
	a, ok := actions[kind]
	if !ok {
		return nil, fmt.Errorf("type inconnu")
	}
	kv := []string{"action", a[1]}
	if cat != "" {
		kv = append(kv, "category_id", cat)
	}
	raw, err := s.x.API(r.Context(), 6*time.Hour, kv...)
	if err != nil {
		return nil, err
	}
	var arr []map[string]any
	if json.Unmarshal(raw, &arr) != nil {
		return []Item{}, nil
	}
	out := make([]Item, 0, len(arr))
	for _, o := range arr {
		it := Item{Kind: kind, Name: strings.TrimSpace(str(o["name"])), Cat: str(o["category_id"]), Rating: num(o["rating"])}
		switch kind {
		case "live":
			it.ID, it.Image, it.EPG = str(o["stream_id"]), str(o["stream_icon"]), str(o["epg_channel_id"])
		case "movie":
			it.ID, it.Image, it.Ext = str(o["stream_id"]), str(o["stream_icon"]), safeExt(str(o["container_extension"]))
			it.Added = int64(num(o["added"]))
		case "series":
			it.ID, it.Image, it.Genre = str(o["series_id"]), str(o["cover"]), str(o["genre"])
			it.Added = int64(num(o["last_modified"]))
			it.Year = str(o["releaseDate"])
			if len(it.Year) > 4 {
				it.Year = it.Year[:4]
			}
		}
		if it.ID != "" && it.Name != "" {
			out = append(out, it)
		}
	}
	return out, nil
}

func normalize(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		} else {
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func (s *Server) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{
			"configured": s.store.Configured(), "authed": s.auth.Valid(r), "local": isLoopback(r),
			"ffmpeg": ffmpegPath() != "", "version": version, "addrs": lanURLs(r),
			"autostart": autostartEnabled(), "autostartSupported": autostartSupported() && isLoopback(r),
		})
	})
	mux.HandleFunc("POST /api/setup", s.setup)
	mux.HandleFunc("POST /api/login", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Password string }
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in)
		c, _, ok := s.store.Get()
		if !ok {
			jsonErr(w, 409, "Pas encore configuré.")
			return
		}
		if okk, locked := s.auth.Login(w, r, c.WebPassHash, in.Password); !okk {
			if locked {
				jsonErr(w, 429, "Trop d'essais : réessayez dans 10 minutes.")
			} else {
				jsonErr(w, 401, "Mot de passe incorrect.")
			}
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
		s.auth.Logout(w, r)
		writeJSON(w, map[string]bool{"ok": true})
	})

	// --- tout ce qui suit demande une session ---
	mux.Handle("GET /api/account", s.authed(func(w http.ResponseWriter, r *http.Request) {
		raw, err := s.x.API(r.Context(), 10*time.Minute)
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		var o struct {
			UserInfo map[string]any `json:"user_info"`
		}
		_ = json.Unmarshal(raw, &o)
		u := o.UserInfo
		writeJSON(w, map[string]any{"status": str(u["status"]), "exp": int64(num(u["exp_date"])), "max": int(num(u["max_connections"])), "active": int(num(u["active_cons"]))})
	}))
	mux.Handle("GET /api/categories", s.authed(func(w http.ResponseWriter, r *http.Request) {
		a, ok := actions[r.URL.Query().Get("type")]
		if !ok {
			jsonErr(w, 400, "type inconnu")
			return
		}
		raw, err := s.x.API(r.Context(), 6*time.Hour, "action", a[0])
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		var arr []map[string]any
		_ = json.Unmarshal(raw, &arr)
		out := []map[string]string{}
		for _, o := range arr {
			out = append(out, map[string]string{"id": str(o["category_id"]), "name": str(o["category_name"])})
		}
		writeJSON(w, out)
	}))
	mux.Handle("GET /api/items", s.authed(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		its, err := s.items(r, q.Get("type"), q.Get("cat"))
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		if q.Get("sort") == "recent" {
			its = append([]Item(nil), its...)
			sort.SliceStable(its, func(i, j int) bool { return its[i].Added > its[j].Added })
		}
		if n, _ := strconv.Atoi(q.Get("limit")); n > 0 && n < len(its) {
			its = its[:n]
		}
		writeJSON(w, its)
	}))
	mux.Handle("GET /api/search", s.authed(func(w http.ResponseWriter, r *http.Request) {
		q := normalize(r.URL.Query().Get("q"))
		if len(q) < 2 {
			writeJSON(w, []Item{})
			return
		}
		out := []Item{}
		for _, k := range []string{"movie", "series", "live"} {
			its, err := s.items(r, k, "")
			if err != nil {
				continue
			}
			n := 0
			for _, it := range its {
				if strings.Contains(normalize(it.Name), q) {
					out = append(out, it)
					if n++; n >= 60 {
						break
					}
				}
			}
		}
		writeJSON(w, out)
	}))
	mux.Handle("GET /api/movie/{id}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		if !safeID(r.PathValue("id")) {
			jsonErr(w, 400, "id")
			return
		}
		raw, err := s.x.API(r.Context(), 24*time.Hour, "action", "get_vod_info", "vod_id", r.PathValue("id"))
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		var o struct {
			Info  map[string]any `json:"info"`
			Movie map[string]any `json:"movie_data"`
		}
		_ = json.Unmarshal(raw, &o)
		i := o.Info
		writeJSON(w, map[string]any{
			"id": r.PathValue("id"), "name": firstNonEmpty(str(i["name"]), str(o.Movie["name"])), "plot": firstNonEmpty(str(i["plot"]), str(i["description"])),
			"cast": str(i["cast"]), "director": str(i["director"]), "genre": str(i["genre"]), "year": firstNonEmpty(str(i["releasedate"]), str(i["release_date"])),
			"duration": str(i["duration"]), "rating": num(i["rating"]), "image": firstNonEmpty(str(i["movie_image"]), str(i["cover_big"])),
			"backdrop": firstStr(i["backdrop_path"]), "trailer": str(i["youtube_trailer"]),
			"ext": safeExt(str(o.Movie["container_extension"])), "pos": s.prog.Position("movie:" + r.PathValue("id")),
		})
	}))
	mux.Handle("GET /api/series/{id}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		if !safeID(r.PathValue("id")) {
			jsonErr(w, 400, "id")
			return
		}
		raw, err := s.x.API(r.Context(), time.Hour, "action", "get_series_info", "series_id", r.PathValue("id"))
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		var o struct {
			Info     map[string]any              `json:"info"`
			Episodes map[string][]map[string]any `json:"episodes"`
		}
		_ = json.Unmarshal(raw, &o)
		type ep struct {
			ID     string  `json:"id"`
			Season int     `json:"season"`
			Num    int     `json:"num"`
			Title  string  `json:"title"`
			Ext    string  `json:"ext"`
			Image  string  `json:"image,omitempty"`
			Plot   string  `json:"plot,omitempty"`
			Dur    string  `json:"duration,omitempty"`
			Pos    float64 `json:"pos,omitempty"`
		}
		eps := []ep{}
		for season, list := range o.Episodes {
			sn, _ := strconv.Atoi(season)
			for _, e := range list {
				info, _ := e["info"].(map[string]any)
				id := str(e["id"])
				eps = append(eps, ep{ID: id, Season: sn, Num: int(num(e["episode_num"])), Title: str(e["title"]), Ext: safeExt(str(e["container_extension"])),
					Image: str(info["movie_image"]), Plot: str(info["plot"]), Dur: str(info["duration"]), Pos: s.prog.Position("episode:" + id)})
			}
		}
		sort.Slice(eps, func(i, j int) bool {
			if eps[i].Season != eps[j].Season {
				return eps[i].Season < eps[j].Season
			}
			return eps[i].Num < eps[j].Num
		})
		i := o.Info
		writeJSON(w, map[string]any{"id": r.PathValue("id"), "name": str(i["name"]), "plot": str(i["plot"]), "cast": str(i["cast"]), "genre": str(i["genre"]),
			"year": str(i["releaseDate"]), "rating": num(i["rating"]), "image": str(i["cover"]), "backdrop": firstStr(i["backdrop_path"]), "episodes": eps})
	}))
	mux.Handle("GET /api/epg/{id}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		if !safeID(r.PathValue("id")) {
			jsonErr(w, 400, "id")
			return
		}
		raw, err := s.x.API(r.Context(), 5*time.Minute, "action", "get_short_epg", "stream_id", r.PathValue("id"), "limit", "4")
		if err != nil {
			jsonErr(w, 502, err.Error())
			return
		}
		var o struct {
			EPG []map[string]any `json:"epg_listings"`
		}
		_ = json.Unmarshal(raw, &o)
		out := []map[string]any{}
		for _, e := range o.EPG {
			out = append(out, map[string]any{"title": b64(str(e["title"])), "desc": b64(str(e["description"])),
				"start": int64(num(e["start_timestamp"])), "end": int64(num(e["stop_timestamp"]))})
		}
		writeJSON(w, out)
	}))
	mux.Handle("GET /api/resume", s.authed(func(w http.ResponseWriter, r *http.Request) { writeJSON(w, s.prog.Resume()) }))
	mux.Handle("POST /api/progress", s.authed(func(w http.ResponseWriter, r *http.Request) {
		var it ProgressItem
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&it) != nil || !validKey(it.Key) {
			jsonErr(w, 400, "requête invalide")
			return
		}
		s.prog.Update(it)
		writeJSON(w, map[string]bool{"ok": true})
	}))
	mux.Handle("GET /api/list/{name}", s.authed(func(w http.ResponseWriter, r *http.Request) { writeJSON(w, s.prog.List(r.PathValue("name"))) }))
	mux.Handle("POST /api/list/{name}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ListItem
			On bool `json:"on"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&in) != nil || !validKey(in.Key) {
			jsonErr(w, 400, "requête invalide")
			return
		}
		s.prog.Toggle(r.PathValue("name"), in.ListItem, in.On)
		writeJSON(w, map[string]bool{"ok": true})
	}))
	mux.Handle("POST /api/autostart", s.authed(func(w http.ResponseWriter, r *http.Request) {
		if !isLoopback(r) {
			jsonErr(w, 403, "À faire depuis le PC lui-même.")
			return
		}
		var in struct{ On bool }
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 256)).Decode(&in)
		if err := setAutostart(in.On); err != nil {
			jsonErr(w, 500, "Impossible : "+err.Error())
			return
		}
		writeJSON(w, map[string]bool{"ok": true, "on": autostartEnabled()})
	}))
	// Code TV (Multiplex composé par le PC pour la TV Samsung).
	mux.Handle("GET /api/tvcode", s.authed(func(w http.ResponseWriter, r *http.Request) {
		code, err := s.store.EnsureTVCode(false)
		if err != nil {
			jsonErr(w, 500, err.Error())
			return
		}
		writeJSON(w, map[string]any{"code": code, "ffmpeg": ffmpegPath() != "", "addrs": lanURLs(r)})
	}))
	mux.Handle("POST /api/tvcode", s.authed(func(w http.ResponseWriter, r *http.Request) {
		code, err := s.store.EnsureTVCode(true)
		if err != nil {
			jsonErr(w, 500, err.Error())
			return
		}
		writeJSON(w, map[string]any{"code": code})
	}))
	// Vérification du code TV (réglage sur la TV), sans flux.
	mux.HandleFunc("GET /api/tvcheck", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		ip := clientIP(r)
		if s.auth.blocked(ip) {
			jsonErr(w, 429, "Trop d'essais : réessayez dans 10 minutes.")
			return
		}
		c, _, ok := s.store.Get()
		if !ok || c.TVCode == "" || !same(r.URL.Query().Get("k"), c.TVCode) {
			s.auth.fail(ip)
			jsonErr(w, 403, "Code TV incorrect.")
			return
		}
		writeJSON(w, map[string]any{"ok": true, "ffmpeg": ffmpegPath() != "", "ytdlp": ytdlpPath() != "", "version": version})
	})
	// Bande-annonce pour la TV (code TV) : vidéo YouTube relayée par le PC, lue par le lecteur de la TV.
	// Bande-annonce dans l'appli YouTube de la TV : le PC envoie la vidéo comme un téléphone qui caste.
	mux.HandleFunc("GET /api/ytcast/{key}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		ip := clientIP(r)
		if s.auth.blocked(ip) {
			http.Error(w, "trop d'essais", http.StatusTooManyRequests)
			return
		}
		c, _, ok := s.store.Get()
		if !ok || c.TVCode == "" || !same(r.URL.Query().Get("k"), c.TVCode) {
			s.auth.fail(ip)
			http.Error(w, "code TV incorrect", http.StatusForbidden)
			return
		}
		key := r.PathValue("key")
		if len(key) < 6 || len(key) > 20 || strings.Trim(key, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") != "" {
			http.Error(w, "bande-annonce invalide", http.StatusBadRequest)
			return
		}
		s.ytCastHandler(w, r, key)
	})
	mux.HandleFunc("GET /trailer/{key}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		ip := clientIP(r)
		if s.auth.blocked(ip) {
			http.Error(w, "trop d'essais", http.StatusTooManyRequests)
			return
		}
		c, _, ok := s.store.Get()
		if !ok || c.TVCode == "" || !same(r.URL.Query().Get("k"), c.TVCode) {
			s.auth.fail(ip)
			http.Error(w, "code TV incorrect", http.StatusForbidden)
			return
		}
		key := strings.TrimSuffix(r.PathValue("key"), ".mp4")
		if len(key) < 6 || len(key) > 20 || strings.Trim(key, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") != "" {
			http.Error(w, "bande-annonce invalide", http.StatusBadRequest)
			return
		}
		s.trailer(w, r, key)
	})
	// Mosaïque pour la TV : accès par le code TV (pas de session navigateur sur la TV), 5 essais faux / 10 min.
	mux.HandleFunc("GET /mosaic/{a}/{file}", func(w http.ResponseWriter, r *http.Request) {
		ip := clientIP(r)
		if s.auth.blocked(ip) {
			http.Error(w, "trop d'essais", http.StatusTooManyRequests)
			return
		}
		c, _, ok := s.store.Get()
		if !ok || c.TVCode == "" || !same(r.URL.Query().Get("k"), c.TVCode) {
			s.auth.fail(ip)
			http.Error(w, "code TV incorrect", http.StatusForbidden)
			return
		}
		a := r.PathValue("a")
		b, _, _ := strings.Cut(r.PathValue("file"), ".")
		if !safeID(a) || !safeID(b) {
			http.Error(w, "chaîne invalide", http.StatusBadRequest)
			return
		}
		upA, _ := s.x.StreamURL("live", a, "ts")
		upB, _ := s.x.StreamURL("live", b, "ts")
		s.mosaic(w, r, upA, upB, r.URL.Query().Get("q") != "720")
	})
	mux.Handle("POST /api/refresh", s.authed(func(w http.ResponseWriter, r *http.Request) {
		s.x.ClearCache()
		writeJSON(w, map[string]bool{"ok": true})
	}))
	mux.Handle("POST /api/reset", s.authed(func(w http.ResponseWriter, r *http.Request) {
		if !isLoopback(r) {
			jsonErr(w, 403, "À faire depuis le PC lui-même.")
			return
		}
		_ = s.store.Reset()
		s.x.ClearCache()
		s.auth.LogoutAll()
		writeJSON(w, map[string]bool{"ok": true})
	}))

	// --- flux ---
	mux.Handle("GET /stream/{kind}/{file}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		kind, file := r.PathValue("kind"), r.PathValue("file")
		id, ext, _ := strings.Cut(file, ".")
		ext = safeExt(ext)
		if !safeID(id) || ext == "" {
			http.Error(w, "flux invalide", 400)
			return
		}
		up, err := s.x.StreamURL(kind, id, ext)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		if ext == "m3u8" {
			s.serveHLS(w, r, up)
			return
		}
		if r.URL.Query().Get("compat") == "1" {
			src := ext
			if kind == "live" {
				src = "ts"
			}
			up, _ = s.x.StreamURL(kind, id, src)
			t, _ := strconv.ParseFloat(r.URL.Query().Get("t"), 64)
			s.remux(w, r, up, kind == "live", t)
			return
		}
		s.proxyStream(w, r, up, ext)
	}))
	mux.Handle("GET /hls/seg/{tok}", s.authed(func(w http.ResponseWriter, r *http.Request) {
		u, ok := s.hls.get(r.PathValue("tok"))
		if !ok {
			http.Error(w, "segment expiré", 404)
			return
		}
		s.serveHLS(w, r, u)
	}))
}

func same(a, b string) bool {
	return len(a) == len(b) && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func validKey(k string) bool {
	kind, id, ok := strings.Cut(k, ":")
	return ok && (kind == "movie" || kind == "episode" || kind == "series" || kind == "live") && safeID(id)
}

func firstNonEmpty(v ...string) string {
	for _, s := range v {
		if strings.TrimSpace(s) != "" {
			return s
		}
	}
	return ""
}

func firstStr(v any) string {
	if a, ok := v.([]any); ok && len(a) > 0 {
		return str(a[0])
	}
	return str(v)
}

func b64(s string) string {
	if b, err := base64.StdEncoding.DecodeString(s); err == nil {
		return string(b)
	}
	return s
}

// authed : session obligatoire ; modifications refusées depuis un autre site.
func (s *Server) authed(h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.auth.Valid(r) {
			jsonErr(w, 401, "Connexion requise.")
			return
		}
		if r.Method != http.MethodGet && !sameOrigin(r) {
			jsonErr(w, 403, "Origine refusée.")
			return
		}
		h(w, r)
	})
}

// setup : première configuration (depuis le PC lui-même), ou modification par une session ouverte sur le PC.
func (s *Server) setup(w http.ResponseWriter, r *http.Request) {
	if !isLoopback(r) {
		jsonErr(w, 403, "La configuration se fait sur le PC qui fait tourner ADI TV Web (adresse http://localhost:8790).")
		return
	}
	if s.store.Configured() && !s.auth.Valid(r) {
		jsonErr(w, 401, "Connexion requise.")
		return
	}
	if !sameOrigin(r) {
		jsonErr(w, 403, "Origine refusée.")
		return
	}
	var in struct{ Server, Username, Password, WebPassword string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&in) != nil {
		jsonErr(w, 400, "requête invalide")
		return
	}
	in.Server = strings.TrimRight(strings.TrimSpace(in.Server), "/")
	if !strings.HasPrefix(in.Server, "http://") && !strings.HasPrefix(in.Server, "https://") {
		in.Server = "http://" + in.Server
	}
	if in.Username == "" || in.Password == "" || len(in.WebPassword) < 6 {
		jsonErr(w, 400, "Renseignez tout ; mot de passe ADI TV Web : 6 caractères minimum.")
		return
	}
	// Vérification auprès du fournisseur avant d'enregistrer.
	tmp := &Store{cfg: &Config{Server: in.Server, Username: in.Username}, pass: in.Password}
	raw, err := NewXtream(tmp).API(r.Context(), 0)
	if err != nil {
		jsonErr(w, 400, "Connexion impossible : "+err.Error())
		return
	}
	var o struct {
		UserInfo map[string]any `json:"user_info"`
	}
	_ = json.Unmarshal(raw, &o)
	if str(o.UserInfo["auth"]) != "1" {
		jsonErr(w, 400, "Identifiant ou mot de passe refusé par le fournisseur.")
		return
	}
	hash, err := HashPassword(in.WebPassword)
	if err != nil {
		jsonErr(w, 500, "erreur interne")
		return
	}
	if err := s.store.Save(Config{Server: in.Server, Username: in.Username, WebPassHash: hash}, in.Password); err != nil {
		jsonErr(w, 500, "Enregistrement impossible : "+err.Error())
		return
	}
	s.x.ClearCache()
	s.auth.LogoutAll()
	s.auth.Open(w)
	writeJSON(w, map[string]bool{"ok": true})
}

// lanURLs : adresses à ouvrir sur les autres appareils (session ouverte seulement).
func lanURLs(r *http.Request) []string {
	_, port, _ := strings.Cut(r.Host, ":")
	if port == "" {
		port = "80"
	}
	out := []string{}
	for _, a := range lanAddresses() {
		out = append(out, "http://"+a+":"+port)
	}
	return out
}
