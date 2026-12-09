import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface DropdownOption {
  value: string;
  label: string;
  meta?: string;
}

interface DropdownSelectProps {
  value: string;
  options: DropdownOption[];
  onChange: (nextValue: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  buttonClassName?: string;
  showLeadingIcon?: boolean;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
}

export const DropdownSelect: React.FC<DropdownSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  ariaLabel,
  className = '',
  buttonClassName = '',
  showLeadingIcon = false,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  const updatePosition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minWidth = Math.max(rect.width, 160);
    const maxRight = typeof window !== 'undefined' ? window.innerWidth - 12 : rect.left + minWidth;
    const clampedLeft = Math.max(12, Math.min(rect.left, maxRight - minWidth));
    setCoords({
      top: rect.bottom + 6,
      left: clampedLeft,
      width: Math.min(minWidth, maxRight - clampedLeft),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const clickedButton = buttonRef.current?.contains(target);
      const clickedMenu = menuRef.current?.contains(target);
      if (!clickedButton && !clickedMenu) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    const handleViewportChange = () => {
      updatePosition();
    };

    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('touchstart', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  const handleToggle = () => {
    if (!open) {
      updatePosition();
    }
    setOpen((prev) => !prev);
  };

  const menuNode =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="max-h-60 overflow-y-auto rounded-2xl bg-white/95 backdrop-blur-xl p-1.5 shadow-[0_18px_38px_-10px_rgba(17,17,19,0.24)] ring-1 ring-[#111113]/12 space-y-0.5"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-[#8E8E93]">—</div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors duration-150 cursor-pointer ${
                      isSelected
                        ? 'bg-[#FEF08A] text-[#111113] font-semibold'
                        : 'text-[#111113] hover:bg-[#FEF08A]/85'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {opt.meta && (
                      <span className="shrink-0 text-[11px] text-[#686D76] tabular-nums">
                        {opt.meta}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        onClick={handleToggle}
        className={`flex w-full items-center justify-between gap-2 rounded-2xl bg-white/90 hover:bg-white px-3.5 py-2 text-xs text-[#111113] ring-1 ring-[#111113]/12 shadow-2xs transition cursor-pointer ${buttonClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {showLeadingIcon && (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-4 w-4 shrink-0 text-[#686D76]"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path
                d="M3 7l9 6 9-6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className={`h-4 w-4 shrink-0 text-[#686D76] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        >
          <path
            d="M5 7.5L10 12.5L15 7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {menuNode}
    </div>
  );
};