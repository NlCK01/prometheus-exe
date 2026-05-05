package engine

import "strings"

// SanitizeCampaignFileSlug makes campaign.Target filesystem-safe inside report filenames.
func SanitizeCampaignFileSlug(s string) string {
	if s == "" {
		return "target"
	}
	replacer := strings.NewReplacer(
		"://", "__",
		"/", "_",
		"\\", "_",
		":", "_",
		"?", "_",
		"&", "_",
		"=", "_",
		"%", "_",
		"*", "_",
		" ", "_",
	)
	s = replacer.Replace(s)
	for strings.Contains(s, "__") {
		s = strings.ReplaceAll(s, "__", "_")
	}
	if len(s) > 120 {
		s = s[:120]
	}
	return s
}
