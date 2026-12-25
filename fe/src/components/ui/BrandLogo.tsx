import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C5649] to-[#5F3F35] text-white shadow-sm',
        className
      )}
      aria-hidden="true"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 3v18h18" />
        <path d="m7 15 4-4 3 3 6-7" />
        <circle cx="20" cy="7" r="1.5" fill="currentColor" />
      </svg>
    </div>
  );
}

export function BrandWordmark({
  subtitle = 'Agen Profit UMKM F&B',
  compact = false,
  light = false,
}: {
  subtitle?: string;
  compact?: boolean;
  light?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark
        className={cn(
          compact ? 'h-8 w-8 rounded-lg' : 'h-9 w-9',
          light && 'bg-white/20 backdrop-blur'
        )}
      />
      <div className="min-w-0 leading-tight">
        <p
          className={cn(
            'font-extrabold tracking-tight',
            compact ? 'text-[15px]' : 'text-lg',
            light ? 'text-white' : 'text-[#7C5649]'
          )}
        >
          NALARIS
        </p>
        <p
          className={cn(
            'truncate text-[11px] font-medium',
            light ? 'text-white/80' : 'text-[#6B5E56]'
          )}
        >
          {subtitle}
        </p>
      </div>
    </div>
  );
}
