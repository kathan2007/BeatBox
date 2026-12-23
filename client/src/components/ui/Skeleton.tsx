export function SkeletonCard() {
  return (
    <div className="w-40 sm:w-44 shrink-0 rounded-card bg-card/60 p-3 animate-pulse">
      <div className="aspect-square w-full rounded-lg bg-elevated mb-3" />
      <div className="h-4 w-3/4 rounded bg-elevated mb-2" />
      <div className="h-3 w-1/2 rounded bg-elevated" />
    </div>
  );
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 p-2 rounded-lg animate-pulse">
      <div className="w-11 h-11 rounded bg-elevated shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-3.5 w-2/5 rounded bg-elevated" />
        <div className="h-3 w-1/4 rounded bg-elevated" />
      </div>
      <div className="h-3 w-10 rounded bg-elevated" />
    </div>
  );
}

export function SkeletonCarousel() {
  return (
    <div className="space-y-3">
      <div className="h-6 w-48 rounded bg-elevated animate-pulse" />
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    </div>
  );
}
