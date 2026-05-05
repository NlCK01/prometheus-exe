package procenv

import (
	"os"
	"strings"
	"testing"
)

func TestWithAugmentedPathKeepsExisting(t *testing.T) {
	got := WithAugmentedPath([]string{"FOO=x", "PATH=/custom/bin"})
	var pathLine string
	for _, e := range got {
		if strings.HasPrefix(e, "PATH=") {
			pathLine = strings.TrimPrefix(e, "PATH=")
		}
	}
	if pathLine == "" {
		t.Fatal("missing PATH")
	}
	parts := strings.Split(pathLine, string(os.PathListSeparator))
	foundCustom := false
	for _, p := range parts {
		if p == "/custom/bin" {
			foundCustom = true
			break
		}
	}
	if !foundCustom {
		t.Fatalf("custom path missing: %q", pathLine)
	}
}
