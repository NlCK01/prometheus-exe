/** Pixel-style shell icons inspired by Windows 95/98 system artwork. */

import type { ReactNode } from "react";

type IconProps = { className?: string };
type IcoProps = IconProps & { src: string; size?: number };

function IconShell({ className = "", children }: IconProps & { children: ReactNode }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 18 18" aria-hidden shapeRendering="crispEdges">
      {children}
    </svg>
  );
}

function IcoIcon({ className = "", src, size = 18 }: IcoProps) {
  return (
    <img
      className={className}
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
    />
  );
}

export function Win98LogoIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_windows_slanted.ico" size={16} />;
}

export function ConsolePromptIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_console_prompt.ico" />;
}

export function Win98ComputerIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_computer_win.ico" />;
}

export function Win98ProgramGroupIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_directory_program_group_cool.ico" />;
}

export function Win98SearchFileIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_search_file_2_cool.ico" />;
}

export function Win98GlobeMapIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_globe_map.ico" />;
}

export function Win98HelpBookIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_help_book_big.ico" />;
}

export function Win98MsInfoIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_msinfo32.ico" />;
}

export function Win98ControlPanelIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_directory_control_panel_cool.ico" />;
}

export function Win98WindowRedIcon({ className = "" }: IconProps) {
  return <IcoIcon className={className} src="/win95-icons/w98_window_red_hilights.ico" />;
}

export function Windows95GlobeIcon({ className = "" }: IconProps) {
  return (
    <svg className={className} width="32" height="32" viewBox="0 0 32 32" aria-hidden shapeRendering="crispEdges">
      <rect x="5" y="25" width="22" height="3" fill="#404040" />
      <rect x="8" y="22" width="16" height="4" fill="#c0c0c0" stroke="#000" />
      <rect x="11" y="19" width="10" height="4" fill="#808080" stroke="#000" />
      <rect x="9" y="27" width="14" height="2" fill="#808080" />
      <rect x="10" y="29" width="12" height="1" fill="#000" />

      <rect x="9" y="2" width="14" height="2" fill="#000" />
      <rect x="6" y="5" width="20" height="14" fill="#000" />
      <rect x="4" y="8" width="24" height="8" fill="#000" />
      <rect x="7" y="4" width="18" height="16" fill="#f8e844" />
      <rect x="5" y="8" width="22" height="8" fill="#f8e844" />

      <rect x="7" y="7" width="5" height="4" fill="#0040c0" />
      <rect x="13" y="5" width="4" height="15" fill="#0040c0" />
      <rect x="18" y="6" width="4" height="4" fill="#0040c0" />
      <rect x="20" y="11" width="5" height="5" fill="#0040c0" />
      <rect x="8" y="14" width="9" height="4" fill="#0040c0" />

      <rect x="10" y="4" width="3" height="16" fill="#00a8ff" />
      <rect x="18" y="5" width="2" height="14" fill="#00a8ff" />
      <rect x="5" y="11" width="22" height="2" fill="#00a8ff" />

      <rect x="6" y="13" width="21" height="2" fill="#00a000" />
      <rect x="9" y="16" width="7" height="2" fill="#00a000" />
      <rect x="19" y="8" width="5" height="2" fill="#00a000" />

      <rect x="8" y="5" width="4" height="2" fill="#ffffc0" />
      <rect x="23" y="10" width="2" height="2" fill="#ffffc0" />
      <rect x="6" y="17" width="3" height="1" fill="#806000" />
    </svg>
  );
}

export function DrWatsonIcon({ className = "" }: IconProps) {
  return <Windows95GlobeIcon className={className} />;
}

export function DashboardIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="2" y="5" width="13" height="9" fill="#c0c0c0" stroke="#000" />
      <rect x="3" y="6" width="11" height="6" fill="#000080" />
      <rect x="4" y="7" width="3" height="2" fill="#00ffff" />
      <rect x="8" y="7" width="5" height="1" fill="#ffff80" />
      <rect x="8" y="9" width="4" height="1" fill="#00ff00" />
      <rect x="7" y="14" width="4" height="2" fill="#808080" stroke="#000" />
      <rect x="5" y="16" width="8" height="1" fill="#404040" />
    </IconShell>
  );
}

export function ScanWizardIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="3" y="2" width="9" height="13" fill="#fff" stroke="#000" />
      <rect x="5" y="4" width="5" height="1" fill="#000080" />
      <rect x="5" y="6" width="6" height="1" fill="#808080" />
      <rect x="5" y="8" width="4" height="1" fill="#808080" />
      <circle cx="12" cy="12" r="3" fill="#b8d8ff" stroke="#000" />
      <rect x="14" y="14" width="4" height="2" fill="#804000" />
      <rect x="6" y="11" width="2" height="2" fill="#00a000" />
    </IconShell>
  );
}

export function CampaignsIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="2" y="4" width="10" height="7" fill="#c0c0c0" stroke="#000" />
      <rect x="3" y="5" width="8" height="4" fill="#000080" />
      <rect x="6" y="11" width="3" height="2" fill="#808080" />
      <rect x="4" y="13" width="7" height="1" fill="#404040" />
      <rect x="8" y="7" width="8" height="7" fill="#d8d8d8" stroke="#000" />
      <rect x="9" y="8" width="6" height="4" fill="#008080" />
      <rect x="11" y="14" width="3" height="2" fill="#808080" />
    </IconShell>
  );
}

export function FindingsIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <path fill="#ffff80" stroke="#000" d="M1 7h6l2 2h8v7H1z" />
      <path fill="#ffc000" d="M1 10h16v6H1z" />
      <rect x="6" y="2" width="8" height="11" fill="#fff" stroke="#000" />
      <rect x="8" y="4" width="4" height="1" fill="#000080" />
      <rect x="8" y="6" width="5" height="1" fill="#808080" />
      <rect x="8" y="8" width="3" height="1" fill="#800000" />
    </IconShell>
  );
}

export function GlobeIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <circle cx="9" cy="8" r="6" fill="#f8d84a" stroke="#000" />
      <path fill="#0040c0" d="M4 6h10v5H4z" />
      <path fill="#00a8ff" d="M6 3h4v11H6zM11 4h2v8h-2z" />
      <path fill="#00a000" d="M3 8h12v2H3zM8 2h2v12H8z" />
      <rect x="8" y="14" width="2" height="2" fill="#808080" stroke="#000" />
      <rect x="5" y="16" width="8" height="1" fill="#404040" />
    </IconShell>
  );
}

export function FireIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="8" y="1" width="2" height="2" fill="#ffff80" />
      <rect x="7" y="3" width="4" height="2" fill="#ff8000" />
      <rect x="10" y="4" width="2" height="3" fill="#c00000" />
      <rect x="5" y="5" width="3" height="4" fill="#ff4000" />
      <rect x="8" y="5" width="3" height="5" fill="#ffff00" />
      <rect x="11" y="7" width="3" height="4" fill="#ff8000" />
      <rect x="4" y="9" width="3" height="5" fill="#c00000" />
      <rect x="7" y="9" width="6" height="6" fill="#ff8000" />
      <rect x="9" y="10" width="3" height="4" fill="#ffff80" />
      <rect x="13" y="11" width="2" height="3" fill="#800000" />
      <rect x="5" y="14" width="9" height="2" fill="#404040" />
      <rect x="6" y="15" width="7" height="1" fill="#000" />
    </IconShell>
  );
}

export function Windows95FireIcon({ className = "" }: IconProps) {
  return (
    <svg className={className} width="32" height="32" viewBox="0 0 32 32" aria-hidden shapeRendering="crispEdges">
      <rect x="15" y="1" width="4" height="2" fill="#b00000" />
      <rect x="19" y="1" width="3" height="7" fill="#970000" />
      <rect x="13" y="3" width="3" height="2" fill="#9c0000" />
      <rect x="18" y="4" width="4" height="5" fill="#970000" />
      <rect x="13" y="7" width="3" height="6" fill="#9c0000" />
      <rect x="16" y="7" width="2" height="3" fill="#ff1010" />
      <rect x="18" y="9" width="2" height="2" fill="#ff1010" />
      <rect x="20" y="9" width="2" height="5" fill="#ad0000" />
      <rect x="23" y="7" width="2" height="3" fill="#a00000" />
      <rect x="25" y="9" width="2" height="6" fill="#9c0000" />
      <rect x="8" y="11" width="2" height="2" fill="#a00000" />
      <rect x="10" y="13" width="3" height="2" fill="#9c0000" />
      <rect x="8" y="15" width="2" height="5" fill="#970000" />
      <rect x="6" y="20" width="2" height="7" fill="#970000" />
      <rect x="8" y="20" width="2" height="7" fill="#ff2a00" />
      <rect x="10" y="15" width="5" height="4" fill="#ff1010" />
      <rect x="10" y="19" width="3" height="4" fill="#ff1010" />
      <rect x="13" y="13" width="3" height="6" fill="#ff1010" />
      <rect x="13" y="19" width="3" height="7" fill="#ffb000" />
      <rect x="15" y="10" width="4" height="7" fill="#ffb000" />
      <rect x="16" y="17" width="3" height="8" fill="#ffb000" />
      <rect x="19" y="11" width="2" height="5" fill="#ff1010" />
      <rect x="21" y="15" width="4" height="3" fill="#ff1010" />
      <rect x="21" y="18" width="2" height="7" fill="#ffb000" />
      <rect x="23" y="18" width="4" height="7" fill="#ff1010" />
      <rect x="27" y="17" width="2" height="8" fill="#970000" />
      <rect x="25" y="25" width="2" height="3" fill="#970000" />
      <rect x="22" y="25" width="3" height="3" fill="#ff1010" />
      <rect x="19" y="25" width="3" height="3" fill="#ffb000" />
      <rect x="13" y="26" width="6" height="2" fill="#ffff00" />
      <rect x="10" y="25" width="3" height="3" fill="#ff1010" />
      <rect x="8" y="27" width="2" height="2" fill="#9c0000" />
      <rect x="13" y="23" width="3" height="3" fill="#ffff00" />
      <rect x="16" y="21" width="2" height="5" fill="#fff" />
      <rect x="18" y="19" width="2" height="7" fill="#ffff00" />
      <rect x="20" y="21" width="2" height="5" fill="#ffff00" />
      <rect x="17" y="23" width="3" height="3" fill="#fff" />
      <rect x="20" y="25" width="1" height="1" fill="#fff" />
      <rect x="10" y="17" width="2" height="2" fill="#ffb000" />
      <rect x="23" y="13" width="2" height="1" fill="#ffd000" />
      <rect x="25" y="21" width="2" height="1" fill="#ffd000" />
    </svg>
  );
}

export function PlaybookIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <path fill="#008060" stroke="#000" d="M3 2h11v14H6a3 3 0 0 1 0-14z" />
      <path fill="#00a080" d="M6 3h7v11H6z" />
      <rect x="7" y="5" width="4" height="1" fill="#fff" />
      <rect x="7" y="7" width="5" height="1" fill="#ffff80" />
      <path fill="#ffc000" stroke="#000" strokeWidth=".5" d="M6 2v14" />
    </IconShell>
  );
}

export function IntelligenceIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="4" y="4" width="10" height="10" fill="#804000" stroke="#000" />
      <rect x="6" y="6" width="6" height="6" fill="#c0ffc0" stroke="#004000" />
      <path stroke="#00a000" strokeWidth="1" d="M7 9h4M9 7v4" />
      <path stroke="#000" strokeWidth="1" d="M1 6h3M1 9h3M1 12h3M14 6h3M14 9h3M14 12h3M6 1v3M9 1v3M12 1v3M6 14v3M9 14v3M12 14v3" />
    </IconShell>
  );
}

export function SettingsIcon({ className = "" }: IconProps) {
  return (
    <IconShell className={className}>
      <rect x="2" y="3" width="14" height="12" fill="#c0c0c0" stroke="#000" />
      <rect x="3" y="4" width="12" height="2" fill="#000080" />
      <circle cx="7" cy="10" r="3" fill="#ffc000" stroke="#000" />
      <circle cx="7" cy="10" r="1" fill="#404040" />
      <path stroke="#000" strokeWidth="1" d="M7 6v2M7 12v2M3 10h2M9 10h2M5 8l1 1M9 12l1 1M5 12l1-1M9 8l1-1" />
      <rect x="12" y="8" width="2" height="5" fill="#808080" stroke="#000" />
    </IconShell>
  );
}

export function RetroFlagIcon({ className = "" }: IconProps) {
  return <DashboardIcon className={className} />;
}

export function FloppyIcon({ className = "" }: IconProps) {
  return <ScanWizardIcon className={className} />;
}

export function MonitorIcon({ className = "" }: IconProps) {
  return <CampaignsIcon className={className} />;
}

export function FolderIcon({ className = "" }: IconProps) {
  return <FindingsIcon className={className} />;
}

export function RadarIcon({ className = "" }: IconProps) {
  return <GlobeIcon className={className} />;
}

export function BookIcon({ className = "" }: IconProps) {
  return <PlaybookIcon className={className} />;
}

export function BrainChipIcon({ className = "" }: IconProps) {
  return <IntelligenceIcon className={className} />;
}

export function WrenchGearIcon({ className = "" }: IconProps) {
  return <SettingsIcon className={className} />;
}
