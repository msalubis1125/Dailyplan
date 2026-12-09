interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Official DailyPlan Monogram D mark:
 * Three horizontal task lines unified into the letter "D".
 * Uses #1F6F4A on light surfaces and #9BE0B8 on dark surfaces via CSS token.
 */
export function BrandLogo({ size = 22, className = "brand-mark" }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Outer D arc (top bar -> right semicircle -> bottom bar) */}
      <path
        d="M12 13 H33 C45.7 13 54 21.5 54 32 C54 42.5 45.7 51 33 51 H12"
        stroke="currentColor"
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Upper inner task bar */}
      <path
        d="M12 26.2 H36.5"
        stroke="currentColor"
        strokeWidth="7.8"
        strokeLinecap="round"
      />
      {/* Lower inner task bar */}
      <path
        d="M12 37.8 H36.5"
        stroke="currentColor"
        strokeWidth="7.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
