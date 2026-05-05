package cli

import (
	"fmt"
	"net"
	"net/url"
	"strings"
)

// composeCampaignTarget turns CLI input into (operational_target, scope_host, hint).
// Operational target may be https://hostname/path for URL-focused recon (--path / URL with path).
// scope_host is always a hostname/IP/CIDR string suitable for AllowedDomains/CIDR parsing.
func composeCampaignTarget(rawTarget, pathFlag string) (operationalTarget, scopeHost, hint string) {
	rawTarget = strings.TrimSpace(rawTarget)
	pathFlag = strings.TrimSpace(pathFlag)

	lower := strings.ToLower(rawTarget)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		u, err := url.Parse(rawTarget)
		if err != nil || u.Hostname() == "" {
			goto BareHostOrPath
		}
		scopeHost = strings.ToLower(u.Hostname())
		hasPath := u.Path != "" && u.Path != "/"
		switch {
		case hasPath:
			u.Fragment = ""
			operationalTarget = u.Scheme + "://" + u.Hostname()
			if u.Path != "" {
				operationalTarget += u.Path
			}
			if u.RawQuery != "" {
				operationalTarget += "?" + u.RawQuery
			}
			hint = "URL includes path — recon uses URL-target mode"
		case pathFlag != "":
			operationalTarget = composeHTTPS(scopeHost, pathFlag)
			hint = fmt.Sprintf("--path → %s", operationalTarget)
		default:
			operationalTarget = scopeHost
		}
		return operationalTarget, scopeHost, hint
	}

BareHostOrPath:

	// Bare host/IP/CIDR optional "host/path/path2" paste (unless CIDR)
	if pathFlag == "" {
		if idx := strings.Index(rawTarget, "/"); idx > 0 {
			head, tail := strings.TrimSpace(rawTarget[:idx]), strings.TrimSpace(rawTarget[idx+1:])
			if tail != "" {
				if _, _, err := net.ParseCIDR(strings.TrimSpace(rawTarget)); err != nil {
					pathFlag = tail
					rawTarget = head
					hint = "split host/path (path from first `/`)"
				}
			}
		}
	}

	scopeHost, hostHint := normalizeScanHost(strings.TrimSpace(rawTarget))
	switch {
	case hostHint != "" && hint == "":
		hint = hostHint
	case hostHint != "" && hint != "":
		hint = hint + "; " + hostHint
	}
	operationalTarget = scopeHost
	if pathFlag != "" {
		operationalTarget = composeHTTPS(scopeHost, pathFlag)
		if hint == "" {
			hint = "--path appended as https URL"
		}
	}
	return operationalTarget, scopeHost, hint
}

func composeHTTPS(hostname, path string) string {
	hostname = strings.TrimSpace(strings.TrimSuffix(hostname, "."))
	path = strings.TrimSpace(path)
	if path == "" {
		return "https://" + hostname
	}
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	return "https://" + hostname + path
}
