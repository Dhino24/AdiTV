//go:build !windows

package main

// Hors Windows : fichier lisible par le seul utilisateur (droits 600), sans chiffrement système.
func protect(b []byte) ([]byte, error)   { return append([]byte(nil), b...), nil }
func unprotect(b []byte) ([]byte, error) { return append([]byte(nil), b...), nil }
