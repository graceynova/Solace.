import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LanguageCode } from '../types/finance';

export interface MinimalDatePickerProps {
  value: string; // 'YYYY-MM-DD' สำหรับ mode='date' หรือ 'YYYY-MM' สำหรับ mode='month' หรือ ''
  onChange: (nextValue: string) => void;
  mode?: 'date' | 'month';
  lang?: LanguageCode;
  placeholder?: string;
  allowClear?: boolean;
  clearLabel?: string;
  align?: 'left' | 'right';
  buttonClassName?: string;
  ariaLabel?: string;
}

const MONTHS_EN_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTHS_EN_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTHS_TH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

const MONTHS_TH_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const WEEKDAYS_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAYS_TH = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getTodayParts(): { year: number; month: number; day: number } {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(), // 0-11
    day: now.getDate(),
  };
}

function parseValueParts(
  value: string,
  mode: 'date' | 'month'
): { year: number; month: number; day?: number } | null {
  const trimmed = (value || '').trim();
  if (!trimmed) return null;

  if (mode === 'month') {
    const match = trimmed.match(/^(\d{4})-(\d{1,2})/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    if (
      !Number.isFinite(year) ||
      !Number.isFinite(month) ||
      month < 0 ||
      month > 11
    ) {
      return null;
    }
    return { year, month };
  }

  const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return { year, month, day };
}

function formatTriggerLabel(
  value: string,
  mode: 'date' | 'month',
  lang: LanguageCode,
  placeholder?: string
): string {
  const parsed = parseValueParts(value, mode);
  if (!parsed) {
    if (placeholder) return placeholder;
    if (mode === 'month') {
      return lang === 'th' ? 'เลือกเดือน' : 'Select month';
    }
    return lang === 'th' ? 'เลือกวันที่' : 'Select date';
  }

  const shortMonths = lang === 'th' ? MONTHS_TH_SHORT : MONTHS_EN_SHORT;
  if (mode === 'month') {
    return `${shortMonths[parsed.month]} ${parsed.year}`;
  }
  return `${pad2(parsed.day || 1)} ${shortMonths[parsed.month]} ${parsed.year}`;
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const cells: CalendarCell[] = [];

  const prevMonthDate = new Date(year, month - 1, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    cells.push({
      iso: `${prevYear}-${pad2(prevMonth + 1)}-${pad2(d)}`,
      day: d,
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: `${year}-${pad2(month + 1)}-${pad2(d)}`,
      day: d,
      inCurrentMonth: true,
    });
  }

  const nextMonthDate = new Date(year, month + 1, 1);
  const nextYear = nextMonthDate.getFullYear();
  const nextMonth = nextMonthDate.getMonth();
  const targetLen = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < targetLen) {
    cells.push({
      iso: `${nextYear}-${pad2(nextMonth + 1)}-${pad2(nextDay)}`,
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

export const MinimalDatePicker: React.FC<MinimalDatePickerProps> = ({
  value,
  onChange,
  mode = 'date',
  lang = 'th',
  placeholder,
  allowClear = false,
  clearLabel,
  align = 'left',
  buttonClassName = '',
  ariaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  const today = useMemo(() => getTodayParts(), []);
  const todayIso = `${today.year}-${pad2(today.month + 1)}-${pad2(today.day)}`;
  const todayMonthIso = `${today.year}-${pad2(today.month + 1)}`;

  const parsedValue = useMemo(() => parseValueParts(value, mode), [value, mode]);

  const [viewYear, setViewYear] = useState<number>(
    parsedValue?.year ?? today.year
  );
  const [viewMonth, setViewMonth] = useState<number>(
    parsedValue?.month ?? today.month
  );
  const [quickMonthSelect, setQuickMonthSelect] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    const base = parseValueParts(value, mode);
    setViewYear(base?.year ?? today.year);
    setViewMonth(base?.month ?? today.month);
    setQuickMonthSelect(false);
  }, [open, value, mode, today.year, today.month]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const monthGrid = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const shortMonths = lang === 'th' ? MONTHS_TH_SHORT : MONTHS_EN_SHORT;
  const fullMonths = lang === 'th' ? MONTHS_TH_FULL : MONTHS_EN_FULL;
  const weekdays = lang === 'th' ? WEEKDAYS_TH : WEEKDAYS_EN;

  const displayLabel = formatTriggerLabel(value, mode, lang, placeholder);
  const hasValue = Boolean(parsedValue);

  const handlePrev = () => {
    if (mode === 'month' || quickMonthSelect) {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (mode === 'month' || quickMonthSelect) {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePickDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const handlePickMonth = (monthIdx: number) => {
    if (mode === 'month') {
      onChange(`${viewYear}-${pad2(monthIdx + 1)}`);
      setOpen(false);
      return;
    }
    setViewMonth(monthIdx);
    setQuickMonthSelect(false);
  };

  const handleSelectToday = () => {
    if (mode === 'month') {
      onChange(todayMonthIso);
    } else {
      onChange(todayIso);
    }
    setOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative inline-block w-full">
      {/* Trigger Button */}
      <button
        type="button"
        aria-label={ariaLabel || displayLabel}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full inline-flex items-center justify-between gap-1.5 rounded-2xl bg-white px-3 py-1.5 text-xs ring-1 ring-[#18181B]/10 hover:bg-[#FAFAFA] transition cursor-pointer tabular-nums ${
          hasValue ? 'text-[#18181B]' : 'text-[#71717A]'
        } ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="h-3.5 w-3.5 shrink-0 text-[#71717A]"
            aria-hidden="true"
          >
            <rect x="3.75" y="5" width="16.5" height="15.25" rx="2.5" />
            <path
              d="M3.75 9.75h16.5M8.25 3v3.25M15.75 3v3.25"
              strokeLinecap="round"
            />
          </svg>
          <span className="truncate">{displayLabel}</span>
        </span>

        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className={`h-3 w-3 shrink-0 text-[#71717A] transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        >
          <path
            d="M5.5 7.75 10 12.25l4.5-4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Mini Popover Calendar (z-[120] ให้อยู่เหนือการ์ดทุกชั้น) */}
      {open && (
        <div
          className={`absolute z-[120] mt-1.5 w-52 rounded-2xl bg-white p-2.5 ring-1 ring-[#18181B]/10 shadow-[0_16px_36px_-12px_rgba(24,24,27,0.24)] space-y-1.5 select-none ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{
            animation: 'minimalCalPop 180ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        >
          {/* Header: Month / Year + Nav Arrows */}
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous"
              className="h-6 w-6 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-[11px] transition cursor-pointer shrink-0"
            >
              ←
            </button>

            {mode === 'month' ? (
              <span className="text-[11px] text-[#18181B] tabular-nums">
                {viewYear}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setQuickMonthSelect((prev) => !prev)}
                className="rounded-full px-2 py-0.5 text-[11px] text-[#18181B] hover:bg-[#F7F7F6] transition cursor-pointer tabular-nums truncate"
              >
                {quickMonthSelect
                  ? String(viewYear)
                  : `${fullMonths[viewMonth]} ${viewYear}`}
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next"
              className="h-6 w-6 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-[11px] transition cursor-pointer shrink-0"
            >
              →
            </button>
          </div>

          {/* Body: Month Grid or Mini Day Grid */}
          {mode === 'month' || quickMonthSelect ? (
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {shortMonths.map((label, mIdx) => {
                const candidateMonth = `${viewYear}-${pad2(mIdx + 1)}`;
                const isSelected =
                  mode === 'month'
                    ? value === candidateMonth
                    : parsedValue?.year === viewYear &&
                      parsedValue?.month === mIdx;
                const isCurrentMonth =
                  today.year === viewYear && today.month === mIdx;

                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handlePickMonth(mIdx)}
                    className={`rounded-lg py-1 text-[10px] transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#18181B] text-white shadow-2xs'
                        : isCurrentMonth
                        ? 'bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/20'
                        : 'text-[#52525B] hover:bg-[#F7F7F6] hover:text-[#18181B]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-0.5">
              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-0.5 text-center text-[9px] text-[#A1A1AA]">
                {weekdays.map((wd, idx) => (
                  <span key={`${wd}-${idx}`} className="py-0.5">
                    {wd}
                  </span>
                ))}
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-0.5 text-center tabular-nums">
                {monthGrid.map((cell) => {
                  const isSelected = value === cell.iso;
                  const isToday = cell.iso === todayIso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handlePickDate(cell.iso)}
                      className={`h-6 w-full rounded-md text-[10px] flex items-center justify-center transition cursor-pointer ${
                        isSelected
                          ? 'bg-[#18181B] text-white shadow-2xs'
                          : isToday
                          ? 'bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/25'
                          : cell.inCurrentMonth
                          ? 'text-[#18181B] hover:bg-[#F7F7F6]'
                          : 'text-[#D4D4D8] hover:bg-[#F7F7F6] hover:text-[#71717A]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer Shortcuts */}
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#18181B]/8">
            <button
              type="button"
              onClick={handleSelectToday}
              className="rounded-md bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2 py-0.5 text-[10px] text-[#18181B] transition cursor-pointer"
            >
              {mode === 'month'
                ? lang === 'th'
                  ? 'เดือนนี้'
                  : 'This month'
                : lang === 'th'
                ? 'วันนี้'
                : 'Today'}
            </button>

            {allowClear ? (
              <button
                type="button"
                onClick={handleClear}
                className="rounded-md px-2 py-0.5 text-[10px] text-[#71717A] hover:text-[#18181B] hover:bg-[#F7F7F6] transition cursor-pointer"
              >
                {clearLabel || (lang === 'th' ? 'ทั้งหมด (All)' : 'All')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-0.5 text-[10px] text-[#71717A] hover:text-[#18181B] hover:bg-[#F7F7F6] transition cursor-pointer"
              >
                {lang === 'th' ? 'ปิด' : 'Close'}
              </button>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes minimalCalPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 6px, 0) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </div>
  );
};