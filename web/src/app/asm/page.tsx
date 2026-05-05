import Link from "next/link";
import { PlaceholderPage } from "@/components/PlaceholderPage";

export default function AsmPage() {
  return (
    <div className="p-6">
      <Link href="/" className="text-sm text-accent hover:underline mb-4 inline-block">
        ← Dashboard
      </Link>
      <PlaceholderPage title="Attack surface monitoring">
        <p>ASM dashboard hooks are roadmap work. Configure continuous ASM in config when available.</p>
      </PlaceholderPage>
    </div>
  );
}
