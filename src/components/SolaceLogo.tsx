import React, { useState } from 'react';

interface SolaceLogoProps {
  variant?: 'full' | 'mark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const LOGO_SRC = '/icons/silkysolace-logo.png';

export const SolaceLogo: React.FC<SolaceLogoProps> = ({
  variant = 'full',
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState<boolean>(false);

  // ครอปขอบว่างบน-ล่างของไฟล์สี่เหลี่ยมจัตุรัส เพื่อให้ตัวอักษร silkysolace. ใหญ่และคมชัด
  const frameHeightClass =
    size === 'sm'
      ? 'h-10'
      : size === 'lg'
        ? 'h-14'
        : 'h-12';

  const imgHeightClass =
    size === 'sm'
      ? 'h-[82px]'
      : size === 'lg'
        ? 'h-[126px]'
        : 'h-[108px]';

  const fallbackTextClass =
    size === 'sm'
      ? 'text-[28px]'
      : size === 'lg'
        ? 'text-[40px]'
        : 'text-[34px]';

  if (variant === 'mark') {
    return (
      <span
        className={`inline-flex items-center justify-center select-none text-current ${className}`.trim()}
        aria-label="silkysolace."
      >
        <span className="gf-heading italic text-2xl leading-none">s.</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center overflow-hidden select-none text-[#18181B] ${frameHeightClass} ${className}`.trim()}
      aria-label="silkysolace."
    >
      {!imgError ? (
        <img
          src={LOGO_SRC}
          alt="silkysolace."
          onError={() => setImgError(true)}
          draggable={false}
          className={`${imgHeightClass} w-auto max-w-none object-contain mix-blend-multiply pointer-events-none`}
        />
      ) : (
        <span
          className={`gf-heading italic tracking-[-0.02em] leading-none ${fallbackTextClass}`}
        >
          silkysolace.
        </span>
      )}
    </span>
  );
};