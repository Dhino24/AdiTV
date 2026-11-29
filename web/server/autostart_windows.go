//go:build windows

package main

import (
	"os"
	"path/filepath"
	"strings"
)

// Lancement au démarrage de Windows, sans fenêtre : petit script dans le dossier « Démarrage » de l'utilisateur.
func startupFile() string {
	return filepath.Join(os.Getenv("APPDATA"), `Microsoft\Windows\Start Menu\Programs\Startup`, "ADI TV Web.vbs")
}

func autostartSupported() bool { return true }

func autostartEnabled() bool { _, err := os.Stat(startupFile()); return err == nil }

func setAutostart(on bool) error {
	if !on {
		err := os.Remove(startupFile())
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	q := strings.ReplaceAll(exe, `"`, `""`)
	script := "CreateObject(\"WScript.Shell\").Run \"\"\"" + q + "\"\" -no-browser\", 0, False\r\n"
	return os.WriteFile(startupFile(), []byte(script), 0o644)
}
