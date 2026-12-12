import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryIconBadge } from '../components/CategoryIconBadge';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction } from '../types/finance';
import {
  CALENDAR_COLORS_UPDATED_EVENT,
  CalendarThemeColors,
  getReadableCalendarTextColor,
  loadCalendarColors,
  resetCalendarColors,
  saveCalendarColors,
} from '../utils/calendarColors';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';
import { loadAppPreferences } from '../utils/preferences';

export const NO_SPEND_DATES_STORAGE_KEY = 'grace_finance_no_spend_dates_v1';
const FIRST_DAY_STORAGE_KEY = 'grace_finance_calendar_first_day_v1';
const DOUBLE_TAP_WINDOW_MS = 360;

export function loadNoSpendDates(profileId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(
      `${NO_SPEND_DATES_STORAGE_KEY}_${profileId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export function saveNoSpendDates(profileId: string, dates: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${NO_SPEND_DATES_STORAGE_KEY}_${profileId}`,
      JSON.stringify(dates)
    );
    window.dispatchEvent(new Event('gf-no-spend-updated'));
  } catch {
    // ignore storage quota errors
  }
}

function loadFirstDayOfWeek(): 0 | 1 {
  if (typeof window === 'undefined') return 0;
  try {
    return window.localStorage.getItem(FIRST_DAY_STORAGE_KEY) === '1' ? 1 : 0;
  } catch {
    return 0;
  }
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = (ym || '').split('-');
  const yr = Number(yStr) || new Date().getFullYear();
  const mo = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(yr, mo - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = (hex || '').replace('#', '').trim();
  if (cleaned.length !== 6) return `rgba(24, 24, 27, ${alpha})`;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) {
    return `rgba(24, 24, 27, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getCurrencySymbolShort(code: string): string {
  const upper = (code || 'THB').toUpperCase();
  if (upper === 'THB') return '฿';
  if (upper === 'USD') return '$';
  if (upper === 'EUR') return '€';
  if (upper === 'GBP') return '£';
  if (upper === 'JPY') return '¥';
  return `${upper} `;
}

function formatCellMoney(
  amount: number,
  currency: string,
  mode: 'mobile' | 'compact' | 'full'
): string {
  const sym = getCurrencySymbolShort(currency);
  const abs = Math.abs(amount);

  if (mode === 'mobile') {
    if (abs >= 1_000_000) {
      return `${sym}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (abs >= 1_000) {
      const kVal = abs / 1_000;
      const formattedK =
        kVal >= 100
          ? String(Math.round(kVal))
          : kVal >= 10
            ? kVal.toFixed(0)
            : kVal.toFixed(1).replace(/\.0$/, '');
      return `${sym}${formattedK}k`;
    }
    return `${sym}${Math.round(abs)}`;
  }

  if (mode === 'compact') {
    if (abs >= 1_000_000) {
      return `${sym}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (abs >= 10_000) {
      return `${sym}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return `${sym}${Math.round(abs).toLocaleString('en-US')}`;
  }

  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.005;
  return `${sym}${abs.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

const ChromeBinderRingUnit: React.FC<{ idSuffix: string }> = ({ idSuffix }) => {
  const chromeGradId = `chrome-ring-grad-${idSuffix}`;
  const chromeSheenId = `chrome-ring-sheen-${idSuffix}`;
  const holeGradId = `chrome-hole-grad-${idSuffix}`;
  const dropShadowId = `chrome-drop-shadow-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 32 58"
      className="w-[24px] sm:w-[27px] xl:w-[30px] h-[44px] sm:h-[49px] xl:h-[54px] overflow-visible shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={chromeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#3F3F46" />
          <stop offset="16%" stopColor="#D4D4D8" />
          <stop offset="32%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#E4E4E7" />
          <stop offset="64%" stopColor="#27272A" />
          <stop offset="78%" stopColor="#A1A1AA" />
          <stop offset="92%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#52525B" />
        </linearGradient>

        <linearGradient id={chromeSheenId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#18181B" stopOpacity="0.45" />
          <stop offset="20%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="48%" stopColor="#18181B" stopOpacity="0.28" />
          <stop offset="75%" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#09090B" stopOpacity="0.55" />
        </linearGradient>

        <radialGradient id={holeGradId} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#09090B" />
          <stop offset="68%" stopColor="#18181B" />
          <stop offset="88%" stopColor="#52525B" />
          <stop offset="100%" stopColor="#D4D4D8" />
        </radialGradient>

        <filter id={dropShadowId} x="-35%" y="-20%" width="180%" height="150%">
          <feDropShadow
            dx="1.5"
            dy="3"
            stdDeviation="2.2"
            floodColor="#18181B"
            floodOpacity="0.26"
          />
        </filter>
      </defs>

      <circle
        cx="16"
        cy="45"
        r="8.8"
        fill="#FFFFFF"
        stroke="#D4D4D8"
        strokeWidth="1"
      />
      <circle cx="16" cy="45" r="7.2" fill={`url(#${holeGradId})`} />

      <rect
        x="13.5"
        y="12"
        width="8.5"
        height="35"
        rx="4.25"
        fill="rgba(24, 24, 27, 0.14)"
        transform="skewX(-6)"
      />

      <g filter={`url(#${dropShadowId})`}>
        <rect
          x="11"
          y="3"
          width="10"
          height="43"
          rx="5"
          fill={`url(#${chromeGradId})`}
          stroke="#27272A"
          strokeWidth="0.6"
        />
        <rect
          x="11.4"
          y="3.4"
          width="9.2"
          height="42.2"
          rx="4.6"
          fill={`url(#${chromeSheenId})`}
        />
        <rect
          x="13.3"
          y="6.5"
          width="1.7"
          height="35"
          rx="0.85"
          fill="#FFFFFF"
          opacity="0.92"
        />
        <path
          d="M16.8 18.5 C18.2 21, 18.4 25.5, 16.7 28"
          stroke="#18181B"
          strokeWidth="1.2"
          strokeLinecap="round"
          fill="none"
          opacity="0.55"
        />
      </g>
    </svg>
  );
};

const ChromeSixRingBinding: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute -top-[20px] sm:-top-[23px] xl:-top-[25px] inset-x-0 z-20"
    >
      <div className="flex items-end justify-between px-5 sm:px-10 lg:px-12 xl:px-16">
        <div className="flex items-end gap-3.5 sm:gap-7 lg:gap-8 xl:gap-11">
          <ChromeBinderRingUnit idSuffix="l1" />
          <ChromeBinderRingUnit idSuffix="l2" />
          <ChromeBinderRingUnit idSuffix="l3" />
        </div>

        <div className="flex items-end gap-3.5 sm:gap-7 lg:gap-8 xl:gap-11">
          <ChromeBinderRingUnit idSuffix="r1" />
          <ChromeBinderRingUnit idSuffix="r2" />
          <ChromeBinderRingUnit idSuffix="r3" />
        </div>
      </div>
    </div>
  );
};

interface CalendarPageProps {
  onOpenAddModal?: (defaultDate?: string) => void;
  onOpenAddTransaction?: (defaultDate?: string) => void;
  onEditTransaction?: (tx: FinanceTransaction) => void;
}

export const CalendarPage: React.FC<CalendarPageProps> = ({
  onOpenAddModal,
  onOpenAddTransaction,
  onEditTransaction,
}) => {
  const {
    state,
    activeProfile,
    selectedYearMonth,
    setSelectedYearMonth,
    deleteTransaction,
  } = useFinance();

  const handleOpenAdd = (defaultDate?: string) => {
    if (typeof onOpenAddModal === 'function') {
      onOpenAddModal(defaultDate);
    } else if (typeof onOpenAddTransaction === 'function') {
      onOpenAddTransaction(defaultDate);
    }
  };

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayStr);
  const [noSpendDates, setNoSpendDates] = useState<string[]>(() =>
    loadNoSpendDates(activeProfile.id)
  );
  const [firstDayOfWeek, setFirstDayOfWeek] = useState<0 | 1>(() =>
    loadFirstDayOfWeek()
  );
  const [calendarColors, setCalendarColors] = useState<CalendarThemeColors>(
    () => loadCalendarColors(activeProfile.id)
  );
  const [includeFutureBills, setIncludeFutureBills] = useState<boolean>(
    () => loadAppPreferences().includeFutureBills
  );
  const [colorPanelOpen, setColorPanelOpen] = useState<boolean>(false);
  const [selectedDetailTx, setSelectedDetailTx] =
    useState<FinanceTransaction | null>(null);

  const lastTapRef = useRef<{ iso: string; time: number } | null>(null);

  useEffect(() => {
    setNoSpendDates(loadNoSpendDates(activeProfile.id));
    setCalendarColors(loadCalendarColors(activeProfile.id));
    setIncludeFutureBills(loadAppPreferences().includeFutureBills);

    const syncNoSpend = () => {
      setNoSpendDates(loadNoSpendDates(activeProfile.id));
    };
    const syncColors = () => {
      setCalendarColors(loadCalendarColors(activeProfile.id));
    };
    const syncPrefs = () => {
      setIncludeFutureBills(loadAppPreferences().includeFutureBills);
    };

    window.addEventListener('storage', syncNoSpend);
    window.addEventListener('storage', syncPrefs);
    window.addEventListener('gf-no-spend-updated', syncNoSpend);
    window.addEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncColors);
    window.addEventListener('gf-preferences-updated', syncPrefs);
    return () => {
      window.removeEventListener('storage', syncNoSpend);
      window.removeEventListener('storage', syncPrefs);
      window.removeEventListener('gf-no-spend-updated', syncNoSpend);
      window.removeEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncColors);
      window.removeEventListener('gf-preferences-updated', syncPrefs);
    };
  }, [activeProfile.id]);

  const handleDayCellPress = (isoDate: string) => {
    const now = Date.now();
    const prevTap = lastTapRef.current;

    setSelectedDayIso(isoDate);

    if (
      prevTap &&
      prevTap.iso === isoDate &&
      now - prevTap.time <= DOUBLE_TAP_WINDOW_MS
    ) {
      lastTapRef.current = null;
      handleOpenAdd(isoDate);
      return;
    }

    lastTapRef.current = { iso: isoDate, time: now };
  };

  const handleToggleNoSpendDate = (isoDate: string) => {
    const exists = noSpendDates.includes(isoDate);
    const next = exists
      ? noSpendDates.filter((d) => d !== isoDate)
      : [...noSpendDates, isoDate];
    setNoSpendDates(next);
    saveNoSpendDates(activeProfile.id, next);
  };

  const handleToggleFirstDay = () => {
    const next: 0 | 1 = firstDayOfWeek === 0 ? 1 : 0;
    setFirstDayOfWeek(next);
    try {
      window.localStorage.setItem(FIRST_DAY_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleUpdateColor = (key: keyof CalendarThemeColors, hex: string) => {
    const next = { ...calendarColors, [key]: hex };
    setCalendarColors(next);
    saveCalendarColors(activeProfile.id, next);
  };

  const handleResetColors = () => {
    const next = resetCalendarColors(activeProfile.id);
    setCalendarColors(next);
  };

  const activeDateValue = useMemo(() => {
    if (selectedDayIso && selectedDayIso.startsWith(`${selectedYearMonth}-`)) {
      return selectedDayIso;
    }
    if (todayStr.startsWith(`${selectedYearMonth}-`)) {
      return todayStr;
    }
    return `${selectedYearMonth}-01`;
  }, [selectedDayIso, selectedYearMonth, todayStr]);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) return;
    setSelectedDayIso(nextDate);
    const nextYM = nextDate.slice(0, 7);
    if (nextYM && nextYM !== selectedYearMonth) {
      setSelectedYearMonth(nextYM);
    }
  };

  const handleStepMonth = (delta: number) => {
    const nextYM = shiftYearMonth(selectedYearMonth, delta);
    setSelectedYearMonth(nextYM);
    if (todayStr.startsWith(`${nextYM}-`)) {
      setSelectedDayIso(todayStr);
    } else {
      setSelectedDayIso(`${nextYM}-01`);
    }
  };

  const handleJumpToday = () => {
    const todayYM = todayStr.slice(0, 7);
    setSelectedYearMonth(todayYM);
    setSelectedDayIso(todayStr);
  };

  const [yearStr, monthStr] = selectedYearMonth.split('-');
  const yearNum = Number(yearStr) || new Date().getFullYear();
  const monthNum = Number(monthStr) || new Date().getMonth() + 1;
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const rawFirstWeekday = new Date(yearNum, monthNum - 1, 1).getDay();
  const leadingBlanks =
    firstDayOfWeek === 1 ? (rawFirstWeekday + 6) % 7 : rawFirstWeekday;

  const weekdayHeaders = useMemo(
    () =>
      firstDayOfWeek === 1
        ? ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
        : ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    [firstDayOfWeek]
  );

  const monthOnlyLabel = useMemo(() => {
    const d = new Date(yearNum, monthNum - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long' });
  }, [yearNum, monthNum, locale]);

  const monthFullLabel = useMemo(() => {
    const d = new Date(yearNum, monthNum - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [yearNum, monthNum, locale]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of state.accounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [state.accounts]);

  const categoryInfoById = useMemo(() => {
    const map = new Map<
      string,
      { name: string; iconValue?: string; color?: string }
    >();
    for (const cat of state.categories) {
      const label =
        (lang === 'en' && cat.nameEn ? cat.nameEn : cat.name) || cat.id;
      map.set(cat.id, {
        name: label,
        iconValue: (cat as any).iconValue,
        color: cat.color,
      });
    }
    return map;
  }, [state.categories, lang]);

  const profileTx = useMemo(
    () => state.transactions.filter((tx) => tx.profileId === activeProfile.id),
    [state.transactions, activeProfile.id]
  );

  const dailySummaryMap = useMemo(() => {
    const map = new Map<
      string,
      {
        income: number;
        expense: number;
        count: number;
        items: FinanceTransaction[];
      }
    >();

    for (const tx of profileTx) {
      if (!tx.date.startsWith(`${selectedYearMonth}-`)) continue;
      const prev = map.get(tx.date) || {
        income: 0,
        expense: 0,
        count: 0,
        items: [],
      };
      if (tx.type === 'income') prev.income += tx.baseAmount;
      if (tx.type === 'expense') prev.expense += tx.baseAmount;
      prev.count += 1;
      prev.items.push(tx);
      map.set(tx.date, prev);
    }

    return map;
  }, [profileTx, selectedYearMonth]);

  // คำนวณยอดสรุปรายเดือน (Income / Expense / Balance) โดยอิงตามการตั้งค่า Include Future bills
  const monthlyTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const [isoDate, dayStat] of dailySummaryMap.entries()) {
      if (!includeFutureBills && isoDate > todayStr) continue;
      income += dayStat.income;
      expense += dayStat.expense;
    }
    return { income, expense, balance: income - expense };
  }, [dailySummaryMap, includeFutureBills, todayStr]);

  const calendarCells = useMemo(() => {
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      for (let i = 0; i < 7 - remainder; i += 1) {
        cells.push({ day: null, iso: null });
      }
    }
    return cells;
  }, [leadingBlanks, daysInMonth, yearNum, monthNum]);

  const selectedDayInfo = dailySummaryMap.get(activeDateValue) || {
    income: 0,
    expense: 0,
    count: 0,
    items: [],
  };

  const isSelectedDayFuture = activeDateValue > todayStr;
  const isSelectedDayMarkedNoSpend = noSpendDates.includes(activeDateValue);

  const selectedDetailMeta = useMemo(() => {
    if (!selectedDetailTx) {
      return {
        categoryName: '',
        categoryIcon: undefined,
        categoryColor: undefined,
        accountName: '',
      };
    }
    const catInfo = categoryInfoById.get(selectedDetailTx.categoryId);
    const categoryName =
      selectedDetailTx.type === 'transfer'
        ? t(lang, 'transfer')
        : catInfo?.name ||
          (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized');
    const fromAcc = accountNameById.get(selectedDetailTx.accountId) || '';
    const toAcc = selectedDetailTx.toAccountId
      ? accountNameById.get(selectedDetailTx.toAccountId) || ''
      : '';
    const accountName =
      selectedDetailTx.type === 'transfer'
        ? `${fromAcc} → ${toAcc}`
        : fromAcc;

    return {
      categoryName,
      categoryIcon: catInfo?.iconValue,
      categoryColor: catInfo?.color,
      accountName,
    };
  }, [selectedDetailTx, categoryInfoById, accountNameById, lang]);

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* Header Bar */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name} • {monthFullLabel}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {lang === 'th' ? 'ปฏิทินธุรกรรม' : 'Calendar'}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'แตะ 2 ครั้งที่ช่องวันที่เพื่อเพิ่มรายการ · รองรับย้อนหลังและล่วงหน้า'
                : 'Double-tap any date cell to add a transaction · Past or future supported'}
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <div className="w-36 shrink-0">
              <MinimalDatePicker
                value={activeDateValue}
                onChange={handleDateChange}
                mode="date"
                lang={lang}
                align="right"
                ariaLabel="Date"
                buttonClassName="bg-[#F7F7F6]"
              />
            </div>

            <button
              type="button"
              onClick={handleJumpToday}
              className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-3.5 py-2 text-xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {lang === 'th' ? 'วันนี้' : 'Today'}
            </button>

            <button
              type="button"
              onClick={() => handleOpenAdd(activeDateValue)}
              className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              + {t(lang, 'addTransaction')}
            </button>
          </div>
        </div>
      </SmoothReveal>

      {/* ==================== 2 COLUMNS ON DESKTOP & IPAD LANDSCAPE (8:4) | 1 COLUMN ON MOBILE & IPAD PORTRAIT ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-5 sm:pt-6">
        {/* Left Column (8/12 on lg+): White Editorial Chrome-Binder Calendar */}
        <SmoothReveal
          delayMs={getStaggerDelay(1)}
          immediate
          className="lg:col-span-8 min-w-0"
        >
          <div className="relative">
            <ChromeSixRingBinding />

            <div
              style={{
                backgroundColor: '#FFFFFF',
                boxShadow:
                  '0 18px 40px -18px rgba(24, 24, 27, 0.14), 0 4px 0 0 #EBEBEB, 0 8px 0 -1px #DFDFE2',
              }}
              className="relative z-10 rounded-[26px] sm:rounded-[30px] ring-1 ring-[#18181B]/10 px-2.5 sm:px-5 pt-9 sm:pt-10 pb-4 sm:pb-5 space-y-3"
            >
              {/* หัวปฏิทิน */}
              <div className="flex flex-col gap-2.5">
                {/* Mobile Header (< sm) */}
                <div className="sm:hidden space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <button
                      type="button"
                      onClick={() => handleStepMonth(-1)}
                      aria-label="Previous month"
                      className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm transition cursor-pointer shrink-0"
                    >
                      ←
                    </button>

                    <div className="text-center min-w-0">
                      <h2 className="text-2xl leading-none tracking-tight text-[#18181B] font-semibold">
                        {monthOnlyLabel}
                      </h2>
                      <p className="text-[11px] tracking-[0.16em] text-[#71717A] mt-1 tabular-nums">
                        {yearNum}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStepMonth(1)}
                      aria-label="Next month"
                      className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm transition cursor-pointer shrink-0"
                    >
                      →
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleFirstDay}
                      className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-[10px] transition cursor-pointer whitespace-nowrap"
                    >
                      {firstDayOfWeek === 0 ? 'SUN–SAT' : 'MON–SUN'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setColorPanelOpen((prev) => !prev)}
                      aria-label="Customize calendar colors"
                      className={`h-6 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[10px] transition cursor-pointer ${
                        colorPanelOpen
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/10'
                      }`}
                    >
                      <span className="flex items-center gap-0.5">
                        <span
                          style={{ backgroundColor: calendarColors.logged }}
                          className="h-2 w-2 rounded-full"
                        />
                        <span
                          style={{ backgroundColor: calendarColors.noSpend }}
                          className="h-2 w-2 rounded-full"
                        />
                      </span>
                      <span>{lang === 'th' ? 'สีปฏิทิน' : 'Colors'}</span>
                    </button>
                  </div>
                </div>

                {/* Tablet & Desktop Header (sm+) */}
                <div className="hidden sm:grid grid-cols-3 items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleFirstDay}
                      title={
                        lang === 'th'
                          ? 'สลับวันเริ่มต้นสัปดาห์'
                          : 'Toggle start of week'
                      }
                      className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-[11px] transition cursor-pointer whitespace-nowrap"
                    >
                      {firstDayOfWeek === 0 ? 'SUN–SAT' : 'MON–SUN'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setColorPanelOpen((prev) => !prev)}
                      aria-label="Customize calendar colors"
                      title={
                        lang === 'th' ? 'ปรับสีสถานะปฏิทิน' : 'Calendar Colors'
                      }
                      className={`h-7 w-7 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
                        colorPanelOpen
                          ? 'bg-white text-[#18181B] ring-2 ring-[#18181B]'
                          : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                      }`}
                    >
                      <span className="flex items-center gap-0.5">
                        <span
                          style={{ backgroundColor: calendarColors.logged }}
                          className="h-2 w-2 rounded-full"
                        />
                        <span
                          style={{ backgroundColor: calendarColors.noSpend }}
                          className="h-2 w-2 rounded-full"
                        />
                      </span>
                    </button>
                  </div>

                  <div className="text-center">
                    <h2 className="text-3xl lg:text-[32px] xl:text-[36px] leading-none tracking-tight text-[#18181B] font-semibold">
                      {monthOnlyLabel}
                    </h2>
                    <p className="text-[11px] tracking-[0.16em] text-[#71717A] mt-1 tabular-nums">
                      {yearNum}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleStepMonth(-1)}
                      aria-label="Previous month"
                      className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm transition cursor-pointer"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepMonth(1)}
                      aria-label="Next month"
                      className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm transition cursor-pointer"
                    >
                      →
                    </button>
                  </div>
                </div>

                {colorPanelOpen && (
                  <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3.5">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="color"
                          value={calendarColors.logged}
                          onChange={(e) =>
                            handleUpdateColor('logged', e.target.value)
                          }
                          className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <span className="text-[#52525B]">
                          {lang === 'th' ? 'สีวันใช้จ่าย' : 'Spend'}
                        </span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="color"
                          value={calendarColors.noSpend}
                          onChange={(e) =>
                            handleUpdateColor('noSpend', e.target.value)
                          }
                          className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <span className="text-[#52525B]">
                          {lang === 'th' ? 'สีวันไม่จ่าย' : 'No spend'}
                        </span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="color"
                          value={calendarColors.today}
                          onChange={(e) =>
                            handleUpdateColor('today', e.target.value)
                          }
                          className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <span className="text-[#52525B]">
                          {lang === 'th' ? 'สีวันนี้' : 'Today'}
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={handleResetColors}
                      className="rounded-xl bg-white hover:bg-[#EFEFEE] px-2.5 py-1 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/10 cursor-pointer"
                    >
                      {lang === 'th' ? 'รีเซ็ตสีเดิม' : 'Reset'}
                    </button>
                  </div>
                )}
              </div>

              {/* ตารางปฏิทิน 7 คอลัมน์: ขนาดตัวเลขค่าเงินเท่ากับเลขวันที่ในช่อง (10.5px บนมือถือ / 12px บน sm+) */}
              <div className="border-t border-l border-[#E4E4E7] rounded-sm overflow-hidden tabular-nums">
                <div className="grid grid-cols-7">
                  {weekdayHeaders.map((wd) => (
                    <div
                      key={wd}
                      className="border-r border-b border-[#E4E4E7] px-1 py-1.5 text-[9.5px] sm:text-[11px] font-medium tracking-wider text-[#52525B] text-center bg-white"
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7">
                  {calendarCells.map((cell, idx) => {
                    if (!cell.day || !cell.iso) {
                      return (
                        <div
                          key={`blank-${idx}`}
                          className="min-h-[64px] sm:min-h-[78px] lg:min-h-[80px] xl:min-h-[88px] border-r border-b border-[#E4E4E7] bg-[#FAFAFA]"
                        />
                      );
                    }

                    const summary = dailySummaryMap.get(cell.iso);
                    const isSelected = cell.iso === activeDateValue;
                    const isToday = cell.iso === todayStr;
                    const isFuture = cell.iso > todayStr;

                    const hasExpense = Boolean(summary && summary.expense > 0);
                    const isMarkedNoSpend = noSpendDates.includes(cell.iso);
                    const hasLoggedOnlyNoSpend = Boolean(
                      !hasExpense &&
                        (isMarkedNoSpend || (summary && summary.count > 0))
                    );

                    const dayNumStr = String(cell.day).padStart(2, '0');

                    let cellBgColor = '#FFFFFF';
                    let dayNumberColor = '#18181B';
                    let incomeTextColor = '#15803D';
                    let expenseTextColor = '#BE123C';

                    if (isToday) {
                      cellBgColor = calendarColors.today;
                      const readable = getReadableCalendarTextColor(
                        calendarColors.today
                      );
                      dayNumberColor = readable;
                      incomeTextColor =
                        readable === '#FFFFFF' ? '#86EFAC' : '#15803D';
                      expenseTextColor =
                        readable === '#FFFFFF' ? '#FDA4AF' : '#BE123C';
                    } else if (!isFuture && hasExpense) {
                      cellBgColor = hexToRgba(calendarColors.logged, 0.22);
                    } else if (!isFuture && hasLoggedOnlyNoSpend) {
                      cellBgColor = hexToRgba(calendarColors.noSpend, 0.28);
                    }

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => handleDayCellPress(cell.iso!)}
                        title={
                          lang === 'th'
                            ? 'แตะ 2 ครั้งเพื่อเพิ่มรายการในวันนี้'
                            : 'Double-tap to add transaction'
                        }
                        style={{ backgroundColor: cellBgColor }}
                        className={`group relative min-h-[64px] sm:min-h-[78px] lg:min-h-[80px] xl:min-h-[88px] border-r border-b border-[#E4E4E7] p-1 sm:p-2 text-left flex flex-col justify-between transition cursor-pointer select-none touch-manipulation focus:outline-none ${
                          isSelected
                            ? 'ring-2 ring-inset ring-[#18181B] z-10'
                            : 'hover:brightness-[0.98]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-0.5 w-full">
                          <span
                            style={{ color: dayNumberColor }}
                            className="text-[10.5px] sm:text-xs font-medium leading-none tracking-tight"
                          >
                            {dayNumStr}
                          </span>

                          {isFuture && (hasExpense || hasLoggedOnlyNoSpend) && (
                            <span
                              style={{
                                backgroundColor: hasExpense
                                  ? calendarColors.logged
                                  : calendarColors.noSpend,
                              }}
                              className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full ring-1 ring-black/10 shrink-0 mt-0.5"
                            />
                          )}

                          {!isFuture && isMarkedNoSpend && !hasExpense && (
                            <span
                              style={{
                                color: isToday ? dayNumberColor : '#4D6B2A',
                              }}
                              className="hidden xl:inline text-[9px] uppercase tracking-wider opacity-85"
                            >
                              No spend
                            </span>
                          )}
                        </div>

                        {/* ตัวเลขค่าเงินขนาดเท่ากับเลขวันที่ในช่อง (text-[10.5px] sm:text-xs) */}
                        <div
                          className={`w-full space-y-0.5 pt-1 ${
                            isFuture && !includeFutureBills ? 'opacity-55' : ''
                          }`}
                        >
                          {summary && summary.income > 0 && (
                            <div
                              style={{ color: incomeTextColor }}
                              className="text-[10.5px] sm:text-xs font-medium leading-tight tracking-tighter sm:tracking-normal whitespace-nowrap overflow-hidden"
                            >
                              <span className="sm:hidden">
                                +
                                {formatCellMoney(
                                  summary.income,
                                  currency,
                                  'mobile'
                                )}
                              </span>
                              <span className="hidden sm:inline xl:hidden">
                                +
                                {formatCellMoney(
                                  summary.income,
                                  currency,
                                  'compact'
                                )}
                              </span>
                              <span className="hidden xl:inline">
                                +
                                {formatCellMoney(
                                  summary.income,
                                  currency,
                                  'full'
                                )}
                              </span>
                            </div>
                          )}

                          {summary && summary.expense > 0 && (
                            <div
                              style={{ color: expenseTextColor }}
                              className="text-[10.5px] sm:text-xs font-medium leading-tight tracking-tighter sm:tracking-normal whitespace-nowrap overflow-hidden"
                            >
                              <span className="sm:hidden">
                                -
                                {formatCellMoney(
                                  summary.expense,
                                  currency,
                                  'mobile'
                                )}
                              </span>
                              <span className="hidden sm:inline xl:hidden">
                                -
                                {formatCellMoney(
                                  summary.expense,
                                  currency,
                                  'compact'
                                )}
                              </span>
                              <span className="hidden xl:inline">
                                -
                                {formatCellMoney(
                                  summary.expense,
                                  currency,
                                  'full'
                                )}
                              </span>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* แถบ Legend + สรุปยอดรายเดือน (ซิงก์กับ Include Future bills อัตโนมัติ) */}
              <div className="space-y-2.5 pt-1 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#71717A]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        style={{
                          backgroundColor: hexToRgba(calendarColors.logged, 0.35),
                        }}
                        className="h-2.5 w-2.5 rounded-xs ring-1 ring-black/10"
                      />
                      <span>{lang === 'th' ? 'ใช้จ่ายแล้ว' : 'Spend'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        style={{
                          backgroundColor: hexToRgba(
                            calendarColors.noSpend,
                            0.42
                          ),
                        }}
                        className="h-2.5 w-2.5 rounded-xs ring-1 ring-black/10"
                      />
                      <span>{lang === 'th' ? 'ไม่มียอดจ่าย' : 'No spend'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        style={{ backgroundColor: calendarColors.today }}
                        className="h-2.5 w-2.5 rounded-xs ring-1 ring-black/10"
                      />
                      <span>{lang === 'th' ? 'วันนี้' : 'Today'}</span>
                    </span>
                  </div>

                  {!includeFutureBills && (
                    <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[10px] text-[#52525B] ring-1 ring-[#18181B]/10">
                      {lang === 'th'
                        ? 'ไม่รวมรายการล่วงหน้า (ถึงวันนี้)'
                        : 'Excl. future bills'}
                    </span>
                  )}
                </div>

                {/* สรุปยอดรายเดือน: Income + Expense + Balance */}
                <div className="rounded-2xl bg-[#F7F7F6] px-3 py-2.5 ring-1 ring-[#18181B]/6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] sm:text-xs">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'รายรับ' : 'Income'}
                    </span>
                    <span className="text-[#15803D] font-medium">
                      +{formatMoney(monthlyTotals.income, currency, locale)}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'รายจ่าย' : 'Expense'}
                    </span>
                    <span className="text-[#BE123C] font-medium">
                      -{formatMoney(monthlyTotals.expense, currency, locale)}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'คงเหลือ' : 'Balance'}
                    </span>
                    <span
                      className={`font-medium ${
                        monthlyTotals.balance >= 0
                          ? 'text-[#18181B]'
                          : 'text-[#BE123C]'
                      }`}
                    >
                      {monthlyTotals.balance >= 0 ? '+' : '-'}
                      {formatMoney(
                        Math.abs(monthlyTotals.balance),
                        currency,
                        locale
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </SmoothReveal>

        {/* Right Column (4/12 on lg+): Daily Transactions Card */}
        <SmoothReveal
          delayMs={getStaggerDelay(2)}
          immediate
          className="lg:col-span-4 min-w-0 lg:sticky lg:top-4"
        >
          <div className="rounded-[26px] sm:rounded-[30px] bg-white p-5 ring-1 ring-[#18181B]/10 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs text-[#71717A] tabular-nums">
                  {activeDateValue}
                </p>
                <h2 className="text-lg text-[#18181B]">
                  {lang === 'th' ? 'รายการประจำวัน' : 'Daily Transactions'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!isSelectedDayFuture && selectedDayInfo.expense <= 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleNoSpendDate(activeDateValue)}
                    style={
                      isSelectedDayMarkedNoSpend
                        ? {
                            backgroundColor: hexToRgba(
                              calendarColors.noSpend,
                              0.35
                            ),
                          }
                        : undefined
                    }
                    className={`rounded-2xl px-2.5 py-1.5 text-xs transition cursor-pointer ring-1 ${
                      isSelectedDayMarkedNoSpend
                        ? 'text-[#18181B] ring-[#18181B]/15'
                        : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-[#18181B]/10'
                    }`}
                  >
                    {isSelectedDayMarkedNoSpend
                      ? lang === 'th'
                        ? '✓ ไม่มียอดจ่าย'
                        : '✓ No spend'
                      : lang === 'th'
                        ? 'ไม่มียอดจ่าย'
                        : 'No spend'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleOpenAdd(activeDateValue)}
                  className="rounded-2xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
                >
                  + {lang === 'th' ? 'เพิ่มรายการ' : 'Log Day'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-2xl bg-[#F7F7F6] p-3">
                <p className="text-xs text-[#71717A]">{t(lang, 'income')}</p>
                <p className="text-sm sm:text-base text-[#16A34A] mt-0.5 truncate">
                  +{formatMoney(selectedDayInfo.income, currency, locale)}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F7F7F6] p-3">
                <p className="text-xs text-[#71717A]">{t(lang, 'expense')}</p>
                <p className="text-sm sm:text-base text-[#E11D48] mt-0.5 truncate">
                  -{formatMoney(selectedDayInfo.expense, currency, locale)}
                </p>
              </div>
            </div>

            {selectedDayInfo.items.length === 0 ? (
              <div className="rounded-2xl bg-[#F7F7F6] p-5 text-center text-xs text-[#71717A] space-y-1.5">
                <p>
                  {isSelectedDayMarkedNoSpend
                    ? lang === 'th'
                      ? 'บันทึกวันที่ไม่มียอดใช้จ่ายเรียบร้อยแล้ว'
                      : 'Marked as a no-spend day'
                    : lang === 'th'
                      ? 'ไม่มีรายการธุรกรรมในวันที่เลือก'
                      : 'No transactions on this date'}
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  {lang === 'th'
                    ? 'แตะ 2 ครั้งที่ช่องวันที่เพื่อเพิ่มรายการทันที'
                    : 'Double-tap any day cell to log quickly'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#18181B]/6 max-h-[380px] overflow-y-auto pr-0.5 tabular-nums">
                {selectedDayInfo.items.map((tx) => {
                  const catInfo = categoryInfoById.get(tx.categoryId);
                  const catLabel =
                    tx.type === 'transfer'
                      ? t(lang, 'transfer')
                      : catInfo?.name || tx.categoryId;
                  const accName = accountNameById.get(tx.accountId) || '';

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setSelectedDetailTx(tx)}
                      className="w-full py-2.5 px-1.5 rounded-2xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-2.5 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <CategoryIconBadge
                          iconValue={
                            tx.type === 'transfer' ? '⇄' : catInfo?.iconValue
                          }
                          color={
                            tx.type === 'transfer' ? '#1D4ED8' : catInfo?.color
                          }
                          label={catLabel}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-[#18181B] truncate">
                            {tx.note?.trim() || catLabel}
                          </p>
                          <p className="text-xs text-[#71717A] truncate mt-0.5">
                            {[catLabel, accName].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-medium ${
                            tx.type === 'income'
                              ? 'text-[#16A34A]'
                              : tx.type === 'expense'
                                ? 'text-[#E11D48]'
                                : 'text-[#1D4ED8]'
                          }`}
                        >
                          {tx.type === 'income'
                            ? '+'
                            : tx.type === 'expense'
                              ? '-'
                              : ''}
                          {formatMoney(tx.amount, tx.currency, locale)}
                        </p>
                        {tx.time && (
                          <p className="text-[10px] text-[#71717A] mt-0.5">
                            {tx.time.slice(0, 5)}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </SmoothReveal>
      </div>

      <TransactionRowActionModal
        tx={selectedDetailTx}
        lang={lang}
        currency={currency}
        categoryName={selectedDetailMeta.categoryName}
        categoryIcon={selectedDetailMeta.categoryIcon}
        categoryColor={selectedDetailMeta.categoryColor}
        accountName={selectedDetailMeta.accountName}
        onClose={() => setSelectedDetailTx(null)}
        onEdit={(targetTx) => onEditTransaction?.(targetTx)}
        onDelete={deleteTransaction}
      />
    </div>
  );
};