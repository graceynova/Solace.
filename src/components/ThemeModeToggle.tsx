import React from 'react';

export type ThemeMode = 'light' | 'dark';

interface ThemeModeToggleProps {
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
  compact?: boolean;
  singleCircle?: boolean;
  label?: string;
}

export const ThemeModeToggle: React.FC<ThemeModeToggleProps> = ({
  theme,
  onChange,
  compact = false,
  singleCircle = false,
  label,
}) => {
  const isDark = theme === 'dark';

  const handleToggle = () => {
    onChange(isDark ? 'light' : 'dark');
  };

  const accessibleLabel =
    label || (isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode');

  if (singleCircle) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={accessibleLabel}
        title={accessibleLabel}
        onClick={handleToggle}
        className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-200 active:scale-95 cursor-pointer select-none shadow-[inset_0_2px_5px_rgba(0,0,0,0.28),0_2px_6px_rgba(0,0,0,0.14)] ring-1 ring-white/75 ${
          isDark
            ? 'bg-gradient-to-b from-[#1e293b] to-[#0f172a]'
            : 'bg-gradient-to-b from-[#7dd3fc] to-[#38bdf8]'
        }`}
      >
        {isDark ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#e2e8f0] via-[#cbd5e1] to-[#94a3b8] shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
            <span className="relative h-full w-full rounded-full">
              <span className="absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-[#64748b]/45" />
              <span className="absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full bg-[#64748b]/40" />
              <span className="absolute top-3.5 right-1.5 h-1 w-1 rounded-full bg-[#64748b]/45" />
            </span>
          </span>
        ) : (
          <span className="h-7 w-7 rounded-full bg-gradient-to-br from-[#fde047] via-[#facc15] to-[#eab308] shadow-[0_2px_7px_rgba(234,179,8,0.55)]" />
        )}
      </button>
    );
  }

  const widthClass = compact ? 'w-[68px] h-8' : 'w-[84px] h-10';
  const thumbSizeClass = compact ? 'h-6 w-6' : 'h-8 w-8';
  const translateClass = isDark
    ? compact
      ? 'translate-x-[34px]'
      : 'translate-x-[44px]'
    : 'translate-x-0';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={accessibleLabel}
      onClick={handleToggle}
      className={`group relative inline-flex shrink-0 items-center rounded-full p-1 overflow-hidden transition-all duration-300 cursor-pointer select-none ring-1 ring-white/80 shadow-[inset_0_3px_7px_rgba(0,0,0,0.28),0_3px_10px_rgba(15,23,42,0.14)] ${widthClass} ${
        isDark
          ? 'bg-gradient-to-r from-[#0f172a] via-[#1e293b] to-[#1e3a5f]'
          : 'bg-gradient-to-r from-[#60a5fa] via-[#7dd3fc] to-[#bae6fd]'
      }`}
    >
      {/* Light scene clouds (visible on right when sun is on left) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          isDark ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="absolute -bottom-1.5 right-3 h-4 w-7 rounded-full bg-white/95" />
        <span className="absolute -bottom-2 right-0.5 h-3.5 w-5 rounded-full bg-white/85" />
        <span className="absolute top-1 right-4 h-1.5 w-3.5 rounded-full bg-white/60" />
      </span>

      {/* Dark scene stars & night sky (visible on left when moon is on right) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          isDark ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="absolute top-1.5 left-3 h-1 w-1 rounded-full bg-white/90" />
        <span className="absolute top-3 left-6 h-1.5 w-1.5 rounded-full bg-amber-100/80" />
        <span className="absolute bottom-2 left-4 h-1 w-1 rounded-full bg-sky-200/85" />
        <span className="absolute bottom-1.5 left-8 h-0.5 w-0.5 rounded-full bg-white/75" />
      </span>

      {/* Sliding Sun / Moon Thumb */}
      <span
        aria-hidden="true"
        className={`relative z-10 flex items-center justify-center rounded-full transition-transform duration-300 ease-out ${thumbSizeClass} ${translateClass} ${
          isDark
            ? 'bg-gradient-to-br from-[#f1f5f9] via-[#cbd5e1] to-[#94a3b8] shadow-[0_2px_7px_rgba(0,0,0,0.5)]'
            : 'bg-gradient-to-br from-[#fef08a] via-[#facc15] to-[#eab308] shadow-[0_2px_8px_rgba(202,138,4,0.5)]'
        }`}
      >
        {isDark && (
          <>
            <span className="absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-[#64748b]/40" />
            <span className="absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full bg-[#64748b]/35" />
            <span className="absolute top-3.5 right-1.5 h-1 w-1 rounded-full bg-[#64748b]/40" />
          </>
        )}
      </span>
    </button>
  );
};