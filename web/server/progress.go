package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Progress : reprise de lecture et « Ma liste », partagées par tous les navigateurs de la maison.
type Progress struct {
	mu   sync.Mutex
	path string
	Data struct {
		Items     map[string]*ProgressItem `json:"items"`
		Watchlist map[string]*ListItem     `json:"watchlist"`
		Favorites map[string]*ListItem     `json:"favorites"`
	}
}

type ProgressItem struct {
	Key      string  `json:"key"` // movie:ID, episode:ID
	Title    string  `json:"title"`
	Subtitle string  `json:"subtitle,omitempty"`
	Image    string  `json:"image,omitempty"`
	Ext      string  `json:"ext,omitempty"`
	SeriesID string  `json:"seriesId,omitempty"`
	Pos      float64 `json:"pos"`
	Dur      float64 `json:"dur"`
	Updated  int64   `json:"updated"`
}

type ListItem struct {
	Key   string `json:"key"` // movie:ID, series:ID, live:ID
	Title string `json:"title"`
	Image string `json:"image,omitempty"`
	Ext   string `json:"ext,omitempty"`
	Added int64  `json:"added"`
}

func NewProgress(dir string) *Progress {
	p := &Progress{path: filepath.Join(dir, "progress.json")}
	if b, err := os.ReadFile(p.path); err == nil {
		_ = json.Unmarshal(b, &p.Data)
	}
	if p.Data.Items == nil {
		p.Data.Items = map[string]*ProgressItem{}
	}
	if p.Data.Watchlist == nil {
		p.Data.Watchlist = map[string]*ListItem{}
	}
	if p.Data.Favorites == nil {
		p.Data.Favorites = map[string]*ListItem{}
	}
	return p
}

func (p *Progress) saveLocked() {
	b, _ := json.Marshal(p.Data)
	tmp := p.path + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		_ = os.Rename(tmp, p.path)
	}
}

func (p *Progress) Update(it ProgressItem) {
	p.mu.Lock()
	defer p.mu.Unlock()
	it.Updated = time.Now().Unix()
	if it.Dur > 0 && it.Pos/it.Dur > 0.95 { // terminé : retiré de « Reprendre »
		delete(p.Data.Items, it.Key)
	} else if it.Pos > 30 {
		p.Data.Items[it.Key] = &it
	}
	p.saveLocked()
}

func (p *Progress) Resume() []*ProgressItem {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]*ProgressItem, 0, len(p.Data.Items))
	for _, v := range p.Data.Items {
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Updated > out[j].Updated })
	if len(out) > 20 {
		out = out[:20]
	}
	return out
}

func (p *Progress) Position(key string) float64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	if v, ok := p.Data.Items[key]; ok {
		return v.Pos
	}
	return 0
}

func (p *Progress) Toggle(list string, it ListItem, on bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	m := p.Data.Watchlist
	if list == "favorites" {
		m = p.Data.Favorites
	}
	if on {
		it.Added = time.Now().Unix()
		m[it.Key] = &it
	} else {
		delete(m, it.Key)
	}
	p.saveLocked()
}

func (p *Progress) List(list string) []*ListItem {
	p.mu.Lock()
	defer p.mu.Unlock()
	m := p.Data.Watchlist
	if list == "favorites" {
		m = p.Data.Favorites
	}
	out := make([]*ListItem, 0, len(m))
	for _, v := range m {
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Added > out[j].Added })
	return out
}
