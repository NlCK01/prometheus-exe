"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const menus = [
  {
    label: "File",
    items: [
      { label: "Program Manager", href: "/" },
      { label: "Open Findings", href: "/findings" },
      { label: "Control Panel", href: "/settings" },
    ],
  },
  {
    label: "Scan",
    items: [
      { label: "New Scan Wizard", href: "/scan" },
      { label: "Multi-Agent Swarm", href: "/swarm" },
      { label: "Campaign Monitor", href: "/campaigns" },
      { label: "Attack Surface Map", href: "/asm" },
    ],
  },
  {
    label: "View",
    items: [
      { label: "Dashboard", href: "/" },
      { label: "Playbooks", href: "/playbooks" },
      { label: "Intelligence", href: "/intelligence" },
    ],
  },
  {
    label: "Help",
    items: [
      { label: "Prometheus Help", href: "/help" },
      { label: "README", href: "/help#readme" },
      { label: "Troubleshooting", href: "/help#troubleshooting" },
    ],
  },
];

export function ShellMenuBar() {
  const pathname = usePathname();

  return (
    <div className="win-toolbar win-menu-bar px-2 py-[2px] border-b border-gray-900/30 text-[11px] font-mono shrink-0">
      {menus.map((menu) => (
        <details key={menu.label} className="win-menu">
          <summary className="win-menu-summary">{menu.label}</summary>
          <div className="win-menu-dropdown">
            {menu.items.map((item) => (
              <Link
                key={item.href + item.label}
                href={item.href}
                className={`win-menu-item ${pathname === item.href ? "win-menu-item-active" : ""}`}
              >
                <span className="win-menu-check">{pathname === item.href ? "✓" : ""}</span>
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
