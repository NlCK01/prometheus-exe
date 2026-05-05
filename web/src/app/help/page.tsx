import Link from "next/link";

const contents = [
  "README",
  "Quick Start",
  "Menu Commands",
  "Agent Console",
  "Troubleshooting",
];

const commands = [
  ["File > Program Manager", "Return to the dashboard and scan summary."],
  ["Scan > New Scan Wizard", "Open SCANWIZ.TXT and launch a new API-backed campaign."],
  ["Scan > Campaign Monitor", "Review running and completed agent campaigns."],
  ["View > Findings", "Open Markdown reports in the Word 97-style viewer."],
  ["Help > Prometheus Help", "Open this local help repository page."],
];

export default function HelpPage() {
  return (
    <div className="help-page p-5">
      <div className="help-window win-window">
        <div className="win-window-inner">
          <div className="win-titlebar-active">
            <span className="win-title-lead flex items-center gap-2 truncate">
              <img
                src="/win95-icons/w98_help_book_big.ico"
                width="16"
                height="16"
                alt=""
                aria-hidden
                className="win-ico-title"
              />
              <span className="truncate text-[11px] font-bold">Prometheus Help - README.HLP</span>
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

          <div className="help-menu-strip win-toolbar text-[11px] font-mono">
            <Link href="/" className="win-menu-link">
              File
            </Link>
            <Link href="/scan" className="win-menu-link">
              Scan
            </Link>
            <Link href="/findings" className="win-menu-link">
              View
            </Link>
            <Link href="/help" className="win-menu-link">
              Help
            </Link>
          </div>

          <div className="help-toolbar">
            <Link href="/" className="win-btn no-underline text-black">
              Contents
            </Link>
            <Link href="/scan" className="win-btn no-underline text-black">
              New Scan
            </Link>
            <Link href="/findings" className="win-btn no-underline text-black">
              Reports
            </Link>
            <a
              href="https://github.com/NlCK01/prometheus-xp"
              className="win-btn no-underline text-black"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>

          <div className="help-layout">
            <aside className="help-contents win-sunken-in">
              <div className="help-tree-title">PROMETHEUS.HLP</div>
              {contents.map((item) => (
                <a key={item} href={`#${item.toLowerCase().replaceAll(" ", "-")}`} className="help-tree-item">
                  <span className="help-tree-glyph">?</span>
                  <span>{item}</span>
                </a>
              ))}
            </aside>

            <article className="help-readme win-sunken-in">
              <section id="readme" className="help-section">
                <div className="help-repo-header">
                  <img
                    src="/win95-icons/w98_directory_program_group_cool.ico"
                    width="32"
                    height="32"
                    alt=""
                    aria-hidden
                  />
                  <div>
                    <h1>Prometheus</h1>
                    <p>Local repository help for the retro AI swarm shell.</p>
                  </div>
                </div>

                <div className="help-command-line">C:\PROMETHEUS&gt; type README.HLP</div>
                <p>
                  Prometheus XP is an offensive AI swarm system for security testing. It uses autonomous agents, LLMs,
                  and a unified memory layer to probe targets, plan attack paths, execute attack paths, and surface
                  follow-up decisions over time.
                </p>
              </section>

              <section id="quick-start" className="help-section">
                <h2>Quick Start</h2>
                <ol>
                  <li>
                    Open <Link href="/scan">New Scan</Link>.
                  </li>
                  <li>Enter an authorized target and scope notes.</li>
                  <li>Press OK to start the API-backed campaign.</li>
                  <li>
                    Watch agent prompts in the live console, then review <Link href="/findings">Findings</Link>.
                  </li>
                </ol>
              </section>

              <section id="menu-commands" className="help-section">
                <h2>Menu Commands</h2>
                <div className="help-command-grid">
                  {commands.map(([name, description]) => (
                    <div key={name} className="help-command-row">
                      <strong>{name}</strong>
                      <span>{description}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section id="agent-console" className="help-section">
                <h2>Agent Console</h2>
                <p>
                  The live scan view shows each agent phase, including planner, recon, classifier, executor, and report
                  activity. The chat pane records prompts and responses sent to the LLM provider so you can audit the
                  swarm’s decisions.
                </p>
              </section>

              <section id="troubleshooting" className="help-section">
                <h2>Troubleshooting</h2>
                <ul>
                  <li>API status should show carrier detected on COM8081.</li>
                  <li>If scans do not start, confirm the backend is running on the API URL in the status panel.</li>
                  <li>If icons look stale, hard refresh the browser tab after Next rebuilds.</li>
                </ul>
              </section>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}
