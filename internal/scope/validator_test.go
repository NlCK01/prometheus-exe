package scope

import (
	"fmt"
	"testing"
)

func TestValidate_DomainExactMatch(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	if err := Validate("example.com", def); err != nil {
		t.Fatalf("exact domain should be in scope: %v", err)
	}
}

func TestValidate_DomainSubdomainMatch(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	// "api.example.com" should be allowed because example.com covers subdomains.
	if err := Validate("api.example.com", def); err != nil {
		t.Fatalf("subdomain should inherit parent scope: %v", err)
	}
}

func TestValidate_DomainWildcard(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"*.example.com"}}
	if err := Validate("api.example.com", def); err != nil {
		t.Fatalf("wildcard should match: %v", err)
	}
	if err := Validate("other.com", def); err == nil {
		t.Fatal("unrelated domain should NOT match wildcard")
	}
}

func TestValidate_DomainURL(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	if err := Validate("https://api.example.com/v1/users", def); err != nil {
		t.Fatalf("URL with in-scope host should pass: %v", err)
	}
}

func TestValidate_IPInCIDR(t *testing.T) {
	def := ScopeDefinition{AllowedCIDRs: []string{"10.0.0.0/24"}}
	if err := Validate("10.0.0.42", def); err != nil {
		t.Fatalf("IP in CIDR should pass: %v", err)
	}
	if err := Validate("10.0.1.1", def); err == nil {
		t.Fatal("IP outside CIDR should fail")
	}
}

func TestValidate_ExcludedCIDRWins(t *testing.T) {
	def := ScopeDefinition{
		AllowedCIDRs:  []string{"10.0.0.0/8"},
		ExcludedCIDRs: []string{"10.1.0.0/16"},
	}
	if err := Validate("10.2.0.1", def); err != nil {
		t.Fatal("allowed IP should pass")
	}
	if err := Validate("10.1.5.5", def); err == nil {
		t.Fatal("excluded CIDR should override allowed")
	}
}

func TestValidate_EmptyScopeRefused(t *testing.T) {
	if err := Validate("example.com", ScopeDefinition{}); err == nil {
		t.Fatal("empty scope must refuse everything")
	}
}

func TestValidateCommand_CatchesOutOfScopeArg(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	if err := ValidateCommand("nmap -sV example.com", def); err != nil {
		t.Fatalf("in-scope command should pass: %v", err)
	}
	if err := ValidateCommand("curl http://evil.com/payload http://example.com/", def); err == nil {
		t.Fatal("out-of-scope domain in command should fail")
	}
}

func TestValidateCommand_IgnoresCommonNonTargets(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	// github.com is a known non-target (tooling URL), shouldn't trip validation.
	if err := ValidateCommand("nuclei -u example.com -templates github.com/projectdiscovery/nuclei-templates", def); err != nil {
		t.Fatalf("non-target domains should be skipped: %v", err)
	}
}

func TestValidateCommand_IgnoresReportFilenamesLooksLikeFQDN(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"app.example.com"}}
	cmd := `nuclei -u https://app.example.com/ -o report.html -json-export out.json`
	if err := ValidateCommand(cmd, def); err != nil {
		t.Fatalf("report.html/out.json must not parse as hostile hostnames: %v", err)
	}
}

func TestValidate_WWWScopedHostnameAllowsBareApex(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"www.corp.invalid"}}
	if err := Validate("corp.invalid", def); err != nil {
		t.Fatalf("apex should match when www.<apex> is the scoped host: %v", err)
	}
}

func TestValidate_IPPassesWhenForwardDNSMatchesDomainScope(t *testing.T) {
	old := lookupHost
	defer func() { lookupHost = old }()
	lookupHost = func(host string) ([]string, error) {
		switch host {
		case "www.corp.invalid", "corp.invalid":
			return []string{"192.0.2.111"}, nil
		default:
			return nil, fmt.Errorf("unknown host")
		}
	}

	def := ScopeDefinition{AllowedDomains: []string{"www.corp.invalid"}}
	if err := Validate("192.0.2.111", def); err != nil {
		t.Fatalf("IP returned by LookupHost for in-scope hostname should pass: %v", err)
	}
	if err := Validate("192.0.2.222", def); err == nil {
		t.Fatal("unrelated IP should still be refused")
	}
}

func TestValidateCommand_IgnoresTechJsFrameworkMentions(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"www.palantir.com"}}
	cmd := `grep -ir next.js docs && curl -s https://www.palantir.com/`
	if err := ValidateCommand(cmd, def); err != nil {
		t.Fatalf("next.js is not a hostile hostname here: %v", err)
	}
	if err := ValidateCommand("dig sub.evil.example.com", def); err == nil {
		t.Fatal("real multi-label hostnames ending in .com must still be validated")
	}
}

func TestValidateCommand_AllowsBareApexWhenWWWScoped(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"www.api.test"}}
	if err := ValidateCommand("curl https://api.test/", def); err != nil {
		t.Fatalf("palantir.com-style apex refs should pass vs www scoped host: %v", err)
	}
}

func TestValidateAndLog_PassThrough(t *testing.T) {
	def := ScopeDefinition{AllowedDomains: []string{"example.com"}}
	if err := ValidateAndLog("unit-test", "example.com", def); err != nil {
		t.Fatalf("in-scope target should pass ValidateAndLog: %v", err)
	}
	if err := ValidateAndLog("unit-test", "evil.com", def); err == nil {
		t.Fatal("out-of-scope target should fail ValidateAndLog")
	}
}
