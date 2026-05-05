"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CampaignLivePageClient } from "@/components/campaign/CampaignLivePageClient";
import { api } from "@/lib/api";

/** Accept bare hostnames or full URLs — tools expect a host, not a path. */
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

export function ScanPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(() => searchParams.get("campaign"));

  const syncFromUrl = useCallback(() => {
    const id = searchParams.get("campaign");
    setActiveCampaignId(id && id.length > 0 ? id : null);
  }, [searchParams]);

  useEffect(() => {
    syncFromUrl();
  }, [syncFromUrl]);

  const demoTarget = process.env.NEXT_PUBLIC_DEMO_TARGET ?? "";
  const [target, setTarget] = useState(demoTarget);
  const [scope, setScope] = useState(demoTarget);
  const [objective, setObjective] = useState("find all vulnerabilities");
  const [dryRun, setDryRun] = useState(true);
  const [exploitViaShell, setExploitViaShell] = useState(true);
  const [scopeResolvedIPs, setScopeResolvedIPs] = useState(true);
  const [enforceExploitScope, setEnforceExploitScope] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const norm = normalizeHostInput(target);
    if (!norm) {
      setErr("Enter a target hostname (e.g. example.com).");
      return;
    }
    const scopes = scope
      .split(",")
      .map((s) => normalizeHostInput(s.trim()))
      .filter(Boolean);
    const scopeFinal = scopes.length ? scopes : [norm];

    setBusy(true);
    try {
      const created = await api.campaigns.create({
        target: norm,
        scope: scopeFinal,
        objective,
        mode: "manual",
        dry_run: dryRun,
        run_swarm: false,
        exploit_via_shell: exploitViaShell,
        scope_include_resolved_ips: scopeResolvedIPs,
        enforce_exploit_command_scope: enforceExploitScope,
      });
      const id = created.id;
      if (!id) {
        setErr("API did not return a campaign id. Is `./bin/prometheus serve` running?");
        return;
      }
      await api.campaigns.start(id);
      setActiveCampaignId(id);
      router.replace(`/scan?campaign=${encodeURIComponent(id)}`);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scan-workbench-shell">
      <div className="scan-workbench-grid">
        <section className="scan-column-form min-w-0">
          <div className="win-window scan-wizard-window">
            <div className="win-window-inner win-col-stretch">
              <div className="win-titlebar-active">
                <span className="win-title-lead truncate text-[11px] font-bold">SCANWIZ.TXT</span>
                <div className="win-titlebar-buttons" aria-hidden>
                  <button type="button" className="win-title-btn" tabIndex={-1}>_</button>
                  <button type="button" className="win-title-btn" tabIndex={-1}>□</button>
                  <button type="button" className="win-title-btn" tabIndex={-1}>×</button>
                </div>
              </div>
              <form onSubmit={submit} className="win-body scan-wizard-body">
                <Link href="/" className="scan-back-link">
                  {"\u00ab "} Back to PROGRAM.MGR
                </Link>
                <h2 className="scan-heading">New Scan</h2>
                <p className="scan-rem-box">
                  <span className="font-bold">REM</span> Requires <code>prometheus serve</code> on TCP 8081. Live feed
                  renders in the right-hand MDI child with LLM prompt/response logging.
                </p>

                <div className="scan-settings-box">
                  <label>Target host</label>
                  <input
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="example.com"
                    required
                    className="scan-input"
                    suppressHydrationWarning
                  />

                  <label>Scope</label>
                  <input
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                    placeholder="defaults to target if empty"
                    className="scan-input"
                    suppressHydrationWarning
                  />

                  <label>Objective string</label>
                  <textarea
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    className="scan-input scan-textarea"
                  />

                  <label className="scan-checkbox-row">
                    <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
                    <span className="scan-option-copy">
                      <strong>Dry run</strong>
                      <small>Run safe validation and reporting paths without executing destructive exploit actions.</small>
                    </span>
                  </label>
                  <label className="scan-checkbox-row">
                    <input
                      type="checkbox"
                      checked={exploitViaShell}
                      onChange={(e) => setExploitViaShell(e.target.checked)}
                    />
                    <span className="scan-option-copy">
                      <strong>Exploit via shell</strong>
                      <small>Allow the executor to build shell-ready commands when the campaign policy permits it.</small>
                    </span>
                  </label>
                  <label className="scan-checkbox-row">
                    <input type="checkbox" checked={scopeResolvedIPs} onChange={(e) => setScopeResolvedIPs(e.target.checked)} />
                    <span className="scan-option-copy">
                      <strong>Append resolved A/AAAA to scope</strong>
                      <small>Include DNS-resolved addresses so recon and validation stay attached to the target.</small>
                    </span>
                  </label>
                  <label className="scan-checkbox-row">
                    <input
                      type="checkbox"
                      checked={enforceExploitScope}
                      onChange={(e) => setEnforceExploitScope(e.target.checked)}
                    />
                    <span className="scan-option-copy">
                      <strong>Enforce exploit scope</strong>
                      <small>Block executor commands that point outside the approved host and resolved IP list.</small>
                    </span>
                  </label>
                </div>

                {err && <div className="scan-error-box">{err}</div>}

                <div className="scan-button-row">
                  <button type="submit" disabled={busy} className="win-btn font-bold uppercase">
                    {busy ? "Starting..." : "Create & Start"}
                  </button>
                  <button
                    type="button"
                    className="win-btn font-bold"
                    onClick={() => {
                      setTarget("");
                      setScope("");
                      setObjective("find all vulnerabilities");
                      setErr("");
                    }}
                  >
                    Reset
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        <aside className="scan-column-live min-w-0 min-h-0 flex flex-col">
          <div className="win-window flex flex-col flex-1 min-h-0 scan-live-window">
            <div className="win-window-inner win-col-stretch flex flex-col flex-1 min-h-0">
              <div className="win-titlebar-active shrink-0">
                <span className="win-title-lead truncate text-[11px] flex items-center gap-1">
                  <span className="font-bold uppercase tracking-wide">LIVEVIEW.EXE</span>
                  <span className="text-[10px] font-mono text-gray-200 truncate">
                    {activeCampaignId
                      ? `Session ${activeCampaignId.length >= 8 ? activeCampaignId.slice(0, 8) : activeCampaignId}...`
                      : "No active session"}
                  </span>
                </span>
                <div className="win-titlebar-buttons" aria-hidden>
                  <button type="button" className="win-title-btn" tabIndex={-1}>
                    _
                  </button>
                  <button type="button" className="win-title-btn" tabIndex={-1}>
                    □
                  </button>
                  <button type="button" className="win-title-btn" tabIndex={-1}>
                    ×
                  </button>
                </div>
              </div>
              <div className="win-body flex-1 min-h-0 overflow-hidden p-0 flex flex-col bg-surface">
                {activeCampaignId ? (
                  <CampaignLivePageClient key={activeCampaignId} campaignId={activeCampaignId} />
                ) : (
                  <ScanLivePlaceholder />
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ScanLivePlaceholder() {
  return (
    <div className="scan-live-placeholder flex flex-col flex-1 min-h-[280px] p-4 font-mono text-[11px] text-gray-800">
      <p className="font-bold text-accent uppercase mb-2">AWAITING LAUNCH.COM</p>
      <p className="leading-relaxed mb-3">
        Start a campaign from the form on the left. Telemetry, LLM prompt dumps, tool I/O, and findings stream here in
        real time — same engine as the old /campaigns/[id] route, now co-located so the browser loads one client graph.
      </p>
      <div className="win-sunken-in flex-1 min-h-[120px] p-3 bg-white text-gray-600 terminal-text scan-placeholder-crt">
        <span className="pf-failsafe-blink">C:\PROMETHEUS&gt;</span> _<span className="scan-caret-blink">█</span>
      </div>
    </div>
  );
}
