"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Campaign } from "@/lib/api";

interface Stats {
  campaigns: number;
  active_campaigns: number;
  total_findings: number;
  by_severity?: {
    critical?: number;
    high?: number;
    medium?: number;
    low?: number;
    info?: number;
  };
  by_agent?: Record<string, number>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats>({
    campaigns: 0,
    active_campaigns: 0,
    total_findings: 0,
  });
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);

  useEffect(() => {
    const refresh = () => {
      api
        .stats()
        .then((s) => setStats(s as unknown as Stats))
        .catch(() => {});
      api
        .campaigns.list()
        .then((r) => setCampaigns(r.data || []))
        .catch(() => {});
    };
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="dashboard-page p-5 space-y-5">
      {/* Header */}
      <div className="relative pt-8">
        <span className="win-group-caption">Main — Welcome wizard</span>
        <div className="win-group-box flex flex-wrap items-center justify-between gap-4 flex-1 min-w-[min(100%,240px)]">
          <div>
            <h2 className="text-2xl font-bold text-accent uppercase tracking-[0.02em]">Dashboard</h2>
            <p className="text-gray-600 text-sm mt-1 font-mono">
              PROMPT&gt; swarm overview.exe /verbose /realtime:true
            </p>
          </div>
          <Link href="/scan" className="win-btn font-bold whitespace-nowrap no-underline text-black">
            New Scan ▸
          </Link>
        </div>
        </div>

      {/* KPI */}
      <div className="dashboard-color-grid grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <KPICard title="TOTAL_CAMPAIGNS" value={String(stats.campaigns)} />
        <KPICard title="ACTIVE_SCANS.BAT" value={String(stats.active_campaigns)} active={stats.active_campaigns > 0} />
        <KPICard title="FINDINGS.SYS" value={String(stats.total_findings)} />
        <KPICard title="AGENTS.NODE" value="5" subtitle="orchestrator + 4 drv" />
      </div>

      {/* Campaign table */}
      <div className="relative pt-7">
        <span className="win-group-caption">Campaigns.ini</span>
        <div className="win-group-box p-4">
          {campaigns.length === 0 ? (
            <div className="text-center py-10 win-sunken-in font-mono text-gray-800 text-sm">
              <p className="font-bold text-accent text-base">(0) records found in database</p>
              <p className="mt-3 max-w-xl mx-auto text-gray-700 leading-relaxed">
                CLI <code className="bg-white px-1 border border-black">prometheus scan</code> writes reports to{" "}
                <code className="bg-white px-1 border border-black">.\reports\</code> — not listed here. Start{" "}
                <code className="bg-white px-1 border border-black">prometheus serve</code> then use{" "}
                <Link href="/scan" className="text-accent font-bold underline">
                  New Scan
                </Link>{" "}
                to register campaigns on port 8081.
              </p>
            </div>
          ) : (
            <div className="win-sunken-in overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-surface border-b-2 border-black text-left uppercase text-[10px] tracking-wider text-gray-700">
                    <th className="py-2 px-2 border-r border-black/20">Target</th>
                    <th className="py-2 px-2 border-r border-black/20">Status</th>
                    <th className="py-2 px-2 border-r border-black/20">Objective</th>
                    <th className="py-2 px-2 border-r border-black/20">Findings</th>
                    <th className="py-2 px-2">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-gray-700/20 hover:bg-[#dcdcdc] cursor-pointer transition-none"
                      onClick={() => router.push(`/scan?campaign=${encodeURIComponent(c.id)}`)}
                    >
                      <td className="py-2 px-2 font-bold">{c.target}</td>
                      <td className="py-2 px-2">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-2 px-2 text-gray-700 max-w-[200px] truncate">{c.objective}</td>
                      <td className="py-2 px-2 font-mono">{(c as { findings?: number }).findings || 0}</td>
                      <td className="py-2 px-2 font-mono text-gray-700">{new Date(c.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="relative pt-7">
          <span className="win-group-caption">Severity.donut.sys</span>
          <div className="win-group-box p-4">
            <SeverityChart bySeverity={stats.by_severity} />
          </div>
        </div>

        <div className="relative pt-7">
          <span className="win-group-caption">DRVSWARM.COM</span>
          <div className="win-group-box p-4 space-y-2">
            <AgentRow name="Orchestrator" role="Plans & coordinates" status="ready" />
            <AgentRow name="Recon Agent" role="subfinder, httpx, nuclei …" status="ready" />
            <AgentRow name="Classifier" role="CVE / CVSS / FP filter" status="ready" />
            <AgentRow name="Exploit Agent" role="Chains & payloads" status="ready" />
            <AgentRow name="Report Agent" role="PDF, HTML, Markdown" status="ready" />
          </div>
        </div>
      </div>

      {/* Quick */}
      <div className="relative pt-8">
        <span className="win-group-caption">Shortcut.lnk</span>
        <div className="grid sm:grid-cols-3 gap-3">
          <QuickAction href="/scan" title="Scan a target" description="Launch via API swarm" glyph="►" />
          <QuickAction href="/playbooks" title="RUN_PLAYBOOK.VBS" description="CLI playbooks" glyph="¤" />
          <QuickAction
            href="https://github.com/NlCK01/prometheus-xp/blob/main/README.md"
            title="README.HLP"
            description="DOS-style parameter reference"
            glyph="?"
            external
          />
        </div>
      </div>
    </div>
  );
}

function KPICard({
  title,
  value,
  subtitle,
  trend,
  active,
}: {
  title: string;
  value: string;
  subtitle?: string;
  trend?: string;
  active?: boolean;
}) {
  return (
    <div className="win-outset-ring win-sunken-in p-4 bg-[#d4d4d4] shadow-[inset_2px_2px_8px_rgba(0,0,0,0.15)] border-2 border-transparent">
      <p className="text-[10px] text-accent font-bold uppercase tracking-widest border-b border-dotted border-black/30 pb-1">
        {title}
      </p>
      <div className="flex items-center gap-2 mt-3">
        <p className="text-3xl font-mono font-bold leading-none">{value}</p>
        {trend && <span className="text-xs text-[#008000] font-mono">{trend}</span>}
        {active && (
          <span className="w-3 h-3 border-2 border-black bg-lime shadow-inner animate-pulse" title="Blinking CRT LED" />
        )}
      </div>
      {subtitle && <p className="text-[10px] text-gray-700 mt-2 font-mono leading-tight">{subtitle}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    planned: "badge-info",
    initializing: "bg-[#cce5ff] text-black border border-black px-2 py-[1px] font-bold",
    recon: "badge-low",
    classifying: "badge-medium",
    planning: "badge-high",
    executing: "bg-orange-400 text-black border border-black px-2 py-[1px] font-bold",
    reporting: "bg-indigo-200 text-black border border-black px-2 py-[1px] font-bold",
    complete: "badge-low font-bold uppercase",
    failed: "badge-critical uppercase",
    aborted: "badge-critical uppercase",
  };

  const cls = styles[status] || styles.planned;
  return <span className={`text-[10px] font-mono ${cls}`}>{status}</span>;
}

function SeverityChart({
  bySeverity,
}: {
  bySeverity?: {
    critical?: number;
    high?: number;
    medium?: number;
    low?: number;
    info?: number;
  };
}) {
  const b = bySeverity ?? {};
  const data = [
    { name: "Critical", value: b.critical ?? 0, color: "#800000" },
    { name: "High", value: b.high ?? 0, color: "#ff6347" },
    { name: "Medium", value: b.medium ?? 0, color: "#ffd800" },
    { name: "Low", value: b.low ?? 0, color: "#00a000" },
    { name: "Info", value: b.info ?? 0, color: "#808080" },
  ];

  const total = data.reduce((acc, d) => acc + d.value, 0);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative w-32 h-32 win-sunken-in flex items-center justify-center">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r="40" fill="none" stroke="#c0c0c0" strokeWidth="10" />
          {total === 0 && (
            <circle cx="50" cy="50" r="40" fill="none" stroke="#404040" strokeWidth="10" strokeDasharray="251.2" />
          )}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-2xl font-mono font-bold">{total}</span>
        </div>
      </div>
      <div className="space-y-1 font-mono text-sm">
        {data.map((d) => (
          <div key={d.name} className="flex items-center gap-2">
            <div className="w-3 h-3 border border-black" style={{ backgroundColor: d.color }} />
            <span className="text-gray-800">{d.name}</span>
            <span className="font-bold ml-auto">{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AgentRow({ name, role, status }: { name: string; role: string; status: string }) {
  return (
    <div className="flex items-center gap-3 py-2 px-2 win-sunken-in border border-black/10">
      <span
        className={`w-3 h-3 border border-black flex-shrink-0 ${
          status === "active" ? "bg-lime animate-pulse" : "bg-gray-500"
        }`}
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold">{name}</p>
        <p className="text-[10px] text-gray-700 truncate font-mono">{role}</p>
      </div>
      <span className="text-[10px] font-mono uppercase text-accent font-bold">{status}</span>
    </div>
  );
}

function QuickAction({
  title,
  description,
  glyph,
  href,
  external,
}: {
  title: string;
  description: string;
  glyph: string;
  href?: string;
  external?: boolean;
}) {
  const inner = (
    <div className="flex items-center gap-3">
      <span className="w-10 h-10 win-raised-out flex items-center justify-center text-lg font-mono font-bold text-accent border border-black/20">
        {glyph}
      </span>
      <div>
        <p className="text-sm font-bold">{title}</p>
        <p className="text-[10px] text-gray-700 font-mono leading-tight">{description}</p>
      </div>
    </div>
  );

  const className =
    "block win-outset-ring win-sunken-in p-4 bg-[#e2e2e2] hover:bg-[#ececec] active:brightness-95 border-2 border-transparent no-underline text-inherit cursor-pointer";

  if (href) {
    if (external) {
      return (
        <a href={href} target="_blank" rel="noreferrer" className={className}>
          {inner}
        </a>
      );
    }
    return (
      <Link href={href} className={className}>
        {inner}
      </Link>
    );
  }

  return <div className={className}>{inner}</div>;
}
