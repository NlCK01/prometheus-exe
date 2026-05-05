"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type Provider = "claude" | "ollama" | "lmstudio";

export interface SettingsState {
  provider: Provider;
  apiKey: string;
  model: string;
  jiraUrl: string;
  slackToken: string;
  siemPipe: string;

  setProvider: (provider: Provider) => void;
  setApiKey: (apiKey: string) => void;
  setModel: (model: string) => void;
  setJiraUrl: (url: string) => void;
  setSlackToken: (token: string) => void;
  setSiemPipe: (pipe: string) => void;

  reset: () => void;
}

const DEFAULTS = {
  provider: "claude" as Provider,
  apiKey: "",
  model: "claude-sonnet-4-6",
  jiraUrl: "",
  slackToken: "",
  siemPipe: "",
};

// Persist to localStorage so a key the user pasted in /settings survives a
// page reload, browser restart, or `next dev` HMR. Lives client-side only —
// no key ever leaves the browser. The Go API still reads its own provider key
// from PROMETHEUS_ORCHESTRATOR_API_KEY at server startup; this store is the
// UI's working copy until a server-side settings endpoint exists.
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setProvider: (provider) => set({ provider }),
      setApiKey: (apiKey) => set({ apiKey }),
      setModel: (model) => set({ model }),
      setJiraUrl: (jiraUrl) => set({ jiraUrl }),
      setSlackToken: (slackToken) => set({ slackToken }),
      setSiemPipe: (siemPipe) => set({ siemPipe }),
      reset: () => set(DEFAULTS),
    }),
    {
      name: "prometheus-settings-v1",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
