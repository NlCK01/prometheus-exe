// Package procenv adjusts process environment for spawned subprocesses.
package procenv

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// WithAugmentedPath returns environ with PATH extended to include standard
// locations (e.g. Apple Silicon Homebrew, /usr/local/bin). Parents started
// from macOS GUI, launchd, or some IDEs inherit a stripped PATH → exit 127
// for binaries that exist in Terminal.
func WithAugmentedPath(environ []string) []string {
	var filtered []string
	pathVal := ""
	for _, e := range environ {
		if strings.HasPrefix(e, "PATH=") {
			pathVal = strings.TrimPrefix(e, "PATH=")
			continue
		}
		filtered = append(filtered, e)
	}

	newPATH := mergePATHFrom(pathVal)
	return append(filtered, "PATH="+newPATH)
}

// mergePATHFrom prepends standard binary dirs to an existing PATH value.
func mergePATHFrom(pathVal string) string {
	var existing []string
	if pathVal != "" {
		existing = strings.Split(pathVal, string(os.PathListSeparator))
	}

	seen := make(map[string]bool)
	var merged []string
	for _, dir := range pathPrefixes() {
		dir = strings.TrimSpace(dir)
		if dir == "" || seen[dir] {
			continue
		}
		seen[dir] = true
		merged = append(merged, dir)
	}
	for _, p := range existing {
		p = strings.TrimSpace(p)
		if p == "" || seen[p] {
			continue
		}
		seen[p] = true
		merged = append(merged, p)
	}

	return strings.Join(merged, string(os.PathListSeparator))
}

// FindExecutable resolves name using the same PATH merge as WithAugmentedPath.
// Use this instead of exec.LookPath when the parent process has a minimal PATH.
func FindExecutable(name string) (string, error) {
	if name == "" {
		return "", fmt.Errorf("empty executable name")
	}
	if filepath.Base(name) != name {
		fi, err := os.Stat(name)
		if err != nil {
			return "", err
		}
		if fi.IsDir() {
			return "", fmt.Errorf("%s: is a directory", name)
		}
		return name, nil
	}

	merged := mergePATHFrom(os.Getenv("PATH"))
	for _, dir := range strings.Split(merged, string(os.PathListSeparator)) {
		if dir == "" {
			continue
		}
		candidate := filepath.Join(dir, name)
		if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() {
			return candidate, nil
		}
		if runtime.GOOS == "windows" {
			candidate = candidate + ".exe"
			if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() {
				return candidate, nil
			}
		}
	}
	return "", fmt.Errorf("%w: %s", exec.ErrNotFound, name)
}

func pathPrefixes() []string {
	switch runtime.GOOS {
	case "darwin":
		return []string{
			"/opt/homebrew/bin",
			"/opt/homebrew/sbin",
			"/usr/local/bin",
			"/usr/local/sbin",
			"/usr/bin",
			"/bin",
		}
	case "windows":
		return nil
	default:
		return []string{"/usr/local/bin", "/usr/bin", "/bin", "/snap/bin"}
	}
}
