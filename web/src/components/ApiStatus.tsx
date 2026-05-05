"use client";

import { useEffect, useState } from "react";
import { getApiBase } from "@/lib/api-base";

const API_BASE = getApiBase();

function serveCommandLine(): string {
  if (typeof navigator === "undefined") return "./bin/prometheus serve --port 8081";
  const win = /windows/i.test(navigator.userAgent) || /win32|win64/i.test(navigator.platform);
  return win ? String.raw`bin\prometheus.exe serve --port 8081` : "./bin/prometheus serve --port 8081";
}

export function ApiStatus() {
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/health`)
      .then((r) => {
        if (!cancelled) setOk(r.ok);
      })
      .catch(() => {
        if (!cancelled) setOk(false);
      });
    const t = setInterval(() => {
      fetch(`${API_BASE}/health`)
        .then((r) => {
          if (!cancelled) setOk(r.ok);
        })
        .catch(() => {
          if (!cancelled) setOk(false);
        });
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  if (ok === null) {
    return (
      <p className="api-status-line api-warn">
        Negotiating RAS dial-up
        <br />
        &gt; CHECKING /api/v1/health
        <br />
        Waiting for carrier detect
      </p>
    );
  }
  if (!ok) {
    return (
      <p className="api-status-line api-bad">
        General failure reading device API
        <br />
        &gt; ERRORLEVEL 8081 - server not responding
        <br />
        To fix batch job, run: {serveCommandLine()}
      </p>
    );
  }
  return (
    <p className="api-status-line api-ok">
      Carrier detected on COM8081
      <br />
      GET /api/v1/health returned 200
      <br />
      RAS link stable
    </p>
  );
}
