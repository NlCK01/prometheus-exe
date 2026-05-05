"use client";

import Link from "next/link";
import type React from "react";
import { useEffect, useState } from "react";
import { api, type Campaign, type Finding } from "@/lib/api";

type LocalReport = {
  filename: string;
  markdown: string;
  updated: number;
};

type FindingRow = Finding & { campaign_target: string; campaign_id: string };
type CardFact = { label: string; value: string };

export default function FindingsPage() {
  const [reports, setReports] = useState<LocalReport[]>([]);
  const [rows, setRows] = useState<FindingRow[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setErr("");
      setLoading(true);
      try {
        const [repRes, campRes] = await Promise.all([
          fetch("/api/reports").then((r) => r.json() as Promise<{ data: LocalReport[] }>),
          api.campaigns.list().catch(() => ({ data: [] as Campaign[] })),
        ]);
        if (cancelled) return;
        setReports(Array.isArray(repRes.data) ? repRes.data : []);

        const campaigns = campRes.data || [];
        const batches = await Promise.all(
          campaigns.map(async (c) => {
            try {
              const { data } = await api.findings.list(c.id);
              return (data || []).map((f) => ({
                ...f,
                campaign_target: c.target,
                campaign_id: c.id,
              }));
            } catch {
              return [];
            }
          }),
        );
        if (cancelled) return;
        const nextRows = batches.flat();
        setRows(nextRows);
        setSelectedKey((current) => current || (repRes.data?.[0]?.filename ? `report:${repRes.data[0].filename}` : nextRows[0] ? `finding:${nextRows[0].campaign_id}:${nextRows[0].id}` : ""));
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedReport = selectedKey.startsWith("report:")
    ? reports.find((r) => `report:${r.filename}` === selectedKey)
    : null;
  const selectedFinding = selectedKey.startsWith("finding:")
    ? rows.find((r) => `finding:${r.campaign_id}:${r.id}` === selectedKey)
    : null;

  return (
    <div className="findings-word-root p-4 md:p-6">
      <Link href="/" className="text-sm text-accent hover:underline mb-4 inline-block font-mono font-bold">
        {"\u00ab "} PROGRAM.MGR
      </Link>

      {loading && (
        <p className="font-mono text-[11px] text-gray-700 word-loading-strip">Opening MY DOCUMENTS...</p>
      )}
      {err && (
        <div className="win-sunken-in p-3 mb-4 text-[#800000] font-mono text-xs font-bold border-2 border-[#800000] max-w-2xl">
          {err}
        </div>
      )}

      <div className="findings-doc-browser">
        <section className="findings-doc-overview win-window">
          <div className="word-titlebar">
            <span className="word-titlebar-icon" aria-hidden />
            <span className="word-titlebar-text truncate">My Reports - Document Overview</span>
            <div className="word-titlebar-buttons" aria-hidden>
              <span className="word-title-btn">_</span>
              <span className="word-title-btn">□</span>
              <span className="word-title-btn">×</span>
            </div>
          </div>
          <div className="findings-overview-toolbar">
            <span>{reports.length} local papers</span>
            <span>{rows.length} live memos</span>
          </div>
          <div className="findings-card-grid">
            {reports.map((r) => (
              <ReportCard
                key={r.filename}
                title={humanTitle(r.filename)}
                subtitle={formatUpdated(r.updated)}
                facts={reportFacts(r.markdown)}
                active={selectedKey === `report:${r.filename}`}
                onClick={() => setSelectedKey(`report:${r.filename}`)}
              />
            ))}
            {rows.map((f) => (
              <ReportCard
                key={`${f.campaign_id}-${f.id}`}
                title={f.title || "Untitled finding"}
                subtitle={`${f.campaign_target} · ${String(f.severity || "n/a").toUpperCase()} · CVSS ${f.cvss_score ?? 0}`}
                facts={findingFacts(f)}
                active={selectedKey === `finding:${f.campaign_id}:${f.id}`}
                onClick={() => setSelectedKey(`finding:${f.campaign_id}:${f.id}`)}
                live
              />
            ))}
          </div>
        </section>

        <section className="findings-doc-detail">
          {selectedReport ? (
            <WordReportFrame title={humanTitle(selectedReport.filename)} subtitle={formatUpdated(selectedReport.updated)}>
              <MarkdownDocument markdown={selectedReport.markdown} />
            </WordReportFrame>
          ) : selectedFinding ? (
            <WordReportFrame
              title={selectedFinding.title || "Untitled finding"}
              subtitle={`${selectedFinding.campaign_target} · ${String(selectedFinding.severity || "n/a").toUpperCase()} · CVSS ${selectedFinding.cvss_score ?? 0}`}
            >
              <FindingDocument finding={selectedFinding} />
            </WordReportFrame>
          ) : null}
        </section>

        {!loading && reports.length === 0 && rows.length === 0 && (
          <WordReportFrame title="No documents yet" subtitle="Empty folder or API unreachable">
            <div className="word-body-serif text-gray-800">
              <p>
                No <code>reports/*.md</code> were found next to this app (expected at repo <code>reports/</code> when you run
                Next from <code>web/</code>), and no campaign findings were returned from the API.
              </p>
              <p className="mt-2">
                Run a scan from <Link href="/scan" className="text-accent font-bold underline">New Scan</Link> and ensure{" "}
                <code>prometheus serve</code> is up on port 8081.
              </p>
            </div>
          </WordReportFrame>
        )}
      </div>
    </div>
  );
}

function reportFacts(markdown: string): CardFact[] {
  const target = extractMarkdownField(markdown, "Target");
  const objective = extractMarkdownField(markdown, "Objective");
  return [
    target ? { label: "Target", value: target } : null,
    objective ? { label: "Goal", value: objective } : null,
  ].filter(Boolean) as CardFact[];
}

function findingFacts(finding: FindingRow): CardFact[] {
  return [
    { label: "Target", value: finding.target || finding.campaign_target },
    { label: "Severity", value: String(finding.severity || "n/a").toUpperCase() },
    { label: "CVSS", value: String(finding.cvss_score ?? 0) },
    finding.attack_category ? { label: "Type", value: finding.attack_category } : null,
  ].filter(Boolean) as CardFact[];
}

function extractMarkdownField(markdown: string, label: string): string {
  const match = markdown.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`, "i"));
  return match?.[1]?.replace(/\*/g, "").trim() || "";
}

function ReportCard({
  title,
  subtitle,
  facts,
  active,
  live,
  onClick,
}: {
  title: string;
  subtitle: string;
  facts: CardFact[];
  active: boolean;
  live?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`findings-doc-card ${active ? "findings-doc-card-active" : ""}`} onClick={onClick}>
      <span className="findings-paper-icon" aria-hidden>
        {live ? "!" : "W"}
      </span>
      <span className="findings-doc-card-copy">
        <strong>{title}</strong>
        <small>{subtitle}</small>
        <span className="findings-doc-facts">
          {facts.length > 0 ? (
            facts.slice(0, 4).map((fact) => (
              <span key={fact.label} className="findings-doc-fact">
                <b>{fact.label}</b>
                <em>{fact.value}</em>
              </span>
            ))
          ) : (
            <span className="findings-doc-fact">
              <b>Type</b>
              <em>{live ? "Live memo" : "Local report"}</em>
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

function FindingDocument({ finding }: { finding: FindingRow }) {
  return (
    <div className="word-body-serif space-y-3">
      <p className="word-meta-line">
        <strong>Target:</strong> {finding.target}
      </p>
      <p className="word-meta-line">
        <strong>Category:</strong> {finding.attack_category || "—"}
      </p>
      <hr className="word-hr" />
      <p className="whitespace-pre-wrap">{finding.description || "(No description.)"}</p>
      <p className="text-[11px] font-mono text-gray-600 pt-2">
        Campaign ID: {finding.campaign_id.slice(0, 8)}... ·{" "}
        <Link className="text-accent font-bold underline" href={`/scan?campaign=${encodeURIComponent(finding.campaign_id)}`}>
          Open in LIVEVIEW
        </Link>
      </p>
    </div>
  );
}

function MarkdownDocument({ markdown }: { markdown: string }) {
  const blocks = parseMarkdownBlocks(markdown);
  return (
    <div className="word-markdown-doc">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          const Tag = block.level === 1 ? "h1" : block.level === 2 ? "h2" : "h3";
          return <Tag key={index}>{renderInlineMarkdown(block.text)}</Tag>;
        }
        if (block.kind === "table") {
          const [head, ...body] = block.rows;
          return (
            <div key={index} className="word-table-wrap">
              <table className="word-md-table">
                {head ? (
                  <thead>
                    <tr>
                      {head.map((cell, cellIndex) => (
                        <th key={cellIndex}>{renderInlineMarkdown(cell)}</th>
                      ))}
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {body.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{renderInlineMarkdown(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === "list") {
          return (
            <ul key={index} className="word-md-list">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ordered-list") {
          return (
            <ol key={index} className="word-md-list word-md-ordered-list">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInlineMarkdown(item)}</li>
              ))}
            </ol>
          );
        }
        if (block.kind === "code") {
          return <pre key={index} className="word-md-code">{block.text}</pre>;
        }
        if (block.kind === "quote") {
          return <blockquote key={index}>{renderInlineMarkdown(block.text)}</blockquote>;
        }
        return <p key={index}>{renderInlineMarkdown(block.text)}</p>;
      })}
    </div>
  );
}

type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "ordered-list"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "code"; text: string }
  | { kind: "table"; rows: string[][] };

function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "code", text: code.join("\n") });
      i += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length as 1 | 2 | 3, text: heading[2].trim() });
      i += 1;
      continue;
    }

    if (isTableStart(lines, i)) {
      const rows: string[][] = [];
      while (i < lines.length && looksLikeTableRow(lines[i])) {
        if (!isTableDivider(lines[i])) rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ kind: "table", rows });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "list", items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ordered-list", items });
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "quote", text: quote.join(" ") });
      continue;
    }

    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !lines[i].trim().startsWith("```") &&
      !isTableStart(lines, i)
    ) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
  }

  return blocks;
}

function looksLikeTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes("|") && trimmed.split("|").length >= 3;
}

function isTableDivider(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
}

function isTableStart(lines: string[], index: number): boolean {
  return looksLikeTableRow(lines[index] || "") && isTableDivider(lines[index + 1] || "");
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={nodes.length}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={nodes.length}>{token.slice(1, -1)}</code>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      nodes.push(
        <a key={nodes.length} href={link?.[2] || "#"} target="_blank" rel="noreferrer">
          {link?.[1] || token}
        </a>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function humanTitle(filename: string): string {
  return filename.replace(/\.md$/i, "").replace(/-/g, " ");
}

function formatUpdated(ms: number): string {
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return "";
  }
}

function WordReportFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="word-app-window">
      <div className="word-titlebar">
        <span className="word-titlebar-icon" aria-hidden />
        <span className="word-titlebar-text truncate">
          {title} - Microsoft Word
        </span>
        <div className="word-titlebar-buttons" aria-hidden>
          <span className="word-title-btn">_</span>
          <span className="word-title-btn">□</span>
          <span className="word-title-btn">×</span>
        </div>
      </div>
      <div className="word-menu-bar font-mono">
        <span className="word-menu-item">File</span>
        <span className="word-menu-item">Edit</span>
        <span className="word-menu-item">View</span>
        <span className="word-menu-item">Insert</span>
        <span className="word-menu-item">Format</span>
        <span className="word-menu-item">Tools</span>
        <span className="word-menu-item">Table</span>
        <span className="word-menu-item">Window</span>
        <span className="word-menu-item">Help</span>
      </div>
      <div className="word-toolbar-strip font-mono">B I U ≡ ¶ ...</div>
      <div className="word-ruler-area" aria-hidden />
      <div className="word-page-wrap">
        <div className="word-page-sheet">
          {subtitle ? (
            <p className="word-doc-subtitle font-mono text-[10px] text-gray-600 mb-4 border-b border-gray-400 pb-2">
              {subtitle}
            </p>
          ) : null}
          {children}
        </div>
      </div>
      <div className="word-status-bar font-mono">
        <span>Page 1 of 1</span>
        <span>US English (American)</span>
        <span>NUM</span>
      </div>
    </div>
  );
}
