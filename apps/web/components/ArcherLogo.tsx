import { ARCHER_MARK } from "@/lib/archerMark";

export function ArcherMark({ size = "1.14em", color = "currentColor" }: {
  size?: number | string;
  color?: string;
}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 100 100" fill={color}>
      <path d={ARCHER_MARK} />
    </svg>
  );
}

export function ArcherLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-[.22em] font-sans font-semibold leading-none tracking-[-.065em] ${className}`}>
      <ArcherMark />
      Archer
    </span>
  );
}
