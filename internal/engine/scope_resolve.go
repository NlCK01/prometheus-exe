package engine

import (
	"fmt"
	"net"
	"net/url"
	"strings"
)

// operationalHostname returns the hostname from an operational target:
// full URL, bare host, or host/path. Returns "" for empty input; returns "" if
// the head is already an IP (caller should rely on explicit CIDR scope).
func operationalHostname(target string) string {
	t := strings.TrimSpace(target)
	if t == "" {
		return ""
	}
	lower := strings.ToLower(t)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		if u, err := url.Parse(t); err == nil && u.Hostname() != "" {
			h := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
			if net.ParseIP(h) != nil {
				return ""
			}
			return h
		}
	}
	head, _, _ := strings.Cut(t, "/")
	head = strings.TrimSpace(strings.TrimSuffix(head, "."))
	if head == "" || net.ParseIP(head) != nil {
		return ""
	}
	return strings.ToLower(head)
}

func dedupeScopeStrings(parts []string) []string {
	seen := make(map[string]struct{})
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		s := strings.TrimSpace(p)
		if s == "" {
			continue
		}
		if _, ok := seen[s]; ok {
			continue
		}
		seen[s] = struct{}{}
		out = append(out, s)
	}
	return out
}

// MergeResolvedHostIPsIntoScope runs DNS against operationalHostname(target) and
// appends IPv4 /32 + IPv6 /128 strings so ValidateCommand allows commands that
// mention CDN edge IPs for the same hostname. Base entries are deduped.
func MergeResolvedHostIPsIntoScope(target string, base []string) ([]string, error) {
	out := dedupeScopeStrings(base)
	host := operationalHostname(target)
	if host == "" {
		return out, nil
	}
	ips, err := net.LookupHost(host)
	if err != nil {
		return nil, fmt.Errorf("DNS lookup %q (scope-include-resolved-ips): %w", host, err)
	}
	seen := make(map[string]struct{}, len(out))
	for _, s := range out {
		seen[s] = struct{}{}
	}
	for _, addr := range ips {
		ip := net.ParseIP(addr)
		if ip == nil {
			continue
		}
		var cidr string
		if v4 := ip.To4(); v4 != nil {
			cidr = fmt.Sprintf("%s/32", v4.String())
		} else {
			cidr = fmt.Sprintf("%s/128", ip.String())
		}
		if _, ok := seen[cidr]; ok {
			continue
		}
		seen[cidr] = struct{}{}
		out = append(out, cidr)
	}
	return out, nil
}
