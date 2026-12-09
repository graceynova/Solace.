import React from 'react';

interface SolaceLogoProps {
  variant?: 'full' | 'mark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const SolaceLogo: React.FC<SolaceLogoProps> = ({
  variant = 'full',
  size = 'md',
  className = '',
}) => {
  const textSizeClass =
    size === 'sm'
      ? 'text-[22px]'
      : size === 'lg'
        ? 'text-[30px]'
        : 'text-[25px]';

  const markBoxClass =
    size === 'sm'
      ? 'h-[19px] w-[32px]'
      : size === 'lg'
        ? 'h-[25px] w-[42px]'
        : 'h-[21px] w-[36px]';

  if (variant === 'mark') {
    return (
      <span
        className={`inline-flex items-center justify-center select-none text-current ${className}`.trim()}
        aria-label="Solace."
      >
        <svg
          viewBox="0 0 60 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-8 shrink-0 overflow-visible"
        >
          <line x1="2" y1="20" x2="19" y2="20" />
          <path d="M38 4 C38 13.5 44.5 20 54 20 C44.5 20 38 26.5 38 36 C38 26.5 31.5 20 22 20 C31.5 20 38 13.5 38 4 Z" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 select-none text-[#18181B] ${className}`.trim()}
      aria-label="Solace."
    >
      <span
        className={`gf-heading italic tracking-[-0.02em] leading-none ${textSizeClass}`}
      >
        Solace.
      </span>
      <svg
        viewBox="0 0 60 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`${markBoxClass} shrink-0 overflow-visible translate-y-[0.5px]`}
      >
        <line x1="1" y1="20" x2="19" y2="20" />
        <path d="M38 4 C38 13.5 44.5 20 54 20 C44.5 20 38 26.5 38 36 C38 26.5 31.5 20 22 20 C31.5 20 38 13.5 38 4 Z" />
      </svg>
    </span>
  );
};