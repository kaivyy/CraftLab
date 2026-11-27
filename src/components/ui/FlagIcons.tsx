import React, { useId } from 'react';

interface FlagIconProps {
  className?: string;
}

/**
 * Crisp inline UK Union Jack vector flag without emoji rendering quirks.
 */
export function FlagIconGB({ className = 'w-5 h-3.5 rounded-[2px] shrink-0' }: FlagIconProps) {
  const clipId = useId();
  return (
    <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect width="24" height="16" rx="1.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="24" height="16" fill="#012169" />
        <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
        <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.6" />
        <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="5" />
        <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="3" />
      </g>
    </svg>
  );
}

/**
 * Crisp inline Indonesian Merah Putih vector flag with a thin internal SVG edge
 * so the white lower half remains legible on Light Mode surfaces with zero button border.
 */
export function FlagIconID({ className = 'w-5 h-3.5 rounded-[2px] shrink-0' }: FlagIconProps) {
  const clipId = useId();
  return (
    <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect width="24" height="16" rx="1.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="24" height="8" fill="#CE1126" />
        <rect y="8" width="24" height="8" fill="#FFFFFF" />
        <rect
          x="0.3"
          y="0.3"
          width="23.4"
          height="15.4"
          rx="1.2"
          fill="none"
          stroke="rgba(15, 23, 42, 0.24)"
          strokeWidth="0.6"
        />
      </g>
    </svg>
  );
}
