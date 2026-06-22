export function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-live/10 text-live text-xs font-semibold">
      <span className="h-2 w-2 rounded-full bg-live animate-live-pulse" />
      LIVE
    </span>
  );
}
