package recon

import (
	"encoding/json"
	"fmt"
	"net"
	"strconv"
	"strings"

	"github.com/NlCK01/prometheus-xp/internal/pipeline"
	"github.com/NlCK01/prometheus-xp/internal/tools"
)

// attackSurfaceWire decodes LLM JSON with flexible nesting; strict types are normalized later.
type attackSurfaceWire struct {
	CampaignID   json.RawMessage `json:"campaign_id"`
	Target       string          `json:"target"`
	Subdomains   json.RawMessage `json:"subdomains"`
	Hosts        json.RawMessage `json:"hosts"`
	Endpoints    json.RawMessage `json:"endpoints"`
	Technologies json.RawMessage `json:"technologies"`
	CreatedAt    json.RawMessage `json:"created_at"`
}

type hostFlex struct {
	IP        string          `json:"ip"`
	HostIP    string          `json:"host_ip"`
	Hostnames []string        `json:"hostnames"`
	Host      string          `json:"host"`
	Hostname  string          `json:"hostname"`
	OpenPorts []int           `json:"open_ports"`
	Ports     []int           `json:"ports"`
	Services  json.RawMessage `json:"services"`
	OS        string          `json:"os"`
	Tags      []string        `json:"tags"`
}

func (h hostFlex) toHostRecord() pipeline.HostRecord {
	ip := strings.TrimSpace(h.IP)
	if ip == "" {
		ip = strings.TrimSpace(h.HostIP)
	}
	var names []string
	names = append(names, h.Hostnames...)
	if s := strings.TrimSpace(h.Host); s != "" {
		names = append(names, s)
	}
	if s := strings.TrimSpace(h.Hostname); s != "" {
		names = append(names, s)
	}
	names = dedupeTrimmedStrings(names)

	ports := h.OpenPorts
	if len(ports) == 0 {
		ports = h.Ports
	}

	services := parseServicesFlexible(h.Services)
	if services == nil {
		services = make(map[int]pipeline.ServiceRecord)
	}

	return pipeline.HostRecord{
		IP:        ip,
		Hostnames: names,
		OpenPorts: ports,
		Services:  services,
		OS:        h.OS,
		Tags:      h.Tags,
	}
}

func parseServicesFlexible(raw json.RawMessage) map[int]pipeline.ServiceRecord {
	s := strings.TrimSpace(string(raw))
	if len(raw) == 0 || s == "" || s == "null" {
		return nil
	}
	out := make(map[int]pipeline.ServiceRecord)
	var asMap map[string]json.RawMessage
	if err := json.Unmarshal(raw, &asMap); err != nil {
		return nil
	}
	for key, val := range asMap {
		p, err := strconv.Atoi(key)
		if err != nil || p <= 0 {
			continue
		}
		var rec pipeline.ServiceRecord
		if json.Unmarshal(val, &rec) != nil {
			continue
		}
		if rec.Port == 0 {
			rec.Port = p
		}
		out[p] = rec
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func dedupeTrimmedStrings(values []string) []string {
	seen := make(map[string]bool, len(values))
	out := make([]string, 0, len(values))
	for _, v := range values {
		v = strings.TrimSpace(v)
		if v == "" || seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	return out
}

func parseSubdomainRecords(raw json.RawMessage) ([]pipeline.SubdomainRecord, error) {
	s := strings.TrimSpace(string(raw))
	if len(raw) == 0 || s == "" || s == "null" {
		return nil, nil
	}
	var elems []json.RawMessage
	if err := json.Unmarshal(raw, &elems); err != nil {
		return nil, err
	}
	out := make([]pipeline.SubdomainRecord, 0, len(elems))
	for _, e := range elems {
		var domainStr string
		if err := json.Unmarshal(e, &domainStr); err == nil {
			domainStr = strings.TrimSpace(domainStr)
			if domainStr != "" {
				out = append(out, pipeline.SubdomainRecord{Domain: domainStr, Source: "llm"})
			}
			continue
		}
		var rec pipeline.SubdomainRecord
		if json.Unmarshal(e, &rec) == nil && strings.TrimSpace(rec.Domain) != "" {
			if rec.Source == "" {
				rec.Source = "llm"
			}
			out = append(out, rec)
			continue
		}
		var alias struct {
			Domain    string `json:"domain"`
			Subdomain string `json:"subdomain"`
			Name      string `json:"name"`
			IP        string `json:"ip"`
			Source    string `json:"source"`
		}
		if json.Unmarshal(e, &alias) != nil {
			continue
		}
		d := strings.TrimSpace(alias.Domain)
		if d == "" {
			d = strings.TrimSpace(alias.Subdomain)
		}
		if d == "" {
			d = strings.TrimSpace(alias.Name)
		}
		if d == "" {
			continue
		}
		src := alias.Source
		if src == "" {
			src = "llm"
		}
		out = append(out, pipeline.SubdomainRecord{Domain: d, IP: alias.IP, Source: src})
	}
	return out, nil
}

func parseHostRecords(raw json.RawMessage) ([]pipeline.HostRecord, error) {
	s := strings.TrimSpace(string(raw))
	if len(raw) == 0 || s == "" || s == "null" {
		return nil, nil
	}
	var hosts []pipeline.HostRecord
	if err := json.Unmarshal(raw, &hosts); err == nil {
		ok := false
		for _, h := range hosts {
			if strings.TrimSpace(h.IP) != "" || len(h.Hostnames) > 0 || len(h.OpenPorts) > 0 {
				ok = true
				break
			}
		}
		if ok {
			for i := range hosts {
				if hosts[i].Services == nil {
					hosts[i].Services = make(map[int]pipeline.ServiceRecord)
				}
			}
			return hosts, nil
		}
	}
	var elems []json.RawMessage
	if err := json.Unmarshal(raw, &elems); err != nil {
		return nil, err
	}
	out := make([]pipeline.HostRecord, 0, len(elems))
	for _, e := range elems {
		var str string
		if err := json.Unmarshal(e, &str); err == nil {
			str = strings.TrimSpace(str)
			if str == "" {
				continue
			}
			svc := make(map[int]pipeline.ServiceRecord)
			if net.ParseIP(str) != nil {
				out = append(out, pipeline.HostRecord{IP: str, Services: svc})
			} else {
				out = append(out, pipeline.HostRecord{Hostnames: []string{str}, Services: svc})
			}
			continue
		}
		var hr pipeline.HostRecord
		if json.Unmarshal(e, &hr) == nil && (strings.TrimSpace(hr.IP) != "" || len(hr.Hostnames) > 0) {
			if hr.Services == nil {
				hr.Services = make(map[int]pipeline.ServiceRecord)
			}
			out = append(out, hr)
			continue
		}
		var hf hostFlex
		if json.Unmarshal(e, &hf) == nil {
			rec := hf.toHostRecord()
			if strings.TrimSpace(rec.IP) != "" || len(rec.Hostnames) > 0 || len(rec.OpenPorts) > 0 {
				out = append(out, rec)
			}
		}
	}
	return out, nil
}

func parseEndpointRecords(raw json.RawMessage) ([]pipeline.EndpointRecord, error) {
	s := strings.TrimSpace(string(raw))
	if len(raw) == 0 || s == "" || s == "null" {
		return nil, nil
	}
	var eps []pipeline.EndpointRecord
	if err := json.Unmarshal(raw, &eps); err == nil {
		return eps, nil
	}
	var urls []string
	if err := json.Unmarshal(raw, &urls); err != nil {
		return nil, err
	}
	out := make([]pipeline.EndpointRecord, 0, len(urls))
	for _, u := range urls {
		u = strings.TrimSpace(u)
		if u == "" {
			continue
		}
		out = append(out, pipeline.EndpointRecord{URL: u})
	}
	return out, nil
}

func parseTechnologiesMap(raw json.RawMessage) map[string]string {
	s := strings.TrimSpace(string(raw))
	if len(raw) == 0 || s == "" || s == "null" {
		return nil
	}
	var m map[string]string
	if json.Unmarshal(raw, &m) == nil {
		return m
	}
	return nil
}

// ParseAttackSurface parses an LLM response into a structured AttackSurface.
func ParseAttackSurface(rawJSON string) (*pipeline.AttackSurface, error) {
	// Strip markdown code fences if present
	rawJSON = stripCodeFence(rawJSON)
	rawJSON = strings.TrimSpace(rawJSON)

	if rawJSON == "" {
		return nil, fmt.Errorf("empty response from LLM")
	}

	var wire attackSurfaceWire
	if err := json.Unmarshal([]byte(rawJSON), &wire); err != nil {
		return nil, fmt.Errorf("parsing attack surface JSON: %w (raw: %.200s)", err, rawJSON)
	}

	subs, err := parseSubdomainRecords(wire.Subdomains)
	if err != nil {
		return nil, fmt.Errorf("parsing attack surface JSON (subdomains): %w (raw: %.200s)", err, rawJSON)
	}
	hosts, err := parseHostRecords(wire.Hosts)
	if err != nil {
		return nil, fmt.Errorf("parsing attack surface JSON (hosts): %w (raw: %.200s)", err, rawJSON)
	}
	eps, err := parseEndpointRecords(wire.Endpoints)
	if err != nil {
		return nil, fmt.Errorf("parsing attack surface JSON (endpoints): %w (raw: %.200s)", err, rawJSON)
	}

	var surface pipeline.AttackSurface
	_ = json.Unmarshal(wire.CampaignID, &surface.CampaignID)
	surface.Target = wire.Target
	surface.Subdomains = subs
	surface.Hosts = hosts
	surface.Endpoints = eps
	surface.Technologies = parseTechnologiesMap(wire.Technologies)
	_ = json.Unmarshal(wire.CreatedAt, &surface.CreatedAt)

	return &surface, nil
}

// MergeToolResults deduplicates and enriches findings from multiple tools.
func MergeToolResults(results []*tools.ToolResult) MergedData {
	merged := MergedData{
		Subdomains: make(map[string]bool),
		Hosts:      make(map[string]bool),
		Endpoints:  make(map[string]bool),
	}

	for _, r := range results {
		if r.Error != nil {
			continue
		}

		for _, finding := range r.ParsedFindings {
			if subdomain, ok := finding["subdomain"].(string); ok {
				merged.Subdomains[subdomain] = true
			}
			if host, ok := finding["host"].(string); ok {
				merged.Hosts[host] = true
			}
			if url, ok := finding["url"].(string); ok {
				merged.Endpoints[url] = true
			}
		}
	}

	return merged
}

// MergedData holds deduplicated data from multiple tool results.
type MergedData struct {
	Subdomains map[string]bool
	Hosts      map[string]bool
	Endpoints  map[string]bool
}

// UniqueSubdomains returns the deduplicated subdomain list.
func (m MergedData) UniqueSubdomains() []string {
	result := make([]string, 0, len(m.Subdomains))
	for s := range m.Subdomains {
		result = append(result, s)
	}
	return result
}

// stripCodeFence removes markdown ```json ... ``` wrappers.
func stripCodeFence(s string) string {
	s = strings.TrimSpace(s)

	// Remove ```json prefix
	if strings.HasPrefix(s, "```json") {
		s = s[7:]
	} else if strings.HasPrefix(s, "```") {
		s = s[3:]
	}

	// Remove ``` suffix
	if strings.HasSuffix(s, "```") {
		s = s[:len(s)-3]
	}

	return strings.TrimSpace(s)
}
