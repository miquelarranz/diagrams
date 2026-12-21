const PATHS = (
  <>
    <circle cx="10" cy="20" r="5" />
    <circle cx="30" cy="10" r="5" />
    <circle cx="30" cy="30" r="5" />
    <path d="M15 18.5l10-6M15 21.5l10 6" />
  </>
);

type MarkProps = { size?: number; strokeWidth?: number; className?: string };

function Svg({
  size,
  strokeWidth,
  className,
}: Required<Omit<MarkProps, "className">> & { className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS}
    </svg>
  );
}

/** The outline branch mark alone, in the current text colour (Cobalt by default). */
export function LogoMark({ size = 24, strokeWidth = 2.6, className = "text-accent" }: MarkProps) {
  return <Svg size={size} strokeWidth={strokeWidth} className={className} />;
}

/** The app icon: white mark on a Cobalt rounded square (radius 26% of the size). */
export function LogoIcon({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center bg-accent text-white"
      style={{ width: size, height: size, borderRadius: size * 0.26 }}
    >
      <Svg size={Math.round(size * 0.66)} strokeWidth={size <= 20 ? 2.8 : 3} />
    </span>
  );
}

/** The app icon with the "Diagrams" wordmark. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoIcon size={size} />
      <span className="text-[15px] font-semibold text-ink">Diagrams</span>
    </span>
  );
}
