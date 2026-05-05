package llm

import "strings"

// Pricing in USD per million tokens. Keep this table here so that the
// cost-estimator, the report ROI footer, and the live cost meter all
// read from a single source. Bumps to Anthropic's list prices only
// need to change these constants.
//
// Source: https://www.anthropic.com/pricing (updated 2026-04-21) for Claude;
// https://developers.openai.com/api/docs/models/gpt-5.5 for GPT-5.5 list prices.
// Cached-input prices apply when prompt caching fires; otherwise input
// tokens are billed at the full rate.
type Pricing struct {
	InputPerMillion       float64
	CachedInputPerMillion float64
	OutputPerMillion      float64
}

// PricingFor returns the pricing table for a known model id.
// Unknown models default to the Claude Sonnet tier — a middle-ground
// over/under-estimate rather than 0.
func PricingFor(model string) Pricing {
	if strings.HasPrefix(model, "gpt-5.5") {
		// GPT-5.5 list pricing (standard tier); long-context surcharges omitted.
		return Pricing{InputPerMillion: 5.0, CachedInputPerMillion: 0.50, OutputPerMillion: 30.0}
	}
	switch model {
	case "claude-opus-4-7", "claude-opus-4-6":
		return Pricing{InputPerMillion: 15.0, CachedInputPerMillion: 1.50, OutputPerMillion: 75.0}
	case "claude-sonnet-4-6":
		return Pricing{InputPerMillion: 3.0, CachedInputPerMillion: 0.30, OutputPerMillion: 15.0}
	case "claude-haiku-4-5-20251001":
		return Pricing{InputPerMillion: 0.80, CachedInputPerMillion: 0.08, OutputPerMillion: 4.0}
	default:
		return Pricing{InputPerMillion: 3.0, CachedInputPerMillion: 0.30, OutputPerMillion: 15.0}
	}
}

// CostUSD returns the dollar cost of a Usage block at a given pricing.
// Cache-creation tokens are billed at the FULL input rate (Anthropic's
// docs call these 'cache writes'); cache-reads are billed at the
// cached rate.
func (p Pricing) CostUSD(u Usage) float64 {
	input := float64(u.InputTokens+u.CacheCreationInputTokens) * p.InputPerMillion / 1_000_000.0
	cached := float64(u.CacheReadInputTokens) * p.CachedInputPerMillion / 1_000_000.0
	output := float64(u.OutputTokens) * p.OutputPerMillion / 1_000_000.0
	return input + cached + output
}

// EstimateUSD is a blind pre-scan estimate based on target-size class
// heuristics. Used by `scan --estimate` to print a dollar figure before
// any packets fly — so researchers don't accidentally kick off a scan
// that'll cost more than the program's average bounty.
//
// targetClass is a rough bucket:
//
//	"small"  — single subdomain, <= 20 endpoints (e.g. a simple app)
//	"medium" — typical corporate site, 100-500 endpoints
//	"large"  — bug-bounty-program-scale, thousands of endpoints
func (p Pricing) EstimateUSD(targetClass string) (lowUSD, highUSD float64) {
	// Token-count ranges are calibrated against internal campaign logs.
	// Output ratio ~ 0.15 of input is typical for the classifier +
	// exploit agents on Claude.
	var lowIn, highIn int64
	switch targetClass {
	case "small":
		lowIn, highIn = 20_000, 80_000
	case "large":
		lowIn, highIn = 400_000, 1_500_000
	default: // medium / unknown
		lowIn, highIn = 80_000, 400_000
	}
	cost := func(in int64) float64 {
		out := int64(float64(in) * 0.15)
		return (float64(in) * p.InputPerMillion / 1_000_000.0) +
			(float64(out) * p.OutputPerMillion / 1_000_000.0)
	}
	return cost(lowIn), cost(highIn)
}
