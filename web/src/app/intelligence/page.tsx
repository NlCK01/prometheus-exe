import Link from "next/link";
import { PlaceholderPage } from "@/components/PlaceholderPage";

export default function IntelligencePage() {
  return (
    <div className="p-6">
      <Link href="/" className="text-sm text-accent hover:underline mb-4 inline-block">
        ← Dashboard
      </Link>
      <PlaceholderPage title="Intelligence network">
        <p>Opt-in intelligence sharing is disabled by default. See config <code className="bg-background px-1 rounded">intelligence</code> section.</p>
      </PlaceholderPage>
    </div>
  );
}
