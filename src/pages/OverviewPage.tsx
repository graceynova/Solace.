import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CategoryIconBadge } from '../components/CategoryIconBadge';
import {
  DonutCategoryItem,
  DonutSpendingChart,
} from '../components/charts/DonutSpendingChart';
import {
  DailyCumulativePoint,
  SpendingVsLastMonthChart,
} from '../components/charts/SpendingVsLastMonthChart';
import { DotMatrixMoney } from '../components/DotMatrixMoney';
import { HangingCardsSection } from '../components/HangingCardsSection';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { OverviewBioIdCard } from '../components/OverviewBioIdCard';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction } from '../types/finance';
import {
  CALENDAR_COLORS_UPDATED_EVENT,
  CalendarThemeColors,
  getReadableCalendarTextColor,
  loadCalendarColors,
} from '../utils/calendarColors';
import { DEFAULT_DONUT_PALETTE } from '../utils/chartColors';
import {
  calculateBudgetProgress,
  calculateCarryOverBeforeMonth,
  calculateMonthlyTotals,
  formatMoney,
  getPreviousMonthPrefix,
} from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';
import { loadNoSpendDates } from './CalendarPage';

interface OverviewPageProps {
  onOpenAddModal?: (defaultDate?: string) => void;
  onOpenAddTransaction?: (defaultDate?: string) => void;
  onEditTransaction?: (tx: FinanceTransaction) => void;
  onNavigate?: (tab: any) => void;
  onNavigateTab?: (tab: any) => void;
}

type KpiCardKey = 'budget' | 'income' | 'expense' | 'net';

interface KpiCardCustomStyle {
  bgImage?: string;
  textColor?: string;
}

const KPI_CUSTOM_STORAGE_KEY = 'grace_finance_overview_kpi_styles_v1';
const MAX_KPI_BG_BYTES = 4 * 1024 * 1024;

function loadKpiCustomStyles(
  profileId: string
): Partial<Record<KpiCardKey, KpiCardCustomStyle>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(
      `${KPI_CUSTOM_STORAGE_KEY}_${profileId}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveKpiCustomStyles(
  profileId: string,
  styles: Partial<Record<KpiCardKey, KpiCardCustomStyle>>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${KPI_CUSTOM_STORAGE_KEY}_${profileId}`,
      JSON.stringify(styles)
    );
  } catch {
    // ignore storage quota errors
  }
}

function buildSmoothCurvePath(
  values: number[],
  width: number,
  height: number,
  padX = 8,
  padY = 8
): string {
  if (values.length === 0) return '';
  if (values.length === 1) {
    const midY = height / 2;
    return `M ${padX} ${midY.toFixed(1)} L ${(width - padX).toFixed(1)} ${midY.toFixed(1)}`;
  }

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 1;
  const usableW = Math.max(10, width - padX * 2);
  const usableH = Math.max(10, height - padY * 2);

  const pts = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * usableW;
    const norm = (v - minVal) / span;
    const y = padY + (1 - norm) * usableH;
    return { x, y };
  });

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  onOpenAddModal,
  onOpenAddTransaction,
  onEditTransaction,
  onNavigate,
  onNavigateTab,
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

  const handleNavigate = (tab: string) => {
    if (typeof onNavigateTab === 'function') {
      onNavigateTab(tab);
    } else if (typeof onNavigate === 'function') {
      onNavigate(tab);
    }
  };

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  const [selectedActionTx, setSelectedActionTx] =
    useState<FinanceTransaction | null>(null);

  const [calColors, setCalColors] = useState<CalendarThemeColors>(() =>
    loadCalendarColors(activeProfile.id)
  );

  useEffect(() => {
    setCalColors(loadCalendarColors(activeProfile.id));
    const syncCalColors = () => {
      setCalColors(loadCalendarColors(activeProfile.id));
    };
    window.addEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncCalColors);
    window.addEventListener('storage', syncCalColors);
    return () => {
      window.removeEventListener(CALENDAR_COLORS_UPDATED_EVENT, syncCalColors);
      window.removeEventListener('storage', syncCalColors);
    };
  }, [activeProfile.id]);

  const [kpiStyles, setKpiStyles] = useState<
    Partial<Record<KpiCardKey, KpiCardCustomStyle>>
  >(() => loadKpiCustomStyles(activeProfile.id));
  const [editingKpiKey, setEditingKpiKey] = useState<KpiCardKey | null>(null);
  const [draftBgImage, setDraftBgImage] = useState<string>('');
  const [draftTextColor, setDraftTextColor] = useState<string>('#18181B');
  const [kpiEditNotice, setKpiEditNotice] = useState<string>('');

  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setKpiStyles(loadKpiCustomStyles(activeProfile.id));
  }, [activeProfile.id]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const openKpiCustomizer = (key: KpiCardKey) => {
    const existing = kpiStyles[key];
    const defaultText =
      key === 'income' || key === 'expense' ? '#FFFFFF' : '#18181B';
    setEditingKpiKey(key);
    setDraftBgImage(existing?.bgImage || '');
    setDraftTextColor(existing?.textColor || defaultText);
    setKpiEditNotice('');
  };

  const handleKpiPointerDown = (
    key: KpiCardKey,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if ((e.target as HTMLElement).closest('button')) return;
    longPressStartPosRef.current = { x: e.clientX, y: e.clientY };
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      openKpiCustomizer(key);
      longPressTimerRef.current = null;
    }, 520);
  };

  const handleKpiPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!longPressStartPosRef.current || longPressTimerRef.current === null) {
      return;
    }
    const dist = Math.hypot(
      e.clientX - longPressStartPosRef.current.x,
      e.clientY - longPressStartPosRef.current.y
    );
    if (dist > 10) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const cancelKpiLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartPosRef.current = null;
  };

  const handleKpiBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setKpiEditNotice(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพเท่านั้นครับ'
          : 'Please select an image file.'
      );
      return;
    }
    if (file.size > MAX_KPI_BG_BYTES) {
      setKpiEditNotice(
        lang === 'th'
          ? 'ขนาดรูปต้องไม่เกิน 4 MB ครับ'
          : 'Image size must be under 4 MB.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftBgImage(reader.result);
        setKpiEditNotice('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveKpiCustomStyle = () => {
    if (!editingKpiKey) return;
    const nextStyles: Partial<Record<KpiCardKey, KpiCardCustomStyle>> = {
      ...kpiStyles,
      [editingKpiKey]: {
        bgImage: draftBgImage || undefined,
        textColor: draftTextColor || undefined,
      },
    };
    setKpiStyles(nextStyles);
    saveKpiCustomStyles(activeProfile.id, nextStyles);
    setEditingKpiKey(null);
  };

  const handleResetKpiCustomStyle = () => {
    if (!editingKpiKey) return;
    const nextStyles = { ...kpiStyles };
    delete nextStyles[editingKpiKey];
    setKpiStyles(nextStyles);
    saveKpiCustomStyles(activeProfile.id, nextStyles);
    setEditingKpiKey(null);
  };

  const activeDateValue = useMemo(() => {
    if (todayStr.startsWith(`${selectedYearMonth}-`)) return todayStr;
    return `${selectedYearMonth}-01`;
  }, [todayStr, selectedYearMonth]);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) return;
    const nextYM = nextDate.slice(0, 7);
    if (nextYM && nextYM !== selectedYearMonth) {
      setSelectedYearMonth(nextYM);
    }
  };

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

  const [yearPartRaw, monthPartRaw] = selectedYearMonth.split('-');
  const yearNum = Number(yearPartRaw) || new Date().getFullYear();
  const monthNum = Number(monthPartRaw) || new Date().getMonth() + 1;

  const prevYearMonth = useMemo(
    () => getPreviousMonthPrefix(selectedYearMonth),
    [selectedYearMonth]
  );

  const monthNameLabel = useMemo(() => {
    const d = new Date(yearNum, monthNum - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long' });
  }, [yearNum, monthNum, locale]);

  const prevMonthNameLabel = useMemo(() => {
    const [py, pm] = prevYearMonth.split('-').map(Number);
    const d = new Date(py || yearNum, (pm || 1) - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long' });
  }, [prevYearMonth, yearNum, locale]);

  const daysInMonth = useMemo(
    () => new Date(yearNum, monthNum, 0).getDate(),
    [yearNum, monthNum]
  );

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

  const profileTransactions = useMemo(
    () => state.transactions.filter((tx) => tx.profileId === activeProfile.id),
    [state.transactions, activeProfile.id]
  );

  const carryOver = useMemo(
    () =>
      calculateCarryOverBeforeMonth(
        state.transactions,
        activeProfile.id,
        selectedYearMonth,
        activeProfile.carryOverEnabled
      ),
    [
      state.transactions,
      activeProfile.id,
      selectedYearMonth,
      activeProfile.carryOverEnabled,
    ]
  );

  const monthlyTotals = useMemo(
    () =>
      calculateMonthlyTotals(
        state.transactions,
        activeProfile.id,
        selectedYearMonth
      ),
    [state.transactions, activeProfile.id, selectedYearMonth]
  );

  const budgetSummaries = useMemo(
    () =>
      calculateBudgetProgress(
        state.budgets,
        state.transactions,
        activeProfile.id,
        selectedYearMonth
      ),
    [state.budgets, state.transactions, activeProfile.id, selectedYearMonth]
  );

  const overallBudgetStats = useMemo(() => {
    const totalExpenseBudget = budgetSummaries
      .filter((b) => b.budget.kind === 'expense')
      .reduce(
        (sum, b) =>
          sum +
          (Number(
            (b.budget as any).monthlyLimit ?? (b.budget as any).monthlyAmount
          ) || 0),
        0
      );

    const spentInMonth = monthlyTotals.expense;
    const leftBudget = totalExpenseBudget - spentInMonth;
    const usedPct =
      totalExpenseBudget > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((spentInMonth / totalExpenseBudget) * 100))
          )
        : 0;
    const isOver = totalExpenseBudget > 0 && spentInMonth > totalExpenseBudget;

    return {
      totalExpenseBudget,
      leftBudget,
      usedPct,
      isOver,
    };
  }, [budgetSummaries, monthlyTotals.expense]);

  const netMonthCurve = useMemo(() => {
    const dailyNet = new Map<number, number>();
    for (const tx of profileTransactions) {
      if (!tx.date.startsWith(`${selectedYearMonth}-`)) continue;
      const d = Number(tx.date.slice(8, 10)) || 1;
      if (tx.type === 'income') {
        dailyNet.set(d, (dailyNet.get(d) ?? 0) + tx.baseAmount);
      } else if (tx.type === 'expense') {
        dailyNet.set(d, (dailyNet.get(d) ?? 0) - tx.baseAmount);
      }
    }

    const isCurrentMonthToday = todayStr.startsWith(selectedYearMonth);
    const maxDay = isCurrentMonthToday
      ? Math.max(1, Number(todayStr.slice(8, 10)) || 1)
      : daysInMonth;

    let runningNet = 0;
    const series: number[] = [0];
    for (let d = 1; d <= maxDay; d++) {
      runningNet += dailyNet.get(d) ?? 0;
      series.push(runningNet);
    }

    const finalNet = monthlyTotals.income - monthlyTotals.expense;
    const pathD = buildSmoothCurvePath(series, 220, 48, 6, 6);

    return {
      finalNet,
      series,
      pathD,
      isSavingPositive: finalNet >= 0,
      todayDay: isCurrentMonthToday ? maxDay : null,
    };
  }, [
    profileTransactions,
    selectedYearMonth,
    todayStr,
    daysInMonth,
    monthlyTotals.income,
    monthlyTotals.expense,
  ]);

  const streakAndCalendar = useMemo(() => {
    const datesSet = new Set<string>([
      ...profileTransactions.map((tx) => tx.date),
      ...noSpendDates,
    ]);
    const expenseDatesSet = new Set<string>(
      profileTransactions
        .filter((tx) => tx.type === 'expense')
        .map((tx) => tx.date)
    );

    let earliestLoggedDate = '';
    datesSet.forEach((d) => {
      if (!earliestLoggedDate || d < earliestLoggedDate) {
        earliestLoggedDate = d;
      }
    });

    let streakDays = 0;
    const cursor = new Date(`${todayStr}T00:00:00`);
    for (let i = 0; i < 365; i++) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      const iso = `${y}-${m}-${d}`;
      const isNoSpendFallback =
        iso < todayStr &&
        Boolean(earliestLoggedDate) &&
        iso >= earliestLoggedDate &&
        !expenseDatesSet.has(iso);

      if (datesSet.has(iso) || isNoSpendFallback) {
        streakDays += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    const firstWeekday = new Date(yearNum, monthNum - 1, 1).getDay();
    const cells: Array<{
      day: number | null;
      iso: string | null;
      isLogged: boolean;
      isNoSpend: boolean;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({
        day: null,
        iso: null,
        isLogged: false,
        isNoSpend: false,
        isToday: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      const hasExpense = expenseDatesSet.has(iso);
      const isAutoPastNoSpend =
        iso < todayStr &&
        Boolean(earliestLoggedDate) &&
        iso >= earliestLoggedDate &&
        !hasExpense;
      const isNoSpend =
        !hasExpense &&
        (noSpendDates.includes(iso) ||
          isAutoPastNoSpend ||
          datesSet.has(iso));
      const isLogged = datesSet.has(iso) || isNoSpend;
      cells.push({
        day: d,
        iso,
        isLogged,
        isNoSpend,
        isToday: iso === todayStr,
      });
    }

    const loggedInMonthCount = cells.filter((c) => c.isLogged).length;
    const noSpendInMonthCount = cells.filter((c) => c.isNoSpend).length;

    return {
      streakDays,
      cells,
      loggedInMonthCount,
      noSpendInMonthCount,
    };
  }, [
    profileTransactions,
    noSpendDates,
    todayStr,
    yearNum,
    monthNum,
    daysInMonth,
  ]);

  const upcomingTransactions = useMemo(() => {
    return profileTransactions
      .filter((tx) => tx.date > todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);
  }, [profileTransactions, todayStr]);

  const spendingVsLastData = useMemo(() => {
    const daysInCurrent = daysInMonth;
    const [pyStr, pmStr] = prevYearMonth.split('-');
    const prevYearNum = Number(pyStr) || yearNum;
    const prevMonthNum = Number(pmStr) || 1;
    const daysInPrev = new Date(prevYearNum, prevMonthNum, 0).getDate();
    const maxDays = Math.max(daysInCurrent, daysInPrev);

    const isCurrentMonthToday = todayStr.startsWith(selectedYearMonth);
    const todayDayNum = isCurrentMonthToday
      ? Math.max(1, Number(todayStr.slice(8, 10)) || 1)
      : daysInCurrent;

    const currentDailyExpense = new Map<number, number>();
    const prevDailyExpense = new Map<number, number>();

    for (const tx of profileTransactions) {
      if (tx.type !== 'expense') continue;
      if (tx.date.startsWith(selectedYearMonth)) {
        const d = Number(tx.date.slice(8, 10)) || 1;
        currentDailyExpense.set(
          d,
          (currentDailyExpense.get(d) ?? 0) + tx.baseAmount
        );
      } else if (tx.date.startsWith(prevYearMonth)) {
        const d = Number(tx.date.slice(8, 10)) || 1;
        prevDailyExpense.set(
          d,
          (prevDailyExpense.get(d) ?? 0) + tx.baseAmount
        );
      }
    }

    let curCum = 0;
    let prevCum = 0;
    let curAtToday = 0;
    let prevAtToday = 0;
    const points: DailyCumulativePoint[] = [];

    for (let d = 1; d <= maxDays; d++) {
      prevCum += prevDailyExpense.get(d) ?? 0;
      if (d <= daysInCurrent) {
        curCum += currentDailyExpense.get(d) ?? 0;
      }
      if (d <= todayDayNum) {
        curAtToday = curCum;
        prevAtToday = prevCum;
      }
      points.push({
        day: d,
        currentMonthCum:
          d <= todayDayNum && d <= daysInCurrent ? curCum : null,
        lastMonthCum: d <= daysInPrev ? prevCum : prevCum,
      });
    }

    return {
      points,
      diffAtPoint: curAtToday - prevAtToday,
    };
  }, [
    daysInMonth,
    prevYearMonth,
    yearNum,
    todayStr,
    selectedYearMonth,
    profileTransactions,
  ]);

  const donutItems = useMemo<DonutCategoryItem[]>(() => {
    const map = new Map<string, number>();
    for (const tx of profileTransactions) {
      if (!tx.date.startsWith(selectedYearMonth)) continue;
      if (tx.type !== 'expense') continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + tx.baseAmount);
    }

    return Array.from(map.entries())
      .map(([catId, amount], idx) => {
        const cat = state.categories.find((c) => c.id === catId);
        return {
          id: catId,
          label:
            (lang === 'en' && cat?.nameEn ? cat.nameEn : cat?.name) || catId,
          amount,
          color:
            cat?.color && cat.color !== '#18181B'
              ? cat.color
              : DEFAULT_DONUT_PALETTE[idx % DEFAULT_DONUT_PALETTE.length],
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [profileTransactions, state.categories, selectedYearMonth, lang]);

  const recentTransactions = useMemo(() => {
    return [...profileTransactions]
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.id.localeCompare(a.id);
      })
      .slice(0, 5);
  }, [profileTransactions]);

  const formatCompactMoney = (val: number) => {
    const prefix = currency === 'THB' ? '฿' : '';
    if (Math.abs(val) >= 1_000_000) {
      return `${prefix}${(val / 1_000_000).toFixed(1)}M`;
    }
    if (Math.abs(val) >= 1_000) {
      return `${prefix}${(val / 1_000).toFixed(0)}k`;
    }
    return `${prefix}${Math.round(val)}`;
  };

  const vsLastSubtitleText = useMemo(() => {
    const absDiff = Math.abs(spendingVsLastData.diffAtPoint);
    if (absDiff < 0.01) {
      return lang === 'th'
        ? `เท่ากับ ${prevMonthNameLabel} ณ จุดนี้`
        : `Same as ${prevMonthNameLabel} at this point`;
    }
    const formattedDiff = formatMoney(absDiff, currency, locale);
    if (spendingVsLastData.diffAtPoint > 0) {
      return lang === 'th'
        ? `${formattedDiff} มากกว่า ${prevMonthNameLabel} ณ จุดนี้`
        : `${formattedDiff} more than ${prevMonthNameLabel} at this point`;
    }
    return lang === 'th'
      ? `${formattedDiff} น้อยกว่า ${prevMonthNameLabel} ณ จุดนี้`
      : `${formattedDiff} less than ${prevMonthNameLabel} at this point`;
  }, [
    spendingVsLastData.diffAtPoint,
    currency,
    locale,
    lang,
    prevMonthNameLabel,
  ]);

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
        : catInfo?.name ||
          (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized');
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

  const resolveKpiSurface = (
    key: KpiCardKey,
    defaultClass: string,
    defaultPrimaryColor: string,
    defaultMutedColor: string
  ) => {
    const custom = kpiStyles[key];
    const hasCustomBg = Boolean(custom?.bgImage);
    const primaryTextColor = custom?.textColor || defaultPrimaryColor;
    const secondaryTextColor = custom?.textColor
      ? custom.textColor
      : defaultMutedColor;

    const styleObj: React.CSSProperties = hasCustomBg
      ? {
          backgroundImage: `url(${custom!.bgImage})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          color: primaryTextColor,
        }
      : {
          color: primaryTextColor,
        };

    return {
      className: hasCustomBg
        ? 'gf-kpi-frosted relative overflow-hidden rounded-3xl p-5 flex flex-col justify-between space-y-3.5 select-none group'
        : `${defaultClass} relative overflow-hidden rounded-3xl p-5 flex flex-col justify-between space-y-3.5 select-none group`,
      style: styleObj,
      primaryTextColor,
      secondaryTextColor,
      hasCustomBg,
    };
  };

  const budgetKpiSurface = resolveKpiSurface(
    'budget',
    'gf-kpi-frosted',
    '#18181B',
    '#6E6E73'
  );
  const incomeKpiSurface = resolveKpiSurface(
    'income',
    'gf-gradient-green-peach',
    '#FFFFFF',
    'rgba(255, 255, 255, 0.85)'
  );
  const expenseKpiSurface = resolveKpiSurface(
    'expense',
    'gf-gradient-peach-coral',
    '#FFFFFF',
    'rgba(255, 255, 255, 0.85)'
  );
  const netKpiSurface = resolveKpiSurface(
    'net',
    'gf-kpi-frosted',
    '#18181B',
    '#6E6E73'
  );

  const expenseToIncomePct =
    monthlyTotals.income > 0
      ? `${Math.min(
          999,
          Math.round((monthlyTotals.expense / monthlyTotals.income) * 100)
        )}%`
      : '0%';

  return (
    <div className="space-y-6 pb-28 lg:pb-16">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1C1E]">
            {activeProfile.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E6E73] mt-1 tabular-nums">
            <span className="whitespace-nowrap">
              {monthNameLabel} {yearNum}
            </span>
            <span aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span>{t(lang, 'baseCurrency')}:</span>
              <strong className="text-[#1C1C1E]">
                <DotMatrixMoney value={currency === 'THB' ? '฿' : currency} />
              </strong>
            </span>
            <span aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span>{t(lang, 'carryOver')}:</span>
              <strong className="text-[#1C1C1E] whitespace-nowrap">
                <DotMatrixMoney
                  value={formatMoney(carryOver, currency, locale)}
                />
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="w-40">
            <MinimalDatePicker
              value={activeDateValue}
              onChange={handleDateChange}
              mode="date"
              lang={lang}
              align="right"
              ariaLabel="Date"
              buttonClassName="font-semibold"
            />
          </div>

          <button
            type="button"
            onClick={() => handleOpenAdd(todayStr)}
            className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            + {t(lang, 'addTransaction')}
          </button>
        </div>
      </div>

      {/* แถว KPI Cards 4 ใบ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {/* KPI 1: Left overall budget */}
        <SmoothReveal
          delayMs={getStaggerDelay(0)}
          immediate
          className="h-full min-w-0"
        >
          <div
            onPointerDown={(e) => handleKpiPointerDown('budget', e)}
            onPointerMove={handleKpiPointerMove}
            onPointerUp={cancelKpiLongPress}
            onPointerLeave={cancelKpiLongPress}
            onPointerCancel={cancelKpiLongPress}
            style={budgetKpiSurface.style}
            className={`h-full min-w-0 ${budgetKpiSurface.className}`}
          >
            <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
              <span
                style={{ color: budgetKpiSurface.primaryTextColor }}
                className="text-xs leading-snug min-w-0"
              >
                {lang === 'th'
                  ? 'งบโดยรวมที่เหลือเดือนนี้'
                  : 'Left overall budget'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <span
                  className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] tabular-nums ${
                    overallBudgetStats.totalExpenseBudget <= 0
                      ? 'bg-[#F3F3F2]/90 text-[#6E6E73]'
                      : overallBudgetStats.isOver
                        ? 'bg-[#F582A8]/30 text-[#1C1C1E]'
                        : 'bg-[#CAE886]/65 text-[#1C1C1E]'
                  }`}
                >
                  {overallBudgetStats.totalExpenseBudget <= 0 ? (
                    lang === 'th' ? (
                      'ยังไม่ตั้งงบ'
                    ) : (
                      'No budget'
                    )
                  ) : overallBudgetStats.isOver ? (
                    lang === 'th' ? (
                      'เกินงบ'
                    ) : (
                      'Over budget'
                    )
                  ) : (
                    <>
                      <DotMatrixMoney
                        value={`${100 - overallBudgetStats.usedPct}%`}
                      />{' '}
                      {lang === 'th' ? 'เหลือ' : 'left'}
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => openKpiCustomizer('budget')}
                  title={
                    lang === 'th'
                      ? 'ปรับแต่งพื้นหลังและสีการ์ด'
                      : 'Customize card'
                  }
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-6 w-6 rounded-full bg-black/15 text-white text-[11px] flex items-center justify-center transition cursor-pointer"
                >
                  ✦
                </button>
              </div>
            </div>

            <div className="relative z-10 space-y-1 min-w-0">
              <div
                style={{ color: budgetKpiSurface.primaryTextColor }}
                className="text-2xl sm:text-3xl truncate"
              >
                <DotMatrixMoney
                  value={formatMoney(
                    overallBudgetStats.totalExpenseBudget > 0
                      ? overallBudgetStats.leftBudget
                      : 0,
                    currency,
                    locale
                  )}
                />
              </div>
              <div
                style={{ color: budgetKpiSurface.secondaryTextColor }}
                className="text-[11px] tabular-nums"
              >
                {lang === 'th' ? 'จากงบรวมเดือนนี้' : 'Of monthly budget'}{' '}
                <DotMatrixMoney
                  value={formatMoney(
                    overallBudgetStats.totalExpenseBudget,
                    currency,
                    locale
                  )}
                />
              </div>
            </div>

            <div className="relative z-10 space-y-1 pt-1">
              <div className="h-2 w-full rounded-full bg-black/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    overallBudgetStats.isOver ? 'bg-[#F582A8]' : ''
                  }`}
                  style={{
                    width: `${overallBudgetStats.usedPct}%`,
                    background: overallBudgetStats.isOver
                      ? undefined
                      : 'linear-gradient(90deg, #09090B 0%, #27272A 55%, #52525B 100%)',
                  }}
                />
              </div>
              <div
                style={{ color: budgetKpiSurface.secondaryTextColor }}
                className="text-[11px] tabular-nums text-right"
              >
                <DotMatrixMoney value={`${overallBudgetStats.usedPct}%`} />{' '}
                {lang === 'th' ? 'ใช้ไปแล้ว' : 'used'}
              </div>
            </div>
          </div>
        </SmoothReveal>

        {/* KPI 2: Income this month */}
        <SmoothReveal
          delayMs={getStaggerDelay(1)}
          immediate
          className="h-full min-w-0"
        >
          <div
            onPointerDown={(e) => handleKpiPointerDown('income', e)}
            onPointerMove={handleKpiPointerMove}
            onPointerUp={cancelKpiLongPress}
            onPointerLeave={cancelKpiLongPress}
            onPointerCancel={cancelKpiLongPress}
            style={incomeKpiSurface.style}
            className={`h-full min-w-0 ${incomeKpiSurface.className}`}
          >
            <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
              <span
                style={{ color: incomeKpiSurface.primaryTextColor }}
                className="text-xs leading-snug min-w-0"
              >
                {lang === 'th' ? 'รายรับเดือนนี้' : 'Income this month'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <span className="whitespace-nowrap rounded-full bg-white/20 text-white px-2.5 py-0.5 text-[10px] tabular-nums">
                  {selectedYearMonth}
                </span>
                <button
                  type="button"
                  onClick={() => openKpiCustomizer('income')}
                  title={
                    lang === 'th'
                      ? 'ปรับแต่งพื้นหลังและสีการ์ด'
                      : 'Customize card'
                  }
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-6 w-6 rounded-full bg-black/20 text-white text-[11px] flex items-center justify-center transition cursor-pointer"
                >
                  ✦
                </button>
              </div>
            </div>

            <div className="relative z-10 space-y-1 min-w-0">
              <div
                style={{ color: incomeKpiSurface.primaryTextColor }}
                className="text-2xl sm:text-3xl truncate"
              >
                <DotMatrixMoney
                  value={`+${formatMoney(monthlyTotals.income, currency, locale)}`}
                />
              </div>
              <div
                style={{ color: incomeKpiSurface.secondaryTextColor }}
                className="text-[11px]"
              >
                {lang === 'th'
                  ? `รายรับของเดือน ${monthNameLabel}`
                  : `Recorded in ${monthNameLabel}`}
              </div>
            </div>

            <div
              style={{ color: incomeKpiSurface.secondaryTextColor }}
              className="relative z-10 text-[11px] tabular-nums pt-1"
            >
              {lang === 'th' ? 'รายจ่ายเดือนนี้' : 'Expense'}:{' '}
              <DotMatrixMoney
                value={formatMoney(monthlyTotals.expense, currency, locale)}
              />
            </div>
          </div>
        </SmoothReveal>

        {/* KPI 3: Expense this month */}
        <SmoothReveal
          delayMs={getStaggerDelay(2)}
          immediate
          className="h-full min-w-0"
        >
          <div
            onPointerDown={(e) => handleKpiPointerDown('expense', e)}
            onPointerMove={handleKpiPointerMove}
            onPointerUp={cancelKpiLongPress}
            onPointerLeave={cancelKpiLongPress}
            onPointerCancel={cancelKpiLongPress}
            style={expenseKpiSurface.style}
            className={`h-full min-w-0 ${expenseKpiSurface.className}`}
          >
            <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
              <span
                style={{ color: expenseKpiSurface.primaryTextColor }}
                className="text-xs leading-snug min-w-0"
              >
                {lang === 'th' ? 'รายจ่ายเดือนนี้' : 'Expense this month'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <span className="whitespace-nowrap rounded-full bg-white/20 text-white px-2.5 py-0.5 text-[10px] tabular-nums">
                  <DotMatrixMoney value={expenseToIncomePct} />
                </span>
                <button
                  type="button"
                  onClick={() => openKpiCustomizer('expense')}
                  title={
                    lang === 'th'
                      ? 'ปรับแต่งพื้นหลังและสีการ์ด'
                      : 'Customize card'
                  }
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-6 w-6 rounded-full bg-black/20 text-white text-[11px] flex items-center justify-center transition cursor-pointer"
                >
                  ✦
                </button>
              </div>
            </div>

            <div className="relative z-10 space-y-1 min-w-0">
              <div
                style={{ color: expenseKpiSurface.primaryTextColor }}
                className="text-2xl sm:text-3xl truncate"
              >
                <DotMatrixMoney
                  value={`-${formatMoney(monthlyTotals.expense, currency, locale)}`}
                />
              </div>
              <div
                style={{ color: expenseKpiSurface.secondaryTextColor }}
                className="text-[11px]"
              >
                {lang === 'th'
                  ? `รายจ่ายของเดือน ${monthNameLabel}`
                  : `Spent in ${monthNameLabel}`}
              </div>
            </div>

            <div
              style={{ color: expenseKpiSurface.secondaryTextColor }}
              className="relative z-10 text-[11px] tabular-nums pt-1"
            >
              {lang === 'th' ? 'เทียบรายรับเดือนนี้' : 'Vs monthly income'}:{' '}
              <DotMatrixMoney
                value={formatMoney(monthlyTotals.income, currency, locale)}
              />
            </div>
          </div>
        </SmoothReveal>

        {/* KPI 4: Net this month */}
        <SmoothReveal
          delayMs={getStaggerDelay(3)}
          immediate
          className="h-full min-w-0"
        >
          <div
            onPointerDown={(e) => handleKpiPointerDown('net', e)}
            onPointerMove={handleKpiPointerMove}
            onPointerUp={cancelKpiLongPress}
            onPointerLeave={cancelKpiLongPress}
            onPointerCancel={cancelKpiLongPress}
            style={netKpiSurface.style}
            className={`h-full min-w-0 ${netKpiSurface.className} space-y-3`}
          >
            <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
              <span
                style={{ color: netKpiSurface.primaryTextColor }}
                className="text-xs leading-snug min-w-0"
              >
                {lang === 'th' ? 'สุทธิเดือนนี้' : 'Net this month'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <span
                  className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] ${
                    netMonthCurve.isSavingPositive
                      ? 'bg-[#CAE886]/65 text-[#1C1C1E]'
                      : 'bg-[#F582A8]/30 text-[#1C1C1E]'
                  }`}
                >
                  {netMonthCurve.isSavingPositive
                    ? lang === 'th'
                      ? 'เก็บเงินได้'
                      : 'Saving well'
                    : lang === 'th'
                      ? 'ใช้เกินตัว'
                      : 'Over income'}
                </span>
                <button
                  type="button"
                  onClick={() => openKpiCustomizer('net')}
                  title={
                    lang === 'th'
                      ? 'ปรับแต่งพื้นหลังและสีการ์ด'
                      : 'Customize card'
                  }
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 h-6 w-6 rounded-full bg-black/15 text-white text-[11px] flex items-center justify-center transition cursor-pointer"
                >
                  ✦
                </button>
              </div>
            </div>

            <div className="relative z-10 space-y-0.5 min-w-0">
              <div
                style={{ color: netKpiSurface.primaryTextColor }}
                className="text-2xl truncate"
              >
                <DotMatrixMoney
                  value={`${netMonthCurve.finalNet >= 0 ? '+' : '-'}${formatMoney(
                    Math.abs(netMonthCurve.finalNet),
                    currency,
                    locale
                  )}`}
                />
              </div>
              <div
                style={{ color: netKpiSurface.secondaryTextColor }}
                className="text-[11px]"
              >
                {netMonthCurve.isSavingPositive
                  ? lang === 'th'
                    ? 'รายรับสูงกว่ารายจ่ายในเดือนนี้'
                    : 'Income is ahead of expenses'
                  : lang === 'th'
                    ? 'รายจ่ายสูงกว่ารายรับในเดือนนี้'
                    : 'Expenses exceed income this month'}
              </div>
            </div>

            <div className="relative z-10 pt-0.5">
              <svg
                viewBox="0 0 220 48"
                className="w-full h-11 overflow-visible"
                aria-label="Net this month smooth curve"
              >
                <line
                  x1="6"
                  y1="24"
                  x2="214"
                  y2="24"
                  stroke={netKpiSurface.primaryTextColor}
                  strokeOpacity="0.16"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                {netMonthCurve.pathD && (
                  <path
                    d={netMonthCurve.pathD}
                    fill="none"
                    stroke={
                      netMonthCurve.isSavingPositive ? '#2FB350' : '#F0467A'
                    }
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </div>
          </div>
        </SmoothReveal>
      </div>

      {/* แถวกลาง 3 คอลัมน์: Vertical Bio ID Card | Logging streak | Coming up */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <OverviewBioIdCard />

        {/* คอลัมน์ 2: Logging streak */}
        <div className="rounded-3xl bg-white border border-[#1C1C1E]/10 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1C1C1E]">
              {lang === 'th' ? 'สถิติบันทึกต่อเนื่อง' : 'Logging streak'}
            </h2>
            <span className="text-[11px] font-medium text-[#6E6E73] tabular-nums">
              {streakAndCalendar.noSpendInMonthCount}{' '}
              {lang === 'th' ? 'วันไม่มียอดจ่าย' : 'no-spend days'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="h-10 w-10 rounded-2xl bg-[#F3F5EC] border border-[#1C1C1E]/8 flex items-center justify-center text-lg">
              🌱
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-[#1C1C1E] tabular-nums">
                {streakAndCalendar.streakDays}
              </span>
              <span className="text-xs font-medium text-[#6E6E73]">
                {lang === 'th' ? 'วันติดต่อกัน' : 'days in a row'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#6E6E73] pt-1 tabular-nums">
            <span className="font-semibold text-[#1C1C1E]">
              {monthNameLabel}
            </span>
            <span>
              {streakAndCalendar.loggedInMonthCount} / {daysInMonth}{' '}
              {lang === 'th' ? 'วันที่บันทึก' : 'days logged'}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold text-[#6E6E73]">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, i) => (
              <span key={i}>{wd}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] tabular-nums">
            {streakAndCalendar.cells.map((cell, idx) => {
              if (!cell.day) {
                return (
                  <div key={`empty-${idx}`} className="aspect-square w-full" />
                );
              }

              const customBg = cell.isToday
                ? calColors.today
                : cell.isNoSpend
                  ? calColors.noSpend
                  : cell.isLogged
                    ? calColors.logged
                    : undefined;

              const customText = customBg
                ? getReadableCalendarTextColor(customBg)
                : undefined;

              return (
                <div
                  key={cell.iso}
                  style={
                    customBg
                      ? { backgroundColor: customBg, color: customText }
                      : undefined
                  }
                  className={`aspect-square w-full rounded-xl flex items-center justify-center ${
                    customBg ? 'font-bold' : 'bg-[#F3F2EE] text-[#6E6E73]'
                  }`}
                >
                  {cell.day}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] text-[#6E6E73]">
            <span className="flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.logged }}
                className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
              />
              {lang === 'th' ? 'บันทึกแล้ว' : 'Logged'}
            </span>
            <span className="flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.noSpend }}
                className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
              />
              {lang === 'th' ? 'ไม่มียอดจ่าย' : 'No spend'}
            </span>
            <span className="flex items-center gap-1.5">
              <span
                style={{ backgroundColor: calColors.today }}
                className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
              />
              {lang === 'th' ? 'วันนี้' : 'Today'}
            </span>
          </div>
        </div>

        {/* คอลัมน์ 3: Coming up */}
        <div className="rounded-3xl bg-white border border-[#1C1C1E]/10 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1C1C1E]">
              {lang === 'th' ? 'รายการที่กำลังจะมาถึง' : 'Coming up'}
            </h2>
            <button
              type="button"
              onClick={() => handleNavigate('calendar')}
              className="text-xs font-semibold text-[#6E6E73] hover:text-[#1C1C1E] cursor-pointer"
            >
              {lang === 'th' ? 'ดูทั้งหมด' : 'See all'} →
            </button>
          </div>

          {upcomingTransactions.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F8F7] p-4 text-xs text-[#6E6E73] space-y-2.5">
              <div>
                {lang === 'th'
                  ? 'ยังไม่มีรายการล่วงหน้า'
                  : 'No upcoming items scheduled'}
              </div>
              <button
                type="button"
                onClick={() => handleOpenAdd(todayStr)}
                className="rounded-xl gf-tactile-light px-3.5 py-1.5 text-[11px] font-semibold cursor-pointer"
              >
                + {t(lang, 'addTransaction')}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#1C1C1E]/8">
              {upcomingTransactions.map((tx) => {
                const catInfo = categoryInfoById.get(tx.categoryId);
                const accName = accountNameById.get(tx.accountId) || '';
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedActionTx(tx)}
                    className="w-full py-2.5 px-1.5 rounded-xl hover:bg-[#F8F8F7] transition cursor-pointer flex items-center justify-between gap-2.5 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryIconBadge
                        iconValue={catInfo?.iconValue}
                        color={catInfo?.color}
                        label={catInfo?.name || tx.type}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1C1C1E] truncate">
                          {tx.note || catInfo?.name || t(lang, tx.type)}
                        </div>
                        <div className="text-[11px] text-[#6E6E73] truncate">
                          {accName ||
                            (lang === 'th'
                              ? 'ไม่ผูกบัญชีส่วนตัว'
                              : 'Unbound account')}
                        </div>
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-xs font-bold text-[#1C1C1E]">
                        {tx.type === 'income'
                          ? '+'
                          : tx.type === 'expense'
                            ? '-'
                            : ''}
                        {formatMoney(tx.amount, tx.currency, locale)}
                      </div>
                      <div className="text-[10px] text-[#6E6E73] mt-0.5">
                        {tx.date}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Hanging Horizontal Account Cards Section */}
      <SmoothReveal delayMs={getStaggerDelay(4)}>
        <HangingCardsSection
          onNavigateAccounts={() => handleNavigate('accounts')}
        />
      </SmoothReveal>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7">
          <SpendingVsLastMonthChart
            title={
              lang === 'th'
                ? 'รายจ่ายเดือนนี้ เทียบเดือนก่อน'
                : 'Spending, this month vs last'
            }
            subtitle={vsLastSubtitleText}
            currentMonthLabel={monthNameLabel}
            lastMonthLabel={prevMonthNameLabel}
            todayLabel={lang === 'th' ? 'วันนี้' : 'Today'}
            todayDay={netMonthCurve.todayDay}
            points={spendingVsLastData.points}
            formatValue={(val) => formatMoney(val, currency, locale)}
            formatCompactValue={formatCompactMoney}
            lang={lang}
          />
        </div>

        {/* Budgets & Targets Card: Progress Bar สีดำ Gradient */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#1C1C1E]/10 p-5 sm:p-6 flex flex-col justify-start space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#1C1C1E]">
              {lang === 'th' ? 'งบประมาณและเป้าหมาย' : 'Budgets & Targets'}
            </h3>
            <button
              type="button"
              onClick={() => handleNavigate('budgets')}
              className="text-xs font-semibold text-[#6E6E73] hover:text-[#1C1C1E] cursor-pointer"
            >
              {lang === 'th' ? 'ดูทั้งหมด' : 'See all'} →
            </button>
          </div>

          {budgetSummaries.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F8F7] p-6 text-center space-y-3 my-auto">
              <p className="text-xs text-[#6E6E73]">
                {lang === 'th'
                  ? 'ยังไม่มีงบประมาณหรือเป้าหมายในเดือนนี้'
                  : 'No budgets or targets set yet'}
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('budgets')}
                className="rounded-xl gf-tactile-dark px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                + {lang === 'th' ? 'ตั้งงบ / เป้าหมาย' : 'Add Budget'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {budgetSummaries.slice(0, 3).map((item) => {
                const cat = state.categories.find(
                  (c) => c.id === item.budget.categoryId
                );
                const pct = Math.min(
                  100,
                  Math.max(0, Math.round(item.progressRatio * 100))
                );
                const limitVal =
                  Number(
                    (item.budget as any).monthlyLimit ??
                      (item.budget as any).monthlyAmount
                  ) || 0;
                return (
                  <div
                    key={item.budget.id}
                    className="rounded-2xl bg-[#F8F8F7] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#1C1C1E] truncate">
                        {(lang === 'en' && cat?.nameEn
                          ? cat.nameEn
                          : cat?.name) || item.budget.categoryId}
                      </span>
                      <span className="text-[#6E6E73] tabular-nums shrink-0">
                        {formatMoney(item.actualMonthly, currency, locale)} /{' '}
                        {formatMoney(limitVal, currency, locale)}
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-white ring-1 ring-[#18181B]/6 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pct}%`,
                          background:
                            'linear-gradient(90deg, #09090B 0%, #27272A 55%, #52525B 100%)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Where you're spending + Recent transactions (Top Alignment ทั้งคู่) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch pb-8">
        <DonutSpendingChart
          title={
            lang === 'th'
              ? 'สัดส่วนรายจ่ายแยกหมวดหมู่'
              : "Where you're spending"
          }
          centerSubLabel={lang === 'th' ? 'รายจ่าย' : 'Expense'}
          emptyText={
            lang === 'th'
              ? 'ยังไม่มีรายจ่ายในเดือนนี้'
              : 'No expense records in this month yet'
          }
          items={donutItems}
          formatValue={(val) => formatMoney(val, currency, locale)}
          lang={lang}
        />

        {/* Recent transactions (Top Alignment) */}
        <div className="h-full rounded-3xl bg-white border border-[#1C1C1E]/10 p-5 sm:p-6 flex flex-col justify-start space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1C1C1E]">
              {lang === 'th' ? 'รายการล่าสุด' : 'Recent transactions'}
            </h3>
            <button
              type="button"
              onClick={() => handleNavigate('transactions')}
              className="text-xs font-semibold text-[#6E6E73] hover:text-[#1C1C1E] cursor-pointer"
            >
              {lang === 'th' ? 'ดูทั้งหมด' : 'See all'}
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F8F7] p-7 text-center text-xs text-[#6E6E73]">
              {lang === 'th' ? 'ยังไม่มีรายการ' : 'No transactions yet'}
            </div>
          ) : (
            <div className="divide-y divide-[#1C1C1E]/8">
              {recentTransactions.map((tx) => {
                const catInfo = categoryInfoById.get(tx.categoryId);
                const catName =
                  tx.type === 'transfer'
                    ? t(lang, 'transfer')
                    : catInfo?.name || t(lang, tx.type);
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
                    className="w-full py-2.5 px-2 rounded-xl hover:bg-[#F8F8F7] transition cursor-pointer flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <CategoryIconBadge
                        iconValue={
                          tx.type === 'transfer' ? '⇄' : catInfo?.iconValue
                        }
                        color={
                          tx.type === 'transfer' ? '#18181B' : catInfo?.color
                        }
                        label={catName}
                        size="sm"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#1C1C1E] truncate">
                          {tx.note || catName}
                        </div>
                        <div className="text-[11px] text-[#6E6E73] truncate mt-0.5">
                          {accountLine}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`text-xs font-bold ${
                          tx.type === 'income'
                            ? 'text-[#2FB350]'
                            : tx.type === 'expense'
                              ? 'text-[#F0467A]'
                              : 'text-[#1C1C1E]'
                        }`}
                      >
                        {tx.type === 'income'
                          ? '+'
                          : tx.type === 'expense'
                            ? '-'
                            : ''}
                        {formatMoney(tx.amount, tx.currency, locale)}
                      </div>
                      <div className="text-[10px] text-[#6E6E73] mt-0.5">
                        {tx.date}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Pop-up เลือก Edit หรือ Delete */}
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

      {/* Pop-up ปรับแต่ง KPI Card */}
      {editingKpiKey !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setEditingKpiKey(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[145] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    KPI CARD APPEARANCE
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {lang === 'th'
                      ? 'ปรับแต่งพื้นหลังและสีตัวอักษรการ์ด'
                      : 'Customize KPI Card'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingKpiKey(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              {kpiEditNotice && (
                <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48]">
                  {kpiEditNotice}
                </div>
              )}

              <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#18181B] leading-snug">
                      {lang === 'th'
                        ? 'รูปพื้นหลังการ์ด'
                        : 'Card Background Image'}
                    </p>
                    <p className="text-[11px] text-[#71717A]">
                      {lang === 'th' ? 'ขนาดไม่เกิน 4 MB' : 'Max size ≤ 4 MB'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center justify-center rounded-xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap shrink-0">
                      {lang === 'th' ? 'อัปโหลดรูป' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleKpiBgUpload}
                        className="hidden"
                      />
                    </label>
                    {draftBgImage && (
                      <button
                        type="button"
                        onClick={() => setDraftBgImage('')}
                        className="rounded-xl bg-white px-2.5 py-2 text-xs text-[#E11D48] ring-1 ring-[#18181B]/10 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {lang === 'th' ? 'ลบรูป' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>

                {draftBgImage && (
                  <div
                    style={{
                      backgroundImage: `url(${draftBgImage})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      backgroundRepeat: 'no-repeat',
                    }}
                    className="h-24 w-full rounded-2xl ring-1 ring-[#18181B]/10 flex items-center justify-center"
                  >
                    <DotMatrixMoney
                      value="฿12,450.00"
                      style={{ color: draftTextColor }}
                      className="text-xl px-3 py-1"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#18181B] whitespace-nowrap">
                    {lang === 'th' ? 'สีตัวหนังสือในการ์ด' : 'Text Color'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="relative h-8 w-8 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 bg-white cursor-pointer shrink-0 shadow-2xs">
                      <input
                        type="color"
                        value={draftTextColor}
                        onChange={(e) => setDraftTextColor(e.target.value)}
                        aria-label={
                          lang === 'th' ? 'เลือกสีตัวหนังสือ' : 'Pick text color'
                        }
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      <span
                        style={{ backgroundColor: draftTextColor }}
                        className="block h-full w-full rounded-full"
                      />
                    </label>
                    <span className="text-xs text-[#52525B] tabular-nums">
                      {draftTextColor}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {['#18181B', '#FFFFFF', '#FDE047', '#A7F3D0', '#FBCFE8'].map(
                    (presetHex) => (
                      <button
                        key={presetHex}
                        type="button"
                        onClick={() => setDraftTextColor(presetHex)}
                        style={{ backgroundColor: presetHex }}
                        className={`h-7 w-7 rounded-full ring-1 ring-[#18181B]/20 cursor-pointer shrink-0 ${
                          draftTextColor.toUpperCase() === presetHex
                            ? 'ring-2 ring-[#18181B] ring-offset-2'
                            : ''
                        }`}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleResetKpiCustomStyle}
                  className="rounded-xl px-3 py-2 text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer whitespace-nowrap"
                >
                  {lang === 'th' ? 'คืนค่าเริ่มต้น' : 'Reset Default'}
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingKpiKey(null)}
                    className="rounded-xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveKpiCustomStyle}
                    className="rounded-xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'th' ? 'บันทึกการ์ด' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};