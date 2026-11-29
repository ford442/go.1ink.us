interface FallbackBannerProps {
  reason: string;
  onOpenMap: () => void;
}

export default function FallbackBanner({ reason, onOpenMap }: FallbackBannerProps) {
  return (
    <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-black/70 border border-amber-500/40 backdrop-blur-md">
      <p className="text-[11px] font-mono text-amber-200/90 tracking-wide">
        <span className="text-amber-400 font-bold">3D FALLBACK:</span> {reason} — showing 2D neural map.
      </p>
      <button
        type="button"
        onClick={onOpenMap}
        className="text-[10px] font-mono uppercase tracking-wider px-2 py-1 rounded border border-white/20 text-gray-300 hover:text-white hover:border-white/40 transition-colors"
      >
        Pin map view
      </button>
    </div>
  );
}

