"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { api, type CampaignEvent } from "@/lib/api";
import { connectWebSocket } from "@/lib/api-ws";

type AgentKey = "orchestrator" | "scheduler" | "recon" | "classifier" | "confirm" | "exploit" | "nuclei" | "report" | "cost";

type MonitorPosition = {
  x: number;
  y: number;
};

type Preset = {
  id: string;
  label: string;
  mode: string;
  objective: string;
  dryRun: boolean;
  enforceScope: boolean;
  publishUnverified: boolean;
};

const PRESETS: Preset[] = [
  {
    id: "bug-bounty",
    label: "Bug Bounty Web",
    mode: "bugbounty",
    objective: "find high-impact web vulnerabilities and produce verified bug bounty evidence",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "external-asm",
    label: "External ASM",
    mode: "asm",
    objective: "map external assets, exposed services, web endpoints, and critical nuclei findings",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "owasp-top10",
    label: "OWASP Top 10",
    mode: "owasp-top10",
    objective: "test the target against OWASP Top 10 web application risk classes",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "owasp-50",
    label: "OWASP 50 Checklist",
    mode: "owasp-50-checklist",
    objective: "run a broad OWASP checklist across injection, access control, auth, SSRF, XSS, and misconfiguration",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "api-security",
    label: "API Security",
    mode: "api-security",
    objective: "discover API routes, schema clues, auth weaknesses, and risky API behavior",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "ci-cd-security",
    label: "CI/CD Security",
    mode: "ci-cd-security",
    objective: "review repository and pipeline attack surface including secrets, dependencies, and workflow trust",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "ctf-lab",
    label: "CTF / Lab Box",
    mode: "ctf",
    objective: "solve an authorized lab target by enumerating services, proving exploitability, and reporting flags or paths",
    dryRun: false,
    enforceScope: true,
    publishUnverified: true,
  },
  {
    id: "internal-network",
    label: "Internal Network",
    mode: "internal-network",
    objective: "enumerate an explicitly authorized internal range and validate high-confidence attack paths",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
  {
    id: "manual",
    label: "Manual Objective",
    mode: "manual",
    objective: "find all vulnerabilities",
    dryRun: true,
    enforceScope: true,
    publishUnverified: false,
  },
];

const AGENTS: { key: AgentKey; title: string; boot: string; icon: string }[] = [
  { key: "orchestrator", title: "ORCH.EXE", boot: "planning campaign graph", icon: "◆" },
  { key: "scheduler", title: "PHEROMONE.SYS", boot: "watching blackboard queue", icon: "◇" },
  { key: "recon", title: "RECON32.EXE", boot: "awaiting target seed", icon: "R" },
  { key: "classifier", title: "CLASSIFY.DLL", boot: "loading finding rules", icon: "C" },
  { key: "confirm", title: "CONFIRM.COM", boot: "waiting to rerun evidence", icon: "V" },
  { key: "exploit", title: "EXPLOIT.BAT", boot: "dry run latch armed", icon: "E" },
  { key: "nuclei", title: "NUCLEI.WRI", boot: "template drafting idle", icon: "N" },
  { key: "report", title: "REPORT.WRI", boot: "opening evidence binder", icon: "P" },
  { key: "cost", title: "BUDGET.COM", boot: "meter at zero tokens", icon: "$" },
];

const DEFAULT_MONITOR_POSITIONS: Record<AgentKey, MonitorPosition> = {
  orchestrator: { x: 18, y: 48 },
  scheduler: { x: 342, y: 22 },
  recon: { x: 610, y: 58 },
  classifier: { x: 942, y: 35 },
  confirm: { x: 88, y: 304 },
  exploit: { x: 382, y: 284 },
  nuclei: { x: 682, y: 318 },
  report: { x: 942, y: 284 },
  cost: { x: 1190, y: 318 },
};

function normalizeHostInput(s: string): string {
  let t = s.trim();
  if (!t) return t;
  if (t.includes("://")) {
    try {
      const u = new URL(t);
      return u.hostname || t;
    } catch {
      return t.replace(/^https?:\/\//i, "").split("/")[0];
    }
  }
  return t.split("/")[0].split(":")[0];
}

function agentKeyFor(event: CampaignEvent): AgentKey {
  const agent = (event.agent_name || "").toLowerCase();
  const detail = (event.detail || "").toLowerCase();
  if (agent.includes("scheduler")) return "scheduler";
  if (agent.includes("cost")) return "cost";
  if (agent.includes("recon")) return "recon";
  if (agent.includes("classif")) return "classifier";
  if (agent.includes("confirm")) return "confirm";
  if (agent.includes("exploit")) return "exploit";
  if (agent.includes("nuclei")) return "nuclei";
  if (agent.includes("report")) return "report";
  if (detail.includes("scheduler") || detail.includes("swarm")) return "scheduler";
  return "orchestrator";
}

function eventPreview(event: CampaignEvent): string {
  if (event.event_type === "llm_prompt") return `[PROMPT] ${event.detail || "model request"}`;
  if (event.event_type === "llm_response") {
    const data = event.data as { content?: string; error?: string } | null | undefined;
    return `[RESPONSE] ${data?.error || data?.content || event.detail || "model response"}`;
  }
  return `[${event.event_type || "event"}] ${event.detail || "(no detail)"}`;
}

function mergeEvents(prev: CampaignEvent[], incoming: CampaignEvent[]): CampaignEvent[] {
  const byId = new Map(prev.map((e) => [e.id, e]));
  for (const event of incoming) byId.set(event.id, event);
  return [...byId.values()]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-220);
}

export default function SwarmPage() {
  const demoTarget = process.env.NEXT_PUBLIC_DEMO_TARGET ?? "";
  const [target, setTarget] = useState(demoTarget);
  const [scope, setScope] = useState(demoTarget);
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [objective, setObjective] = useState(PRESETS[0].objective);
  const [scheduler, setScheduler] = useState<"swarm" | "sequential">("swarm");
  const [bias, setBias] = useState<"low" | "med" | "high">("med");
  const [dryRun, setDryRun] = useState(true);
  const [adaptiveImprovement, setAdaptiveImprovement] = useState(true);
  const [enforceScope, setEnforceScope] = useState(true);
  const [publishUnverified, setPublishUnverified] = useState(false);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [socketState, setSocketState] = useState<"idle" | "connecting" | "open" | "fallback" | "error">("idle");
  const [monitorPositions, setMonitorPositions] =
    useState<Record<AgentKey, MonitorPosition>>(DEFAULT_MONITOR_POSITIONS);
  const [draggingAgent, setDraggingAgent] = useState<AgentKey | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const stageRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    key: AgentKey;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  function applyPreset(nextId: string) {
    const next = PRESETS.find((p) => p.id === nextId) ?? PRESETS[0];
    setPresetId(next.id);
    setObjective(next.objective);
    setDryRun(next.dryRun);
    setEnforceScope(next.enforceScope);
    setPublishUnverified(next.publishUnverified);
  }

  const ingest = useCallback((incoming: CampaignEvent[]) => {
    if (!incoming.length) return;
    const fresh = incoming.filter((event) => {
      if (seenIds.current.has(event.id)) return false;
      seenIds.current.add(event.id);
      return true;
    });
    if (!fresh.length) return;
    setEvents((prev) => mergeEvents(prev, fresh));
  }, []);

  useEffect(() => {
    if (!activeCampaignId) return;
    setSocketState("connecting");
    const ws = connectWebSocket(activeCampaignId, (event) => ingest([event]), {
      onOpen: () => setSocketState("open"),
      onClose: () => setSocketState("fallback"),
      onError: () => setSocketState("error"),
    });
    return () => ws.close();
  }, [activeCampaignId, ingest]);

  useEffect(() => {
    if (!activeCampaignId) return;
    let cancelled = false;
    async function poll() {
      const { data } = await api.campaigns.events(activeCampaignId);
      if (!cancelled) ingest(data || []);
    }
    void poll();
    const interval = window.setInterval(() => void poll(), 2400);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [activeCampaignId, ingest]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const norm = normalizeHostInput(target);
    if (!norm) {
      setErr("Enter an authorized target hostname first.");
      return;
    }
    const scopeFinal = scope
      .split(",")
      .map((s) => normalizeHostInput(s))
      .filter(Boolean);

    setBusy(true);
    setEvents([]);
    seenIds.current.clear();
    try {
      const created = await api.campaigns.create({
        target: norm,
        scope: scopeFinal.length ? scopeFinal : [norm],
        objective,
        mode: preset.mode,
        dry_run: dryRun,
        run_swarm: scheduler === "swarm",
        exploration_bias: bias,
        adaptive_improvement: adaptiveImprovement,
        publish_unverified: publishUnverified,
        exploit_via_shell: true,
        scope_include_resolved_ips: true,
        enforce_exploit_command_scope: enforceScope,
      });
      await api.campaigns.start(created.id);
      setActiveCampaignId(created.id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setSocketState("error");
    } finally {
      setBusy(false);
    }
  }

  const grouped = AGENTS.reduce<Record<AgentKey, CampaignEvent[]>>((acc, agent) => {
    acc[agent.key] = [];
    return acc;
  }, {} as Record<AgentKey, CampaignEvent[]>);
  for (const event of events) grouped[agentKeyFor(event)].push(event);

  function startMonitorDrag(key: AgentKey, e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const pos = monitorPositions[key];
    dragRef.current = {
      key,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
    setDraggingAgent(key);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveMonitor(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const stageRect = stageRef.current?.getBoundingClientRect();
    const maxX = Math.max(0, (stageRect?.width ?? 1240) - 290);
    const maxY = Math.max(0, (stageRect?.height ?? 620) - 236);
    const nextX = Math.min(maxX, Math.max(0, drag.originX + e.clientX - drag.startX));
    const nextY = Math.min(maxY, Math.max(0, drag.originY + e.clientY - drag.startY));
    setMonitorPositions((prev) => ({
      ...prev,
      [drag.key]: { x: nextX, y: nextY },
    }));
  }

  function stopMonitorDrag(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDraggingAgent(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be released if the browser cancelled the drag.
    }
  }

  return (
    <div className="swarm-page">
      <section
        ref={stageRef}
        className="swarm-stage win-sunken-in"
        onPointerMove={moveMonitor}
        onPointerUp={stopMonitorDrag}
        onPointerCancel={stopMonitorDrag}
      >
        <div className="swarm-stage-title">
          <strong>MULTIAGENT TERMINALS</strong>
          <span>{scheduler === "swarm" ? "real swarm runner selected" : "classic pipeline selected"}</span>
        </div>
        <div className="swarm-monitor-desktop">
          {AGENTS.map((agent, index) => (
            <AgentMonitor
              key={agent.key}
              agentKey={agent.key}
              title={agent.title}
              icon={agent.icon}
              boot={agent.boot}
              events={grouped[agent.key]}
              index={index}
              active={activeCampaignId != null}
              position={monitorPositions[agent.key]}
              dragging={draggingAgent === agent.key}
              onDragStart={startMonitorDrag}
            />
          ))}
        </div>
      </section>

      <section className="win-window swarm-launcher">
        <div className="win-window-inner win-col-stretch">
          <div className="win-titlebar-active">
            <span className="win-title-lead truncate text-[11px] font-bold">SWARMCNTRL.CPL</span>
            <div className="win-titlebar-buttons" aria-hidden>
              <button type="button" className="win-title-btn" tabIndex={-1}>_</button>
              <button type="button" className="win-title-btn" tabIndex={-1}>□</button>
              <button type="button" className="win-title-btn" tabIndex={-1}>×</button>
            </div>
          </div>
          <form onSubmit={submit} className="win-body swarm-form">
            <div className="swarm-control-grid">
              <fieldset className="swarm-control-group swarm-control-target">
                <legend>Target</legend>
                <div className="swarm-field-pair">
                  <label>
                    Target host
                    <input className="scan-input" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="example.com" />
                  </label>
                  <label>
                    Scope
                    <input className="scan-input" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="defaults to target" />
                  </label>
                </div>
                <label className="swarm-objective-field">
                  Objective
                  <textarea className="scan-input scan-textarea" value={objective} onChange={(e) => setObjective(e.target.value)} />
                </label>
              </fieldset>

              <fieldset className="swarm-control-group">
                <legend>Pipeline</legend>
                <label>
                  Attack preset
                  <select className="scan-input swarm-select" value={presetId} onChange={(e) => applyPreset(e.target.value)}>
                    {PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Pipeline
                  <select className="scan-input swarm-select" value={scheduler} onChange={(e) => setScheduler(e.target.value as "swarm" | "sequential")}>
                    <option value="swarm">Stigmergic Swarm - multi-agent blackboard</option>
                    <option value="sequential">Classic 5-phase - one lane</option>
                  </select>
                </label>
                <label>
                  Swarm bias
                  <select className="scan-input swarm-select" value={bias} onChange={(e) => setBias(e.target.value as "low" | "med" | "high")}>
                    <option value="low">Low - depth first</option>
                    <option value="med">Medium - balanced</option>
                    <option value="high">High - breadth first</option>
                  </select>
                </label>
              </fieldset>
            </div>

            <div className="swarm-toggle-row">
              <label className="scan-checkbox-row">
                <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
                <span className="scan-option-copy"><strong>Dry run</strong><small>Show validation paths without firing destructive exploit steps.</small></span>
              </label>
              <label className="scan-checkbox-row">
                <input type="checkbox" checked={adaptiveImprovement} onChange={(e) => setAdaptiveImprovement(e.target.checked)} />
                <span className="scan-option-copy"><strong>Adaptive improvement (token eater lmfao)</strong><small>Replan failed exploit steps and seed follow-up recon after success.</small></span>
              </label>
              <label className="scan-checkbox-row">
                <input type="checkbox" checked={enforceScope} onChange={(e) => setEnforceScope(e.target.checked)} />
                <span className="scan-option-copy"><strong>Enforce scope</strong><small>Block executor commands that reference out-of-scope hosts.</small></span>
              </label>
              <label className="scan-checkbox-row">
                <input type="checkbox" checked={publishUnverified} onChange={(e) => setPublishUnverified(e.target.checked)} />
                <span className="scan-option-copy"><strong>Include suspected</strong><small>Lower report gate for unverified findings.</small></span>
              </label>
            </div>

            {err ? <div className="scan-error-box">{err}</div> : null}

            <div className="scan-button-row">
              <button type="submit" className="win-btn font-bold uppercase" disabled={busy}>
                {busy ? "Launching..." : "Launch Swarm"}
              </button>
              <span className="swarm-status-copy">
                {activeCampaignId ? `Campaign ${activeCampaignId.slice(0, 8)} / ${socketState}` : "No swarm session mounted"}
              </span>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

function AgentMonitor({
  agentKey,
  title,
  icon,
  boot,
  events,
  index,
  active,
  position,
  dragging,
  onDragStart,
}: {
  agentKey: AgentKey;
  title: string;
  icon: string;
  boot: string;
  events: CampaignEvent[];
  index: number;
  active: boolean;
  position: MonitorPosition;
  dragging: boolean;
  onDragStart: (key: AgentKey, e: PointerEvent<HTMLDivElement>) => void;
}) {
  const latest = events.at(-1);
  const state = !active ? "idle" : events.length ? "active" : "waiting";
  return (
    <div
      className={`swarm-monitor swarm-monitor-${agentKey} swarm-monitor-${state}${dragging ? " swarm-monitor-dragging" : ""}`}
      style={{
        animationDelay: `${index * 90}ms`,
        left: `${position.x}px`,
        top: `${position.y}px`,
        zIndex: dragging ? 30 : 5 + index,
      }}
    >
      <div className="swarm-monitor-titlebar" onPointerDown={(e) => onDragStart(agentKey, e)}>
        <span className="swarm-monitor-icon">{icon}</span>
        <span>{title}</span>
        <span className="swarm-monitor-led">{state.toUpperCase()}</span>
      </div>
      <div className="swarm-monitor-screen">
        <div className="swarm-scanline" aria-hidden />
        {latest ? (
          <>
            <p className="swarm-monitor-line swarm-monitor-hot">C:\PROMETHEUS\{title}&gt; tail -f agent.log</p>
            {events.slice(-8).map((event, i) => (
              <p key={`${event.id}-${i}`} className={event.event_type === "error" ? "swarm-monitor-error" : "swarm-monitor-line"}>
                <span>{new Date(event.timestamp).toLocaleTimeString()}</span> {eventPreview(event)}
              </p>
            ))}
          </>
        ) : (
          <>
            <p className="swarm-monitor-line">C:\PROMETHEUS\{title}&gt; boot</p>
            <p className="swarm-monitor-line">{boot}</p>
            <p className="swarm-monitor-line">{active ? "waiting for blackboard signal..." : "insert target and press LAUNCH"}</p>
          </>
        )}
      </div>
    </div>
  );
}
