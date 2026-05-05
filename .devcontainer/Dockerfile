# Prometheus Try-It devcontainer image.
# Bundles Go 1.24, Node 20, the Go-installable recon tools, and a few
# system-package recon tools so postCreate is just `go build` + `npm ci`.

FROM mcr.microsoft.com/devcontainers/go:1-1.24-bookworm

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        git \
        gnupg \
        iproute2 \
        jq \
        nmap \
        gobuster \
        dnsutils \
        iputils-ping \
        libpcap-dev \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Go-installable recon tools, mirrored from scripts/setup.sh so the
# image is ready before the codespace attaches.
ENV GOPATH=/go GOTOOLCHAIN=local
ENV PATH=$GOPATH/bin:$PATH

RUN go install github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest \
    && go install github.com/projectdiscovery/dnsx/cmd/dnsx@latest \
    && go install github.com/projectdiscovery/httpx/cmd/httpx@latest \
    && go install github.com/projectdiscovery/naabu/v2/cmd/naabu@latest \
    && go install github.com/projectdiscovery/katana/cmd/katana@latest \
    && go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest \
    && go install github.com/lc/gau/v2/cmd/gau@latest \
    && go install github.com/ffuf/ffuf/v2@latest \
    && go install github.com/sensepost/gowitness@latest \
    && go install github.com/air-verse/air@latest

# Convenience: prebuild nuclei templates so first scan does not pause for the
# template fetch. Failure is non-fatal; postCreate handles the retry.
RUN nuclei -update-templates -silent || true

# WORKDIR is set by Codespaces from devcontainer.json's workspaceFolder; no
# hardcoded path here so forks under different repo names still work.
