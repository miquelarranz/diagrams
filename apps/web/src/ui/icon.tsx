import type { SVGProps } from "react";

// Paths from the redesign spec, "Appendix: icons" (16x16 viewBox).
const PATHS = {
  menu: <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />,
  chev: <path d="M6 4l4 4-4 4" />,
  chevd: <path d="M4 6l4 4 4-4" />,
  folder: <path d="M2 4.5a1 1 0 011-1h3l1.5 1.5H13a1 1 0 011 1V12a1 1 0 01-1 1H3a1 1 0 01-1-1z" />,
  diagram: (
    <>
      <rect x="2.5" y="3" width="4.5" height="3.5" rx=".8" />
      <rect x="9" y="9.5" width="4.5" height="3.5" rx=".8" />
      <path d="M4.75 6.5V11.2H9" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.3" />
      <path d="M10.3 10.3L13.5 13.5" />
    </>
  ),
  drop: <path d="M8 2.2c2.4 2.9 4 4.6 4 6.6a4 4 0 01-8 0c0-2 1.6-3.7 4-6.6z" />,
  tpl: (
    <>
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
      <path d="M2.5 6.5h11M6.5 6.5v7" />
    </>
  ),
  moon: <path d="M13 9.5A5.5 5.5 0 016.5 3a5.5 5.5 0 106.5 6.5z" />,
  gear: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
    </>
  ),
  up: <path d="M8 11V3M4.5 6.5L8 3l3.5 3.5M3 13h10" />,
  down: <path d="M8 3v8M4.5 7.5L8 11l3.5-3.5M3 13h10" />,
  out: <path d="M6 3H3.5v10H6M10 5.5L12.5 8 10 10.5M12.5 8H6.5" />,
  hist: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3l2 1.5" />
    </>
  ),
  dots: (
    <>
      <circle cx="3.5" cy="8" r=".6" />
      <circle cx="8" cy="8" r=".6" />
      <circle cx="12.5" cy="8" r=".6" />
    </>
  ),
  share: (
    <path d="M9.5 3h3.5v3.5M13 3L7.5 8.5M12 9.5V12a1 1 0 01-1 1H4a1 1 0 01-1-1V5a1 1 0 011-1h2.5" />
  ),
  reset: <path d="M3.5 6.5h6a3 3 0 010 6H7M3.5 6.5L6 4M3.5 6.5L6 9" />,
  x: <path d="M4 4l8 8M12 4l-8 8" />,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  zoom: <path d="M3 8h10" />,
  sliders: (
    <>
      <path d="M3 5h6M12 5h1M3 11h1M7 11h6" />
      <circle cx="10.5" cy="5" r="1.5" />
      <circle cx="5.5" cy="11" r="1.5" />
    </>
  ),
  fit: <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />,
  expand: <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 3.5v-.5a1 1 0 00-1-1H3.5a1 1 0 00-1 1v6a1 1 0 001 1H4" />
    </>
  ),
  code: <path d="M5 4L2 8l3 4M11 4l3 4-3 4M9.3 3.5l-2.6 9" />,
} as const;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

type IconProps = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: IconName;
  size?: number;
  strokeWidth?: number;
};

/** Decorative by default (`aria-hidden`); pass `aria-label` (and `aria-hidden={false}`) to name it. */
export function Icon({
  name,
  size = 16,
  strokeWidth = 1.5,
  "aria-hidden": ariaHidden = true,
  ...rest
}: IconProps) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative by default; callers name it via aria-label
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={ariaHidden}
      data-icon={name}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
