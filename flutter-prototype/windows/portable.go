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
	"time"
	"unsafe"
)

//go:embed payload.zip
var payload []byte

var versionLabel = "dev"

const runtimePrefix = "dnd-v4-flutter-"

func main() {
	if err := run(); err != nil {
		if len(os.Args) > 1 && os.Args[1] == "--smoke-export" {
			fmt.Fprintln(os.Stderr, err)
		} else {
			title, _ := syscall.UTF16PtrFromString("D&D 5e 角色管理器 " + versionLabel)
			description := "无法启动便携版。"
			var exited *exec.ExitError
			if errors.As(err, &exited) {
				description = "便携版异常退出。"
			}
			message, _ := syscall.UTF16PtrFromString(description + "\n" + err.Error())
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
	dataDir := os.Getenv("DND_FLUTTER_DATA_DIR")
	if dataDir == "" {
		dataDir = filepath.Join(filepath.Dir(self), "Data-Flutter")
	}
	dataDir, err = filepath.Abs(dataDir)
	if err != nil {
		return err
	}
	dir, err := makeRuntimeDirectory(dataDir)
	if err != nil {
		return err
	}
	defer removeRuntimeDirectory(dir)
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
	childTemp, err := os.MkdirTemp(dir, "tmp-")
	if err != nil {
		return err
	}
	command := exec.Command(filepath.Join(dir, "DndV4Flutter.exe"), os.Args[1:]...)
	command.Dir = dir
	command.Env = append(os.Environ(),
		"DND_FLUTTER_DATA_DIR="+dataDir,
		"TEMP="+childTemp,
		"TMP="+childTemp,
	)
	command.Stdout, command.Stderr = os.Stdout, os.Stderr
	return command.Run()
}

func removeRuntimeDirectory(dir string) {
	// After an abrupt exit the rules worker can briefly keep its executable open.
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := os.RemoveAll(dir)
		if err == nil {
			return
		}
		if time.Now().After(deadline) {
			fmt.Fprintln(os.Stderr, err)
			return
		}
		time.Sleep(80 * time.Millisecond)
	}
}

func makeRuntimeDirectory(dataDir string) (string, error) {
	dir, err := os.MkdirTemp("", runtimePrefix)
	if err == nil {
		return dir, nil
	}
	systemTempErr := fmt.Errorf("系统临时目录：%w", err)
	if err := os.MkdirAll(dataDir, 0700); err != nil {
		return "", errors.Join(systemTempErr, fmt.Errorf("角色数据目录：%w", err))
	}
	dir, err = os.MkdirTemp(dataDir, runtimePrefix)
	if err != nil {
		return "", errors.Join(systemTempErr, fmt.Errorf("角色数据目录：%w", err))
	}
	return dir, nil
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
