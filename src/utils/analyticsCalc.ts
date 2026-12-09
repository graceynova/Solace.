import {
  FinanceAccount,
  FinanceTransaction,
  LanguageCode,
  TransactionType,
} from '../types/finance';

export type AnalyticsRangePreset =
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'this_year'
  | 'custom';

export interface AnalyticsFilterState {
  rangePreset: AnalyticsRangePreset;
  customStartDate: string;
  customEndDate: string;
  type: 'all' | TransactionType;
  categoryIds: string[];
  accountId: string;
  tagId: string;
}

export interface AnalyticsCategoryLike {
  id: string;
  name: string;
  nameEn?: string;
  color?: string;
  type?: string;
  profileId?: string;
}

export interface AnalyticsBudgetLike {
  id: string;
  profileId: string;
  categoryId: string;
  kind: 'expense' | 'income' | string;
  monthlyAmount?: number;
  monthlyLimit?: number;
}

export interface DateRangeWindow {
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  totalDays: number;
  elapsedDays: number;
  rangeLabel: string;
  prevLabel: string;
}

export interface AnalyticsKpiSummary {
  income: number;
  expense: number;
  netCashFlow: number;
  savingsRate: number;
  prevIncome: number;
  prevExpense: number;
  prevNetCashFlow: number;
  prevSavingsRate: number;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
  netDeltaPct: number | null;
  savingsRateDiffPts: number;
  dailyAverageExpense: number;
  dailyBudgetTarget: number;
  scaledPeriodBudget: number;
  budgetPacePct: number;
  elapsedDays: number;
  totalDays: number;
  txCount: number;
}

export interface MonthlyBarPoint {
  yearMonth: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export interface TrendLinePoint {
  key: string;
  label: string;
  fullDate: string;
  value: number;
  isAnomaly?: boolean;
}

export interface CategorySliceItem {
  categoryId: string;
  label: string;
  color: string;
  amount: number;
  pct: number;
  prevAmount: number;
  deltaPct: number | null;
  count: number;
}

export interface TopSpendingBarItem {
  key: string;
  label: string;
  categoryId: string;
  categoryName: string;
  color: string;
  amount: number;
  count: number;
  sharePct: number;
  prevAmount: number;
  deltaPct: number | null;
}

export interface TopTransactionRow {
  tx: FinanceTransaction;
  title: string;
  categoryName: string;
  categoryColor: string;
  accountName: string;
  shareOfExpensePct: number;
}

export interface ComparisonSideMetrics {
  title: string;
  subtitle: string;
  income: number;
  expense: number;
  netCashFlow: number;
  savingsRate: number;
  dailyAverageExpense: number;
  txCount: number;
  topCategories: Array<{
    categoryId: string;
    label: string;
    color: string;
    amount: number;
    pct: number;
  }>;
}

export const ANALYTICS_PALETTE = [
  '#18181B',
  '#F43F7A',
  '#F2762A',
  '#229A48',
  '#6366F1',
  '#0EA5E9',
  '#D97706',
  '#8B5CF6',
  '#14B8A6',
  '#A1A1AA',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function getMonthLastDay(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function addDaysIso(iso: string, deltaDays: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return formatIsoDate(d);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoDate(startIso).getTime();
  const e = parseIsoDate(endIso).getTime();
  const diff = Math.round((e - s) / 86_400_000) + 1;
  return Math.max(1, diff);
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yRaw, mRaw] = yearMonth.split('-').map(Number);
  const d = new Date(yRaw || 2026, (mRaw || 1) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function formatMonthShortLabel(
  yearMonth: string,
  lang: LanguageCode
): string {
  const [yRaw, mRaw] = yearMonth.split('-').map(Number);
  const d = new Date(yRaw || 2026, (mRaw || 1) - 1, 1);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    month: 'short',
  });
}

export function formatMonthYearLabel(
  yearMonth: string,
  lang: LanguageCode
): string {
  const [yRaw, mRaw] = yearMonth.split('-').map(Number);
  const d = new Date(yRaw || 2026, (mRaw || 1) - 1, 1);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function getCategoryDisplayName(
  cat: AnalyticsCategoryLike | undefined,
  fallbackId: string,
  lang: LanguageCode
): string {
  if (!cat) {
    return fallbackId || (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized');
  }
  if (lang === 'en' && cat.nameEn && cat.nameEn.trim()) {
    return cat.nameEn.trim();
  }
  return (cat.name || '').trim() || fallbackId;
}

export function calcDeltaPercent(
  current: number,
  previous: number
): number | null {
  if (Math.abs(previous) < 0.0001) {
    if (Math.abs(current) < 0.0001) return 0;
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

/**
 * แปลง Range Preset + Custom Date ให้เป็นช่วงวันที่ปัจจุบันและช่วงก่อนหน้าสำหรับเทียบ Delta
 */
export function resolveAnalyticsDateWindow(
  selectedYearMonth: string,
  preset: AnalyticsRangePreset,
  customStart: string,
  customEnd: string,
  todayStr: string,
  lang: LanguageCode
): DateRangeWindow {
  const [yRaw, mRaw] = selectedYearMonth.split('-').map(Number);
  const year = yRaw || Number(todayStr.slice(0, 4)) || 2026;
  const month = mRaw || Number(todayStr.slice(5, 7)) || 1;

  let startDate = `${year}-${pad2(month)}-01`;
  let endDate = `${year}-${pad2(month)}-${pad2(getMonthLastDay(year, month))}`;
  let prevStartDate = '';
  let prevEndDate = '';
  let rangeLabel = formatMonthYearLabel(`${year}-${pad2(month)}`, lang);
  let prevLabel = '';

  if (preset === 'this_month') {
    const prevYM = shiftYearMonth(`${year}-${pad2(month)}`, -1);
    const [py, pm] = prevYM.split('-').map(Number);
    prevStartDate = `${py}-${pad2(pm)}-01`;
    prevEndDate = `${py}-${pad2(pm)}-${pad2(getMonthLastDay(py, pm))}`;
    prevLabel = formatMonthYearLabel(prevYM, lang);
  } else if (preset === 'last_month') {
    const targetYM = shiftYearMonth(`${year}-${pad2(month)}`, -1);
    const [ty, tm] = targetYM.split('-').map(Number);
    startDate = `${ty}-${pad2(tm)}-01`;
    endDate = `${ty}-${pad2(tm)}-${pad2(getMonthLastDay(ty, tm))}`;
    rangeLabel = formatMonthYearLabel(targetYM, lang);

    const prevYM = shiftYearMonth(targetYM, -1);
    const [py, pm] = prevYM.split('-').map(Number);
    prevStartDate = `${py}-${pad2(pm)}-01`;
    prevEndDate = `${py}-${pad2(pm)}-${pad2(getMonthLastDay(py, pm))}`;
    prevLabel = formatMonthYearLabel(prevYM, lang);
  } else if (preset === 'last_3_months') {
    const startYM = shiftYearMonth(`${year}-${pad2(month)}`, -2);
    const [sy, sm] = startYM.split('-').map(Number);
    startDate = `${sy}-${pad2(sm)}-01`;
    endDate = `${year}-${pad2(month)}-${pad2(getMonthLastDay(year, month))}`;
    rangeLabel =
      lang === 'th'
        ? `3 เดือน (${formatMonthShortLabel(startYM, lang)}–${formatMonthShortLabel(`${year}-${pad2(month)}`, lang)})`
        : `3M (${formatMonthShortLabel(startYM, lang)}–${formatMonthShortLabel(`${year}-${pad2(month)}`, lang)})`;

    const prevEndYM = shiftYearMonth(startYM, -1);
    const prevStartYM = shiftYearMonth(startYM, -3);
    const [psy, psm] = prevStartYM.split('-').map(Number);
    const [pey, pem] = prevEndYM.split('-').map(Number);
    prevStartDate = `${psy}-${pad2(psm)}-01`;
    prevEndDate = `${pey}-${pad2(pem)}-${pad2(getMonthLastDay(pey, pem))}`;
    prevLabel = lang === 'th' ? '3 เดือนก่อนหน้า' : 'Prev 3 months';
  } else if (preset === 'this_year') {
    startDate = `${year}-01-01`;
    endDate = `${year}-12-31`;
    rangeLabel = lang === 'th' ? `ปี ${year}` : `Year ${year}`;

    const prevYear = year - 1;
    prevStartDate = `${prevYear}-01-01`;
    prevEndDate = `${prevYear}-12-31`;
    prevLabel = lang === 'th' ? `ปี ${prevYear}` : `Year ${prevYear}`;
  } else {
    const rawStart = customStart || startDate;
    const rawEnd = customEnd || endDate;
    if (rawStart <= rawEnd) {
      startDate = rawStart;
      endDate = rawEnd;
    } else {
      startDate = rawEnd;
      endDate = rawStart;
    }
    const span = diffDaysInclusive(startDate, endDate);
    prevEndDate = addDaysIso(startDate, -1);
    prevStartDate = addDaysIso(prevEndDate, -(span - 1));
    rangeLabel = `${startDate} → ${endDate}`;
    prevLabel = lang === 'th' ? 'ช่วงก่อนหน้า' : 'Prev period';
  }

  const totalDays = diffDaysInclusive(startDate, endDate);
  let elapsedDays = totalDays;
  if (todayStr >= startDate && todayStr <= endDate) {
    elapsedDays = diffDaysInclusive(startDate, todayStr);
  }

  return {
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    totalDays,
    elapsedDays,
    rangeLabel,
    prevLabel,
  };
}

/**
 * กรองธุรกรรมตามเงื่อนไขหลายมิติ (ไม่รวมช่วงวันที่เพื่อให้ใช้ซ้ำได้ทั้งช่วงปัจจุบันและช่วงก่อนหน้า)
 */
export function filterTransactionsByDimensions(
  transactions: FinanceTransaction[],
  profileId: string,
  filter: Pick<
    AnalyticsFilterState,
    'type' | 'categoryIds' | 'accountId' | 'tagId'
  >
): FinanceTransaction[] {
  return transactions.filter((tx) => {
    if (tx.profileId !== profileId) return false;
    if (filter.type !== 'all' && tx.type !== filter.type) return false;
    if (
      filter.categoryIds.length > 0 &&
      !filter.categoryIds.includes(tx.categoryId)
    ) {
      return false;
    }
    if (
      filter.accountId !== 'all' &&
      tx.accountId !== filter.accountId &&
      tx.toAccountId !== filter.accountId
    ) {
      return false;
    }
    if (
      filter.tagId !== 'all' &&
      !(tx.tagIds || []).includes(filter.tagId)
    ) {
      return false;
    }
    return true;
  });
}

export function filterTransactionsByDateWindow(
  transactions: FinanceTransaction[],
  startDate: string,
  endDate: string
): FinanceTransaction[] {
  return transactions.filter(
    (tx) => tx.date >= startDate && tx.date <= endDate
  );
}

/**
 * คำนวณ KPI หลัก 4 ตัว + % เปรียบเทียบช่วงก่อนหน้า + ค่าเฉลี่ยรายวันเทียบงบประมาณ
 */
export function calculateAnalyticsKpis(params: {
  currentTx: FinanceTransaction[];
  prevTx: FinanceTransaction[];
  budgets: AnalyticsBudgetLike[];
  profileId: string;
  selectedCategoryIds: string[];
  window: DateRangeWindow;
}): AnalyticsKpiSummary {
  const {
    currentTx,
    prevTx,
    budgets,
    profileId,
    selectedCategoryIds,
    window: win,
  } = params;

  let income = 0;
  let expense = 0;
  for (const tx of currentTx) {
    if (tx.type === 'income') income += tx.baseAmount;
    else if (tx.type === 'expense') expense += tx.baseAmount;
  }

  let prevIncome = 0;
  let prevExpense = 0;
  for (const tx of prevTx) {
    if (tx.type === 'income') prevIncome += tx.baseAmount;
    else if (tx.type === 'expense') prevExpense += tx.baseAmount;
  }

  const netCashFlow = income - expense;
  const prevNetCashFlow = prevIncome - prevExpense;

  const savingsRate =
    income > 0 ? ((income - expense) / income) * 100 : 0;
  const prevSavingsRate =
    prevIncome > 0 ? ((prevIncome - prevExpense) / prevIncome) * 100 : 0;

  // คำนวณงบรายจ่ายรวมของโปรไฟล์ (หากกรองหมวดหมู่ไว้ จะรวมเฉพาะงบของหมวดที่เลือก)
  const monthlyExpenseBudget = budgets
    .filter((b) => {
      if (b.profileId !== profileId) return false;
      if (b.kind !== 'expense') return false;
      if (
        selectedCategoryIds.length > 0 &&
        !selectedCategoryIds.includes(b.categoryId)
      ) {
        return false;
      }
      return true;
    })
    .reduce((sum, b) => {
      const amt = Number(b.monthlyAmount ?? b.monthlyLimit) || 0;
      return sum + amt;
    }, 0);

  // ปรับสเกลวงเงินงบให้สอดคล้องกับจำนวนวันในช่วงเวลาที่เลือก
  const monthScale = win.totalDays <= 32 ? 1 : win.totalDays / 30.4375;
  const scaledPeriodBudget = monthlyExpenseBudget * monthScale;
  const dailyBudgetTarget =
    scaledPeriodBudget > 0 ? scaledPeriodBudget / win.totalDays : 0;
  const dailyAverageExpense = expense / Math.max(1, win.elapsedDays);
  const budgetPacePct =
    dailyBudgetTarget > 0
      ? Math.round((dailyAverageExpense / dailyBudgetTarget) * 100)
      : 0;

  return {
    income,
    expense,
    netCashFlow,
    savingsRate,
    prevIncome,
    prevExpense,
    prevNetCashFlow,
    prevSavingsRate,
    incomeDeltaPct: calcDeltaPercent(income, prevIncome),
    expenseDeltaPct: calcDeltaPercent(expense, prevExpense),
    netDeltaPct: calcDeltaPercent(netCashFlow, prevNetCashFlow),
    savingsRateDiffPts: savingsRate - prevSavingsRate,
    dailyAverageExpense,
    dailyBudgetTarget,
    scaledPeriodBudget,
    budgetPacePct,
    elapsedDays: win.elapsedDays,
    totalDays: win.totalDays,
    txCount: currentTx.length,
  };
}

/**
 * สร้างชุดข้อมูล Grouped Bar Chart: รายรับ vs รายจ่ายย้อนหลัง 6 หรือ 12 เดือน
 */
export function buildMonthlyIncomeExpenseSeries(
  dimensionFilteredTx: FinanceTransaction[],
  endYearMonth: string,
  monthsCount: 6 | 12,
  lang: LanguageCode
): MonthlyBarPoint[] {
  const months: string[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    months.push(shiftYearMonth(endYearMonth, -i));
  }

  const bucket = new Map<string, { income: number; expense: number }>();
  months.forEach((ym) => bucket.set(ym, { income: 0, expense: 0 }));

  for (const tx of dimensionFilteredTx) {
    const ym = tx.date.slice(0, 7);
    const entry = bucket.get(ym);
    if (!entry) continue;
    if (tx.type === 'income') entry.income += tx.baseAmount;
    else if (tx.type === 'expense') entry.expense += tx.baseAmount;
  }

  return months.map((ym) => {
    const entry = bucket.get(ym) || { income: 0, expense: 0 };
    return {
      yearMonth: ym,
      label: formatMonthShortLabel(ym, lang),
      income: entry.income,
      expense: entry.expense,
      net: entry.income - entry.expense,
    };
  });
}

/**
 * สร้างชุดข้อมูล Line / Area Chart: แนวโน้มยอดสะสม (Savings / Net Cash Flow) หรือค่าใช้จ่ายรายวัน
 */
export function buildTrendLineSeries(params: {
  currentTx: FinanceTransaction[];
  startDate: string;
  endDate: string;
  mode: 'cumulative_savings' | 'daily_expense';
  lang: LanguageCode;
}): TrendLinePoint[] {
  const { currentTx, startDate, endDate, mode, lang } = params;
  const totalDays = diffDaysInclusive(startDate, endDate);

  // หากช่วงเวลาไม่เกิน 45 วัน แสดงรายวันเต็มรูปแบบ
  if (totalDays <= 45) {
    const dailyMap = new Map<string, { income: number; expense: number }>();
    for (const tx of currentTx) {
      const cur = dailyMap.get(tx.date) || { income: 0, expense: 0 };
      if (tx.type === 'income') cur.income += tx.baseAmount;
      else if (tx.type === 'expense') cur.expense += tx.baseAmount;
      dailyMap.set(tx.date, cur);
    }

    const rawPoints: TrendLinePoint[] = [];
    let running = 0;
    for (let i = 0; i < totalDays; i++) {
      const iso = addDaysIso(startDate, i);
      const dayEntry = dailyMap.get(iso) || { income: 0, expense: 0 };
      const val =
        mode === 'cumulative_savings'
          ? (running += dayEntry.income - dayEntry.expense)
          : dayEntry.expense;
      rawPoints.push({
        key: iso,
        label: String(Number(iso.slice(8, 10))),
        fullDate: iso,
        value: val,
      });
    }

    // ไฮไลต์จุดผิดปกติ (Anomaly Spike) สำหรับรายจ่ายรายวัน
    if (mode === 'daily_expense') {
      const nonZero = rawPoints.map((p) => p.value).filter((v) => v > 0);
      if (nonZero.length >= 3) {
        const avg = nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
        const threshold = avg * 1.85;
        rawPoints.forEach((pt) => {
          if (pt.value >= threshold && pt.value > 0) {
            pt.isAnomaly = true;
          }
        });
      }
    }

    return rawPoints;
  }

  // หากช่วงเวลายาวกว่า 45 วัน (เช่น 3 เดือน หรือ ทั้งปี) รวมเป็นรายเดือนให้กราฟอ่านง่าย
  const startYM = startDate.slice(0, 7);
  const endYM = endDate.slice(0, 7);
  const months: string[] = [];
  let cursor = startYM;
  let guard = 0;
  while (cursor <= endYM && guard < 24) {
    months.push(cursor);
    cursor = shiftYearMonth(cursor, 1);
    guard += 1;
  }

  const mMap = new Map<string, { income: number; expense: number }>();
  months.forEach((ym) => mMap.set(ym, { income: 0, expense: 0 }));

  for (const tx of currentTx) {
    const ym = tx.date.slice(0, 7);
    const entry = mMap.get(ym);
    if (!entry) continue;
    if (tx.type === 'income') entry.income += tx.baseAmount;
    else if (tx.type === 'expense') entry.expense += tx.baseAmount;
  }

  let running = 0;
  return months.map((ym) => {
    const entry = mMap.get(ym) || { income: 0, expense: 0 };
    const val =
      mode === 'cumulative_savings'
        ? (running += entry.income - entry.expense)
        : entry.expense;
    return {
      key: ym,
      label: formatMonthShortLabel(ym, lang),
      fullDate: formatMonthYearLabel(ym, lang),
      value: val,
    };
  });
}

/**
 * สร้างสัดส่วน Donut Chart ตามหมวดหมู่ + เปอร์เซ็นต์เทียบช่วงก่อนหน้า
 */
export function buildCategorySlices(params: {
  currentTx: FinanceTransaction[];
  prevTx: FinanceTransaction[];
  categories: AnalyticsCategoryLike[];
  lang: LanguageCode;
  focusType: 'expense' | 'income';
}): CategorySliceItem[] {
  const { currentTx, prevTx, categories, lang, focusType } = params;
  const catMap = new Map<string, AnalyticsCategoryLike>();
  categories.forEach((c) => catMap.set(c.id, c));

  const curTotals = new Map<string, { amount: number; count: number }>();
  let grandTotal = 0;

  for (const tx of currentTx) {
    if (tx.type !== focusType) continue;
    const key = tx.categoryId || 'uncategorized';
    const prev = curTotals.get(key) || { amount: 0, count: 0 };
    prev.amount += tx.baseAmount;
    prev.count += 1;
    curTotals.set(key, prev);
    grandTotal += tx.baseAmount;
  }

  const prevTotals = new Map<string, number>();
  for (const tx of prevTx) {
    if (tx.type !== focusType) continue;
    const key = tx.categoryId || 'uncategorized';
    prevTotals.set(key, (prevTotals.get(key) || 0) + tx.baseAmount);
  }

  return Array.from(curTotals.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([categoryId, data], idx) => {
      const cat = catMap.get(categoryId);
      const prevAmount = prevTotals.get(categoryId) || 0;
      return {
        categoryId,
        label: getCategoryDisplayName(cat, categoryId, lang),
        color: cat?.color || ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
        amount: data.amount,
        pct: grandTotal > 0 ? (data.amount / grandTotal) * 100 : 0,
        prevAmount,
        deltaPct: calcDeltaPercent(data.amount, prevAmount),
        count: data.count,
      };
    });
}

/**
 * สร้างข้อมูล Horizontal Bar Chart: จัดอันดับรายจ่ายย่อย/ร้านค้าที่ใช้เงินบ่อยหรือมากที่สุด (Top Spending)
 */
export function buildTopSpendingItems(params: {
  currentTx: FinanceTransaction[];
  prevTx: FinanceTransaction[];
  categories: AnalyticsCategoryLike[];
  lang: LanguageCode;
  limit?: number;
}): TopSpendingBarItem[] {
  const { currentTx, prevTx, categories, lang, limit = 6 } = params;
  const catMap = new Map<string, AnalyticsCategoryLike>();
  categories.forEach((c) => catMap.set(c.id, c));

  const map = new Map<
    string,
    {
      label: string;
      categoryId: string;
      categoryName: string;
      color: string;
      amount: number;
      count: number;
    }
  >();

  let totalExpense = 0;

  for (const tx of currentTx) {
    if (tx.type !== 'expense') continue;
    totalExpense += tx.baseAmount;
    const cat = catMap.get(tx.categoryId);
    const catName = getCategoryDisplayName(cat, tx.categoryId, lang);
    const displayLabel = (tx.note || '').trim() || catName;
    const key = displayLabel.toLowerCase();

    const cur = map.get(key) || {
      label: displayLabel,
      categoryId: tx.categoryId,
      categoryName: catName,
      color: cat?.color || '#18181B',
      amount: 0,
      count: 0,
    };
    cur.amount += tx.baseAmount;
    cur.count += 1;
    map.set(key, cur);
  }

  const prevMap = new Map<string, number>();
  for (const tx of prevTx) {
    if (tx.type !== 'expense') continue;
    const cat = catMap.get(tx.categoryId);
    const catName = getCategoryDisplayName(cat, tx.categoryId, lang);
    const displayLabel = (tx.note || '').trim() || catName;
    const key = displayLabel.toLowerCase();
    prevMap.set(key, (prevMap.get(key) || 0) + tx.baseAmount);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, limit)
    .map(([key, item], idx) => {
      const prevAmount = prevMap.get(key) || 0;
      return {
        key,
        label: item.label,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        color: item.color || ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
        amount: item.amount,
        count: item.count,
        sharePct: totalExpense > 0 ? (item.amount / totalExpense) * 100 : 0,
        prevAmount,
        deltaPct: calcDeltaPercent(item.amount, prevAmount),
      };
    });
}

/**
 * ดึงรายการก้อนใหญ่ (Top Transactions 5–10 อันดับ) และรองรับ Drill-down เมื่อคลิกหมวดหมู่บน Donut Chart
 */
export function buildTopTransactions(params: {
  currentTx: FinanceTransaction[];
  categories: AnalyticsCategoryLike[];
  accounts: FinanceAccount[];
  lang: LanguageCode;
  drillCategoryId?: string | null;
  limit?: number;
}): TopTransactionRow[] {
  const {
    currentTx,
    categories,
    accounts,
    lang,
    drillCategoryId,
    limit = 8,
  } = params;

  const catMap = new Map<string, AnalyticsCategoryLike>();
  categories.forEach((c) => catMap.set(c.id, c));

  const accMap = new Map<string, string>();
  accounts.forEach((a) => accMap.set(a.id, a.name));

  const targetList = currentTx.filter((tx) => {
    if (drillCategoryId) {
      return tx.categoryId === drillCategoryId;
    }
    return tx.type === 'expense';
  });

  const totalBase = targetList.reduce((sum, tx) => sum + tx.baseAmount, 0);

  return [...targetList]
    .sort((a, b) => b.baseAmount - a.baseAmount)
    .slice(0, limit)
    .map((tx, idx) => {
      const cat = catMap.get(tx.categoryId);
      const categoryName = getCategoryDisplayName(cat, tx.categoryId, lang);
      return {
        tx,
        title: (tx.note || '').trim() || categoryName,
        categoryName,
        categoryColor:
          cat?.color || ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
        accountName: accMap.get(tx.accountId) || tx.accountId,
        shareOfExpensePct:
          totalBase > 0 ? (tx.baseAmount / totalBase) * 100 : 0,
      };
    });
}

/**
 * สร้างชุดข้อมูลสรุปสำหรับ 1 ฝั่งใน Comparison Mode (Analyze 2 Columns)
 */
export function buildComparisonSideMetrics(params: {
  title: string;
  subtitle: string;
  transactions: FinanceTransaction[];
  categories: AnalyticsCategoryLike[];
  totalDays: number;
  lang: LanguageCode;
}): ComparisonSideMetrics {
  const { title, subtitle, transactions, categories, totalDays, lang } = params;

  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') income += tx.baseAmount;
    else if (tx.type === 'expense') expense += tx.baseAmount;
  }

  const netCashFlow = income - expense;
  const savingsRate = income > 0 ? ((income - expense) / income) * 100 : 0;
  const dailyAverageExpense = expense / Math.max(1, totalDays);

  const slices = buildCategorySlices({
    currentTx: transactions,
    prevTx: [],
    categories,
    lang,
    focusType: 'expense',
  }).slice(0, 4);

  return {
    title,
    subtitle,
    income,
    expense,
    netCashFlow,
    savingsRate,
    dailyAverageExpense,
    txCount: transactions.length,
    topCategories: slices.map((s) => ({
      categoryId: s.categoryId,
      label: s.label,
      color: s.color,
      amount: s.amount,
      pct: s.pct,
    })),
  };
}