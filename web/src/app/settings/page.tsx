"use client";

import { useEffect, useState } from "react";
import { useSettingsStore, type Provider } from "@/lib/settings-store";

export default function SettingsPage() {
  // Hydration guard: zustand/persist rehydrates from localStorage on the
  // client. Render nothing key-sensitive until that's done so the API key
  // input never flashes empty after a reload.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const provider = useSettingsStore((s) => s.provider);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const model = useSettingsStore((s) => s.model);
  const jiraUrl = useSettingsStore((s) => s.jiraUrl);
  const slackToken = useSettingsStore((s) => s.slackToken);
  const siemPipe = useSettingsStore((s) => s.siemPipe);

  const setProvider = useSettingsStore((s) => s.setProvider);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setModel = useSettingsStore((s) => s.setModel);
  const setJiraUrl = useSettingsStore((s) => s.setJiraUrl);
  const setSlackToken = useSettingsStore((s) => s.setSlackToken);
  const setSiemPipe = useSettingsStore((s) => s.setSiemPipe);
  const reset = useSettingsStore((s) => s.reset);

  return (
    <div className="settings-page p-6 space-y-6 max-w-4xl">
      <div className="relative pt-9">
        <span className="win-group-caption text-accent">CONTROL.INI — Applets</span>
        <div className="win-group-box space-y-5 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-2xl font-bold text-accent uppercase tracking-widest">Settings</h2>
            <span className="text-[10px] font-mono opacity-70">
              cached in this browser · no server roundtrip
            </span>
          </div>

          <Section title="LLM Provider (32-bit driver)">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <ProviderOption
                  name="Claude"
                  value="claude"
                  description="Anthropic API — quality first"
                  selected={provider === "claude"}
                  onSelect={setProvider}
                />
                <ProviderOption
                  name="Ollama"
                  value="ollama"
                  description="Local models — air-gapped lab"
                  selected={provider === "ollama"}
                  onSelect={setProvider}
                />
                <ProviderOption
                  name="LM Studio"
                  value="lmstudio"
                  description="OpenAI-compatible loopback"
                  selected={provider === "lmstudio"}
                  onSelect={setProvider}
                />
              </div>
              <Input
                label="API_KEY.SAV"
                type="password"
                placeholder="sk-ant-..."
                value={hydrated ? apiKey : ""}
                onChange={setApiKey}
                autoComplete="off"
              />
              <Input
                label="MODEL.DAT"
                placeholder="claude-sonnet-4-6"
                value={hydrated ? model : ""}
                onChange={setModel}
              />
            </div>
          </Section>

          <Section title="Specialist models (NE2000 optional)">
            <div className="space-y-2">
              <ModelRow name="Recon Agent" model="local/prometheus-recon-agent" status="NOT IN ROM" />
              <ModelRow name="Classifier" model="local/prometheus-classifier-agent" status="NOT IN ROM" />
              <ModelRow name="Exploit Agent" model="local/prometheus-exploit-agent" status="NOT IN ROM" />
              <ModelRow name="Report Agent" model="local/prometheus-report-agent" status="NOT IN ROM" />
            </div>
            <button type="button" className="win-btn mt-3 font-bold">
              Pull All — Start download
            </button>
          </Section>

          <Section title="Intelligence network">
            <div className="space-y-2">
              <Toggle label="Enable sharing (opt-in)" description="Turn on the community intelligence transport switch." />
              <Toggle label="Share anonymized patterns" description="Send stripped detection patterns, never raw targets or secrets." />
              <Toggle label="Consume community patterns" description="Load contributed signatures into the classifier queue." />
            </div>
          </Section>

          <Section title="Integrations — TAPI / Winsock">
            <div className="space-y-2">
              <Input
                label="Jira URL"
                placeholder="https://company.atlassian.net"
                value={hydrated ? jiraUrl : ""}
                onChange={setJiraUrl}
              />
              <Input
                label="Slack token"
                type="password"
                placeholder="xoxb-..."
                value={hydrated ? slackToken : ""}
                onChange={setSlackToken}
                autoComplete="off"
              />
              <Input
                label="SIEM pipe"
                placeholder="syslog://splunk.internal:514"
                value={hydrated ? siemPipe : ""}
                onChange={setSiemPipe}
              />
            </div>
          </Section>

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-[10px] font-mono opacity-60">
              Storage key: <code>prometheus-settings-v1</code> · clear via the button or your browser tools.
            </span>
            <button
              type="button"
              onClick={reset}
              className="win-btn font-bold"
            >
              Reset all
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative pt-7">
      <span className="win-group-caption">{title}</span>
      <div className="win-group-box p-4 space-y-3 bg-[#d8d8d8]">{children}</div>
    </div>
  );
}

function ProviderOption({
  name,
  value,
  description,
  selected,
  onSelect,
}: {
  name: string;
  value: Provider;
  description: string;
  selected: boolean;
  onSelect: (v: Provider) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      aria-pressed={selected}
      className={`settings-click-box flex-1 min-w-[140px] p-2 win-sunken-in cursor-pointer text-left border-2 ${
        selected ? "settings-click-box-selected" : "border-transparent bg-white"
      }`}
    >
      <p className="text-sm font-bold text-accent">{name}</p>
      <p className="text-[10px] text-gray-800 mt-1 font-mono leading-tight">{description}</p>
    </button>
  );
}

function Input({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  type?: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
}) {
  return (
    <div>
      <label className="text-[10px] font-bold text-gray-800 block mb-1 uppercase">{label}</label>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        spellCheck={false}
        className="win-field win-sunken-in w-full border-black/20"
      />
    </div>
  );
}

function ModelRow({ name, model, status }: { name: string; model: string; status: string }) {
  return (
    <div className="flex items-center justify-between py-2 px-2 win-sunken-in bg-white border border-black/15">
      <div>
        <p className="text-sm font-bold">{name}</p>
        <p className="text-[10px] text-gray-700 font-mono">{model}</p>
      </div>
      <span className="text-[10px] font-mono font-bold text-[#804000]">{status}</span>
    </div>
  );
}

function Toggle({ label, description }: { label: string; description: string }) {
  return (
    <label className="settings-toggle-row">
      <input type="checkbox" />
      <span className="scan-option-copy">
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
    </label>
  );
}
