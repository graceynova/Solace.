import React, { useEffect, useMemo, useState } from 'react';
import { CategoryIconBadge } from '../components/CategoryIconBadge';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction } from '../types/finance';
import { shiftYearMonth } from '../utils/analyticsCalc';
import {
  CALENDAR_COLORS_UPDATED_EVENT,
  CalendarThemeColors,
  getReadableCalendarTextColor,
  isDarkHexColor,
  loadCalendarColors,
  resetCalendarColors,
  saveCalendarColors,
} from '../utils/calendarColors';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';
import { FirstDayOfWeekOption, loadAppPreferences } from '../utils/preferences';

export const NO_SPEND_DATES_STORAGE_KEY = 'grace_finance_no_spend_dates_v1';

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

function formatCompactMobileMoney(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 10_000) {
    return `${Math.round(abs / 1_000)}k`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(Math.round(abs));
}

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

  const [firstDayOfWeek, setFirstDayOfWeek] = useState<FirstDayOfWeekOption>(
    () => loadAppPreferences().firstDayOfWeek
  );

  // สีปฏิทินที่ผู้ใช้เลือกเอง (Logged, No spend, Today)
  const [calColors, setCalColors] = useState<CalendarThemeColors>(() =>
    loadCalendarColors(activeProfile.id)
  );
  const [colorPickerOpen, setColorPickerOpen] = useState<boolean>(false);
  // โหมดขยายช่องปฏิทินบนมือถือสำหรับดูยอดเต็มทุกหลัก
  const [mobileWideMode, setMobileWideMode] = useState<boolean>(false);

  useEffect(() => {
    setCalColors(loadCalendarColors(activeProfile.id));
    const syncColors = () => {
      setCalColors(loadCalendarColors(activeProfile.id));
    };
    window.addEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncColors);
    window.addEventListener('storage', syncColors);
    return () => {
      window.removeEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncColors);
      window.removeEventListener('storage', syncColors);
    };
  }, [activeProfile.id]);

  const handleUpdateCalendarColor = (
    key: keyof CalendarThemeColors,
    hex: string
  ) => {
    const next = { ...calColors, [key]: hex };
    setCalColors(next);
    saveCalendarColors(activeProfile.id, next);
  };

  const handleResetCalendarColors = () => {
    const next = resetCalendarColors(activeProfile.id);
    setCalColors(next);
  };

  useEffect(() => {
    const syncPrefs = () => {
      setFirstDayOfWeek(loadAppPreferences().firstDayOfWeek);
    };
    window.addEventListener('gf-preferences-updated', syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('gf-preferences-updated', syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayStr);
  const [selectedActionTx, setSelectedActionTx] =
    useState<FinanceTransaction | null>(null);
  const [noSpendDates, setNoSpendDates] = useState<string[]>(() =>
    loadNoSpendDates(activeProfile.id)
  );

  useEffect(() => {
    setNoSpendDates(loadNoSpendDates(activeProfile.id));
    const syncNoSpend = () => {
      setNoSpendDates(loadNoSpendDates(activeProfile.id));
    };
    window.addEventListener('storage', syncNoSpend);
    window.addEventListener('gf-no-spend-updated', syncNoSpend);
    return () => {
      window.removeEventListener('storage', syncNoSpend);
      window.removeEventListener('gf-no-spend-updated', syncNoSpend);
    };
  }, [activeProfile.id]);

  const handleToggleNoSpendDate = (isoDate: string) => {
    const exists = noSpendDates.includes(isoDate);
    const next = exists
      ? noSpendDates.filter((d) => d !== isoDate)
      : [...noSpendDates, isoDate];
    setNoSpendDates(next);
    saveNoSpendDates(activeProfile.id, next);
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
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    [firstDayOfWeek]
  );

  const monthLabel = useMemo(() => {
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

  const earliestLoggedDate = useMemo(() => {
    let minIso = '';
    for (const tx of profileTx) {
      if (!minIso || tx.date < minIso) minIso = tx.date;
    }
    for (const d of noSpendDates) {
      if (!minIso || d < minIso) minIso = d;
    }
    return minIso;
  }, [profileTx, noSpendDates]);

  const { dailySummaryMap, monthlyTotals } = useMemo(() => {
    const map = new Map<
      string,
      {
        income: number;
        expense: number;
        count: number;
        items: FinanceTransaction[];
      }
    >();

    let monthIncome = 0;
    let monthExpense = 0;

    for (const tx of profileTx) {
      if (!tx.date.startsWith(`${selectedYearMonth}-`)) continue;
      const prev = map.get(tx.date) || {
        income: 0,
        expense: 0,
        count: 0,
        items: [],
      };
      if (tx.type === 'income') {
        prev.income += tx.baseAmount;
        monthIncome += tx.baseAmount;
      }
      if (tx.type === 'expense') {
        prev.expense += tx.baseAmount;
        monthExpense += tx.baseAmount;
      }
      prev.count += 1;
      prev.items.push(tx);
      map.set(tx.date, prev);
    }

    return {
      dailySummaryMap: map,
      monthlyTotals: {
        income: monthIncome,
        expense: monthExpense,
        balance: monthIncome - monthExpense,
      },
    };
  }, [profileTx, selectedYearMonth]);

  const calendarCells = useMemo(() => {
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({ day: d, iso });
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
  const isViewingCurrentMonth = selectedYearMonth === todayStr.slice(0, 7);

  const selectedModalMeta = useMemo(() => {
    if (!selectedActionTx) {
      return {
        categoryName: '',
        categoryIcon: undefined,
        categoryColor: undefined,
        accountName: '',
      };
    }
    const catInfo = categoryInfoById.get(selectedActionTx.categoryId);
    const categoryName =
      selectedActionTx.type === 'transfer'
        ? t(lang, 'transfer')
        : catInfo?.name || selectedActionTx.categoryId;
    const fromAcc = accountNameById.get(selectedActionTx.accountId) || '';
    const toAcc = selectedActionTx.toAccountId
      ? accountNameById.get(selectedActionTx.toAccountId) || ''
      : '';
    const accountName =
      selectedActionTx.type === 'transfer'
        ? `${fromAcc} → ${toAcc}`
        : fromAcc;

    return {
      categoryName,
      categoryIcon: catInfo?.iconValue,
      categoryColor: catInfo?.color,
      accountName,
    };
  }, [selectedActionTx, categoryInfoById, accountNameById, lang]);

  return (
    <div className="space-y-5 pb-28 lg:pb-8">
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name} • {monthLabel}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {lang === 'th' ? 'ปฏิทินธุรกรรม' : 'Calendar'}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'รองรับการบันทึกรายการย้อนหลังและล่วงหน้า'
                : 'Past or future dates supported'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-40">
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
              onClick={() => handleOpenAdd(activeDateValue)}
              className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              + {t(lang, 'addTransaction')}
            </button>
          </div>
        </div>
      </SmoothReveal>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 rounded-3xl bg-white p-3.5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-3.5 min-w-0">
          {/* แถบหัวปฏิทิน: มือถือจัดชื่อเดือน+ลูกศรกึ่งกลาง / คอมและ iPad จัดชื่อเดือน+ลูกศรชิดซ้ายและ Colors ชิดขวา */}
          <div className="pt-0.5">
            {/* Mobile Header (< 768px): [↔ Wide]  ---  [‹ เดือน ปี ›]  ---  [🎨 Colors] */}
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1.5 md:hidden">
              <button
                type="button"
                onClick={() => setMobileWideMode((prev) => !prev)}
                className={`rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer whitespace-nowrap ring-1 ${
                  mobileWideMode
                    ? 'bg-[#18181B] text-white ring-[#18181B]'
                    : 'bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                {mobileWideMode
                  ? lang === 'th'
                    ? 'พอดีจอ'
                    : 'Fit'
                  : lang === 'th'
                    ? '↔ ขยาย'
                    : '↔ Wide'}
              </button>

              <div className="min-w-0 flex flex-col items-center justify-center">
                <div className="inline-flex items-center justify-center gap-1 max-w-full">
                  <button
                    type="button"
                    onClick={() => handleStepMonth(-1)}
                    aria-label={
                      lang === 'th' ? 'เดือนก่อนหน้า' : 'Previous month'
                    }
                    className="h-7 w-7 rounded-full bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm leading-none transition cursor-pointer shrink-0"
                  >
                    ‹
                  </button>

                  <button
                    type="button"
                    onClick={handleJumpToday}
                    title={
                      lang === 'th'
                        ? 'แตะเพื่อกลับไปวันนี้'
                        : 'Tap to jump to Today'
                    }
                    className="px-1 text-sm font-medium text-[#18181B] truncate hover:opacity-75 transition cursor-pointer"
                  >
                    {monthLabel}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStepMonth(1)}
                    aria-label={lang === 'th' ? 'เดือนถัดไป' : 'Next month'}
                    className="h-7 w-7 rounded-full bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm leading-none transition cursor-pointer shrink-0"
                  >
                    ›
                  </button>
                </div>

                {!isViewingCurrentMonth && (
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="mt-1 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2 py-0.5 text-[10px] text-[#52525B] ring-1 ring-[#18181B]/10 cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'th' ? 'กลับไปวันนี้' : 'Today'}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setColorPickerOpen((prev) => !prev)}
                aria-label={lang === 'th' ? 'ปรับสีปฏิทิน' : 'Calendar colors'}
                className={`rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer whitespace-nowrap ring-1 ${
                  colorPickerOpen
                    ? 'bg-[#18181B] text-white ring-[#18181B]'
                    : 'bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สี' : 'Colors'}
              </button>
            </div>

            {/* Desktop & iPad Header (≥ 768px): [‹ เดือน ปี ›] ชิดมุมซ้ายบน + [🎨 Colors] ชิดมุมขวาบน */}
            <div className="hidden md:flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => handleStepMonth(-1)}
                  aria-label={
                    lang === 'th' ? 'เดือนก่อนหน้า' : 'Previous month'
                  }
                  className="h-7 w-7 rounded-full bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm leading-none transition cursor-pointer shrink-0"
                >
                  ‹
                </button>

                <button
                  type="button"
                  onClick={handleJumpToday}
                  title={
                    lang === 'th'
                      ? 'แตะเพื่อกลับไปวันนี้'
                      : 'Tap to jump to Today'
                  }
                  className="px-1.5 text-lg font-medium text-[#18181B] truncate hover:opacity-75 transition cursor-pointer"
                >
                  {monthLabel}
                </button>

                <button
                  type="button"
                  onClick={() => handleStepMonth(1)}
                  aria-label={lang === 'th' ? 'เดือนถัดไป' : 'Next month'}
                  className="h-7 w-7 rounded-full bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm leading-none transition cursor-pointer shrink-0"
                >
                  ›
                </button>

                {!isViewingCurrentMonth && (
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="ml-1 rounded-full bg-white hover:bg-[#F7F7F6] px-2.5 py-1 text-[11px] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer whitespace-nowrap transition"
                  >
                    {lang === 'th' ? 'วันนี้' : 'Today'}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setColorPickerOpen((prev) => !prev)}
                aria-label={lang === 'th' ? 'ปรับสีปฏิทิน' : 'Calendar colors'}
                className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer whitespace-nowrap ring-1 shrink-0 ${
                  colorPickerOpen
                    ? 'bg-[#18181B] text-white ring-[#18181B]'
                    : 'bg-white hover:bg-[#F7F7F6] text-[#52525B] hover:text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีปฏิทิน' : 'Colors'}
              </button>
            </div>
          </div>

          {/* แผงปรับสีปฏิทิน (Preview สีเป็นวงกลมทั้งหมด) */}
          {colorPickerOpen && (
            <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'logged', label: 'Logged' },
                    { key: 'noSpend', label: 'No spend' },
                    { key: 'today', label: 'Today' },
                  ] as Array<{ key: keyof CalendarThemeColors; label: string }>
                ).map((item) => (
                  <label
                    key={item.key}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer"
                  >
                    <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0">
                      <input
                        type="color"
                        value={calColors[item.key]}
                        onChange={(e) =>
                          handleUpdateCalendarColor(item.key, e.target.value)
                        }
                        aria-label={`Color for ${item.label}`}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      <span
                        style={{ backgroundColor: calColors[item.key] }}
                        className="block h-full w-full rounded-full"
                      />
                    </span>
                    <span className="text-[#18181B] whitespace-nowrap">
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={handleResetCalendarColors}
                className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer whitespace-nowrap"
              >
                {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
              </button>
            </div>
          )}

          {/* Calendar Grid Wrapper */}
          <div
            className={
              mobileWideMode ? 'overflow-x-auto -mx-1 px-1 pb-1.5' : ''
            }
          >
            <div
              className={
                mobileWideMode
                  ? 'min-w-[600px] sm:min-w-0 space-y-2'
                  : 'space-y-1.5 sm:space-y-2'
              }
            >
              {/* หัวตารางวัน (Mon–Sun / Sun–Sat) แสดงเฉพาะตัวหนังสือ */}
              <div className="grid grid-cols-7 gap-1 sm:gap-2 py-1 text-center text-[11px] sm:text-xs font-medium text-[#71717A]">
                {weekdayHeaders.map((wd, i) => (
                  <div key={`${wd}-${i}`} className="min-w-0">
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-2 tabular-nums">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return (
                      <div
                        key={`blank-${idx}`}
                        className="min-h-[66px] sm:min-h-[82px]"
                      />
                    );
                  }

                  const summary = dailySummaryMap.get(cell.iso);
                  const isSelected = cell.iso === activeDateValue;
                  const isToday = cell.iso === todayStr;
                  const isFuture = cell.iso > todayStr;

                  const hasExpense = Boolean(summary && summary.expense > 0);
                  const isMarkedNoSpend = noSpendDates.includes(cell.iso);
                  const isAutoPastNoSpend = Boolean(
                    cell.iso < todayStr &&
                      earliestLoggedDate &&
                      cell.iso >= earliestLoggedDate &&
                      !hasExpense
                  );
                  const hasLoggedOnlyNoSpend = Boolean(
                    !hasExpense &&
                      (isMarkedNoSpend ||
                        isAutoPastNoSpend ||
                        (summary && summary.count > 0))
                  );

                  let customBg: string | undefined;
                  if (!isFuture) {
                    if (isToday) customBg = calColors.today;
                    else if (hasExpense) customBg = calColors.logged;
                    else if (hasLoggedOnlyNoSpend) customBg = calColors.noSpend;
                  }

                  const hasCustomBg = Boolean(customBg);
                  const cellTextColor = customBg
                    ? getReadableCalendarTextColor(customBg)
                    : '#3F3F46';
                  const cellIsDark = customBg
                    ? isDarkHexColor(customBg)
                    : false;

                  const selectedRingClass = isSelected
                    ? 'ring-2 ring-[#18181B] ring-offset-1 sm:ring-offset-2 ring-offset-white'
                    : '';

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedDayIso(cell.iso!)}
                      style={
                        hasCustomBg
                          ? {
                              backgroundColor: customBg,
                              color: cellTextColor,
                              borderColor: customBg,
                            }
                          : undefined
                      }
                      className={`min-h-[66px] sm:min-h-[82px] w-full min-w-0 overflow-hidden rounded-xl sm:rounded-2xl ${
                        mobileWideMode ? 'p-2' : 'px-0.5 py-1.5 sm:p-2'
                      } text-center flex flex-col items-center justify-start gap-1 transition cursor-pointer ring-1 ${
                        hasCustomBg
                          ? 'ring-black/5 hover:brightness-95'
                          : 'bg-[#F3F2EE]/85 text-[#3F3F46] hover:bg-[#EAE8E2] ring-[#18181B]/6'
                      } ${selectedRingClass}`}
                    >
                      <div className="relative w-full flex items-center justify-center">
                        <span className="text-xs sm:text-sm font-medium leading-none">
                          {cell.day}
                        </span>

                        {isFuture && (hasExpense || hasLoggedOnlyNoSpend) && (
                          <span
                            style={{
                              backgroundColor: hasExpense
                                ? calColors.logged
                                : calColors.noSpend,
                            }}
                            className="absolute right-0.5 top-0 h-2 w-2 rounded-full ring-1 ring-black/15"
                          />
                        )}
                      </div>

                      {/* Mobile Fit Mode: แสดงตัวเลขกระชับอ่านง่าย */}
                      {!mobileWideMode && (
                        <div className="sm:hidden w-full min-w-0 space-y-0.5 text-[9.5px] leading-tight tracking-[-0.04em] text-center">
                          {summary && summary.income > 0 && (
                            <div
                              className={`whitespace-nowrap font-medium ${
                                cellIsDark
                                  ? 'text-emerald-200'
                                  : 'text-[#14532D]'
                              }`}
                            >
                              +{formatCompactMobileMoney(summary.income)}
                            </div>
                          )}
                          {summary && summary.expense > 0 && (
                            <div
                              className={`whitespace-nowrap font-medium ${
                                cellIsDark ? 'text-rose-200' : 'text-[#881337]'
                              }`}
                            >
                              -{formatCompactMobileMoney(summary.expense)}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mobile Wide Mode & Tablet/Desktop: แสดงตัวเลขเต็มครบทุกหลัก */}
                      <div
                        style={{
                          fontSize: 'clamp(10px, 1.05vw, 11.5px)',
                          lineHeight: 1.2,
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                        }}
                        className={`${
                          mobileWideMode ? 'block' : 'hidden sm:block'
                        } w-full min-w-0 space-y-0.5 text-center whitespace-normal`}
                      >
                        {summary && summary.income > 0 && (
                          <div
                            className={
                              cellIsDark ? 'text-emerald-200' : 'text-[#15803D]'
                            }
                          >
                            +{formatMoney(summary.income, currency, locale)}
                          </div>
                        )}
                        {summary && summary.expense > 0 && (
                          <div
                            className={
                              cellIsDark ? 'text-rose-200' : 'text-[#9F1239]'
                            }
                          >
                            -{formatMoney(summary.expense, currency, locale)}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* สรุปยอดรายเดือน: Expenses, Income และ Balance */}
          <div className="pt-3 border-t border-[#18181B]/8 space-y-1.5 px-1 text-xs sm:text-sm tabular-nums">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <div className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-[#52525B]">
                  {lang === 'th' ? 'รายจ่าย:' : 'Expenses:'}
                </span>
                <span className="font-medium text-[#E11D48]">
                  {formatMoney(monthlyTotals.expense, currency, locale)}
                </span>
              </div>

              <div className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-[#52525B]">
                  {lang === 'th' ? 'รายรับ:' : 'Income:'}
                </span>
                <span className="font-medium text-[#16A34A]">
                  {formatMoney(monthlyTotals.income, currency, locale)}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-[#52525B]">
                {lang === 'th' ? 'คงเหลือสุทธิ:' : 'Balance:'}
              </span>
              <span
                className={`font-semibold ${
                  monthlyTotals.balance > 0
                    ? 'text-[#16A34A]'
                    : monthlyTotals.balance < 0
                      ? 'text-[#E11D48]'
                      : 'text-[#18181B]'
                }`}
              >
                {monthlyTotals.balance < 0
                  ? `-${formatMoney(
                      Math.abs(monthlyTotals.balance),
                      currency,
                      locale
                    )}`
                  : monthlyTotals.balance > 0
                    ? `+${formatMoney(monthlyTotals.balance, currency, locale)}`
                    : formatMoney(0, currency, locale)}
              </span>
            </div>
          </div>

          {/* คำอธิบายสถานะสีปฏิทิน */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 pt-1 px-1 text-[11px] text-[#71717A]">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.logged }}
                className="h-3 w-3 rounded-full ring-1 ring-black/10"
              />
              <span>{lang === 'th' ? 'ใช้จ่ายแล้ว (Spend)' : 'Logged'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.noSpend }}
                className="h-3 w-3 rounded-full ring-1 ring-black/10"
              />
              <span>
                {lang === 'th' ? 'ไม่มียอดจ่าย (No spend)' : 'No spend'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.today }}
                className="h-3 w-3 rounded-full ring-1 ring-black/10"
              />
              <span>{lang === 'th' ? 'วันนี้ (Today)' : 'Today'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex items-center gap-0.5">
                <span
                  style={{ backgroundColor: calColors.logged }}
                  className="h-2 w-2 rounded-full"
                />
                <span
                  style={{ backgroundColor: calColors.noSpend }}
                  className="h-2 w-2 rounded-full"
                />
              </span>
              <span>
                {lang === 'th'
                  ? 'จุดมุม = วันที่ล่วงหน้า'
                  : 'Corner dot = Upcoming'}
              </span>
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-[#71717A] tabular-nums">
                {activeDateValue}
              </p>
              <h2 className="text-lg text-[#18181B]">
                {lang === 'th' ? 'รายการประจำวัน' : 'Daily Transactions'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isSelectedDayFuture && selectedDayInfo.expense <= 0 && (
                <button
                  type="button"
                  onClick={() => handleToggleNoSpendDate(activeDateValue)}
                  style={
                    isSelectedDayMarkedNoSpend
                      ? {
                          backgroundColor: calColors.noSpend,
                          color: getReadableCalendarTextColor(
                            calColors.noSpend
                          ),
                        }
                      : undefined
                  }
                  className={`rounded-2xl px-3 py-2 text-xs transition cursor-pointer ring-1 whitespace-nowrap ${
                    isSelectedDayMarkedNoSpend
                      ? 'ring-black/10'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-[#18181B]/10'
                  }`}
                >
                  {isSelectedDayMarkedNoSpend
                    ? lang === 'th'
                      ? '✓ ไม่มียอดจ่าย'
                      : '✓ No spend'
                    : lang === 'th'
                      ? 'บันทึกไม่มียอดจ่าย'
                      : 'Mark no spend'}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleOpenAdd(activeDateValue)}
                className="rounded-2xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                + {lang === 'th' ? 'เพิ่มรายการวันนี้' : 'Log Day'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-2xl bg-[#F7F7F6] p-3.5 min-w-0">
              <p className="text-xs text-[#71717A]">{t(lang, 'income')}</p>
              <p className="text-sm sm:text-base text-[#16A34A] mt-0.5 truncate">
                +{formatMoney(selectedDayInfo.income, currency, locale)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F7F7F6] p-3.5 min-w-0">
              <p className="text-xs text-[#71717A]">{t(lang, 'expense')}</p>
              <p className="text-sm sm:text-base text-[#E11D48] mt-0.5 truncate">
                -{formatMoney(selectedDayInfo.expense, currency, locale)}
              </p>
            </div>
          </div>

          {selectedDayInfo.items.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] p-6 text-center text-xs text-[#71717A] space-y-2">
              <p>
                {isSelectedDayMarkedNoSpend
                  ? lang === 'th'
                    ? 'บันทึกวันที่ไม่มียอดใช้จ่ายเรียบร้อยแล้ว'
                    : 'Marked as a no-spend day'
                  : lang === 'th'
                    ? 'ไม่มีรายการธุรกรรมในวันที่เลือก'
                    : 'No transactions on this date'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#18181B]/8 tabular-nums">
              {selectedDayInfo.items.map((tx) => {
                const catInfo = categoryInfoById.get(tx.categoryId);
                const catLabel =
                  tx.type === 'transfer'
                    ? t(lang, 'transfer')
                    : catInfo?.name || tx.categoryId;
                const accName = accountNameById.get(tx.accountId) || '';
                const toAccName = tx.toAccountId
                  ? accountNameById.get(tx.toAccountId) || ''
                  : '';
                const accountLine =
                  tx.type === 'transfer'
                    ? `${accName} → ${toAccName}`
                    : accName ||
                      (lang === 'th'
                        ? 'ไม่ผูกบัญชีส่วนตัว'
                        : 'Unbound account');

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedActionTx(tx)}
                    className="w-full py-3 px-1.5 rounded-xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-3 text-left text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <CategoryIconBadge
                        iconValue={
                          tx.type === 'transfer' ? '⇄' : catInfo?.iconValue
                        }
                        color={
                          tx.type === 'transfer' ? '#18181B' : catInfo?.color
                        }
                        label={catLabel}
                        size="sm"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[#18181B] truncate">
                          {tx.note || catLabel}
                        </p>
                        <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                          {accountLine}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={
                          tx.type === 'income'
                            ? 'text-[#16A34A]'
                            : tx.type === 'expense'
                              ? 'text-[#E11D48]'
                              : 'text-[#18181B]'
                        }
                      >
                        {tx.type === 'income'
                          ? '+'
                          : tx.type === 'expense'
                            ? '-'
                            : ''}
                        {formatMoney(tx.amount, tx.currency, locale)}
                      </span>
                      <p className="text-[10px] text-[#71717A] mt-0.5">
                        {tx.date}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Pop-up เลือก Edit หรือ Delete เมื่อคลิกที่แถวรายการ */}
      <TransactionRowActionModal
        tx={selectedActionTx}
        lang={lang}
        currency={currency}
        categoryName={selectedModalMeta.categoryName}
        categoryIcon={selectedModalMeta.categoryIcon}
        categoryColor={selectedModalMeta.categoryColor}
        accountName={selectedModalMeta.accountName}
        onClose={() => setSelectedActionTx(null)}
        onEdit={(targetTx) => onEditTransaction?.(targetTx)}
        onDelete={deleteTransaction}
      />
    </div>
  );
};