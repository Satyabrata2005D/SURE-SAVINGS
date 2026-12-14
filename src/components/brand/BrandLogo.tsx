/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

export type BrandLogoVariant = "light" | "dark";
export type BrandLogoSize = "navbar" | "portal" | "auth" | "compact";

interface BrandLogoProps {
  href?: string;
  brandName?: string;
  tagline?: string | null;
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  showTagline?: boolean;
  priority?: boolean;
  className?: string;
  onClick?: () => void;
}

const SIZE_CLASSES: Record<
  BrandLogoSize,
  {
    wrapper: string;
    emblem: string;
    emblemPx: number;
    title: string;
    subtitle: string;
  }
> = {
  navbar: {
    wrapper: "min-h-[48px] sm:min-h-[50px] gap-2.5 sm:gap-3",
    emblem: "h-[38px] w-[38px] sm:h-[44px] sm:w-[44px]",
    emblemPx: 44,
    title: "text-[15px] sm:text-[17px] font-semibold tracking-[-0.03em]",
    subtitle: "mt-0.5 text-[8.5px] sm:text-[9.5px] font-medium uppercase tracking-[0.13em] sm:tracking-[0.14em]",
  },
  portal: {
    wrapper: "min-h-[44px] gap-2.5",
    emblem: "h-[38px] w-[38px] sm:h-[42px] sm:w-[42px]",
    emblemPx: 42,
    title: "text-[14.5px] sm:text-[15.5px] font-semibold tracking-[-0.025em]",
    subtitle: "mt-0.5 text-[8.5px] sm:text-[9.5px] font-medium uppercase tracking-[0.13em]",
  },
  auth: {
    wrapper: "min-h-[46px] gap-2.5",
    emblem: "h-[38px] w-[38px] sm:h-[42px] sm:w-[42px]",
    emblemPx: 42,
    title: "text-[14px] sm:text-[15px] font-semibold tracking-[-0.02em]",
    subtitle: "mt-0.5 text-[8.5px] sm:text-[9px] font-medium uppercase tracking-[0.13em]",
  },
  compact: {
    wrapper: "gap-2",
    emblem: "h-[28px] w-[28px] sm:h-[32px] sm:w-[32px]",
    emblemPx: 32,
    title: "text-xs font-semibold tracking-[-0.02em]",
    subtitle: "mt-0.5 text-[8px] font-medium uppercase tracking-[0.11em]",
  },
};

export function BrandLogo({
  href = "/",
  brandName = "SURE SAVINGS",
  tagline = "SMART INCOME BUFFER",
  variant = "light",
  size = "navbar",
  showTagline = true,
  priority = false,
  className = "",
  onClick,
}: BrandLogoProps) {
  const s = SIZE_CLASSES[size];
  const isDark = variant === "dark";

  const content = (
    <>
      <img
        src="/brand/sure-savings-logo.png"
        alt="SURE SAVINGS — Smart Income Buffer"
        width={s.emblemPx}
        height={s.emblemPx}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        className={`${s.emblem} shrink-0 select-none object-contain drop-shadow-[0_4px_10px_rgba(32,48,20,0.18)]`}
      />
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={`${s.title} truncate leading-none ${
            isDark ? "text-[#f7f7f5]" : "text-[#1e1e1c]"
          }`}
        >
          {brandName}
        </span>
        {showTagline && tagline ? (
          <span
            className={`${s.subtitle} truncate leading-none ${
              isDark ? "text-white/60" : "text-[#485735]"
            }`}
          >
            {tagline}
          </span>
        ) : null}
      </span>
    </>
  );

  const sharedClass = `inline-flex shrink-0 items-center ${s.wrapper} ${className}`.trim();

  if (href) {
    return (
      <Link href={href} onClick={onClick} className={sharedClass} aria-label="SURE SAVINGS — Smart Income Buffer">
        {content}
      </Link>
    );
  }

  return <div className={sharedClass}>{content}</div>;
}
