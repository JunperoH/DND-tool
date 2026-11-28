package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed payload.zip
var payload []byte

const (
	title       = "D&D 5e 角色管理器 V4"
	portMarker  = "DND_PORTABLE_PORT "
	defaultPort = 52774
)

var (
	createMutex  = syscall.NewLazyDLL("kernel32.dll").NewProc("CreateMutexW")
	messageBox   = syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")
	shellExecute = syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
)

type session struct {
	Port int `json:"port"`
	PID  int `json:"pid"`
}

func main() {
	headless := len(os.Args) == 2 && os.Args[1] == "--headless"
	if err := run(headless); err != nil {
		if headless {
			fmt.Fprintln(os.Stderr, err)
		} else {
			show(err.Error(), 0x10)
		}
		os.Exit(1)
	}
}

func run(headless bool) error {
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	dataDir := filepath.Join(filepath.Dir(executable), "Data")
	if err := os.MkdirAll(dataDir, 0700); err != nil {
		return fmt.Errorf("请把 EXE 移到可写入的文件夹。\n%w", err)
	}
	dataDir, err = filepath.EvalSymlinks(dataDir)
	if err != nil {
		return err
	}
	lock, err := acquireMutex(dataDir)
	if err != nil {
		return err
	}
	defer syscall.CloseHandle(lock)
	if err := recoverCharacterLock(dataDir); err != nil {
		return err
	}
	runtimeDir, err := unpack(dataDir)
	if err != nil {
		return fmt.Errorf("无法准备运行文件。\n%w", err)
	}

	logPath := filepath.Join(dataDir, "launcher.log")
	logFile, err := os.Create(logPath)
	if err != nil {
		return err
	}
	defer logFile.Close()
	portPref := filepath.Join(dataDir, "port.txt")
	preferred := defaultPort
	if saved, err := os.ReadFile(portPref); err == nil {
		if value, err := strconv.Atoi(strings.TrimSpace(string(saved))); err == nil && value > 1023 && value <= 65535 {
			preferred = value
		}
	}

	backend := exec.Command(filepath.Join(runtimeDir, "node.exe"), filepath.Join(runtimeDir, "app", "server", "index.cjs"))
	backend.Dir = runtimeDir
	backend.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000} // CREATE_NO_WINDOW
	backend.Env = append(os.Environ(), "NODE_OPTIONS=", "NODE_PATH=", "NODE_ENV=production", "PORT="+strconv.Itoa(preferred),
		"DND_PORTABLE_UI="+filepath.Join(runtimeDir, "web"), "DND5E_DB_PATH="+filepath.Join(runtimeDir, "dnd5e.db"),
		"CHARACTERS_DB_PATH="+filepath.Join(dataDir, "characters.db"))
	input, err := backend.StdinPipe()
	if err != nil {
		return err
	}
	output, err := backend.StdoutPipe()
	if err != nil {
		input.Close()
		return err
	}
	backend.Stderr = logFile
	if err := backend.Start(); err != nil {
		input.Close()
		return err
	}
	ready := make(chan int, 1)
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		scanner := bufio.NewScanner(io.TeeReader(output, logFile))
		for scanner.Scan() {
			if value, ok := strings.CutPrefix(scanner.Text(), portMarker); ok {
				port, err := strconv.Atoi(strings.TrimSpace(value))
				if err == nil && port > 0 && port <= 65535 {
					ready <- port
				}
			}
		}
		if err := scanner.Err(); err != nil {
			fmt.Fprintln(logFile, err)
			output.Close()
		}
		if err := backend.Wait(); err != nil {
			fmt.Fprintln(logFile, err)
		}
	}()
	defer func() {
		input.Close()
		select {
		case <-stopped:
		case <-time.After(5 * time.Second):
			_ = backend.Process.Kill()
			<-stopped
		}
	}()
	var port int
	select {
	case port = <-ready:
	case <-stopped:
		return fmt.Errorf("本地服务启动失败。日志位于\n%s", logPath)
	case <-time.After(30 * time.Second):
		return fmt.Errorf("本地服务启动超时。日志位于\n%s", logPath)
	}
	if err := os.WriteFile(portPref, []byte(strconv.Itoa(port)), 0600); err != nil {
		return err
	}
	info, err := json.Marshal(session{port, backend.Process.Pid})
	if err != nil {
		return err
	}
	sessionPath := filepath.Join(dataDir, "session.json")
	if err := os.WriteFile(sessionPath, info, 0600); err != nil {
		return err
	}
	defer os.Remove(sessionPath)
	if headless {
		closed := make(chan struct{})
		go func() { _, _ = io.Copy(io.Discard, os.Stdin); close(closed) }()
		select {
		case <-closed:
			return nil
		case <-stopped:
			return fmt.Errorf("本地服务已退出。日志位于\n%s", logPath)
		}
	}

	url := fmt.Sprintf("http://127.0.0.1:%d/", port)
	if browser := findBrowser(); browser != "" {
		window := exec.Command(browser, "--app="+url, "--user-data-dir="+filepath.Join(dataDir, "web-profile"),
			"--no-first-run", "--no-default-browser-check", "--disable-background-mode")
		if err := window.Start(); err == nil {
			closed := make(chan error, 1)
			go func() { closed <- window.Wait() }()
			select {
			case err := <-closed:
				if err == nil {
					return nil
				}
				fmt.Fprintln(logFile, err)
			case <-stopped:
				return fmt.Errorf("本地服务已退出。日志位于\n%s", logPath)
			}
		} else {
			fmt.Fprintln(logFile, err)
		}
	}
	if err := openDefault(url); err != nil {
		return fmt.Errorf("无法打开本地界面。\n%w", err)
	}
	show("角色管理器已在浏览器中打开。\n完成后点「确定」退出本地服务。", 0x40)
	return nil
}

func unpack(dataDir string) (string, error) {
	version := fmt.Sprintf("%x", sha256.Sum256(payload))
	cacheDir := filepath.Join(dataDir, "runtime")
	target := filepath.Join(cacheDir, version)
	if marker, err := os.ReadFile(filepath.Join(target, ".ready")); err == nil && string(marker) == version {
		return target, nil
	}
	if err := os.MkdirAll(cacheDir, 0700); err != nil {
		return "", err
	}
	pending, err := os.MkdirTemp(cacheDir, "unpack-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(pending)
	archive, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return "", err
	}
	for _, entry := range archive.File {
		name := strings.TrimSuffix(entry.Name, "/")
		if !fs.ValidPath(name) || name == "." || strings.ContainsAny(name, "\\:") || (!entry.Mode().IsDir() && !entry.Mode().IsRegular()) {
			return "", fmt.Errorf("invalid bundled file: %q", entry.Name)
		}
		path := filepath.Join(pending, filepath.FromSlash(name))
		if entry.FileInfo().IsDir() {
			if err := os.MkdirAll(path, 0700); err != nil {
				return "", err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return "", err
		}
		if err := extractFile(entry, path); err != nil {
			return "", err
		}
	}
	if err := os.WriteFile(filepath.Join(pending, ".ready"), []byte(version), 0600); err != nil {
		return "", err
	}
	return target, os.Rename(pending, target)
}

func extractFile(entry *zip.File, path string) error {
	in, err := entry.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	return errors.Join(err, out.Close())
}

func acquireMutex(dataDir string) (syscall.Handle, error) {
	name := fmt.Sprintf("Local\\DndRoleSheetPortable-%x", sha256.Sum256([]byte(strings.ToLower(dataDir))))
	ptr, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return 0, err
	}
	handle, _, lastErr := createMutex.Call(0, 0, uintptr(unsafe.Pointer(ptr)))
	if handle == 0 {
		return 0, lastErr
	}
	if errors.Is(lastErr, syscall.ERROR_ALREADY_EXISTS) {
		syscall.CloseHandle(syscall.Handle(handle))
		return 0, errors.New("此便携版已在运行，请切回原窗口。")
	}
	return syscall.Handle(handle), nil
}

func recoverCharacterLock(dataDir string) error {
	path := filepath.Join(dataDir, "characters.db.lock")
	lock, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var owner struct {
		PID   uint32 `json:"pid"`
		Token string `json:"token"`
	}
	if err := json.Unmarshal(lock, &owner); err != nil || owner.PID == 0 || owner.Token == "" {
		return fmt.Errorf("角色库锁无法识别。请核对\n%s", path)
	}
	const synchronize = 0x00100000
	process, err := syscall.OpenProcess(synchronize, false, owner.PID)
	if err == nil {
		defer syscall.CloseHandle(process)
		state, err := syscall.WaitForSingleObject(process, 0)
		if err != nil {
			return err
		}
		if state != syscall.WAIT_OBJECT_0 {
			return errors.New("角色库正由本机另一个进程使用。")
		}
	} else if !errors.Is(err, syscall.Errno(87)) { // ERROR_INVALID_PARAMETER: the PID does not exist.
		return fmt.Errorf("无法确认角色库锁的进程已退出。\n%w", err)
	}
	current, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !bytes.Equal(current, lock) {
		return errors.New("角色库锁已更新，请重新启动。")
	}
	return os.Remove(path)
}

func findBrowser() string {
	for _, app := range []string{"Microsoft\\Edge\\Application\\msedge.exe", "Google\\Chrome\\Application\\chrome.exe"} {
		for _, key := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if directory := os.Getenv(key); directory != "" {
				path := filepath.Join(directory, app)
				if file, err := os.Stat(path); err == nil && file.Mode().IsRegular() {
					return path
				}
			}
		}
	}
	return ""
}

func openDefault(url string) error {
	verb, _ := syscall.UTF16PtrFromString("open")
	value, _ := syscall.UTF16PtrFromString(url)
	code, _, _ := shellExecute.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(value)), 0, 0, 1)
	if code <= 32 {
		return fmt.Errorf("ShellExecuteW error %d", code)
	}
	return nil
}

func show(body string, flags uintptr) {
	label, _ := syscall.UTF16PtrFromString(title)
	text, _ := syscall.UTF16PtrFromString(body)
	messageBox.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(label)), flags)
}
