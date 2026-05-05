.PHONY: build dev test test-integration lint fmt generate docs clean help

VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo "dev")
COMMIT  ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo "none")
DATE    ?= $(shell date -u '+%Y-%m-%dT%H:%M:%SZ')
LDFLAGS  = -s -w -X main.version=$(VERSION) -X main.commit=$(COMMIT) -X main.date=$(DATE)

## build: Compile binary to ./bin/prometheus
build:
	@mkdir -p bin
	go build -ldflags "$(LDFLAGS)" -o bin/prometheus ./cmd/prometheus/

## dev: Build and start the local API server
dev: build
	./bin/prometheus serve --port 8081

## web-dev: Start the Windows UI dev server
web-dev:
	cd web && npm run dev -- --port 3001

## test: Run unit tests with race detector
test:
	go test -race -count=1 ./...

## test-integration: Run integration tests (requires running services)
test-integration:
	go test -race -count=1 -tags=integration ./tests/integration/...

## test-e2e: Run end-to-end tests
test-e2e:
	go test -race -count=1 -tags=e2e ./tests/e2e/...

## test-coverage: Run tests with coverage report
test-coverage:
	go test -race -coverprofile=coverage.txt -covermode=atomic ./...
	go tool cover -html=coverage.txt -o coverage.html
	@echo "Coverage report: coverage.html"

## lint: Run golangci-lint
lint:
	golangci-lint run ./...

## fmt: Format code with gofmt and goimports
fmt:
	gofmt -s -w .
	goimports -w -local github.com/NlCK01/prometheus-xp .

## generate: Run code generation (sqlc, etc.)
generate:
	@echo "Running code generation..."
	@command -v sqlc >/dev/null 2>&1 && sqlc generate || echo "sqlc not installed, skipping"

## docs: Generate API documentation
docs:
	@echo "Generating API docs..."
	@command -v swag >/dev/null 2>&1 && swag init -g internal/api/server.go -o docs/swagger || echo "swag not installed, skipping"

## clean: Remove build artifacts
clean:
	rm -rf bin/ coverage.txt coverage.html dist/

## help: Show this help message
help:
	@echo "Usage: make [target]"
	@echo ""
	@sed -n 's/^## //p' $(MAKEFILE_LIST) | column -t -s ':' | sed 's/^/  /'
