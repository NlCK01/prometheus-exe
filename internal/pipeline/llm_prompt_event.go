package pipeline

import (
	"encoding/json"
	"time"
	"unicode/utf8"

	"github.com/NlCK01/prometheus-xp/internal/llm"
	"github.com/google/uuid"
)

// LLMPromptRecorder is wired from the runner into specialist agents before each Completion call.
type LLMPromptRecorder func(agentName, stepKey, label string, req llm.CompletionRequest)

// LLMResponseRecorder is wired from the runner into specialist agents after each Completion call.
type LLMResponseRecorder func(agentName, stepKey, label string, resp *llm.CompletionResponse, err error)

// EventLLMPrompt records the exact prompts sent to the model for debugging / auditing.
const EventLLMPrompt EventType = "llm_prompt"

// EventLLMResponse records model responses paired with prompt events.
const EventLLMResponse EventType = "llm_response"

// LLMPromptPayload is stored in CampaignEvent.Data for EventLLMPrompt events.
type LLMPromptPayload struct {
	StepKey      string             `json:"step_key"`
	Label        string             `json:"label"`
	SystemPrompt string             `json:"system_prompt"`
	Messages     []LLMPromptMessage `json:"messages"`
	ToolNames    []string           `json:"tool_names,omitempty"`
	MaxTokens    int                `json:"max_tokens,omitempty"`
	Temperature  float64            `json:"temperature,omitempty"`
	Truncated    bool               `json:"truncated,omitempty"`
}

// LLMPromptMessage mirrors llm.Message for JSON only.
type LLMPromptMessage struct {
	Role    string `json:"role"`
	Content string `json:"content,omitempty"`
}

// LLMResponsePayload is stored in CampaignEvent.Data for EventLLMResponse events.
type LLMResponsePayload struct {
	StepKey    string         `json:"step_key"`
	Label      string         `json:"label"`
	Content    string         `json:"content,omitempty"`
	ToolCalls  []llm.ToolCall `json:"tool_calls,omitempty"`
	Usage      llm.Usage      `json:"usage"`
	StopReason string         `json:"stop_reason,omitempty"`
	Error      string         `json:"error,omitempty"`
	Truncated  bool           `json:"truncated,omitempty"`
}

// maxRuneBudget limits total serialized user/assistant/tool content per event payload.
const maxLLMPromptContentRunes = 120_000

// NewLLMPromptEvent builds an append-only event with truncated prompt payloads.
func NewLLMPromptEvent(campaignID uuid.UUID, agentName, stepKey, label string, req llm.CompletionRequest) CampaignEvent {
	payload := LLMPromptPayload{
		StepKey:     stepKey,
		Label:       label,
		MaxTokens:   req.MaxTokens,
		Temperature: req.Temperature,
		Messages:    make([]LLMPromptMessage, 0, len(req.Messages)),
	}
	for _, t := range req.Tools {
		payload.ToolNames = append(payload.ToolNames, t.Name)
	}

	truncated := false
	sys := req.SystemPrompt
	sysRunes := utf8.RuneCountInString(sys)
	const maxSys = 40000
	if sysRunes > maxSys {
		sys = truncateRunes(sys, maxSys) + "\n\n… [system prompt truncated]"
		truncated = true
		sysRunes = utf8.RuneCountInString(sys)
	}
	payload.SystemPrompt = sys

	total := sysRunes
	for _, m := range req.Messages {
		body := m.Content
		rs := utf8.RuneCountInString(body)
		if total >= maxLLMPromptContentRunes {
			truncated = true
			body = "… [omitted: prompt event size limit]"
			rs = utf8.RuneCountInString(body)
		} else if total+rs > maxLLMPromptContentRunes {
			remaining := maxLLMPromptContentRunes - total
			body = truncateRunes(body, remaining) + "\n\n… [truncated: prompt too long for event log]"
			truncated = true
			rs = utf8.RuneCountInString(body)
		}
		payload.Messages = append(payload.Messages, LLMPromptMessage{
			Role:    m.Role,
			Content: body,
		})
		total += rs
	}
	payload.Truncated = truncated

	raw, err := json.Marshal(payload)
	if err != nil {
		raw = []byte(`{"step_key":"","label":"serialization error","truncated":true}`)
	}

	return CampaignEvent{
		ID:         uuid.New(),
		CampaignID: campaignID,
		Timestamp:  time.Now(),
		EventType:  EventLLMPrompt,
		AgentName:  agentName,
		Detail:     label,
		Data:       raw,
	}
}

// NewLLMResponseEvent builds an append-only event with truncated response payloads.
func NewLLMResponseEvent(campaignID uuid.UUID, agentName, stepKey, label string, resp *llm.CompletionResponse, callErr error) CampaignEvent {
	payload := LLMResponsePayload{
		StepKey: stepKey,
		Label:   label,
	}
	if resp != nil {
		payload.Content = resp.Content
		if utf8.RuneCountInString(payload.Content) > maxLLMPromptContentRunes {
			payload.Content = truncateRunes(payload.Content, maxLLMPromptContentRunes) + "\n\n… [response truncated]"
			payload.Truncated = true
		}
		payload.ToolCalls = resp.ToolCalls
		payload.Usage = resp.Usage
		payload.StopReason = resp.StopReason
	}
	if callErr != nil {
		payload.Error = callErr.Error()
	}

	raw, err := json.Marshal(payload)
	if err != nil {
		raw = []byte(`{"step_key":"","label":"serialization error","truncated":true}`)
	}

	detail := label
	if callErr != nil {
		detail = label + " — failed"
	}

	return CampaignEvent{
		ID:         uuid.New(),
		CampaignID: campaignID,
		Timestamp:  time.Now(),
		EventType:  EventLLMResponse,
		AgentName:  agentName,
		Detail:     detail,
		Data:       raw,
	}
}

func truncateRunes(s string, limit int) string {
	if limit <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= limit {
		return s
	}
	return string(runes[:limit])
}
