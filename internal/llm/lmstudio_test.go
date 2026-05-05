package llm

import "testing"

func TestOpenAICloudMaxCompletionTokens(t *testing.T) {
	cases := []struct {
		ep, model string
		want      bool
	}{
		{"https://api.openai.com", "gpt-5.5", true},
		{"https://api.openai.com/v1", "gpt-5.5-2026-04-23", true},
		{"https://api.openai.com", "gpt-4o", false},
		{"http://localhost:1234/v1", "gpt-5.5", false},
		{"https://api.openai.com", "o3-mini", true},
	}
	for _, tc := range cases {
		if got := openAICloudMaxCompletionTokens(tc.ep, tc.model); got != tc.want {
			t.Errorf("openAICloudMaxCompletionTokens(%q, %q) = %v, want %v", tc.ep, tc.model, got, tc.want)
		}
	}
}
