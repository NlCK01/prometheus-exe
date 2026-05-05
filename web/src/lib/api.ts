import { getApiBase } from "./api-base";
export { connectWebSocket } from "./api-ws";

const API_BASE = getApiBase();

export interface Campaign {
  id: string;
  name: string;
  target: string;
  objective: string;
  status: string;
  mode: string;
  created_at: string;
  started_at?: string;
  completed_at?: string;
}

/** Body for POST /campaigns (matches internal/api.CreateCampaignRequest). */
export type CreateCampaignPayload = {
  target: string;
  scope: string[];
  objective?: string;
  mode?: string;
  dry_run?: boolean;
  run_swarm?: boolean;
  exploration_bias?: "low" | "med" | "high" | string;
  adaptive_improvement?: boolean;
  publish_unverified?: boolean;
  /** Run exploits via /bin/sh -c (pipes, <, etc.). Server defaults true when omitted. */
  exploit_via_shell?: boolean;
  /** Merge DNS A/AAAA of target hostname as /32,/128 scope. Server defaults true when omitted. */
  scope_include_resolved_ips?: boolean;
  /** When true, exploit commands referencing hosts outside scope are blocked. Defaults false when omitted. */
  enforce_exploit_command_scope?: boolean;
};

export type CreateCampaignResponse = {
  id: string;
  name?: string;
  target?: string;
  status?: string;
  mode?: string;
  run_swarm?: boolean;
};

export interface Finding {
  id: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low" | "informational";
  cvss_score: number;
  description: string;
  target: string;
  attack_category: string;
}

/** Payload from event_type llm_prompt (CampaignEvent.data). */
export type LLMPromptPayload = {
  step_key?: string;
  label?: string;
  system_prompt?: string;
  messages?: { role: string; content?: string }[];
  tool_names?: string[];
  max_tokens?: number;
  temperature?: number;
  truncated?: boolean;
};

/** Payload from event_type llm_response (CampaignEvent.data). */
export type LLMResponsePayload = {
  step_key?: string;
  label?: string;
  content?: string;
  tool_calls?: { id?: string; name?: string; arguments?: string }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  stop_reason?: string;
  error?: string;
  truncated?: boolean;
};

export interface CampaignEvent {
  id: string;
  campaign_id: string;
  timestamp: string;
  event_type: string;
  agent_name: string;
  detail: string;
  /** JSON payload for richer events (e.g. classified finding, llm_prompt, llm_response). */
  data?: Record<string, unknown> | LLMPromptPayload | LLMResponsePayload | null;
}

async function fetchAPI<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export const api = {
  campaigns: {
    list: () => fetchAPI<{ data: Campaign[] }>("/campaigns"),
    events: (id: string) =>
      fetchAPI<{ data: CampaignEvent[]; meta?: { total: number } }>(`/campaigns/${id}/events`).catch(() => ({
        data: [] as CampaignEvent[],
      })),
    get: (id: string) => fetchAPI<Campaign>(`/campaigns/${id}`),
    create: async (payload: CreateCampaignPayload): Promise<CreateCampaignResponse> => {
      const res = await fetch(`${API_BASE}/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(text || `create campaign failed: ${res.status}`);
      }
      return JSON.parse(text) as CreateCampaignResponse;
    },
    start: async (id: string) => {
      const res = await fetch(`${API_BASE}/campaigns/${id}/start`, { method: "POST" });
      const text = await res.text();
      if (!res.ok) {
        throw new Error(text || `start campaign failed: ${res.status}`);
      }
      try {
        return JSON.parse(text) as { status?: string; id?: string };
      } catch {
        return { status: "starting", id };
      }
    },
    stop: async (id: string) => {
      const res = await fetch(`${API_BASE}/campaigns/${id}/stop`, { method: "POST" });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `stop campaign failed: ${res.status}`);
      }
      return res.json() as Promise<{ status?: string; id?: string }>;
    },
  },
  findings: {
    list: (campaignId: string) =>
      fetchAPI<{ data: Finding[] }>(`/campaigns/${campaignId}/findings`),
  },
  models: {
    list: () => fetchAPI<{ models: string[] }>("/models"),
  },
  stats: () => fetchAPI<Record<string, number>>("/stats"),
};
