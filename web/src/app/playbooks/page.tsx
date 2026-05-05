import Link from "next/link";
import { PlaceholderPage } from "@/components/PlaceholderPage";

export default function PlaybooksPage() {
  return (
    <div className="p-6">
      <Link href="/" className="text-sm text-accent hover:underline mb-4 inline-block font-mono font-bold">
        « PROGRAM.MGR
      </Link>
      <PlaceholderPage title="PLAYBOOK.PIF">
        <p>
          From MS-DOS prompt:&nbsp;
          <code className="bg-white border border-black px-1">
            prometheus playbook run &lt;name&gt; --target &lt;t&gt;
          </code>
        </p>
      </PlaceholderPage>
    </div>
  );
}
