import React, { useState } from 'react';

interface SolaceLogoProps {
  variant?: 'full' | 'mark' | 'monogram';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const LOGO_SRC = '/icons/silkysolace-logo.png';

export const SolaceLogo: React.FC<SolaceLogoProps> = ({
  variant = 'full',
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState<boolean>(false);

  // โหมดสัญลักษณ์เดี่ยว S Calligraphic Monogram (สำหรับ Welcome Splash Pop-up และแบรนด์มาร์ก)
  if (variant === 'monogram') {
    const monoSizeClass =
      size === 'sm'
        ? 'h-9 w-9'
        : size === 'md'
          ? 'h-12 w-12'
          : size === 'xl'
            ? 'h-24 w-24 sm:h-28 sm:w-28'
            : 'h-16 w-16';

    return (
      <span
        className={`inline-flex items-center justify-center select-none text-[#18181B] ${className}`.trim()}
        aria-label="S Monogram — silkysolace."
      >
        <svg
          viewBox="0 0 160 160"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${monoSizeClass} shrink-0 overflow-visible`}
          aria-hidden="true"
        >
          {/* Main High-Contrast Calligraphic 'S' with Lush Teardrop Terminals */}
          <path
            d="M84 23
               C106 22, 122 32, 120 48
               C118 59, 104 62, 99 54
               C96 48, 103 41, 105 36
               C102 29, 92 27, 82 28
               C62 29, 55 41, 59 53
               C65 65, 85 70, 102 80
               C118 90, 125 106, 116 122
               C108 134, 92 139, 74 138
               C50 138, 36 126, 39 110
               C41 99, 55 96, 60 104
               C63 110, 56 118, 54 123
               C58 130, 67 132, 76 132
               C96 131, 104 118, 100 105
               C96 93, 80 88, 62 79
               C48 72, 41 65, 40 56
               C36 36, 56 23, 84 23 Z"
            fill="currentColor"
          />

          {/* Delicate Sweeping Ribbon Flourish weaving gracefully across the waist */}
          <path
            d="M52 34
               C24 44, 22 74, 52 82
               C84 90, 128 80, 134 52
               C138 30, 114 14, 86 23"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Airy Lower Editorial Counter-Arc */}
          <path
            d="M118 112
               C122 134, 96 148, 66 144
               C48 142, 38 130, 42 116"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeOpacity="0.92"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  // ครอปขอบว่างบน-ล่างของไฟล์สี่เหลี่ยมจัตุรัส เพื่อให้ตัวอักษร silkysolace. ใหญ่และคมชัด
  const frameHeightClass =
    size === 'sm' ? 'h-10' : size === 'lg' || size === 'xl' ? 'h-14' : 'h-12';

  const imgHeightClass =
    size === 'sm'
      ? 'h-[82px]'
      : size === 'lg' || size === 'xl'
        ? 'h-[126px]'
        : 'h-[108px]';

  const fallbackTextClass =
    size === 'sm'
      ? 'text-[28px]'
      : size === 'lg' || size === 'xl'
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