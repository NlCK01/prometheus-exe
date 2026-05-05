"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type Campaign } from "@/lib/api";

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    api.campaigns
      .list()
      .then((r) => setCampaigns(r.data || []))
      .catch(() =>
        setError("Could not reach the API. From the repo root run: ./bin/prometheus serve"),
      );
  }, []);

  if (error) {
    return (
      <div className="p-6 space-y-4 max-w-2xl">
        <h2 className="text-2xl font-bold text-accent uppercase">Campaigns</h2>
        <div className="win-sunken-in p-4 text-sm text-[#800000] font-mono font-bold border-2 border-[#800000]">
          {error}
        </div>
        <p className="text-gray-800 text-sm font-mono border-l-4 border-accent pl-2">
          The Next.js UI (port 3001) is only the shell. Campaigns live in the 16-bit… er, Go API on port 8081.
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-accent uppercase">Campaigns</h2>
        <Link href="/" className="text-sm text-accent hover:underline font-mono font-bold">
          « Main
        </Link>
      </div>
      {campaigns.length === 0 ? (
        <div className="win-sunken-in p-6 font-mono text-gray-800 text-sm">
          (empty) No *.CMP files in database. Create via API POST or use the Scan wizard.
        </div>
      ) : (
        <ul className="space-y-2">
          {campaigns.map((c) => (
            <li key={c.id}>
              <Link
                href={`/scan?campaign=${encodeURIComponent(c.id)}`}
                className="block win-outset-ring win-sunken-in p-3 bg-white hover:bg-[#e8f4ff] no-underline text-inherit border border-black/20"
              >
                <span className="font-bold">{c.target}</span>
                <span className="text-gray-700 text-sm ml-2 font-mono">[{c.status}]</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
