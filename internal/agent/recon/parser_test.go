package recon

import "testing"

func TestParseAttackSurface_StringSubdomainsAndHostIPFields(t *testing.T) {
	const raw = `{
  "target": "discord-admin.okta.com",
  "subdomains": [
    "discord-admin.okta.com",
    "discord.okta.com"
  ],
  "hosts": [
    {
      "host": "discord-admin.okta.com",
      "host_ip": "76.223.127.52"
    }
  ],
  "endpoints": [],
  "technologies": {}
}`

	surface, err := ParseAttackSurface(raw)
	if err != nil {
		t.Fatal(err)
	}
	if surface.Target != "discord-admin.okta.com" {
		t.Fatalf("target: got %q", surface.Target)
	}
	if len(surface.Subdomains) != 2 {
		t.Fatalf("subdomains len: got %d", len(surface.Subdomains))
	}
	if surface.Subdomains[0].Domain != "discord-admin.okta.com" || surface.Subdomains[1].Domain != "discord.okta.com" {
		t.Fatalf("subdomains: %+v", surface.Subdomains)
	}
	if len(surface.Hosts) != 1 {
		t.Fatalf("hosts len: got %d", len(surface.Hosts))
	}
	h := surface.Hosts[0]
	if h.IP != "76.223.127.52" {
		t.Fatalf("host ip: got %q", h.IP)
	}
	if len(h.Hostnames) != 1 || h.Hostnames[0] != "discord-admin.okta.com" {
		t.Fatalf("hostnames: %+v", h.Hostnames)
	}
}
