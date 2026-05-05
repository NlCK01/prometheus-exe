package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// LMStudioProvider implements Provider using an OpenAI-compatible Chat Completions API
// (LM Studio, OpenAI, vLLM, etc.). When APIKey is non-empty, requests include
// Authorization: Bearer <APIKey> (required for OpenAI and most cloud endpoints).
type LMStudioProvider struct {
	endpoint      string
	apiKey        string
	model         string
	contextWindow int
	httpClient    *http.Client
}

// LMStudioProviderConfig holds configuration for creating an LMStudioProvider.
type LMStudioProviderConfig struct {
	Endpoint      string
	APIKey        string
	Model         string
	ContextWindow int
}

// NewLMStudioProvider creates a new OpenAI-compatible provider.
func NewLMStudioProvider(cfg LMStudioProviderConfig) *LMStudioProvider {
	if cfg.Endpoint == "" {
		cfg.Endpoint = "http://localhost:1234"
	}
	if cfg.ContextWindow <= 0 {
		cfg.ContextWindow = 32000
	}

	return &LMStudioProvider{
		endpoint:      cfg.Endpoint,
		apiKey:        cfg.APIKey,
		model:         cfg.Model,
		contextWindow: cfg.ContextWindow,
		httpClient: &http.Client{
			Timeout: 10 * time.Minute,
		},
	}
}

// OpenAI-compatible request/response types

type openAIChatRequest struct {
	Model               string              `json:"model"`
	Messages            []openAIChatMessage `json:"messages"`
	MaxTokens           int                 `json:"max_tokens,omitempty"`
	MaxCompletionTokens int                 `json:"max_completion_tokens,omitempty"`
	Temperature         float64             `json:"temperature,omitempty"`
	Stream              bool                `json:"stream"`
}

// openAICloudMaxCompletionTokens uses max_completion_tokens on the OpenAI
// cloud Chat Completions API for newer families (GPT‑5.x / o‑series), which
// prefer it over max_tokens. Local OpenAI-compatible servers keep max_tokens.
func openAICloudMaxCompletionTokens(endpoint, model string) bool {
	ep := strings.ToLower(endpoint)
	m := strings.TrimSpace(strings.ToLower(model))
	if !strings.Contains(ep, "api.openai.com") {
		return false
	}
	return strings.HasPrefix(m, "gpt-5") ||
		strings.HasPrefix(m, "o1") ||
		strings.HasPrefix(m, "o3") ||
		strings.HasPrefix(m, "o4")
}

type openAIChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type openAIChatResponse struct {
	Choices []openAIChatChoice `json:"choices"`
	Usage   openAIUsage        `json:"usage"`
}

type openAIChatChoice struct {
	Message      openAIChatMessage `json:"message"`
	FinishReason string            `json:"finish_reason"`
}

type openAIUsage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
}

func (l *LMStudioProvider) Complete(ctx context.Context, req CompletionRequest) (*CompletionResponse, error) {
	var messages []openAIChatMessage

	if req.SystemPrompt != "" {
		messages = append(messages, openAIChatMessage{Role: "system", Content: req.SystemPrompt})
	}
	for _, msg := range req.Messages {
		messages = append(messages, openAIChatMessage{Role: msg.Role, Content: msg.Content})
	}

	maxTokens := req.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 8192
	}

	body := openAIChatRequest{
		Model:       l.model,
		Messages:    messages,
		Temperature: req.Temperature,
		Stream:      false,
	}
	if openAICloudMaxCompletionTokens(l.endpoint, l.model) {
		body.MaxCompletionTokens = maxTokens
	} else {
		body.MaxTokens = maxTokens
	}

	jsonBody, err := json.Marshal(body)
	if err != nil {
		return nil, fmt.Errorf("marshaling OpenAI-compat request: %w", err)
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", l.endpoint+"/v1/chat/completions", bytes.NewReader(jsonBody))
	if err != nil {
		return nil, fmt.Errorf("creating OpenAI-compat request: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if l.apiKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+l.apiKey)
	}

	resp, err := l.httpClient.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("OpenAI-compat request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		respBody, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("OpenAI-compat API returned status %d: %s", resp.StatusCode, string(respBody))
	}

	var oaiResp openAIChatResponse
	if err := json.NewDecoder(resp.Body).Decode(&oaiResp); err != nil {
		return nil, fmt.Errorf("decoding OpenAI-compat response: %w", err)
	}

	result := &CompletionResponse{
		Usage: Usage{
			InputTokens:  oaiResp.Usage.PromptTokens,
			OutputTokens: oaiResp.Usage.CompletionTokens,
		},
	}

	if len(oaiResp.Choices) > 0 {
		result.Content = oaiResp.Choices[0].Message.Content
		result.StopReason = oaiResp.Choices[0].FinishReason
	}

	return result, nil
}

func (l *LMStudioProvider) Stream(ctx context.Context, req CompletionRequest) (<-chan StreamChunk, error) {
	// LM Studio supports SSE streaming via OpenAI-compatible endpoint
	// For simplicity, fall back to non-streaming and emit as a single chunk
	resp, err := l.Complete(ctx, req)
	if err != nil {
		return nil, err
	}

	ch := make(chan StreamChunk, 2)
	go func() {
		defer close(ch)
		ch <- StreamChunk{Delta: resp.Content}
		ch <- StreamChunk{Done: true}
	}()

	return ch, nil
}

func (l *LMStudioProvider) HealthCheck(ctx context.Context) error {
	httpReq, err := http.NewRequestWithContext(ctx, "GET", l.endpoint+"/v1/models", nil)
	if err != nil {
		return fmt.Errorf("creating health check request: %w", err)
	}
	if l.apiKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+l.apiKey)
	}

	resp, err := l.httpClient.Do(httpReq)
	if err != nil {
		return fmt.Errorf("OpenAI-compat endpoint not reachable at %s: %w", l.endpoint, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("OpenAI-compat health check returned status %d — check URL and API key", resp.StatusCode)
	}

	return nil
}

func (l *LMStudioProvider) ModelName() string     { return l.model }
func (l *LMStudioProvider) ContextWindow() int    { return l.contextWindow }
func (l *LMStudioProvider) SupportsToolUse() bool { return false }
