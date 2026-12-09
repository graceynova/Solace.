import React, { useEffect, useMemo, useState } from 'react';
import { FinanceTransaction, LanguageCode } from '../../types/finance';
import {
  AnalyticsCategoryLike,
  buildComparisonSideMetrics,
  calcDeltaPercent,
  ComparisonSideMetrics,
  DateRangeWindow,
  formatMonthYearLabel,
  getCategoryDisplayName,
  getMonthLastDay,
} from '../../utils/analyticsCalc';
import {
  DEFAULT_CHART_COLORS,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../../utils/chartColors';
import { formatMoney } from '../../utils/financeCalc';
import { DropdownSelect } from '../DropdownSelect';

interface ComparisonModePanelProps {
  lang: LanguageCode;
  currency: string;
  selectedYearMonth: string;
  windowInfo: DateRangeWindow;
  dimensionFilteredTx: FinanceTransaction[];
  currentWindowTx: FinanceTransaction[];
  categories: AnalyticsCategoryLike[];
  onClose: () => void;
}

interface RadarAxisPoint {
  label: string;
  valA: number;
  valB: number;
  formattedA: string;
  formattedB: string;
}

export const ComparisonModePanel: React.FC<ComparisonModePanelProps> = ({
  lang,
  currency,
  selectedYearMonth,
  dimensionFilteredTx,
  categories,
  onClose,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const [compareTarget, setCompareTarget] = useState<'periods' | 'categories'>(
    'periods'
  );
  // เลือกรูปแบบช่วงเวลาได้ทั้ง "รายเดือน (เดือน + ปี)" และ "รายปี (ทั้งปี)"
  const [granularity, setGranularity] = useState<'month_year' | 'year'>(
    'month_year'
  );

  // สีของกราฟ Radar ปรับแต่งได้เอง
  const [radarPickerOpen, setRadarPickerOpen] = useState<boolean>(false);
  const [radarColors, setRadarColors] = useState<{
    seriesA: string;
    seriesB: string;
  }>(() => loadCustomChartColors().radarCompare);
  const [hoveredAxisIdx, setHoveredAxisIdx] = useState<number | null>(null);

  useEffect(() => {
    const syncColors = () => {
      setRadarColors(loadCustomChartColors().radarCompare);
    };
    window.addEventListener('gf-chart-colors-updated', syncColors);
    window.addEventListener('storage', syncColors);
    return () => {
      window.removeEventListener('gf-chart-colors-updated', syncColors);
      window.removeEventListener('storage', syncColors);
    };
  }, []);

  const handleUpdateRadarColor = (key: 'seriesA' | 'seriesB', hex: string) => {
    const current = loadCustomChartColors();
    const nextPair = { ...current.radarCompare, [key]: hex };
    setRadarColors(nextPair);
    saveCustomChartColors({ ...current, radarCompare: nextPair });
  };

  const handleResetRadarColors = () => {
    const current = loadCustomChartColors();
    const fallback = { ...DEFAULT_CHART_COLORS.radarCompare };
    setRadarColors(fallback);
    saveCustomChartColors({ ...current, radarCompare: fallback });
  };

  // สร้างรายการตัวเลือกปีและเดือน
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    const activeYear =
      selectedYearMonth.slice(0, 4) || String(new Date().getFullYear());
    const numActive = Number(activeYear) || new Date().getFullYear();
    for (let y = numActive; y >= numActive - 4; y--) {
      set.add(String(y));
    }
    for (const tx of dimensionFilteredTx) {
      const yr = tx.date.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [selectedYearMonth, dimensionFilteredTx]);

  const monthOptions = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mNum = idx + 1;
      const mStr = String(mNum).padStart(2, '0');
      const d = new Date(2026, idx, 1);
      return {
        value: mStr,
        label: d.toLocaleDateString(locale, { month: 'long' }),
      };
    });
  }, [locale]);

  const defaultYear =
    selectedYearMonth.slice(0, 4) || String(new Date().getFullYear());
  const defaultMonth = selectedYearMonth.slice(5, 7) || '01';
  const prevMonthNum = Number(defaultMonth) - 1;
  const defaultPrevYear =
    prevMonthNum < 1 ? String(Number(defaultYear) - 1) : defaultYear;
  const defaultPrevMonth =
    prevMonthNum < 1 ? '12' : String(prevMonthNum).padStart(2, '0');

  const [yearA, setYearA] = useState<string>(defaultYear);
  const [monthA, setMonthA] = useState<string>(defaultMonth);
  const [yearB, setYearB] = useState<string>(defaultPrevYear);
  const [monthB, setMonthB] = useState<string>(defaultPrevMonth);

  const [catAId, setCatAId] = useState<string>(categories[0]?.id || '');
  const [catBId, setCatBId] = useState<string>(
    categories[1]?.id || categories[0]?.id || ''
  );

  const resolvedCatAId = categories.some((c) => c.id === catAId)
    ? catAId
    : categories[0]?.id || '';
  const resolvedCatBId = categories.some((c) => c.id === catBId)
    ? catBId
    : categories[1]?.id || categories[0]?.id || '';

  const periodPrefixA =
    granularity === 'year' ? `${yearA}-` : `${yearA}-${monthA}-`;
  const periodPrefixB =
    granularity === 'year' ? `${yearB}-` : `${yearB}-${monthB}-`;

  const periodLabelA =
    granularity === 'year'
      ? lang === 'th'
        ? `ปี ${yearA}`
        : `Year ${yearA}`
      : formatMonthYearLabel(`${yearA}-${monthA}`, lang);

  const periodLabelB =
    granularity === 'year'
      ? lang === 'th'
        ? `ปี ${yearB}`
        : `Year ${yearB}`
      : formatMonthYearLabel(`${yearB}-${monthB}`, lang);

  const totalDaysA =
    granularity === 'year'
      ? 365
      : getMonthLastDay(Number(yearA) || 2026, Number(monthA) || 1);
  const totalDaysB =
    granularity === 'year'
      ? 365
      : getMonthLastDay(Number(yearB) || 2026, Number(monthB) || 1);

  const txsInPeriodA = useMemo(
    () =>
      dimensionFilteredTx.filter((tx) => tx.date.startsWith(periodPrefixA)),
    [dimensionFilteredTx, periodPrefixA]
  );

  const txsInPeriodB = useMemo(
    () =>
      dimensionFilteredTx.filter((tx) => tx.date.startsWith(periodPrefixB)),
    [dimensionFilteredTx, periodPrefixB]
  );

  const sideAMetrics: ComparisonSideMetrics = useMemo(() => {
    if (compareTarget === 'periods') {
      return buildComparisonSideMetrics({
        title: periodLabelA,
        subtitle: lang === 'th' ? 'คอลัมน์ A (หลัก)' : 'Column A (Primary)',
        transactions: txsInPeriodA,
        categories,
        totalDays: totalDaysA,
        lang,
      });
    }

    const catObj = categories.find((c) => c.id === resolvedCatAId);
    const catName = getCategoryDisplayName(catObj, resolvedCatAId, lang);
    const txs = txsInPeriodA.filter((tx) => tx.categoryId === resolvedCatAId);
    return buildComparisonSideMetrics({
      title: catName,
      subtitle: periodLabelA,
      transactions: txs,
      categories,
      totalDays: totalDaysA,
      lang,
    });
  }, [
    compareTarget,
    periodLabelA,
    txsInPeriodA,
    categories,
    totalDaysA,
    lang,
    resolvedCatAId,
  ]);

  const sideBMetrics: ComparisonSideMetrics = useMemo(() => {
    if (compareTarget === 'periods') {
      return buildComparisonSideMetrics({
        title: periodLabelB,
        subtitle: lang === 'th' ? 'คอลัมน์ B (คู่เทียบ)' : 'Column B (Baseline)',
        transactions: txsInPeriodB,
        categories,
        totalDays: totalDaysB,
        lang,
      });
    }

    const catObj = categories.find((c) => c.id === resolvedCatBId);
    const catName = getCategoryDisplayName(catObj, resolvedCatBId, lang);
    const txs = txsInPeriodB.filter((tx) => tx.categoryId === resolvedCatBId);
    return buildComparisonSideMetrics({
      title: catName,
      subtitle: periodLabelB,
      transactions: txs,
      categories,
      totalDays: totalDaysB,
      lang,
    });
  }, [
    compareTarget,
    periodLabelB,
    txsInPeriodB,
    categories,
    totalDaysB,
    lang,
    resolvedCatBId,
  ]);

  // คำนวณ 5 แกนสำหรับ Radar Graph (Compare Card แบบ Radar Graph)
  const radarAxes = useMemo<RadarAxisPoint[]>(() => {
    if (compareTarget === 'periods') {
      const netA = Math.max(0, sideAMetrics.netCashFlow);
      const netB = Math.max(0, sideBMetrics.netCashFlow);
      return [
        {
          label: lang === 'th' ? 'รายรับ' : 'Income',
          valA: sideAMetrics.income,
          valB: sideBMetrics.income,
          formattedA: formatMoney(sideAMetrics.income, currency, locale),
          formattedB: formatMoney(sideBMetrics.income, currency, locale),
        },
        {
          label: lang === 'th' ? 'รายจ่าย' : 'Expense',
          valA: sideAMetrics.expense,
          valB: sideBMetrics.expense,
          formattedA: formatMoney(sideAMetrics.expense, currency, locale),
          formattedB: formatMoney(sideBMetrics.expense, currency, locale),
        },
        {
          label: lang === 'th' ? 'เงินออมสุทธิ' : 'Net Savings',
          valA: netA,
          valB: netB,
          formattedA: formatMoney(sideAMetrics.netCashFlow, currency, locale),
          formattedB: formatMoney(sideBMetrics.netCashFlow, currency, locale),
        },
        {
          label: lang === 'th' ? 'เฉลี่ย/วัน' : 'Daily Avg',
          valA: sideAMetrics.dailyAverageExpense,
          valB: sideBMetrics.dailyAverageExpense,
          formattedA: formatMoney(
            sideAMetrics.dailyAverageExpense,
            currency,
            locale
          ),
          formattedB: formatMoney(
            sideBMetrics.dailyAverageExpense,
            currency,
            locale
          ),
        },
        {
          label: lang === 'th' ? 'จำนวนบิล' : 'Tx Count',
          valA: sideAMetrics.txCount,
          valB: sideBMetrics.txCount,
          formattedA: `${sideAMetrics.txCount}`,
          formattedB: `${sideBMetrics.txCount}`,
        },
      ];
    }

    // โหมด Compare Categories
    const catATxs = txsInPeriodA.filter(
      (tx) => tx.categoryId === resolvedCatAId
    );
    const catBTxs = txsInPeriodB.filter(
      (tx) => tx.categoryId === resolvedCatBId
    );

    const totalA = catATxs.reduce((s, t) => s + t.baseAmount, 0);
    const totalB = catBTxs.reduce((s, t) => s + t.baseAmount, 0);

    const periodAllExpenseA = txsInPeriodA
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.baseAmount, 0);
    const periodAllExpenseB = txsInPeriodB
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.baseAmount, 0);

    const shareA =
      periodAllExpenseA > 0
        ? Math.min(100, Math.round((totalA / periodAllExpenseA) * 100))
        : 0;
    const shareB =
      periodAllExpenseB > 0
        ? Math.min(100, Math.round((totalB / periodAllExpenseB) * 100))
        : 0;

    const avgBillA = catATxs.length > 0 ? totalA / catATxs.length : 0;
    const avgBillB = catBTxs.length > 0 ? totalB / catBTxs.length : 0;

    const maxBillA = catATxs.reduce(
      (m, t) => (t.baseAmount > m ? t.baseAmount : m),
      0
    );
    const maxBillB = catBTxs.reduce(
      (m, t) => (t.baseAmount > m ? t.baseAmount : m),
      0
    );

    return [
      {
        label: lang === 'th' ? 'ยอดรวม' : 'Total',
        valA: totalA,
        valB: totalB,
        formattedA: formatMoney(totalA, currency, locale),
        formattedB: formatMoney(totalB, currency, locale),
      },
      {
        label: lang === 'th' ? 'สัดส่วน %' : 'Share %',
        valA: shareA,
        valB: shareB,
        formattedA: `${shareA}%`,
        formattedB: `${shareB}%`,
      },
      {
        label: lang === 'th' ? 'จำนวนครั้ง' : 'Count',
        valA: catATxs.length,
        valB: catBTxs.length,
        formattedA: `${catATxs.length}`,
        formattedB: `${catBTxs.length}`,
      },
      {
        label: lang === 'th' ? 'เฉลี่ย/บิล' : 'Avg / Bill',
        valA: avgBillA,
        valB: avgBillB,
        formattedA: formatMoney(avgBillA, currency, locale),
        formattedB: formatMoney(avgBillB, currency, locale),
      },
      {
        label: lang === 'th' ? 'สูงสุดต่อบิล' : 'Max Bill',
        valA: maxBillA,
        valB: maxBillB,
        formattedA: formatMoney(maxBillA, currency, locale),
        formattedB: formatMoney(maxBillB, currency, locale),
      },
    ];
  }, [
    compareTarget,
    sideAMetrics,
    sideBMetrics,
    txsInPeriodA,
    txsInPeriodB,
    resolvedCatAId,
    resolvedCatBId,
    currency,
    locale,
    lang,
  ]);

  // คำนวณพิกัด SVG สำหรับ Radar Graph
  const radarGeometry = useMemo(() => {
    const cx = 180;
    const cy = 150;
    const maxR = 96;
    const count = radarAxes.length;

    const axisCoords = radarAxes.map((axis, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
      const maxVal = Math.max(axis.valA, axis.valB, 1);
      const ratioA = Math.max(0.08, Math.min(1, axis.valA / maxVal));
      const ratioB = Math.max(0.08, Math.min(1, axis.valB / maxVal));

      const outerX = cx + maxR * Math.cos(angle);
      const outerY = cy + maxR * Math.sin(angle);
      const labelX = cx + (maxR + 24) * Math.cos(angle);
      const labelY = cy + (maxR + 18) * Math.sin(angle);

      const ptAx = cx + maxR * ratioA * Math.cos(angle);
      const ptAy = cy + maxR * ratioA * Math.sin(angle);

      const ptBx = cx + maxR * ratioB * Math.cos(angle);
      const ptBy = cy + maxR * ratioB * Math.sin(angle);

      return {
        axis,
        outerX,
        outerY,
        labelX,
        labelY,
        ptAx,
        ptAy,
        ptBx,
        ptBy,
      };
    });

    const polygonAPoints = axisCoords
      .map((p) => `${p.ptAx.toFixed(1)},${p.ptAy.toFixed(1)}`)
      .join(' ');
    const polygonBPoints = axisCoords
      .map((p) => `${p.ptBx.toFixed(1)},${p.ptBy.toFixed(1)}`)
      .join(' ');

    const rings = [0.25, 0.5, 0.75, 1].map((level) => {
      const pts = Array.from({ length: count }, (_, idx) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
        const rx = cx + maxR * level * Math.cos(angle);
        const ry = cy + maxR * level * Math.sin(angle);
        return `${rx.toFixed(1)},${ry.toFixed(1)}`;
      }).join(' ');
      return pts;
    });

    return {
      cx,
      cy,
      axisCoords,
      polygonAPoints,
      polygonBPoints,
      rings,
    };
  }, [radarAxes]);

  const expenseDiff = sideAMetrics.expense - sideBMetrics.expense;
  const expenseDiffPct = calcDeltaPercent(
    sideAMetrics.expense,
    sideBMetrics.expense
  );
  const netDiff = sideAMetrics.netCashFlow - sideBMetrics.netCashFlow;

  const renderColumnCard = (
    badge: string,
    metrics: ComparisonSideMetrics,
    accentDot: string
  ) => {
    return (
      <div className="rounded-2xl bg-[#F7F7F6] p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4 tabular-nums">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                style={{ backgroundColor: accentDot }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                {badge}
              </span>
            </div>
            <h3 className="text-lg text-[#18181B] mt-0.5">{metrics.title}</h3>
            <p className="text-[11px] text-[#71717A]">{metrics.subtitle}</p>
          </div>

          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8">
            {metrics.txCount} {lang === 'th' ? 'รายการ' : 'items'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white p-3 ring-1 ring-[#18181B]/6">
            <p className="text-[11px] text-[#71717A]">
              {lang === 'th' ? 'รายรับรวม' : 'Income'}
            </p>
            <p className="text-base text-[#15803D] mt-0.5">
              +{formatMoney(metrics.income, currency, locale)}
            </p>
          </div>

          <div className="rounded-xl bg-white p-3 ring-1 ring-[#18181B]/6">
            <p className="text-[11px] text-[#71717A]">
              {lang === 'th' ? 'รายจ่ายรวม' : 'Expense'}
            </p>
            <p className="text-base text-[#E11D48] mt-0.5">
              -{formatMoney(metrics.expense, currency, locale)}
            </p>
          </div>

          <div className="rounded-xl bg-white p-3 ring-1 ring-[#18181B]/6">
            <p className="text-[11px] text-[#71717A]">
              {lang === 'th' ? 'สุทธิ (Net)' : 'Net Cash Flow'}
            </p>
            <p
              className={`text-base mt-0.5 ${
                metrics.netCashFlow >= 0 ? 'text-[#18181B]' : 'text-[#BE123C]'
              }`}
            >
              {metrics.netCashFlow >= 0 ? '+' : '-'}
              {formatMoney(Math.abs(metrics.netCashFlow), currency, locale)}
            </p>
          </div>

          <div className="rounded-xl bg-white p-3 ring-1 ring-[#18181B]/6">
            <p className="text-[11px] text-[#71717A]">
              {lang === 'th' ? 'เฉลี่ย/วัน' : 'Daily Avg'}
            </p>
            <p className="text-base text-[#18181B] mt-0.5">
              {formatMoney(metrics.dailyAverageExpense, currency, locale)}
            </p>
          </div>
        </div>

        {compareTarget === 'periods' && (
          <div className="space-y-2 pt-2 border-t border-[#18181B]/8">
            <p className="text-[11px] text-[#71717A]">
              {lang === 'th'
                ? 'หมวดจ่ายสูงสุดในช่วงนี้'
                : 'Top Expense Categories'}
            </p>
            {metrics.topCategories.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">
                {lang === 'th' ? 'ไม่มีรายจ่าย' : 'No expenses'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {metrics.topCategories.map((cat) => (
                  <div
                    key={cat.categoryId}
                    className="flex items-center justify-between text-xs bg-white rounded-xl px-3 py-1.5 ring-1 ring-[#18181B]/6"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        style={{ backgroundColor: cat.color }}
                        className="h-2 w-2 rounded-full shrink-0"
                      />
                      <span className="text-[#18181B] truncate">
                        {cat.label}
                      </span>
                    </div>
                    <span className="text-[#52525B] shrink-0">
                      {formatMoney(cat.amount, currency, locale)} (
                      {Math.round(cat.pct)}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 space-y-5">
      {/* Header + สลับโหมดเทียบช่วงเวลา / เทียบหมวดหมู่ + สลับรายเดือน / รายปี */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#18181B]/8">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
            ANALYZE 2 COLUMNS & RADAR
          </span>
          <h2 className="text-lg sm:text-xl text-[#18181B]">
            {lang === 'th'
              ? 'โหมดเปรียบเทียบเชิงลึก (Comparison Mode)'
              : 'Side-by-Side Comparison Mode'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* สลับ Compare Periods vs Compare Categories */}
          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
            <button
              type="button"
              onClick={() => setCompareTarget('periods')}
              className={`rounded-xl px-3 py-1.5 transition cursor-pointer ${
                compareTarget === 'periods'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'เทียบช่วงเวลา' : 'Compare Periods'}
            </button>
            <button
              type="button"
              onClick={() => setCompareTarget('categories')}
              className={`rounded-xl px-3 py-1.5 transition cursor-pointer ${
                compareTarget === 'categories'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'เทียบหมวดหมู่' : 'Compare Categories'}
            </button>
          </div>

          {/* สลับรูปแบบช่วงเวลา: เดือน + ปี หรือ รายปี */}
          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
            <button
              type="button"
              onClick={() => setGranularity('month_year')}
              className={`rounded-xl px-3 py-1.5 transition cursor-pointer ${
                granularity === 'month_year'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'เดือน + ปี' : 'Month & Year'}
            </button>
            <button
              type="button"
              onClick={() => setGranularity('year')}
              className={`rounded-xl px-3 py-1.5 transition cursor-pointer ${
                granularity === 'year'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'รายปี' : 'Full Year'}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
          >
            ✕ {lang === 'th' ? 'ปิด' : 'Close'}
          </button>
        </div>
      </div>

      {/* ตัวเลือกของ Column A และ Column B (รองรับทั้งเลือกหมวดหมู่ + เดือน + ปี หรือ ปี) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Column A Selectors */}
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-[#18181B]">
            <span
              style={{ backgroundColor: radarColors.seriesA }}
              className="h-2.5 w-2.5 rounded-full"
            />
            <span>
              {lang === 'th' ? 'คอลัมน์ A (ฝั่งซ้าย)' : 'Column A (Left)'}
            </span>
          </div>

          {compareTarget === 'categories' && (
            <DropdownSelect
              value={resolvedCatAId}
              onChange={(val) => setCatAId(val)}
              ariaLabel="Column A Category"
              options={categories.map((c) => ({
                value: c.id,
                label: getCategoryDisplayName(c, c.id, lang),
              }))}
            />
          )}

          <div
            className={
              granularity === 'month_year'
                ? 'grid grid-cols-2 gap-2'
                : 'grid grid-cols-1'
            }
          >
            {granularity === 'month_year' && (
              <DropdownSelect
                value={monthA}
                onChange={(val) => setMonthA(val)}
                ariaLabel="Column A Month"
                options={monthOptions}
              />
            )}
            <DropdownSelect
              value={yearA}
              onChange={(val) => setYearA(val)}
              ariaLabel="Column A Year"
              options={availableYears.map((y) => ({
                value: y,
                label: lang === 'th' ? `ปี ${y}` : y,
              }))}
            />
          </div>
        </div>

        {/* Column B Selectors */}
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-[#18181B]">
            <span
              style={{ backgroundColor: radarColors.seriesB }}
              className="h-2.5 w-2.5 rounded-full"
            />
            <span>
              {lang === 'th' ? 'คอลัมน์ B (ฝั่งขวา)' : 'Column B (Right)'}
            </span>
          </div>

          {compareTarget === 'categories' && (
            <DropdownSelect
              value={resolvedCatBId}
              onChange={(val) => setCatBId(val)}
              ariaLabel="Column B Category"
              options={categories.map((c) => ({
                value: c.id,
                label: getCategoryDisplayName(c, c.id, lang),
              }))}
            />
          )}

          <div
            className={
              granularity === 'month_year'
                ? 'grid grid-cols-2 gap-2'
                : 'grid grid-cols-1'
            }
          >
            {granularity === 'month_year' && (
              <DropdownSelect
                value={monthB}
                onChange={(val) => setMonthB(val)}
                ariaLabel="Column B Month"
                options={monthOptions}
              />
            )}
            <DropdownSelect
              value={yearB}
              onChange={(val) => setYearB(val)}
              ariaLabel="Column B Year"
              options={availableYears.map((y) => ({
                value: y,
                label: lang === 'th' ? `ปี ${y}` : y,
              }))}
            />
          </div>
        </div>
      </div>

      {/* การ์ด Radar Graph เปรียบเทียบ A vs B (ปรับสีเองได้) */}
      <div className="rounded-2xl bg-[#F7F7F6] p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base text-[#18181B]">
              {lang === 'th'
                ? 'กราฟเรดาร์เปรียบเทียบมิติ (Radar Comparison)'
                : 'Multi-Axis Radar Comparison'}
            </h3>
            <p className="text-xs text-[#71717A]">
              {lang === 'th'
                ? 'เปรียบเทียบโครงสร้างตัวเลขระหว่างฝั่ง A และฝั่ง B'
                : 'Visualizing balance across 5 dimensions'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#18181B]">
              <span
                style={{ backgroundColor: radarColors.seriesA }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span className="truncate max-w-[120px]">
                {sideAMetrics.title}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#18181B]">
              <span
                style={{ backgroundColor: radarColors.seriesB }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span className="truncate max-w-[120px]">
                {sideBMetrics.title}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setRadarPickerOpen((prev) => !prev)}
              className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
                radarPickerOpen
                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                  : 'bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
              }`}
            >
              🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
            </button>
          </div>
        </div>

        {radarPickerOpen && (
          <div className="rounded-2xl bg-white ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl bg-[#F7F7F6] px-2.5 py-1.5 cursor-pointer">
                <input
                  type="color"
                  value={radarColors.seriesA}
                  onChange={(e) =>
                    handleUpdateRadarColor('seriesA', e.target.value)
                  }
                  className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="text-[#18181B]">{sideAMetrics.title}</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-xl bg-[#F7F7F6] px-2.5 py-1.5 cursor-pointer">
                <input
                  type="color"
                  value={radarColors.seriesB}
                  onChange={(e) =>
                    handleUpdateRadarColor('seriesB', e.target.value)
                  }
                  className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="text-[#18181B]">{sideBMetrics.title}</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleResetRadarColors}
              className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
            >
              {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-6 flex justify-center">
            <svg
              viewBox="0 0 360 300"
              className="w-full max-w-[340px] h-64 overflow-visible select-none"
            >
              {/* ใยแมงมุม 4 ชั้น */}
              {radarGeometry.rings.map((ringPts, idx) => (
                <polygon
                  key={idx}
                  points={ringPts}
                  fill="none"
                  stroke="#18181B"
                  strokeOpacity={idx === 3 ? 0.16 : 0.08}
                  strokeWidth="1"
                />
              ))}

              {/* เส้นแกนทั้ง 5 ทิศ */}
              {radarGeometry.axisCoords.map((item, idx) => (
                <g key={idx}>
                  <line
                    x1={radarGeometry.cx}
                    y1={radarGeometry.cy}
                    x2={item.outerX}
                    y2={item.outerY}
                    stroke="#18181B"
                    strokeOpacity="0.1"
                    strokeWidth="1"
                  />
                  <text
                    x={item.labelX}
                    y={item.labelY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={hoveredAxisIdx === idx ? '#18181B' : '#71717A'}
                    style={{ fontSize: '11px' }}
                  >
                    {item.axis.label}
                  </text>
                </g>
              ))}

              {/* พื้นที่ Polygon ฝั่ง B */}
              <polygon
                points={radarGeometry.polygonBPoints}
                fill={radarColors.seriesB}
                fillOpacity="0.22"
                stroke={radarColors.seriesB}
                strokeWidth="2"
              />

              {/* พื้นที่ Polygon ฝั่ง A */}
              <polygon
                points={radarGeometry.polygonAPoints}
                fill={radarColors.seriesA}
                fillOpacity="0.24"
                stroke={radarColors.seriesA}
                strokeWidth="2.2"
              />

              {/* จุดปลายแต่ละแกน */}
              {radarGeometry.axisCoords.map((item, idx) => (
                <g
                  key={`pts-${idx}`}
                  onMouseEnter={() => setHoveredAxisIdx(idx)}
                  onMouseLeave={() => setHoveredAxisIdx(null)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={item.ptBx}
                    cy={item.ptBy}
                    r={hoveredAxisIdx === idx ? 5 : 3.5}
                    fill={radarColors.seriesB}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={item.ptAx}
                    cy={item.ptAy}
                    r={hoveredAxisIdx === idx ? 5.5 : 4}
                    fill={radarColors.seriesA}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </g>
              ))}
            </svg>
          </div>

          {/* ตารางเปรียบเทียบตัวเลขทั้ง 5 แกนข้าง Radar Graph */}
          <div className="md:col-span-6 space-y-2 tabular-nums">
            {radarAxes.map((axis, idx) => (
              <div
                key={axis.label}
                onMouseEnter={() => setHoveredAxisIdx(idx)}
                onMouseLeave={() => setHoveredAxisIdx(null)}
                className={`rounded-xl bg-white px-3.5 py-2 ring-1 transition flex items-center justify-between gap-2 text-xs ${
                  hoveredAxisIdx === idx
                    ? 'ring-[#18181B]/30 shadow-2xs'
                    : 'ring-[#18181B]/6'
                }`}
              >
                <span className="text-[#52525B]">{axis.label}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    style={{ color: radarColors.seriesA }}
                    className="font-medium"
                  >
                    {axis.formattedA}
                  </span>
                  <span className="text-[#A1A1AA]">vs</span>
                  <span
                    style={{ color: radarColors.seriesB }}
                    className="font-medium"
                  >
                    {axis.formattedB}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* แถบสรุปส่วนต่าง A เทียบ B */}
      <div className="rounded-2xl bg-[#F7F7F6] px-4 py-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
        <span className="text-[#52525B]">
          {lang === 'th'
            ? `สรุปส่วนต่าง (${sideAMetrics.title} เทียบ ${sideBMetrics.title}):`
            : `Variance (${sideAMetrics.title} vs ${sideBMetrics.title}):`}
        </span>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 ring-1 ${
              expenseDiff <= 0
                ? 'bg-emerald-50 text-[#15803D] ring-emerald-600/15'
                : 'bg-rose-50 text-[#BE123C] ring-rose-600/15'
            }`}
          >
            {lang === 'th' ? 'รายจ่ายต่างกัน' : 'Expense Diff'}:{' '}
            {expenseDiff >= 0 ? '+' : '-'}
            {formatMoney(Math.abs(expenseDiff), currency, locale)}
            {expenseDiffPct !== null
              ? ` (${expenseDiffPct >= 0 ? '+' : ''}${expenseDiffPct.toFixed(1)}%)`
              : ''}
          </span>

          {compareTarget === 'periods' && (
            <span
              className={`rounded-full px-3 py-1 ring-1 ${
                netDiff >= 0
                  ? 'bg-emerald-50 text-[#15803D] ring-emerald-600/15'
                  : 'bg-rose-50 text-[#BE123C] ring-rose-600/15'
              }`}
            >
              {lang === 'th' ? 'เงินเหลือเก็บต่างกัน' : 'Net Diff'}:{' '}
              {netDiff >= 0 ? '+' : '-'}
              {formatMoney(Math.abs(netDiff), currency, locale)}
            </span>
          )}
        </div>
      </div>

      {/* 2 Columns Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {renderColumnCard('COLUMN A', sideAMetrics, radarColors.seriesA)}
        {renderColumnCard('COLUMN B', sideBMetrics, radarColors.seriesB)}
      </div>
    </section>
  );
};