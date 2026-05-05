package scope

import (
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strings"

	apperrors "github.com/NlCK01/prometheus-xp/internal/errors"
)

// lookupHost resolves hostnames when inferring whether a literal IP in a command
// belongs to an in-scope domain (CDN / naabu-style output). Tests may replace it.
var lookupHost = net.LookupHost

// ScopeDefinition defines what targets are allowed.
type ScopeDefinition struct {
	AllowedCIDRs   []string `json:"allowed_cidrs"   yaml:"allowed_cidrs"`
	AllowedDomains []string `json:"allowed_domains" yaml:"allowed_domains"`
	AllowedPorts   []int    `json:"allowed_ports"   yaml:"allowed_ports,omitempty"` // empty means all ports allowed
	ExcludedCIDRs  []string `json:"excluded_cidrs"  yaml:"excluded_cidrs,omitempty"`
}

// Validate checks whether a target (IP, domain, or URL) is within scope.
// Returns nil if in scope, ErrScopeViolation if not.
func Validate(target string, scope ScopeDefinition) error {
	if len(scope.AllowedCIDRs) == 0 && len(scope.AllowedDomains) == 0 {
		return &apperrors.ScopeViolationError{
			Target: target,
			Scope:  "<empty>",
			Detail: "scope has no allowed CIDRs or domains defined",
		}
	}

	// Try parsing as URL first
	if strings.Contains(target, "://") {
		parsed, err := url.Parse(target)
		if err == nil {
			host := parsed.Hostname()
			return validateHost(host, scope)
		}
	}

	// Try as host:port
	if host, _, err := net.SplitHostPort(target); err == nil {
		return validateHost(host, scope)
	}

	// Plain IP or domain
	return validateHost(target, scope)
}

func validateHost(host string, scope ScopeDefinition) error {
	// Check if it's an IP
	ip := net.ParseIP(host)
	if ip != nil {
		return validateIP(ip, scope)
	}

	// It's a domain
	return validateDomain(host, scope)
}

func validateIP(ip net.IP, scope ScopeDefinition) error {
	// Check exclusions first
	for _, cidr := range scope.ExcludedCIDRs {
		_, network, err := net.ParseCIDR(cidr)
		if err != nil {
			continue
		}
		if network.Contains(ip) {
			return &apperrors.ScopeViolationError{
				Target: ip.String(),
				Scope:  cidr,
				Detail: "IP is in excluded CIDR range",
			}
		}
	}

	// Check allowed CIDRs
	for _, cidr := range scope.AllowedCIDRs {
		_, network, err := net.ParseCIDR(cidr)
		if err != nil {
			continue
		}
		if network.Contains(ip) {
			return nil // in scope
		}
	}

	if len(scope.AllowedDomains) > 0 && ipMatchesAllowedDomainsViaForwardDNS(ip, scope.AllowedDomains) {
		return nil
	}

	return &apperrors.ScopeViolationError{
		Target: ip.String(),
		Scope:  summarizeAllowed(scope),
		Detail: "IP is not covered by scope (no matching CIDR, and not returned by DNS for any allowed hostname)",
	}
}

func validateDomain(domain string, scope ScopeDefinition) error {
	domain = strings.ToLower(strings.TrimSuffix(domain, "."))

	for _, allowed := range scope.AllowedDomains {
		allowed = strings.ToLower(strings.TrimSuffix(allowed, "."))

		// Exact match
		if domain == allowed {
			return nil
		}

		// Wildcard: *.example.com matches sub.example.com
		if strings.HasPrefix(allowed, "*.") {
			suffix := allowed[1:] // .example.com
			if strings.HasSuffix(domain, suffix) {
				return nil
			}
		}

		// Subdomain match: if allowed is "example.com", also allow "sub.example.com"
		if strings.HasSuffix(domain, "."+allowed) {
			return nil
		}

		// If scope lists www.example.com, treat bare apex example.com as in scope too
		// (researchers/APIs commonly scope the hostname variant only).
		if apex := apexFromWWWHost(allowed); apex != "" && domain == apex {
			return nil
		}
	}

	return &apperrors.ScopeViolationError{
		Target: domain,
		Scope:  summarizeAllowed(scope),
		Detail: "domain is not in any allowed domain scope",
	}
}

// ipAndDomainPattern matches IPs and domain-like strings in command text.
var ipAndDomainPattern = regexp.MustCompile(
	`(?:` +
		// IPv4
		`\b(?:\d{1,3}\.){3}\d{1,3}\b` +
		`|` +
		// Domain names (simplified but effective)
		`\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}\b` +
		`)`,
)

// ValidateCommand extracts all IPs and domains from a command string and validates
// each against the scope. Returns ErrScopeViolation if any target is out of scope.
// This is called before every command execution — no exceptions.
func ValidateCommand(cmd string, scope ScopeDefinition) error {
	matches := ipAndDomainPattern.FindAllString(cmd, -1)

	for _, match := range matches {
		// Skip common non-target strings
		if isCommonNonTarget(match) {
			continue
		}

		if err := Validate(match, scope); err != nil {
			return fmt.Errorf("command contains out-of-scope target: %w", err)
		}
	}

	return nil
}

// isCommonNonTarget filters out strings that look like domains/IPs but aren't targets.
func isCommonNonTarget(s string) bool {
	s = strings.ToLower(s)

	nonTargets := []string{
		"localhost",
		"127.0.0.1",
		"0.0.0.0",
		"github.com",
		"golang.org",
		"next.js",
		"node.js",
		"google.com",
		"api.github.com",
		"raw.githubusercontent.com",
		"huggingface.co",
	}

	for _, nt := range nonTargets {
		if s == nt {
			return true
		}
	}

	// Skip common file extensions that look like domains (e.g. nuclei -o report.html).
	fileExtensions := []string{
		".yaml", ".yml", ".json", ".xml", ".txt", ".log", ".conf", ".cfg",
		".html", ".htm", ".md", ".csv", ".pdf", ".sarif",
	}
	for _, ext := range fileExtensions {
		if strings.HasSuffix(s, ext) {
			return true
		}
	}

	// "next.js"/"vue.js" match the domain regex but are ecosystem names / paths, not
	// hostile hosts (.js Jersey apex domains are exceedingly rare vs LLM chatter).
	if isLikelyTechJsHostname(s) {
		return true
	}

	return false
}

// isLikelyTechJsHostname detects one-label + ".js" strings that ValidateCommandRegex
// otherwise treats like FQDNs (scope false positives).
func summarizeAllowed(scope ScopeDefinition) string {
	var parts []string
	if len(scope.AllowedDomains) > 0 {
		parts = append(parts, "domains:["+strings.Join(scope.AllowedDomains, ", ")+"]")
	}
	if len(scope.AllowedCIDRs) > 0 {
		parts = append(parts, "cidrs:["+strings.Join(scope.AllowedCIDRs, ", ")+"]")
	}
	if len(parts) == 0 {
		return ""
	}
	return strings.Join(parts, " ")
}

func apexFromWWWHost(hostname string) string {
	h := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(hostname), "."))
	if !strings.HasPrefix(h, "www.") || len(h) <= 4 {
		return ""
	}
	return h[len("www."):]
}

// hostVariantsForDNS returns hostnames whose A/AAAA records should satisfy "IP belongs to scope"
// when the operator listed a domain-shaped scope entry (not wildcards).
func hostVariantsForDNS(allowedDomain string) []string {
	d := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(allowedDomain), "."))
	if d == "" || strings.HasPrefix(d, "*.") {
		return nil
	}
	out := []string{d}
	if apex := apexFromWWWHost(d); apex != "" {
		out = append(out, apex)
	} else {
		out = append(out, "www."+d)
	}
	seen := make(map[string]struct{}, len(out))
	outU := make([]string, 0, len(out))
	for _, h := range out {
		if _, ok := seen[h]; ok {
			continue
		}
		seen[h] = struct{}{}
		outU = append(outU, h)
	}
	return outU
}

func ipMatchesAllowedDomainsViaForwardDNS(ip net.IP, domains []string) bool {
	want := normalizeIPComparable(ip)
	if want == nil {
		return false
	}
	for _, raw := range domains {
		for _, host := range hostVariantsForDNS(raw) {
			addrs, err := lookupHost(host)
			if err != nil || len(addrs) == 0 {
				continue
			}
			for _, a := range addrs {
				other := net.ParseIP(a)
				if other == nil {
					continue
				}
				normOther := normalizeIPComparable(other)
				if normOther != nil && want.Equal(normOther) {
					return true
				}
			}
		}
	}
	return false
}

func normalizeIPComparable(ip net.IP) net.IP {
	if v4 := ip.To4(); v4 != nil {
		return v4
	}
	return ip
}

func isLikelyTechJsHostname(s string) bool {
	s = strings.TrimSuffix(strings.TrimSpace(strings.ToLower(s)), ".")
	if strings.Count(s, ".") != 1 {
		return false
	}
	host, suf, ok := strings.Cut(s, ".")
	if !ok || suf != "js" {
		return false
	}
	if len(host) < 2 || len(host) > 63 {
		return false
	}
	for _, r := range host {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
		case r == '-':
		default:
			return false
		}
	}
	return true
}
