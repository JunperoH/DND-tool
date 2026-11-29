package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

//go:embed payload.zip
var payload []byte

var versionLabel = "dev"

func main() {
	if err := run(); err != nil {
		if len(os.Args) > 1 && os.Args[1] == "--smoke-export" {
			fmt.Fprintln(os.Stderr, err)
		} else {
			title, _ := syscall.UTF16PtrFromString("D&D 5e 角色管理器 " + versionLabel)
			message, _ := syscall.UTF16PtrFromString("无法启动便携版。\n" + err.Error())
			syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0,
				uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), 0x10)
		}
		os.Exit(1)
	}
}

func run() error {
	self, err := os.Executable()
	if err != nil {
		return err
	}
	dir, err := os.MkdirTemp("", "dnd-v4-flutter-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	archive, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return err
	}
	for _, entry := range archive.File {
		if entry.FileInfo().IsDir() {
			continue
		}
		if err := extract(dir, entry); err != nil {
			return err
		}
	}
	command := exec.Command(filepath.Join(dir, "DndV4Flutter.exe"), os.Args[1:]...)
	command.Dir = dir
	if os.Getenv("DND_FLUTTER_DATA_DIR") == "" {
		command.Env = append(os.Environ(), "DND_FLUTTER_DATA_DIR="+filepath.Join(filepath.Dir(self), "Data-Flutter"))
	}
	command.Stdout, command.Stderr = os.Stdout, os.Stderr
	return command.Run()
}

func extract(dir string, entry *zip.File) error {
	if !fs.ValidPath(entry.Name) || !entry.Mode().IsRegular() {
		return fmt.Errorf("invalid runtime entry: %s", entry.Name)
	}
	relative, err := filepath.Localize(entry.Name)
	if err != nil {
		return err
	}
	destination := filepath.Join(dir, relative)
	if err := os.MkdirAll(filepath.Dir(destination), 0700); err != nil {
		return err
	}
	source, err := entry.Open()
	if err != nil {
		return err
	}
	defer source.Close()
	file, err := os.OpenFile(destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(file, source)
	return errors.Join(copyErr, file.Close())
}
