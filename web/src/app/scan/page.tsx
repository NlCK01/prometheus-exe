import { Suspense } from "react";
import { ScanPageClient } from "./ScanPageClient";

export default function ScanPage() {
  return (
    <Suspense fallback={<div className="p-4 font-mono text-[11px]">Loading SCANWIZ.EXE...</div>}>
      <ScanPageClient />
    </Suspense>
  );
}
