package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
)

// Config : accès au fournisseur et mot de passe de l'interface web, dans le dossier de données.
// Le mot de passe du fournisseur est protégé par le système (DPAPI sous Windows) ; le mot de passe web est haché (bcrypt).
type Config struct {
	Server       string `json:"server"`
	Username     string `json:"username"`
	PasswordBlob string `json:"passwordBlob"`
	WebPassHash  string `json:"webPassHash"`
	FootballKey  string `json:"-"`
	FootballBlob string `json:"footballBlob,omitempty"`
	// TVCode : code à 6 chiffres saisi sur la TV Samsung pour le Multiplex composé par le PC.
	TVCode string `json:"tvCode,omitempty"`
}

type Store struct {
	mu   sync.RWMutex
	dir  string
	cfg  *Config
	pass string // mot de passe fournisseur en clair, en mémoire seulement
}

func NewStore(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{dir: dir}
	b, err := os.ReadFile(filepath.Join(dir, "config.json"))
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	} else if err != nil {
		return nil, err
	}
	var c Config
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(c.PasswordBlob)
	if err != nil {
		return nil, err
	}
	p, err := unprotect(raw)
	if err != nil {
		return nil, errors.New("mot de passe illisible (dossier copié depuis un autre PC ?) : refaites la configuration")
	}
	s.pass = string(p)
	if c.FootballBlob != "" {
		if fb, err := base64.StdEncoding.DecodeString(c.FootballBlob); err == nil {
			if k, err := unprotect(fb); err == nil {
				c.FootballKey = string(k)
			}
		}
	}
	s.cfg = &c
	return s, nil
}

func (s *Store) Configured() bool { s.mu.RLock(); defer s.mu.RUnlock(); return s.cfg != nil }

func (s *Store) Get() (Config, string, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.cfg == nil {
		return Config{}, "", false
	}
	return *s.cfg, s.pass, true
}

func (s *Store) Save(c Config, providerPass string) error {
	blob, err := protect([]byte(providerPass))
	if err != nil {
		return err
	}
	c.PasswordBlob = base64.StdEncoding.EncodeToString(blob)
	if c.FootballKey != "" {
		fb, err := protect([]byte(c.FootballKey))
		if err != nil {
			return err
		}
		c.FootballBlob = base64.StdEncoding.EncodeToString(fb)
	} else {
		c.FootballBlob = ""
	}
	b, _ := json.MarshalIndent(c, "", "  ")
	tmp := filepath.Join(s.dir, "config.json.tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, filepath.Join(s.dir, "config.json")); err != nil {
		return err
	}
	s.mu.Lock()
	s.cfg = &c
	s.pass = providerPass
	s.mu.Unlock()
	return nil
}

func (s *Store) Reset() error {
	s.mu.Lock()
	s.cfg = nil
	s.pass = ""
	s.mu.Unlock()
	err := os.Remove(filepath.Join(s.dir, "config.json"))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// EnsureTVCode renvoie le code TV, en le créant (ou en le renouvelant si renew) au besoin.
func (s *Store) EnsureTVCode(renew bool) (string, error) {
	c, pass, ok := s.Get()
	if !ok {
		return "", errNotConfigured
	}
	if c.TVCode != "" && !renew {
		return c.TVCode, nil
	}
	c.TVCode = randomDigits(6)
	if err := s.Save(c, pass); err != nil {
		return "", err
	}
	return c.TVCode, nil
}
