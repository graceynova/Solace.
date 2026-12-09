import React, { useEffect, useMemo, useState } from 'react';
import { CategoryIconBadge } from '../components/CategoryIconBadge';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction } from '../types/finance';
import { shiftYearMonth } from '../utils/analyticsCalc';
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
        ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
        : ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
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
    <div className="space-y-6 pb-24 lg:pb-8">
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
              className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
            >
              + {t(lang, 'addTransaction')}
            </button>
          </div>
        </div>
      </SmoothReveal>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 rounded-3xl bg-white p-3.5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4 min-w-0">
          {/* แถบเลื่อนดูเดือนย้อนหลัง / วันนี้ / เดือนถัดไป บนปฏิทินใหญ่ */}
          <div className="flex items-center justify-between gap-2 pb-1">
            <h2 className="text-base sm:text-lg text-[#18181B] truncate">
              {monthLabel}
            </h2>

            <div className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                aria-label={lang === 'th' ? 'เดือนก่อนหน้า' : 'Previous month'}
                className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8 flex items-center justify-center text-xs transition cursor-pointer"
              >
                ←
              </button>

              <button
                type="button"
                onClick={handleJumpToday}
                className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8 px-3 py-1.5 text-xs transition cursor-pointer"
              >
                {lang === 'th' ? 'วันนี้' : 'Today'}
              </button>

              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                aria-label={lang === 'th' ? 'เดือนถัดไป' : 'Next month'}
                className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8 flex items-center justify-center text-xs transition cursor-pointer"
              >
                →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs text-[#71717A]">
            {weekdayHeaders.map((wd, i) => (
              <div key={`${wd}-${i}`} className="py-1 min-w-0">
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
                    className="min-h-[62px] sm:min-h-[82px]"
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

              const pastOrTodayFillClass = isToday
                ? 'bg-[#2B1E29] text-white ring-[#2B1E29]'
                : hasExpense
                  ? 'bg-[#F59BB8] text-[#18181B] ring-[#F59BB8] hover:brightness-98'
                  : hasLoggedOnlyNoSpend
                    ? 'bg-[#9BB664] text-[#18181B] ring-[#9BB664] hover:brightness-98'
                    : 'bg-[#F3F2EE] text-[#3F3F46] hover:bg-[#EAE8E2] ring-[#18181B]/6';

              const futureCellClass =
                'bg-[#F3F2EE]/80 text-[#3F3F46] hover:bg-[#EAE8E2] ring-[#18181B]/6';

              const selectedRingClass = isSelected
                ? 'ring-2 ring-[#18181B] ring-offset-1 sm:ring-offset-2 ring-offset-white'
                : '';

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(cell.iso!)}
                  className={`min-h-[62px] sm:min-h-[82px] h-auto w-full min-w-0 overflow-hidden rounded-xl sm:rounded-2xl px-1 py-1.5 sm:p-2 text-left flex flex-col justify-between gap-1 transition cursor-pointer ring-1 ${
                    isFuture ? futureCellClass : pastOrTodayFillClass
                  } ${selectedRingClass}`}
                >
                  <div className="flex items-start justify-between gap-0.5 w-full min-w-0">
                    <span
                      style={{ fontSize: 'clamp(11px, 2.8vw, 13px)' }}
                      className="leading-none"
                    >
                      {cell.day}
                    </span>

                    {isFuture && (hasExpense || hasLoggedOnlyNoSpend) && (
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        {hasExpense ? (
                          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[#F59BB8] ring-1 ring-black/15" />
                        ) : (
                          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[#9BB664] ring-1 ring-black/15" />
                        )}
                      </span>
                    )}
                  </div>

                  {/* ยอดรายรับรวมและรายจ่ายรวมของวันนั้น (Wrap คลุมครบทุกตัวเลขบนมือถือและคอม) */}
                  <div
                    style={{
                      fontSize: 'clamp(9px, 2.25vw, 12px)',
                      lineHeight: 1.18,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }}
                    className="w-full min-w-0 space-y-0.5 whitespace-normal"
                  >
                    {summary && summary.income > 0 && (
                      <div
                        className={
                          isToday ? 'text-emerald-300' : 'text-[#15803D]'
                        }
                      >
                        +{formatMoney(summary.income, currency, locale)}
                      </div>
                    )}
                    {summary && summary.expense > 0 && (
                      <div
                        className={
                          isToday ? 'text-rose-300' : 'text-[#9F1239]'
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

          <div className="flex flex-wrap items-center gap-3 sm:gap-4 pt-1 text-[11px] text-[#71717A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-[#F59BB8]" />
              <span>{lang === 'th' ? 'ใช้จ่ายแล้ว (Spend)' : 'Logged'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-[#9BB664]" />
              <span>{lang === 'th' ? 'ไม่มียอดจ่าย (No spend)' : 'No spend'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-[#2B1E29]" />
              <span>{lang === 'th' ? 'วันนี้ (Today)' : 'Today'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex items-center gap-0.5">
                <span className="h-2 w-2 rounded-full bg-[#F59BB8]" />
                <span className="h-2 w-2 rounded-full bg-[#9BB664]" />
              </span>
              <span>
                {lang === 'th' ? 'จุดมุม = วันที่ล่วงหน้า' : 'Corner dot = Upcoming'}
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
                  className={`rounded-2xl px-3 py-2 text-xs transition cursor-pointer ring-1 ${
                    isSelectedDayMarkedNoSpend
                      ? 'bg-[#9BB664] text-[#18181B] ring-[#9BB664]'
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
                className="rounded-2xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer"
              >
                + {lang === 'th' ? 'เพิ่มรายการวันนี้' : 'Log Day'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-2xl bg-[#F7F7F6] p-3.5">
              <p className="text-xs text-[#71717A]">{t(lang, 'income')}</p>
              <p className="text-base text-[#16A34A] mt-0.5">
                +{formatMoney(selectedDayInfo.income, currency, locale)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F7F7F6] p-3.5">
              <p className="text-xs text-[#71717A]">{t(lang, 'expense')}</p>
              <p className="text-base text-[#E11D48] mt-0.5">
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