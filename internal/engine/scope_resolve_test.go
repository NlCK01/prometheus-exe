package engine

import "testing"

func TestOperationalHostname(t *testing.T) {
	tests := []struct {
		in, want string
	}{
		{"https://app.example/foo", "app.example"},
		{"example.com", "example.com"},
		{"example.com/a/b", "example.com"},
		{"", ""},
		{"10.0.0.1", ""},
		{"http://10.0.0.1/x", ""},
	}
	for _, tt := range tests {
		if got := operationalHostname(tt.in); got != tt.want {
			t.Errorf("operationalHostname(%q)=%q want %q", tt.in, got, tt.want)
		}
	}
}
