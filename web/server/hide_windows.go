//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

// hideWindow : ffmpeg sans fenêtre noire.
func hideWindow(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}
