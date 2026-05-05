export function PlaceholderPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-3xl relative pt-7">
      <span className="win-group-caption text-accent">{title}</span>
      <div className="win-group-box text-gray-800 text-sm leading-relaxed space-y-3 font-mono">
        {children}
      </div>
    </div>
  );
}
