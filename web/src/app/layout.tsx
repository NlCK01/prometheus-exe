import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactElement } from "react";
import "./globals.css";
import { ApiStatus } from "@/components/ApiStatus";
import { LiveClock } from "@/components/LiveClock";
import { ShellMenuBar } from "@/components/ShellMenuBar";
import { getPublicApiUrlForDisplay } from "@/lib/api-base";
import {
  ConsolePromptIcon,
  Win98ComputerIcon,
  Win98ControlPanelIcon,
  Win98GlobeMapIcon,
  Win98HelpBookIcon,
  Win98LogoIcon,
  Win98MsInfoIcon,
  Win98ProgramGroupIcon,
  Win98SearchFileIcon,
  Win98WindowRedIcon,
} from "@/components/Win95Icons";

export const metadata: Metadata = {
  title: "Prometheus — AI Penetration Testing (Retro Shell)",
  description: "Autonomous AI-powered penetration testing — Windows 95 inspired dashboard.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const forwardedProto = h.get("x-forwarded-proto");
  const publicApiUrl = getPublicApiUrlForDisplay(host, forwardedProto);

  return (
    <html lang="en">
      <body className="win-desktop font-sans text-base text-black min-h-screen">
        <div className="app-shell">
          <aside className="win-window win-sidebar-shell">
            <div className="win-window-inner win-col-stretch flex flex-col">
              <div className="win-titlebar-active">
                <span className="win-title-lead truncate text-[11px] flex items-center gap-1">
                  <Win98LogoIcon className="win-ico-title flex-shrink-0" />
                  <span className="truncate">Prometheus — Control Panel</span>
                </span>
                <div className="win-titlebar-buttons" aria-hidden>
                  <button type="button" className="win-title-btn" aria-label="Minimize" tabIndex={-1}>
                    _
                  </button>
                  <button type="button" className="win-title-btn" aria-label="Maximize" tabIndex={-1}>
                    □
                  </button>
                  <button type="button" className="win-title-btn" aria-label="Close" tabIndex={-1}>
                    ×
                  </button>
                </div>
              </div>
              <div className="win-body win-body-stack flex flex-col gap-3">
                <div className="win-sunken-in win-brand-strip p-2">
                  <div className="win-raised-out win-icon-well p-[2px]">
                    <div className="win-icon-stack-inner win-sunken-in win-brand-fire-only">
                      <img
                        src="/win95-icons/w98_msagent.ico"
                        width="52"
                        height="52"
                        alt=""
                        aria-hidden
                        className="brand-prometheus-fire-icon"
                        draggable={false}
                      />
                    </div>
                  </div>
                  <div className="win-text-clip">
                    <div className="font-bold shell-accent leading-none">PROMETHEUS.EXE</div>
                    <p className="shell-muted-small mt-1 leading-snug font-mono">
                      Offensive cyber swarm for targets
                      <br />
                      Agents probe, plan, exploit, report
                      <br />
                      <span className="shell-block uppercase tracking-wider font-bold mt-1 text-[9px]">
                        For authorized tests only.
                      </span>
                    </p>
                  </div>
                </div>

                <div className="shell-caption-slot">
                  <span className="win-group-caption">Places — My Computer</span>
                  <nav className="win-group-box win-nav-stack">
                    <NavItem href="/" icon={<Win98ComputerIcon />} label="Dashboard" />
                    <NavItem href="/scan" icon={<Win98WindowRedIcon />} label="New Scan" />
                    <NavItem href="/swarm" icon={<ConsolePromptIcon />} label="Swarm" />
                    <NavItem href="/campaigns" icon={<Win98ProgramGroupIcon />} label="Campaigns" />
                    <NavItem href="/findings" icon={<Win98SearchFileIcon />} label="Findings" />
                    <NavItem href="/asm" icon={<Win98GlobeMapIcon />} label="ASM" />
                    <NavItem href="/playbooks" icon={<Win98HelpBookIcon />} label="Playbooks" />
                    <NavItem href="/intelligence" icon={<Win98MsInfoIcon />} label="Intelligence" />
                    <NavItem href="/settings" icon={<Win98ControlPanelIcon />} label="Settings" />
                  </nav>
                </div>

                <div className="shell-mt-auto">
                  <Link href="/help" className="clippy-help-link" prefetch>
                    <img
                      src="/win95-icons/clippy.png"
                      width="64"
                      height="82"
                      alt=""
                      aria-hidden
                      className="clippy-help-icon"
                      draggable={false}
                    />
                    <span className="clippy-help-bubble">Do you need help?</span>
                  </Link>

                  <div className="api-status-shell">
                    <div className="shell-upper-micro">API Link Status</div>
                    <ApiStatus />
                    <div className="api-endpoint-box">
                      <span className="shell-block">WWW: localhost:3001</span>
                      <span className="shell-block mt-1">
                        ODBC:// <code>{publicApiUrl}</code>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>

          <main className="win-window win-main-shell">
            <div className="win-window-inner win-col-stretch flex flex-col">
              <div className="win-titlebar-active">
                <span className="win-title-lead flex items-center gap-2 truncate">
                  <span className="text-[13px]" aria-hidden>
                    ⚙
                  </span>
                  <span className="truncate text-[11px] font-bold uppercase tracking-[0.04em]">
                    Prometheus Dashboard — PEN-SETUP.BAT Launcher
                  </span>
                </span>
                <div className="win-titlebar-buttons" aria-hidden>
                  <button type="button" className="win-title-btn" aria-label="Minimize" tabIndex={-1}>
                    _
                  </button>
                  <button type="button" className="win-title-btn" aria-label="Maximize" tabIndex={-1}>
                    □
                  </button>
                  <button type="button" className="win-title-btn" aria-label="Close" tabIndex={-1}>
                    ×
                  </button>
                </div>
              </div>

              <ShellMenuBar />

              <div className="win-main-scroll bg-surface flex-1">{children}</div>

              <div className="win-status-bar win-status-footer border-t-[2px] border-white shadow-inner shrink-0">
                <span className="win-status-footer-left truncate">
                  <span className="win-sunken-in px-3 py-[1px] min-w-[140px] text-[11px] font-mono truncate">
                    Ready - Do not unplug your Pentium
                  </span>
                  <span className="text-[11px] text-gray-700 hidden lg:inline truncate">
                    C:\PROMETHEUS\WEBUI&gt;_active
                  </span>
                </span>
                <span className="win-sunken-in px-2 py-[1px] text-[11px] font-mono whitespace-nowrap">
                  <LiveClock />
                </span>
              </div>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}

function NavItem({ href, icon, label }: { href: string; icon: ReactElement; label: string }) {
  return (
    <Link href={href} className="win-nav-item" prefetch>
      <span className="opacity-95 shrink-0 w-[14px]" aria-hidden>
        {icon}
      </span>
      <span>{label}</span>
    </Link>
  );
}
