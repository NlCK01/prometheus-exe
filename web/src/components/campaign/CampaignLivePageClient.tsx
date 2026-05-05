"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Campaign, type CampaignEvent, type LLMPromptPayload, type LLMResponsePayload } from "@/lib/api";
import { connectWebSocket } from "@/lib/api-ws";

interface AgentState {
  name: string;
  status: "idle" | "active" | "complete" | "error";
  detail: string;
}

interface FindingDisplay {
  severity: string;
  title: string;
  time: string;
}

const INITIAL_AGENTS: Record<string, AgentState> = {
  orchestrator: { name: "Orchestrator", status: "active", detail: "Session starting..." },
  recon: { name: "Recon Agent", status: "idle", detail: "Waiting" },
  classifier: { name: "Classifier", status: "idle", detail: "Waiting" },
  exploit: { name: "Exploit Agent", status: "idle", detail: "Waiting" },
  report: { name: "Report Agent", status: "idle", detail: "Waiting" },
};

function mergeEventSlices(prev: CampaignEvent[], incoming: CampaignEvent[]): CampaignEvent[] {
  const byId = new Map(prev.map((e) => [e.id, e]));
  for (const e of incoming) {
    byId.set(e.id, e);
  }
  return [...byId.values()]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-200);
}

export function CampaignLivePageClient({ campaignId }: { campaignId: string }) {
  const id = campaignId;
  const seenIdsRef = useRef<Set<string>>(new Set());

  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [agents, setAgents] = useState<Record<string, AgentState>>(() => ({ ...INITIAL_AGENTS }));
  const [findings, setFindings] = useState<FindingDisplay[]>([]);
  const [severity, setSeverity] = useState({ critical: 0, high: 0, medium: 0, low: 0 });
  const [phase, setPhase] = useState("initializing");
  const [elapsed, setElapsed] = useState(0);
  const [promptPanel, setPromptPanel] = useState<LLMPromptPayload | null>(null);
  const [responsePanel, setResponsePanel] = useState<LLMResponsePayload | null>(null);
  const [campaignMeta, setCampaignMeta] = useState<Campaign | null>(null);
  /** WebSocket handshake / stream state (poll still refreshes backlog). */
  const [socketState, setSocketState] = useState<"connecting" | "open" | "closed" | "error">(
    "connecting",
  );
  const [lastPollAt, setLastPollAt] = useState<number | null>(null);
  const [polishTick, setPolishTick] = useState(0);
  const mergeEventsBatch = useCallback((incoming: CampaignEvent[]) => {
    if (!incoming.length) return;
    setEvents((prev) => mergeEventSlices(prev, incoming));
  }, []);

  const applySideEffectsForEvent = useCallback((event: CampaignEvent) => {
    const nextPhase = phaseFromEvent(event);
    if (nextPhase) setPhase(nextPhase);

    if (event.agent_name) {
      const key = event.agent_name;
      setAgents((prev) => {
        const prevRow = prev[key];
        if (!prevRow) return prev;
        const reset: Record<string, AgentState> = { ...prev };
        for (const [agentKey, row] of Object.entries(reset)) {
          if (row.status === "active" && agentKey !== key) {
            reset[agentKey] = { ...row, status: "complete" };
          }
        }
        return {
          ...reset,
          [key]: {
            ...prevRow,
            status: event.event_type === "error" ? "error" : "active",
            detail: event.detail?.slice(0, 60) || "",
          },
        };
      });
    }

    if (event.event_type === "finding_discovered") {
      const sev = event.detail?.includes("CRITICAL")
        ? "critical"
        : event.detail?.includes("HIGH")
          ? "high"
          : event.detail?.includes("MEDIUM")
            ? "medium"
            : "low";
      setFindings((prev) => [
        ...prev,
        { severity: sev, title: event.detail || "", time: new Date(event.timestamp).toLocaleTimeString() },
      ]);
      setSeverity((prev) => ({ ...prev, [sev]: prev[sev as keyof typeof prev] + 1 }));
    }

    if (event.event_type === "milestone" && event.detail?.toLowerCase().includes("complete")) setPhase("complete");
  }, []);

  const ingestEvents = useCallback(
    (incoming: CampaignEvent[]) => {
      if (!incoming.length) return;
      mergeEventsBatch(incoming);
      const sorted = [...incoming].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      );
      for (const e of sorted) {
        if (seenIdsRef.current.has(e.id)) continue;
        seenIdsRef.current.add(e.id);
        applySideEffectsForEvent(e);
      }
    },
    [mergeEventsBatch, applySideEffectsForEvent],
  );

  useEffect(() => {
    seenIdsRef.current.clear();
    setEvents([]);
    setAgents({ ...INITIAL_AGENTS });
    setFindings([]);
    setSeverity({ critical: 0, high: 0, medium: 0, low: 0 });
    setPhase("initializing");
    setSocketState("connecting");
    setLastPollAt(null);
    setCampaignMeta(null);
  }, [id]);

  useEffect(() => {
    const interval = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setPolishTick((t) => (t + 1) % 4096), 350);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.campaigns
      .get(id)
      .then((c) => {
        if (!cancelled) setCampaignMeta(c);
      })
      .catch(() => {
        if (!cancelled) setCampaignMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const { data } = await api.campaigns.events(id);
      if (cancelled) return;
      setLastPollAt(Date.now());
      if (data?.length) ingestEvents(data);
    }
    void poll();
    const interval = window.setInterval(() => void poll(), 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [id, ingestEvents]);

  useEffect(() => {
    setSocketState("connecting");
    const ws = connectWebSocket(
      id,
      (event) => ingestEvents([event]),
      {
        onOpen: () => setSocketState("open"),
        onClose: () => setSocketState("closed"),
        onError: () => setSocketState("error"),
      },
    );
    return () => ws.close();
  }, [id, ingestEvents]);

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const idShort = id.length >= 8 ? id.slice(0, 8) : id.padEnd(8, "_");
  const llmTranscript = events.filter((e) => e.event_type === "llm_prompt" || e.event_type === "llm_response");

  const orbFrame = "|/-\\"[polishTick % 4];
  const feedCaption =
    socketState === "open"
      ? "Live stream OK"
      : socketState === "connecting"
        ? "Dialing IRQ"
        : socketState === "error"
          ? "WS fault (HTTP fallback)"
          : "Stream down (polling)";

  return (
    <div className="campaign-live-root bg-surface h-full flex flex-col">
      <div className="campaign-phase-bar win-toolbar px-4 py-2 flex-wrap gap-y-2 flex items-center">
        <span className="text-sm font-bold text-accent font-mono border border-accent px-1">
          CAMP-{idShort}.EXE
        </span>
        {campaignMeta?.target ? (
          <span className="text-[11px] font-mono text-gray-900 max-w-[min(28rem,40vw)] truncate boot-target-glow">
            Target: <strong className="text-accent">{campaignMeta.target}</strong>
            {campaignMeta.status ? (
              <span className="text-gray-700"> ({campaignMeta.status})</span>
            ) : null}
          </span>
        ) : (
          <span className="text-[11px] font-mono pf-muted-spin">
            Target: fetching profile<span className="live-dots" aria-hidden></span>
          </span>
        )}
        <span className="text-gray-600">|</span>
        <FeedHud
          orbFrame={orbFrame}
          socketOpen={socketState === "open"}
          pollAgeSec={lastPollAt != null ? Math.max(0, Math.round((Date.now() - lastPollAt) / 1000)) : null}
          eventCount={events.length}
        />
        <span className="text-gray-600">|</span>
        <span className="text-sm font-mono text-gray-900">{formatTime(elapsed)}</span>
        <span className="text-gray-600">|</span>
        <div className="campaign-phase-row items-center gap-1">
          {["recon", "classify", "plan", "execute", "report"].map((p) => (
            <PhaseStep key={p} label={p} active={phase === p} done={phaseOrder(p) < phaseOrder(phase)} />
          ))}
        </div>
        <div className="campaign-phase-spacer flex-1 min-w-[8px]" />
        <StopButton campaignId={id} />
      </div>

      <div className="campaign-panels-grid flex-1">
        <div className="campaign-pane-left bg-[#dcdcdc] space-y-2">
          <h3 className="text-[10px] font-bold text-accent uppercase tracking-widest mb-2 font-mono">
            Agent Manager
          </h3>
          {Object.entries(agents).map(([key, agent]) => (
            <AgentCard key={key} bootBusy={phase === "initializing" && events.length === 0} {...agent} />
          ))}
        </div>

        <div className="campaign-pane-mid campaign-pane-mid-vga space-y-2 min-h-0 flex flex-col">
          <h3 className="debug-pane-header uppercase font-mono">DEBUGVIEW.LOG</h3>
          <div className="debug-log-vga terminal-text flex-1 min-h-[140px]">
            {events.map((e, i) => (
              <EventLine key={`${e.id}-${i}`} event={e} onOpenPrompt={setPromptPanel} onOpenResponse={setResponsePanel} />
            ))}
          </div>
          {events.length === 0 ? (
            <div className="mt-2 space-y-2 text-[12px] font-mono boot-placeholder-vga">
              <p className="boot-line-busy pf-failsafe-blink">
                {orbFrame} Pulling backlog + listening for SSE/WebSocket payloads...
              </p>
              <p className="boot-sub text-[11px] leading-relaxed">
                HTTP poll every 2.5s (merge-safe). Stream: {feedCaption}. Events received: {events.length}.
              </p>
            </div>
          ) : null}
        </div>

        <div className="campaign-pane-right bg-[#dcdcdc]">
          <div className="campaign-side-stack">
            <section className="campaign-side-section">
              <h3 className="text-[10px] font-bold text-accent uppercase tracking-widest mb-2 font-mono">
                Findings.bak
              </h3>
              <div className="campaign-sev-strip flex gap-2 mb-3 flex-wrap items-end">
                <SevCount label="C" count={severity.critical} color="bg-[#800000]" />
                <SevCount label="H" count={severity.high} color="bg-[#ff6347]" />
                <SevCount label="M" count={severity.medium} color="bg-[#ffd800]" />
                <SevCount label="L" count={severity.low} color="bg-[#00a000]" />
              </div>
              <div className="space-y-2">
                {findings
                  .slice(-10)
                  .reverse()
                  .map((f, i) => (
                    <div key={i} className="flex items-start gap-2 text-[11px] font-mono">
                      <span
                        className={`w-2 h-2 mt-1 flex-shrink-0 border border-black ${
                          f.severity === "critical"
                            ? "bg-[#800000]"
                            : f.severity === "high"
                              ? "bg-[#ff6347]"
                              : f.severity === "medium"
                                ? "bg-[#ffd800]"
                                : "bg-[#00a000]"
                        }`}
                      />
                      <span className="text-gray-900 break-all">{f.title}</span>
                    </div>
                  ))}
                {findings.length === 0 && phase === "initializing" ? (
                  <p className="text-xs text-gray-700 font-mono findings-wait pf-failsafe-blink">
                    Scanning substrate - watch this panel...
                  </p>
                ) : findings.length === 0 ? (
                  <p className="text-xs text-gray-700 font-mono">(none yet)</p>
                ) : null}
              </div>
            </section>
            <LLMChatPanel events={llmTranscript} onOpenPrompt={setPromptPanel} onOpenResponse={setResponsePanel} />
          </div>
        </div>
      </div>

      <div className="campaign-metrics-bar win-status-bar px-4 py-1 flex-wrap gap-4 text-[11px] text-gray-900 font-mono border-t-2 border-black/20">
        <span>
          Findings: <strong className="text-accent">{findings.length}</strong>
        </span>
        <span>
          Events: <strong className="text-accent">{events.length}</strong>
        </span>
        <span>
          T+ <strong>{formatTime(elapsed)}</strong>
        </span>
        <span>
          Phase: <strong className="text-accent uppercase">{phase}</strong>
        </span>
        <span className="text-gray-700">
          HUD:{" "}
          <strong className="text-accent font-mono hud-pulse-indicator">
            {orbFrame}
          </strong>
        </span>
      </div>

      {promptPanel != null && <LLMPromptPanel payload={promptPanel} onClose={() => setPromptPanel(null)} />}
      {responsePanel != null && <LLMResponsePanel payload={responsePanel} onClose={() => setResponsePanel(null)} />}
    </div>
  );
}

function FeedHud({
  orbFrame,
  socketOpen,
  pollAgeSec,
  eventCount,
}: {
  orbFrame: string;
  socketOpen: boolean;
  pollAgeSec: number | null;
  eventCount: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono bg-[#eaeaea]/80 px-2 py-[2px] border border-black/30 feed-hud">
      <span className="live-led live-led-busy pf-failsafe-blink">
        POLL
      </span>
      <span className="text-gray-800">{pollAgeSec != null ? `last rx ${pollAgeSec}s ago` : "polling…"}</span>
      <span className="text-gray-500">/</span>
      <span className={"live-led " + (socketOpen ? "live-led-online" : "live-led-busy pf-failsafe-blink")}>
        {socketOpen ? "IRQ ON" : "IRQ …"}
      </span>
      <span className="text-gray-800">
        {orbFrame} {eventCount === 0 ? "awaiting telemetry" : `${eventCount} rows`}
      </span>
    </div>
  );
}

function PhaseStep({ label, active, done }: { label: string; active?: boolean; done?: boolean }) {
  const state = done ? "done" : active ? "active" : "idle";
  return <span className={`phase-pill phase-pill-${state} phase-pill-${label}`}>{done ? `${label} OK` : active ? `[${label}]` : label}</span>;
}

function phaseOrder(p: string): number {
  return ["initializing", "recon", "classify", "plan", "execute", "report", "complete"].indexOf(p);
}

function phaseFromEvent(event: CampaignEvent): string | null {
  const d = event.detail?.toLowerCase() || "";
  const agent = event.agent_name?.toLowerCase() || "";
  if (d.includes("complete")) return "complete";
  if (d.includes("report") || agent === "report") return "report";
  if (d.includes("execut") || event.event_type === "step_executed") return "execute";
  if (d.includes("plan") || d.includes("attack path") || agent === "exploit") return "plan";
  if (d.includes("classif") || agent === "classifier") return "classify";
  if (d.includes("recon") || d.includes("subdomain") || d.includes("endpoint") || agent === "recon") return "recon";
  return null;
}

function AgentCard({ name, status, detail, bootBusy }: AgentState & { bootBusy?: boolean }) {
  const dotColor =
    status === "active"
      ? "bg-lime border-black status-led-blink"
      : status === "complete"
        ? "bg-blue-700 border-black"
        : status === "error"
          ? "bg-[#800000] border-black"
          : "bg-[#606060] border-black";

  const idleMotion = status === "idle" ? " agent-idle-pulse" : "";
  const bootMotion = bootBusy && status === "idle" ? " agent-boot-nudge" : "";

  return (
    <div
      className={`agent-card-win95 agent-card-${status}${idleMotion}${bootMotion}`}
    >
      <div className="flex items-center gap-2">
        <span className={`w-2 h-2 border flex-shrink-0 ${dotColor}`} />
        <span className="text-xs font-bold uppercase">{name}</span>
      </div>
      <p className="text-[10px] text-gray-800 mt-1 truncate terminal-text">{detail}</p>
    </div>
  );
}

function parsePromptData(data: unknown): LLMPromptPayload | null {
  if (!data || typeof data !== "object") return null;
  const p = data as LLMPromptPayload;
  if (!(p.messages?.length || (p.system_prompt && p.system_prompt.length > 0))) return null;
  return p;
}

function parseResponseData(data: unknown): LLMResponsePayload | null {
  if (!data || typeof data !== "object") return null;
  const p = data as LLMResponsePayload;
  if (!(p.content || p.error || p.tool_calls?.length || p.stop_reason)) return null;
  return p;
}

function LLMChatPanel({
  events,
  onOpenPrompt,
  onOpenResponse,
}: {
  events: CampaignEvent[];
  onOpenPrompt: (p: LLMPromptPayload) => void;
  onOpenResponse: (p: LLMResponsePayload) => void;
}) {
  return (
    <section className="campaign-side-section llm-chat-panel">
      <div className="llm-chat-title">
        <h3 className="text-[10px] font-bold text-accent uppercase tracking-widest font-mono">LLMCHAT.LOG</h3>
        <span className="font-mono text-[10px] text-gray-700">{events.length} tx</span>
      </div>
      <div className="llm-chat-scroll win-sunken-in">
        {events.length === 0 ? (
          <p className="llm-chat-empty pf-failsafe-blink">Waiting for first model call...</p>
        ) : (
          events.slice(-28).map((event, idx) => {
            const prompt = event.event_type === "llm_prompt" ? parsePromptData(event.data) : null;
            const response = event.event_type === "llm_response" ? parseResponseData(event.data) : null;
            const ts = new Date(event.timestamp).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
              hour12: true,
            });
            const preview = prompt
              ? prompt.messages?.[0]?.content || prompt.system_prompt || event.detail
              : response?.error || response?.content || response?.tool_calls?.map((t) => t.name).join(", ") || event.detail;
            return (
              <button
                key={`${event.id}-${idx}`}
                type="button"
                className={`llm-chat-row ${event.event_type === "llm_response" ? "llm-chat-row-response" : "llm-chat-row-prompt"}`}
                onClick={() => {
                  if (prompt) onOpenPrompt(prompt);
                  if (response) onOpenResponse(response);
                }}
              >
                <span className="llm-chat-meta">
                  <strong>{event.event_type === "llm_response" ? "RESP" : "PROMPT"}</strong>
                  <span>{event.agent_name || "llm"}</span>
                  <span>{ts}</span>
                </span>
                <span className="llm-chat-label">{prompt?.label || response?.label || event.detail || "model call"}</span>
                <span className="llm-chat-preview">{preview}</span>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}

function LLMPromptPanel({
  payload,
  onClose,
}: {
  payload: LLMPromptPayload;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/50"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="flex h-full w-[min(52rem,calc(100vw-24px))] flex-col mt-3 mb-3 mr-3 win-window shrink-0"
        role="dialog"
        aria-label="LLM prompt"
      >
        <div className="win-window-inner flex flex-col flex-1 min-h-0">
          <div className="win-titlebar-active">
            <span className="truncate text-[11px] font-bold">CLIPBRD.LOG - PROMPT HEX DUMP</span>
            <div className="win-titlebar-buttons">
              <button type="button" className="win-title-btn" tabIndex={-1}>
                _
              </button>
              <button type="button" className="win-title-btn" tabIndex={-1}>
                □
              </button>
              <button type="button" className="win-title-btn" onClick={onClose}>
                ×
              </button>
            </div>
          </div>
          <header className="flex items-start justify-between gap-4 px-3 py-2 border-b-2 border-white bg-surface shrink-0">
            <div className="min-w-0 font-mono text-[11px]">
              <p className="text-[10px] font-bold uppercase text-accent">STEP</p>
              <p className="truncate font-bold text-black">{payload.step_key || "unknown"}</p>
              <p className="truncate text-gray-800">{payload.label}</p>
              {payload.truncated ? <p className="text-[#804000] font-bold mt-1">LARGE BUFFER TRUNCATED</p> : null}
              {payload.tool_names?.length ? (
                <p className="text-[10px] text-gray-800 mt-1">tools: {payload.tool_names.join(", ")}</p>
              ) : null}
            </div>
            <button type="button" className="win-btn whitespace-nowrap" onClick={onClose}>
              Close
            </button>
          </header>
          <div className="win-body overflow-auto bg-white flex-1 text-[11px] font-mono text-black space-y-4">
            <section>
              <h4 className="text-[10px] font-bold uppercase text-accent mb-1 bg-[#e0e0e0] border-b border-black px-1 py-0.5">
                [SYSTEM.TXT]
              </h4>
              <pre className="whitespace-pre-wrap break-words win-sunken-in p-2 text-[11px] leading-snug">
                {payload.system_prompt || "(none)"}
              </pre>
            </section>
            <section className="space-y-3">
              <h4 className="text-[10px] font-bold uppercase text-accent bg-[#e0e0e0] border-b border-black px-1 py-0.5">
                MESSAGES.LOG ({payload.messages?.length ?? 0})
              </h4>
              {(payload.messages || []).map((m, idx) => (
                <div key={idx} className="border-2 border-black overflow-hidden bg-[#f4f4f4]">
                  <div className="bg-accent text-white px-2 py-0.5 text-[10px] font-bold">{m.role}</div>
                  <pre className="whitespace-pre-wrap break-words p-2 text-[11px] leading-snug">{m.content || ""}</pre>
                </div>
              ))}
            </section>
            <footer className="text-[10px] text-gray-800 border-t-2 border-dotted border-black pt-2">
              MAX_TOK={payload.max_tokens ?? "--"} TEMP={payload.temperature ?? "--"}
            </footer>
          </div>
          <div className="win-status-bar text-[10px]">ANSI.SYS loaded - VGA mode 103h</div>
        </div>
      </aside>
    </div>
  );
}

function LLMResponsePanel({
  payload,
  onClose,
}: {
  payload: LLMResponsePayload;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/50"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="flex h-full w-[min(52rem,calc(100vw-24px))] flex-col mt-3 mb-3 mr-3 win-window shrink-0"
        role="dialog"
        aria-label="LLM response"
      >
        <div className="win-window-inner flex flex-col flex-1 min-h-0">
          <div className="win-titlebar-active">
            <span className="truncate text-[11px] font-bold">CLIPBRD.LOG - RESPONSE BUFFER</span>
            <div className="win-titlebar-buttons">
              <button type="button" className="win-title-btn" tabIndex={-1}>
                _
              </button>
              <button type="button" className="win-title-btn" tabIndex={-1}>
                □
              </button>
              <button type="button" className="win-title-btn" onClick={onClose}>
                ×
              </button>
            </div>
          </div>
          <header className="flex items-start justify-between gap-4 px-3 py-2 border-b-2 border-white bg-surface shrink-0">
            <div className="min-w-0 font-mono text-[11px]">
              <p className="text-[10px] font-bold uppercase text-accent">STEP</p>
              <p className="truncate font-bold text-black">{payload.step_key || "unknown"}</p>
              <p className="truncate text-gray-800">{payload.label}</p>
              {payload.error ? <p className="text-[#800000] font-bold mt-1">CALL FAILED: {payload.error}</p> : null}
              {payload.truncated ? <p className="text-[#804000] font-bold mt-1">LARGE BUFFER TRUNCATED</p> : null}
            </div>
            <button type="button" className="win-btn whitespace-nowrap" onClick={onClose}>
              Close
            </button>
          </header>
          <div className="win-body overflow-auto bg-white flex-1 text-[11px] font-mono text-black space-y-4">
            <section>
              <h4 className="text-[10px] font-bold uppercase text-accent mb-1 bg-[#e0e0e0] border-b border-black px-1 py-0.5">
                [ASSISTANT.TXT]
              </h4>
              <pre className="whitespace-pre-wrap break-words win-sunken-in p-2 text-[11px] leading-snug">
                {payload.content || payload.error || "(empty response)"}
              </pre>
            </section>
            {payload.tool_calls?.length ? (
              <section className="space-y-3">
                <h4 className="text-[10px] font-bold uppercase text-accent bg-[#e0e0e0] border-b border-black px-1 py-0.5">
                  TOOLCALLS.LOG ({payload.tool_calls.length})
                </h4>
                {payload.tool_calls.map((tool, idx) => (
                  <div key={idx} className="border-2 border-black overflow-hidden bg-[#f4f4f4]">
                    <div className="bg-accent text-white px-2 py-0.5 text-[10px] font-bold">{tool.name || "tool"}</div>
                    <pre className="whitespace-pre-wrap break-words p-2 text-[11px] leading-snug">
                      {tool.arguments || ""}
                    </pre>
                  </div>
                ))}
              </section>
            ) : null}
            <footer className="text-[10px] text-gray-800 border-t-2 border-dotted border-black pt-2">
              IN={payload.usage?.input_tokens ?? 0} OUT={payload.usage?.output_tokens ?? 0} CACHE=
              {payload.usage?.cache_read_input_tokens ?? 0} STOP={payload.stop_reason || "--"}
            </footer>
          </div>
          <div className="win-status-bar text-[10px]">ANSI.SYS loaded - response trace captured</div>
        </div>
      </aside>
    </div>
  );
}

/** Color lane for each row: server event_type + heuristics on plain detail text. */
function eventRowVariant(event: CampaignEvent): string {
  const t = event.event_type || "";
  const d = (event.detail || "").toLowerCase();

  if (t === "error") return "event-row--error";
  if (t === "llm_prompt") return "event-row--llm";
  if (t === "llm_response") return "event-row--llm-response";
  if (t === "finding_discovered") return "event-row--finding";
  if (t === "state_change" || d.includes("→") || d.includes("planning") || d.includes("attack plan"))
    return "event-row--state";
  if (d.includes("[informational]") || d.includes("informational]")) return "event-row--info";
  if (d.includes("cvss") || d.includes("[critical]") || d.includes("[high]") || d.includes("[medium]"))
    return "event-row--finding";
  if (t === "tool_call" || d.includes("running tools") || d.includes("subfinder") || d.includes("nuclei"))
    return "event-row--tools";
  if (d.includes("classif")) return "event-row--classify";
  if (d.includes("recon") || d.includes("campaign initialized") || d.includes("starting")) return "event-row--recon";
  if (d.includes("found ") || d.includes("subdomains") || d.includes("endpoints")) return "event-row--recon";
  if (d.includes("plan") && d.includes("build")) return "event-row--plan";
  if (t === "tool_result") return "event-row--recon";
  if (t === "thought") return "event-row--thought";
  if (t === "milestone") return "event-row--state";
  if (t === "step_executed") return "event-row--default";
  return "event-row--default";
}

function EventLine({
  event,
  onOpenPrompt,
  onOpenResponse,
}: {
  event: CampaignEvent;
  onOpenPrompt: (p: LLMPromptPayload) => void;
  onOpenResponse: (p: LLMResponsePayload) => void;
}) {
  const ts = new Date(event.timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  const variant = eventRowVariant(event);
  const promptPayload = event.event_type === "llm_prompt" ? parsePromptData(event.data) : null;
  const responsePayload = event.event_type === "llm_response" ? parseResponseData(event.data) : null;

  return (
    <div className={`event-row ${variant}`}>
      <span className="event-meta-stack">
        <span className="event-ts-pill">{ts}</span>
        {promptPayload ? (
          <button type="button" className="event-prompt-btn uppercase" onClick={() => onOpenPrompt(promptPayload)}>
            Prompt
          </button>
        ) : null}
        {responsePayload ? (
          <button type="button" className="event-prompt-btn uppercase" onClick={() => onOpenResponse(responsePayload)}>
            Response
          </button>
        ) : null}
      </span>
      <span className="event-detail-text">
        {event.event_type === "llm_prompt" ? (
          <>
            [{event.agent_name}] {promptPayload?.step_key ?? "llm"} - {event.detail}
          </>
        ) : event.event_type === "llm_response" ? (
          <>
            [{event.agent_name}] {responsePayload?.step_key ?? "llm"} - {responsePayload?.error ? "LLM error" : "LLM response"}
          </>
        ) : (
          event.detail
        )}
      </span>
    </div>
  );
}

function SevCount({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="flex flex-col items-center">
      <div
        className={`w-7 h-6 border-2 border-black flex items-center justify-center shadow-[inset_1px_1px_3px_rgba(0,0,0,.2)] ${color}`}
      >
        <span className="text-[11px] font-bold text-black">{count}</span>
      </div>
      <span className="text-[9px] text-gray-800 mt-0.5 font-bold">{label}</span>
    </div>
  );
}

function StopButton({ campaignId }: { campaignId: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function stop() {
    setNote(null);
    try {
      await api.campaigns.stop(campaignId);
      setNote("Stopped");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Stop failed");
    }
  }
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => stop()} className="win-btn win-btn-danger text-[11px] font-bold uppercase">
        Abort IRQ
      </button>
      {note && (
        <span className="text-[11px] text-gray-800 font-mono truncate max-w-[200px]">{note}</span>
      )}
    </div>
  );
}
