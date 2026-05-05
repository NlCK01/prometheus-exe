package api

import "testing"

func TestParseDemoTargets(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name string
		raw  string
		want []string
	}{
		{"empty falls back to dvwa", "", []string{"dvwa"}},
		{"whitespace falls back to dvwa", "   ", []string{"dvwa"}},
		{"single target", "example.com", []string{"example.com"}},
		{"multiple targets, lowercased and trimmed", " DVWA , Localhost,127.0.0.1 ", []string{"dvwa", "localhost", "127.0.0.1"}},
		{"empty entries skipped", "dvwa,,example.com,", []string{"dvwa", "example.com"}},
	}

	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := parseDemoTargets(tc.raw)
			if len(got) != len(tc.want) {
				t.Fatalf("len = %d, want %d (%v)", len(got), len(tc.want), got)
			}
			for _, w := range tc.want {
				if _, ok := got[w]; !ok {
					t.Errorf("missing %q in result %v", w, got)
				}
			}
		})
	}
}

func TestDemoTargetAllowed(t *testing.T) {
	t.Parallel()

	s := &Server{demoTargets: parseDemoTargets("dvwa,localhost")}

	cases := []struct {
		input string
		ok    bool
	}{
		{"dvwa", true},
		{"DVWA", true},
		{" dvwa ", true},
		{"localhost", true},
		{"example.com", false},
		{"", false},
		{"dvwa.example.com", false},
	}

	for _, tc := range cases {
		if got := s.demoTargetAllowed(tc.input); got != tc.ok {
			t.Errorf("demoTargetAllowed(%q) = %v, want %v", tc.input, got, tc.ok)
		}
	}
}

func TestDemoTargetListContents(t *testing.T) {
	t.Parallel()
	s := &Server{demoTargets: parseDemoTargets("dvwa,localhost")}
	got := s.demoTargetList()
	if got == "" {
		t.Fatalf("demoTargetList returned empty")
	}
	// Map iteration is unordered; just verify both members appear.
	for _, want := range []string{"dvwa", "localhost"} {
		if !contains(got, want) {
			t.Errorf("demoTargetList %q missing %q", got, want)
		}
	}
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
