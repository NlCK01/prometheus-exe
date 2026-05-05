"use client";

import { useEffect, useState } from "react";

function formatTime(d: Date): string {
  return d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function LiveClock() {
  const [now, setNow] = useState("");

  useEffect(() => {
    const tick = () => setNow(formatTime(new Date()));
    tick();
    const timer = window.setInterval(tick, 10000);
    return () => window.clearInterval(timer);
  }, []);

  return <>{now || "--:--"}</>;
}
