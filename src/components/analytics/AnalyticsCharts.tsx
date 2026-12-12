import React, { useEffect, useMemo, useState } from 'react';
import {
  FinanceAccount,
  FinanceCategory,
  FinanceTransaction,
  LanguageCode,
} from '../../types/finance';
import {
  DEFAULT_CHART_COLORS,
  DEFAULT_DONUT_PALETTE,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../../utils/chartColors';
import { formatMoney } from '../../utils/financeCalc';
import { CategoryIconBadge } from '../CategoryIconBadge';
import { ChartFullViewModal, ChartInspectItem } from '../charts/ChartFullViewModal';

interface AnalyticsChartsProps {
  lang: LanguageCode;
  currency: string;
  barMonthsCount: 6 | 12;
  onChangeBarMonthsCount: (count: 6 | 12) => void;
  monthlyBars: Array<{
    yearMonth?: string;
    month?: string;
    label: string;
    shortLabel?: string;
    income: number;
    expense: number;
    net?: number;
  }>;
  trendMode: 'cumulative_savings' | 'daily_expense';
  onChangeTrendMode: (mode: 'cumulative_savings' | 'daily_expense') => void;
  trendPoints: Array<{
    date?: string;
    day?: string;
    label: string;
    value: number;
  }>;
  donutFocusType: 'expense' | 'income';
  onChangeDonutFocusType: (t: 'expense' | 'income') => void;
  categorySlices: Array<{
    categoryId?: string;
    id?: string;
    label?: string;
    name?: string;
    icon?: string;
    color: string;
    amount: number;
    percentage?: number;
    sharePct?: number;
  }>;
  drillCategoryId: string | null;
  onSelectDrillCategory: (catId: string | null) => void;
  currentWindowTx?: FinanceTransaction[];
  categories?: FinanceCategory[];
  accounts?: FinanceAccount[];
  topSpendingItems?: Array<{
    categoryId?: string;
    id?: string;
    label?: string;
    name?: string;
    icon?: string;
    color?: string;
    amount: number;
    percentage?: number;
    sharePct?: number;
    txCount?: number;
    count?: number;
  }>;
  topTransactions?: Array<{
    tx: FinanceTransaction;
    categoryName?: string;
    categoryIcon?: string;
    categoryColor?: string;
    accountName?: string;
  }>;
  onSelectTransaction?: (tx: FinanceTransaction) => void;
}

const TREND_COLOR_SWATCHES = [
  '#18181B',
  '#16A34A',
  '#2563EB',
  '#F27824',
  '#EC4899',
  '#8B5CF6',
];

function formatCompactAxis(val: number, currency: string): string {
  const sym = currency.toUpperCase() === 'THB' ? '฿' : '';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${sym}${Math.round(abs / 1_000)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildRoundedDonutSlicePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
  cornerR = 5
): string {
  const span = endDeg - startDeg;
  if (span <= 0.4) return '';

  if (span >= 359.5) {
    const p1 = polarToCartesian(cx, cy, outerR, 0);
    const p2 = polarToCartesian(cx, cy, outerR, 180);
    const i1 = polarToCartesian(cx, cy, innerR, 0);
    const i2 = polarToCartesian(cx, cy, innerR, 180);
    return [
      `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 1 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 1 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `M ${i1.x.toFixed(2)} ${i1.y.toFixed(2)}`,
      `A ${innerR} ${innerR} 0 1 0 ${i2.x.toFixed(2)} ${i2.y.toFixed(2)}`,
      `A ${innerR} ${innerR} 0 1 0 ${i1.x.toFixed(2)} ${i1.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  const gapDeg = Math.min(2.6, span * 0.28);
  const a1 = startDeg + gapDeg / 2;
  const a2 = endDeg - gapDeg / 2;
  const effectiveSpan = a2 - a1;
  if (effectiveSpan <= 0.4) return '';

  const maxCornerByThickness = (outerR - innerR) * 0.32;
  const maxCornerByInnerArc = ((effectiveSpan * Math.PI) / 180) * innerR * 0.36;
  const c = Math.max(
    0.8,
    Math.min(cornerR, maxCornerByThickness, maxCornerByInnerArc)
  );

  const outerInsetDeg = ((c / outerR) * 180) / Math.PI;
  const innerInsetDeg = ((c / innerR) * 180) / Math.PI;

  const pOuterStart = polarToCartesian(cx, cy, outerR, a1 + outerInsetDeg);
  const pOuterEnd = polarToCartesian(cx, cy, outerR, a2 - outerInsetDeg);
  const qOuterEnd = polarToCartesian(cx, cy, outerR, a2);
  const pRightOuter = polarToCartesian(cx, cy, outerR - c, a2);

  const pRightInner = polarToCartesian(cx, cy, innerR + c, a2);
  const qInnerEnd = polarToCartesian(cx, cy, innerR, a2);
  const pInnerEnd = polarToCartesian(cx, cy, innerR, a2 - innerInsetDeg);

  const pInnerStart = polarToCartesian(cx, cy, innerR, a1 + innerInsetDeg);
  const qInnerStart = polarToCartesian(cx, cy, innerR, a1);
  const pLeftInner = polarToCartesian(cx, cy, innerR + c, a1);

  const pLeftOuter = polarToCartesian(cx, cy, outerR - c, a1);
  const qOuterStart = polarToCartesian(cx, cy, outerR, a1);

  const largeArcFlag = effectiveSpan - outerInsetDeg * 2 > 180 ? 1 : 0;
  const largeInnerArcFlag = effectiveSpan - innerInsetDeg * 2 > 180 ? 1 : 0;

  return [
    `M ${pOuterStart.x.toFixed(2)} ${pOuterStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${pOuterEnd.x.toFixed(2)} ${pOuterEnd.y.toFixed(2)}`,
    `Q ${qOuterEnd.x.toFixed(2)} ${qOuterEnd.y.toFixed(2)} ${pRightOuter.x.toFixed(2)} ${pRightOuter.y.toFixed(2)}`,
    `L ${pRightInner.x.toFixed(2)} ${pRightInner.y.toFixed(2)}`,
    `Q ${qInnerEnd.x.toFixed(2)} ${qInnerEnd.y.toFixed(2)} ${pInnerEnd.x.toFixed(2)} ${pInnerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeInnerArcFlag} 0 ${pInnerStart.x.toFixed(2)} ${pInnerStart.y.toFixed(2)}`,
    `Q ${qInnerStart.x.toFixed(2)} ${qInnerStart.y.toFixed(2)} ${pLeftInner.x.toFixed(2)} ${pLeftInner.y.toFixed(2)}`,
    `L ${pLeftOuter.x.toFixed(2)} ${pLeftOuter.y.toFixed(2)}`,
    `Q ${qOuterStart.x.toFixed(2)} ${qOuterStart.y.toFixed(2)} ${pOuterStart.x.toFixed(2)} ${pOuterStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function getContrastingTextColor(hexColor: string): string {
  const cleaned = (hexColor || '').replace('#', '').trim();
  if (cleaned.length !== 6) return '#18181B';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '#18181B';
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52 ? '#FFFFFF' : '#18181B';
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({
  lang,
  currency,
  barMonthsCount,
  onChangeBarMonthsCount,
  monthlyBars,
  trendMode,
  onChangeTrendMode,
  trendPoints,
  donutFocusType,
  onChangeDonutFocusType,
  categorySlices,
  drillCategoryId,
  onSelectDrillCategory,
  currentWindowTx = [],
  categories = [],
  accounts = [],
  topTransactions = [],
  onSelectTransaction,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredSliceKey, setHoveredSliceKey] = useState<string | null>(null);
  const [rankingType, setRankingType] = useState<'expense' | 'income'>(
    'expense'
  );

  // Full View Modals
  const [barFullViewOpen, setBarFullViewOpen] = useState<boolean>(false);
  const [trendFullViewOpen, setTrendFullViewOpen] = useState<boolean>(false);
  const [donutFullViewOpen, setDonutFullViewOpen] = useState<boolean>(false);

  // Color Picker States
  const [barPickerOpen, setBarPickerOpen] = useState<boolean>(false);
  const [trendPickerOpen, setTrendPickerOpen] = useState<boolean>(false);
  const [donutPickerOpen, setDonutPickerOpen] = useState<boolean>(false);

  const [barColors, setBarColors] = useState<{
    income: string;
    expense: string;
  }>(() => loadCustomChartColors().incomeVsExpense);

  const [trendLineColor, setTrendLineColor] = useState<string>(
    () =>
      loadCustomChartColors().cumulativeTrend?.line ||
      DEFAULT_CHART_COLORS.cumulativeTrend.line
  );

  const [customByCat, setCustomByCat] = useState<Record<string, string>>(
    () => loadCustomChartColors().whereSpendingByCategory
  );

  useEffect(() => {
    const syncColors = () => {
      const loaded = loadCustomChartColors();
      setBarColors(loaded.incomeVsExpense);
      setTrendLineColor(
        loaded.cumulativeTrend?.line ||
          DEFAULT_CHART_COLORS.cumulativeTrend.line
      );
      setCustomByCat(loaded.whereSpendingByCategory);
    };
    window.addEventListener('gf-chart-colors-updated', syncColors);
    window.addEventListener('storage', syncColors);
    return () => {
      window.removeEventListener('gf-chart-colors-updated', syncColors);
      window.removeEventListener('storage', syncColors);
    };
  }, []);

  const handleUpdateBarColor = (key: 'income' | 'expense', hex: string) => {
    const current = loadCustomChartColors();
    const nextPair = { ...current.incomeVsExpense, [key]: hex };
    setBarColors(nextPair);
    saveCustomChartColors({ ...current, incomeVsExpense: nextPair });
  };

  const handleResetBarColors = () => {
    const current = loadCustomChartColors();
    const fallback = { ...DEFAULT_CHART_COLORS.incomeVsExpense };
    setBarColors(fallback);
    saveCustomChartColors({ ...current, incomeVsExpense: fallback });
  };

  const handleUpdateTrendColor = (hex: string) => {
    const current = loadCustomChartColors();
    setTrendLineColor(hex);
    saveCustomChartColors({
      ...current,
      cumulativeTrend: { line: hex },
    });
  };

  const handleResetTrendColor = () => {
    const current = loadCustomChartColors();
    const fallback = DEFAULT_CHART_COLORS.cumulativeTrend.line;
    setTrendLineColor(fallback);
    saveCustomChartColors({
      ...current,
      cumulativeTrend: { line: fallback },
    });
  };

  const handleUpdateSliceColor = (catId: string, hex: string) => {
    const current = loadCustomChartColors();
    const nextMap = { ...current.whereSpendingByCategory, [catId]: hex };
    setCustomByCat(nextMap);
    saveCustomChartColors({ ...current, whereSpendingByCategory: nextMap });
  };

  const handleResetSliceColors = () => {
    const current = loadCustomChartColors();
    setCustomByCat({});
    saveCustomChartColors({ ...current, whereSpendingByCategory: {} });
  };

  const maxBarValue = useMemo(() => {
    let maxVal = 0;
    for (const b of monthlyBars) {
      if (b.income > maxVal) maxVal = b.income;
      if (b.expense > maxVal) maxVal = b.expense;
    }
    return maxVal > 0 ? maxVal : 1;
  }, [monthlyBars]);

  const hoveredBarTooltipMeta = useMemo(() => {
    if (hoveredBarIdx === null || !monthlyBars[hoveredBarIdx]) return null;
    const item = monthlyBars[hoveredBarIdx];
    const totalCols = Math.max(1, monthlyBars.length);
    const rawCenterPct = ((hoveredBarIdx + 0.5) / totalCols) * 100;
    const clampedLeftPct = Math.max(18, Math.min(82, rawCenterPct));
    const netVal =
      typeof item.net === 'number' ? item.net : item.income - item.expense;
    return { item, netVal, leftPct: clampedLeftPct };
  }, [hoveredBarIdx, monthlyBars]);

  // ขยายความสูงและขนาดแกนของ Cumulative Net Trend ให้อ่านชัดและรองรับ Slide Horizontally
  const trendSvg = useMemo(() => {
    const width = 680;
    const height = 250;
    const padLeft = 58;
    const padRight = 22;
    const padTop = 24;
    const padBottom = 34;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const safePoints =
      trendPoints.length > 0 ? trendPoints : [{ label: '1', value: 0 }];

    let minVal = Math.min(0, ...safePoints.map((p) => p.value));
    let maxVal = Math.max(0, ...safePoints.map((p) => p.value));
    if (maxVal === minVal) {
      maxVal += 100;
      minVal -= 100;
    }
    const span = maxVal - minVal;

    const coords = safePoints.map((p, idx) => {
      const x =
        padLeft +
        (safePoints.length <= 1
          ? innerW / 2
          : (idx / (safePoints.length - 1)) * innerW);
      const y = padTop + innerH - ((p.value - minVal) / span) * innerH;
      return { ...p, idx, x, y };
    });

    const linePath = coords
      .map(
        (c, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
      )
      .join(' ');

    const zeroY = padTop + innerH - ((0 - minVal) / span) * innerH;
    const areaPath =
      coords.length > 0
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(
            1
          )} ${zeroY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zeroY.toFixed(
            1
          )} Z`
        : '';

    const yTicks = [maxVal, minVal + span * 0.5, minVal].map((val) => ({
      val,
      y: padTop + innerH - ((val - minVal) / span) * innerH,
    }));

    const xTickStep = Math.max(1, Math.ceil(coords.length / 10));
    const xTicks = coords.filter(
      (_, idx) => idx === 0 || idx === coords.length - 1 || idx % xTickStep === 0
    );

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      innerH,
      zeroY,
      coords,
      linePath,
      areaPath,
      yTicks,
      xTicks,
    };
  }, [trendPoints]);

  // Donut Segments
  const donutMeta = useMemo(() => {
    const total = categorySlices.reduce(
      (sum, s) => sum + Math.max(0, s.amount),
      0
    );
    const cx = 100;
    const cy = 100;
    const outerR = 88;
    const innerR = 48;
    const labelR = (outerR + innerR) / 2;
    let currentAngle = 0;

    const segments = categorySlices.map((s, idx) => {
      const key = s.categoryId || s.id || `slice-${idx}`;
      const label = s.label || s.name || key;
      const safeVal = Math.max(0, s.amount);
      const fraction = total > 0 ? safeVal / total : 0;
      const pct =
        typeof s.percentage === 'number'
          ? Math.round(s.percentage)
          : typeof s.sharePct === 'number'
            ? Math.round(s.sharePct)
            : total > 0
              ? Math.round(fraction * 100)
              : 0;
      const sweepDeg = fraction * 360;
      const startDeg = currentAngle;
      const endDeg = currentAngle + sweepDeg;
      const midDeg = startDeg + sweepDeg / 2;
      currentAngle = endDeg;

      const resolvedColor =
        customByCat[key] ||
        s.color ||
        DEFAULT_DONUT_PALETTE[idx % DEFAULT_DONUT_PALETTE.length];

      const pathD = buildRoundedDonutSlicePath(
        cx,
        cy,
        outerR,
        innerR,
        startDeg,
        endDeg,
        5
      );
      const labelPos = polarToCartesian(cx, cy, labelR, midDeg);

      return {
        key,
        label,
        icon: s.icon,
        amount: safeVal,
        color: resolvedColor,
        pct,
        pathD,
        labelPos,
        showInsidePct: pct >= 6 && sweepDeg >= 20,
        insideTextColor: getContrastingTextColor(resolvedColor),
      };
    });

    return { total, segments };
  }, [categorySlices, customByCat]);

  // Ranking Top 10 (รองรับทั้ง currentWindowTx และ fallback topTransactions)
  const rankingList = useMemo(() => {
    if (currentWindowTx.length > 0) {
      const catMap = new Map<
        string,
        { name: string; iconValue?: string; color?: string }
      >();
      categories.forEach((c) => {
        catMap.set(c.id, {
          name: (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id,
          iconValue: (c as any).iconValue,
          color: c.color,
        });
      });

      const accMap = new Map<string, string>();
      accounts.forEach((a) => accMap.set(a.id, a.name));

      return currentWindowTx
        .filter((tx) => {
          if (tx.type !== rankingType) return false;
          if (drillCategoryId && tx.categoryId !== drillCategoryId) return false;
          return true;
        })
        .sort((a, b) => b.baseAmount - a.baseAmount)
        .slice(0, 10)
        .map((tx) => {
          const cat = catMap.get(tx.categoryId);
          return {
            tx,
            categoryName:
              cat?.name ||
              (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized'),
            categoryIcon: cat?.iconValue,
            categoryColor: customByCat[tx.categoryId] || cat?.color,
            accountName: accMap.get(tx.accountId) || '',
          };
        });
    }

    return topTransactions
      .filter((item) => {
        if (item.tx.type !== rankingType) return false;
        if (drillCategoryId && item.tx.categoryId !== drillCategoryId) {
          return false;
        }
        return true;
      })
      .slice(0, 10);
  }, [
    currentWindowTx,
    topTransactions,
    rankingType,
    drillCategoryId,
    categories,
    accounts,
    lang,
    customByCat,
  ]);

  // Inspect items for Full View modals
  const barInspectItems = useMemo<ChartInspectItem[]>(() => {
    return monthlyBars.map((b, idx) => ({
      id: String(idx),
      label: b.label,
      valueText: `${formatMoney(b.income - b.expense, currency, locale)}`,
      subText: `+${formatMoney(b.income, currency, locale)} / -${formatMoney(
        b.expense,
        currency,
        locale
      )}`,
      color: b.income >= b.expense ? barColors.income : barColors.expense,
    }));
  }, [monthlyBars, currency, locale, barColors]);

  const trendInspectItems = useMemo<ChartInspectItem[]>(() => {
    return trendSvg.coords.map((pt) => ({
      id: String(pt.idx),
      label: pt.label,
      valueText: formatMoney(pt.value, currency, locale),
      color: trendLineColor,
    }));
  }, [trendSvg.coords, currency, locale, trendLineColor]);

  const donutInspectItems = useMemo<ChartInspectItem[]>(() => {
    return donutMeta.segments.map((seg) => ({
      id: seg.key,
      label: seg.label,
      valueText: `${formatMoney(seg.amount, currency, locale)} (${seg.pct}%)`,
      color: seg.color,
    }));
  }, [donutMeta.segments, currency, locale]);

  const renderGroupedBarPlot = (inFullView = false) => (
    <div className="relative pt-8 pb-2">
      {/* Floating Tooltip */}
      {hoveredBarTooltipMeta && (
        <div
          style={{ left: `${hoveredBarTooltipMeta.leftPct}%` }}
          className="pointer-events-none absolute top-0 -translate-x-1/2 z-20 rounded-2xl bg-[#18181B] text-white px-3 py-1.5 text-[11px] shadow-lg whitespace-nowrap tabular-nums"
        >
          <span className="font-medium mr-2">
            {hoveredBarTooltipMeta.item.label}
          </span>
          <span className="text-emerald-300 mr-2">
            +{formatMoney(hoveredBarTooltipMeta.item.income, currency, locale)}
          </span>
          <span className="text-rose-300">
            -{formatMoney(hoveredBarTooltipMeta.item.expense, currency, locale)}
          </span>
        </div>
      )}

      <div
        className={`grid gap-2.5 sm:gap-3 items-end ${
          inFullView ? 'h-[260px]' : 'h-[200px] sm:h-[215px]'
        }`}
        style={{
          gridTemplateColumns: `repeat(${Math.max(
            1,
            monthlyBars.length
          )}, minmax(0, 1fr))`,
        }}
      >
        {monthlyBars.map((bar, idx) => {
          const incPct = Math.max(
            bar.income > 0 ? 6 : 0,
            Math.round((bar.income / maxBarValue) * 100)
          );
          const expPct = Math.max(
            bar.expense > 0 ? 6 : 0,
            Math.round((bar.expense / maxBarValue) * 100)
          );
          const isHovered = hoveredBarIdx === idx;
          const shortMonth = bar.shortLabel || bar.label.slice(0, 3);

          return (
            <button
              key={`${bar.yearMonth || bar.label}-${idx}`}
              type="button"
              onMouseEnter={() => setHoveredBarIdx(idx)}
              onMouseLeave={() => setHoveredBarIdx(null)}
              onClick={() =>
                setHoveredBarIdx((prev) => (prev === idx ? null : idx))
              }
              className={`h-full flex flex-col justify-end items-center gap-2 rounded-xl px-1 pt-2 transition cursor-pointer ${
                isHovered ? 'bg-[#F7F7F6]' : 'hover:bg-[#F7F7F6]/70'
              }`}
            >
              <div className="flex-1 w-full flex items-end justify-center gap-1.5">
                <div
                  style={{
                    height: `${incPct}%`,
                    backgroundColor: barColors.income,
                  }}
                  className="w-2.5 sm:w-3 rounded-t-full transition-all duration-300"
                />
                <div
                  style={{
                    height: `${expPct}%`,
                    backgroundColor: barColors.expense,
                  }}
                  className="w-2.5 sm:w-3 rounded-t-full transition-all duration-300"
                />
              </div>
              <span className="text-[11px] text-[#52525B] whitespace-nowrap">
                {shortMonth}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderTrendPlot = (inFullView = false) => {
    const activePt =
      hoveredTrendIdx !== null ? trendSvg.coords[hoveredTrendIdx] : null;

    return (
      <div className="space-y-1">
        {activePt && (
          <div className="flex items-center justify-between text-xs bg-[#F7F7F6] rounded-xl px-3 py-1.5 tabular-nums">
            <span className="text-[#52525B]">{activePt.label}</span>
            <span className="text-[#18181B] font-medium">
              {formatMoney(activePt.value, currency, locale)}
            </span>
          </div>
        )}

        <svg
          viewBox={`0 0 ${trendSvg.width} ${trendSvg.height}`}
          className={`w-full overflow-visible ${
            inFullView ? 'h-[310px] sm:h-[360px]' : 'h-[230px] sm:h-[245px]'
          }`}
        >
          <defs>
            <linearGradient
              id={inFullView ? 'analyticsTrendGradFull' : 'analyticsTrendGrad'}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor={trendLineColor}
                stopOpacity="0.22"
              />
              <stop
                offset="100%"
                stopColor={trendLineColor}
                stopOpacity="0.02"
              />
            </linearGradient>
          </defs>

          {trendSvg.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={trendSvg.padLeft}
                x2={trendSvg.width - trendSvg.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#18181B"
                strokeOpacity="0.07"
                strokeWidth="1"
              />
              <text
                x={trendSvg.padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fill="#52525B"
                fontSize="12"
                className="tabular-nums"
              >
                {formatCompactAxis(tick.val, currency)}
              </text>
            </g>
          ))}

          <line
            x1={trendSvg.padLeft}
            x2={trendSvg.width - trendSvg.padRight}
            y1={trendSvg.zeroY}
            y2={trendSvg.zeroY}
            stroke="#18181B"
            strokeOpacity="0.18"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {trendSvg.areaPath && (
            <path
              d={trendSvg.areaPath}
              fill={`url(#${
                inFullView ? 'analyticsTrendGradFull' : 'analyticsTrendGrad'
              })`}
            />
          )}

          {trendSvg.linePath && (
            <path
              d={trendSvg.linePath}
              fill="none"
              stroke={trendLineColor}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {trendSvg.coords.map((pt) => {
            const isActive = hoveredTrendIdx === pt.idx;
            return (
              <g key={pt.idx}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5.5 : 3.5}
                  fill={isActive ? trendLineColor : '#FFFFFF'}
                  stroke={trendLineColor}
                  strokeWidth={isActive ? 2.5 : 1.8}
                  onMouseEnter={() => setHoveredTrendIdx(pt.idx)}
                  onMouseLeave={() => setHoveredTrendIdx(null)}
                  onClick={() =>
                    setHoveredTrendIdx((prev) =>
                      prev === pt.idx ? null : pt.idx
                    )
                  }
                  className="cursor-pointer"
                />
              </g>
            );
          })}

          {trendSvg.xTicks.map((pt) => (
            <text
              key={`xt-${pt.idx}`}
              x={pt.x}
              y={trendSvg.padTop + trendSvg.innerH + 22}
              textAnchor="middle"
              fill="#52525B"
              fontSize="12"
              className="tabular-nums"
            >
              {pt.label}
            </text>
          ))}
        </svg>
      </div>
    );
  };

  const renderDonutSvg = (sizeClass: string) => {
    const activeSeg =
      donutMeta.segments.find(
        (s) => s.key === (hoveredSliceKey || drillCategoryId)
      ) || null;

    return (
      <div className={`relative ${sizeClass} flex items-center justify-center`}>
        <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
          {donutMeta.segments.map((seg) => {
            const isHighlighted =
              hoveredSliceKey === seg.key || drillCategoryId === seg.key;
            return (
              <g
                key={seg.key}
                onMouseEnter={() => setHoveredSliceKey(seg.key)}
                onMouseLeave={() => setHoveredSliceKey(null)}
                onClick={() =>
                  onSelectDrillCategory(
                    drillCategoryId === seg.key ? null : seg.key
                  )
                }
                style={{
                  transform: isHighlighted ? 'scale(1.04)' : 'scale(1)',
                  transformOrigin: '100px 100px',
                  transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="cursor-pointer"
              >
                <path
                  d={seg.pathD}
                  fill={seg.color}
                  opacity={
                    (hoveredSliceKey || drillCategoryId) && !isHighlighted
                      ? 0.55
                      : 1
                  }
                />
                {seg.showInsidePct && (
                  <text
                    x={seg.labelPos.x}
                    y={seg.labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={seg.insideTextColor}
                    style={{ fontSize: '12px' }}
                    className="pointer-events-none select-none tabular-nums"
                  >
                    {seg.pct}%
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
          <span className="text-[11px] text-[#71717A] truncate max-w-[100px]">
            {activeSeg
              ? activeSeg.label
              : lang === 'th'
                ? 'รวมทั้งหมด'
                : 'Total'}
          </span>
          <span className="text-sm sm:text-base font-medium text-[#18181B] tabular-nums leading-tight mt-0.5 truncate max-w-[115px]">
            {formatMoney(
              activeSeg ? activeSeg.amount : donutMeta.total,
              currency,
              locale
            )}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* แถวที่ 1: Income vs Expense + Cumulative Net Trend */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        {/* 1. Grouped Bar Chart: Income vs Expense (Slide Horizontally ไม่ให้แท่งและชื่อเดือนเบียด) */}
        <section className="md:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {lang === 'th'
                  ? 'รายรับเทียบรายจ่ายรายเดือน'
                  : 'Income vs Expense'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'เปรียบเทียบกระแสเงินสดเข้า-ออก (เลื่อนดูแนวนอนได้)'
                  : 'Monthly cash inflow vs outflow (slide horizontally)'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setBarFullViewOpen(true)}
                className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
              </button>

              <button
                type="button"
                onClick={() => setBarPickerOpen((prev) => !prev)}
                className={`rounded-full px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap ${
                  barPickerOpen
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
              </button>

              <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 text-xs">
                {([6, 12] as const).map((mCount) => (
                  <button
                    key={mCount}
                    type="button"
                    onClick={() => onChangeBarMonthsCount(mCount)}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      barMonthsCount === mCount
                        ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {mCount}M
                  </button>
                ))}
              </div>
            </div>
          </div>

          {barPickerOpen && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1 ring-1 ring-[#18181B]/8 cursor-pointer">
                  <input
                    type="color"
                    value={barColors.income}
                    onChange={(e) =>
                      handleUpdateBarColor('income', e.target.value)
                    }
                    className="h-4 w-4 border-0 bg-transparent cursor-pointer p-0"
                  />
                  <span>{lang === 'th' ? 'รายรับ' : 'Income'}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1 ring-1 ring-[#18181B]/8 cursor-pointer">
                  <input
                    type="color"
                    value={barColors.expense}
                    onChange={(e) =>
                      handleUpdateBarColor('expense', e.target.value)
                    }
                    className="h-4 w-4 border-0 bg-transparent cursor-pointer p-0"
                  />
                  <span>{lang === 'th' ? 'รายจ่าย' : 'Expense'}</span>
                </label>
              </div>
              <button
                type="button"
                onClick={handleResetBarColors}
                className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
              >
                {lang === 'th' ? 'รีเซ็ต' : 'Reset'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-4 text-xs text-[#52525B]">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: barColors.income }}
                className="h-2.5 w-2.5 rounded-full"
              />
              {lang === 'th' ? 'รายรับ' : 'Income'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: barColors.expense }}
                className="h-2.5 w-2.5 rounded-full"
              />
              {lang === 'th' ? 'รายจ่าย' : 'Expense'}
            </span>
          </div>

          <div className="w-full overflow-x-auto pb-1">
            <div
              className={
                barMonthsCount === 12
                  ? 'min-w-[540px] w-full'
                  : 'min-w-[340px] w-full'
              }
            >
              {renderGroupedBarPlot(false)}
            </div>
          </div>
        </section>

        {/* 2. Smooth Trend Line Chart: Cumulative Net Trend (ขยายใหญ่ขึ้น + Slide Horizontally) */}
        <section className="md:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {trendMode === 'cumulative_savings'
                  ? lang === 'th'
                    ? 'แนวโน้มเงินสุทธิสะสม'
                    : 'Cumulative Net Trend'
                  : lang === 'th'
                    ? 'รายจ่ายรายวัน'
                    : 'Daily Expense Trend'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'แตะจุดข้อมูลเพื่อดูยอดจริง · เลื่อนซ้าย-ขวาได้'
                  : 'Tap points for exact values · Slide horizontally'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setTrendFullViewOpen(true)}
                className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
              </button>

              <button
                type="button"
                onClick={() => setTrendPickerOpen((prev) => !prev)}
                className={`rounded-full px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap ${
                  trendPickerOpen
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
              </button>

              <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeTrendMode('cumulative_savings')}
                  className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                    trendMode === 'cumulative_savings'
                      ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'สุทธิ' : 'Net'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTrendMode('daily_expense')}
                  className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                    trendMode === 'daily_expense'
                      ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายวัน' : 'Daily'}
                </button>
              </div>
            </div>
          </div>

          {trendPickerOpen && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {TREND_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => handleUpdateTrendColor(swatch)}
                    style={{ backgroundColor: swatch }}
                    className={`h-6 w-6 rounded-full cursor-pointer transition ${
                      trendLineColor.toLowerCase() === swatch.toLowerCase()
                        ? 'ring-2 ring-offset-2 ring-[#18181B]'
                        : 'ring-1 ring-black/15'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  value={trendLineColor}
                  onChange={(e) => handleUpdateTrendColor(e.target.value)}
                  className="h-6 w-6 border-0 bg-transparent cursor-pointer p-0"
                />
              </div>
              <button
                type="button"
                onClick={handleResetTrendColor}
                className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
              >
                {lang === 'th' ? 'รีเซ็ต' : 'Reset'}
              </button>
            </div>
          )}

          <div className="w-full overflow-x-auto pb-1">
            <div className="min-w-[540px] w-full">{renderTrendPlot(false)}</div>
          </div>
        </section>
      </div>

      {/* แถวที่ 2: Category Breakdown (Donut) + Bill Amount Ranking TOP 10 (โชว์ 6 แถวแรก) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        {/* 3. Category Breakdown */}
        <section className="md:col-span-5 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg text-[#18181B]">
                  {lang === 'th' ? 'สัดส่วนตามหมวดหมู่' : 'Category Breakdown'}
                </h2>
                <p className="text-xs text-[#71717A]">
                  {lang === 'th'
                    ? 'แตะชิ้นกราฟเพื่อดูหรือกรองรายการอันดับ'
                    : 'Tap a slice to inspect or filter ranking'}
                </p>
              </div>
              {drillCategoryId && (
                <button
                  type="button"
                  onClick={() => onSelectDrillCategory(null)}
                  className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2.5 py-1 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer shrink-0"
                >
                  {lang === 'th' ? 'ล้างตัวกรอง' : 'Clear'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setDonutFullViewOpen(true)}
                className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
              </button>

              <button
                type="button"
                onClick={() => setDonutPickerOpen((prev) => !prev)}
                className={`rounded-full px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap ${
                  donutPickerOpen
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
              </button>

              <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeDonutFocusType('expense')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    donutFocusType === 'expense'
                      ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expense'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDonutFocusType('income')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    donutFocusType === 'income'
                      ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </button>
              </div>
            </div>
          </div>

          {donutPickerOpen && donutMeta.segments.length > 0 && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#52525B]">
                  {lang === 'th' ? 'เลือกสีแต่ละหมวด' : 'Slice colors'}
                </span>
                <button
                  type="button"
                  onClick={handleResetSliceColors}
                  className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
                >
                  {lang === 'th' ? 'รีเซ็ต' : 'Reset'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {donutMeta.segments.slice(0, 8).map((seg) => (
                  <label
                    key={seg.key}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2 py-1 ring-1 ring-[#18181B]/8 cursor-pointer"
                  >
                    <input
                      type="color"
                      value={seg.color}
                      onChange={(e) =>
                        handleUpdateSliceColor(seg.key, e.target.value)
                      }
                      className="h-4 w-4 border-0 bg-transparent cursor-pointer p-0"
                    />
                    <span className="truncate max-w-[90px]">{seg.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {donutMeta.total <= 0 || donutMeta.segments.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] p-8 text-center text-xs text-[#71717A]">
              {lang === 'th' ? 'ไม่มีข้อมูลในช่วงเวลานี้' : 'No data in this period'}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-center py-1">
                {renderDonutSvg('h-52 w-52 sm:h-56 sm:w-56')}
              </div>

              <div className="space-y-1.5 max-h-[175px] overflow-y-auto pr-1 tabular-nums">
                {donutMeta.segments.map((seg) => {
                  const isSel = drillCategoryId === seg.key;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() =>
                        onSelectDrillCategory(isSel ? null : seg.key)
                      }
                      className={`w-full rounded-2xl px-3 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                        isSel
                          ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                          : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: seg.color }}
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                        />
                        <span className="truncate">{seg.label}</span>
                        <span className="text-[11px] text-[#71717A] shrink-0">
                          {seg.pct}%
                        </span>
                      </div>
                      <span className="shrink-0">
                        {formatMoney(seg.amount, currency, locale)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 4. Bill Amount Ranking TOP 10 (โชว์ 6 แถวแรกก่อนเลื่อน เพื่อไม่ให้เหลือพื้นที่ว่างด้านล่าง) */}
        <section className="md:col-span-7 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {lang === 'th'
                  ? 'อันดับยอดรายการสูงสุด TOP 10'
                  : 'Bill Amount Ranking TOP 10'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'แสดง 6 อันดับแรก เลื่อนลงดู #7–10 · แตะเพื่อแก้ไขหรือลบ'
                  : 'Showing top 6, scroll for #7–10 · Tap to edit or delete'}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setRankingType((prev) =>
                  prev === 'expense' ? 'income' : 'expense'
                )
              }
              className="rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-2 ring-[#18181B] px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <span>
                {rankingType === 'expense'
                  ? lang === 'th'
                    ? 'รายจ่าย'
                    : 'Expenses'
                  : lang === 'th'
                    ? 'รายรับ'
                    : 'Income'}
              </span>
              <span>⇄</span>
            </button>
          </div>

          {rankingList.length === 0 ? (
            <div className="flex-1 rounded-2xl bg-[#F7F7F6] p-8 flex items-center justify-center text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ไม่มีรายการในหมวดหรือช่วงเวลานี้'
                : 'No transactions in this view'}
            </div>
          ) : (
            <div className="flex-1 max-h-[420px] overflow-y-auto overscroll-contain divide-y divide-[#18181B]/6 pr-1 tabular-nums">
              {rankingList.map((item, idx) => {
                const { tx, categoryName, categoryIcon, categoryColor, accountName } =
                  item;
                const titleText = tx.note?.trim()
                  ? tx.note.trim()
                  : categoryName || tx.categoryId;
                const subText = [
                  accountName ||
                    (lang === 'th' ? 'ไม่ผูกบัญชีส่วนตัว' : 'Unbound account'),
                  tx.note?.trim() ? categoryName : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onSelectTransaction?.(tx)}
                    className="w-full py-2.5 px-2 rounded-2xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <CategoryIconBadge
                          iconValue={categoryIcon}
                          color={categoryColor}
                          label={categoryName || tx.categoryId}
                          size="sm"
                        />
                        <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[#18181B] text-white text-[9px] flex items-center justify-center ring-2 ring-white">
                          {idx + 1}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[#18181B] truncate">
                          {titleText}
                        </p>
                        <p className="text-xs text-[#71717A] truncate mt-0.5">
                          {subText}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-medium ${
                          tx.type === 'income'
                            ? 'text-[#16A34A]'
                            : 'text-[#E11D48]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.baseAmount, currency, locale)}
                      </p>
                      <p className="text-[11px] text-[#71717A] mt-0.5">
                        {tx.date}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Full View Modals */}
      <ChartFullViewModal
        open={barFullViewOpen}
        title={lang === 'th' ? 'รายรับเทียบรายจ่ายรายเดือน' : 'Income vs Expense'}
        subtitle={
          lang === 'th'
            ? `เปรียบเทียบย้อนหลัง ${barMonthsCount} เดือน`
            : `Last ${barMonthsCount} months comparison`
        }
        lang={lang}
        inspectItems={barInspectItems}
        selectedInspectId={
          hoveredBarIdx !== null ? String(hoveredBarIdx) : null
        }
        onSelectInspectId={(id) =>
          setHoveredBarIdx(id !== null ? Number(id) : null)
        }
        onClose={() => setBarFullViewOpen(false)}
      >
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8">
          {renderGroupedBarPlot(true)}
        </div>
      </ChartFullViewModal>

      <ChartFullViewModal
        open={trendFullViewOpen}
        title={
          trendMode === 'cumulative_savings'
            ? lang === 'th'
              ? 'แนวโน้มเงินสุทธิสะสม'
              : 'Cumulative Net Trend'
            : lang === 'th'
              ? 'รายจ่ายรายวัน'
              : 'Daily Expense Trend'
        }
        lang={lang}
        inspectItems={trendInspectItems}
        selectedInspectId={
          hoveredTrendIdx !== null ? String(hoveredTrendIdx) : null
        }
        onSelectInspectId={(id) =>
          setHoveredTrendIdx(id !== null ? Number(id) : null)
        }
        onClose={() => setTrendFullViewOpen(false)}
      >
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8">
          {renderTrendPlot(true)}
        </div>
      </ChartFullViewModal>

      <ChartFullViewModal
        open={donutFullViewOpen}
        title={lang === 'th' ? 'สัดส่วนตามหมวดหมู่' : 'Category Breakdown'}
        lang={lang}
        inspectItems={donutInspectItems}
        selectedInspectId={hoveredSliceKey || drillCategoryId}
        onSelectInspectId={(id) => setHoveredSliceKey(id)}
        onClose={() => setDonutFullViewOpen(false)}
      >
        <div className="rounded-3xl bg-white p-6 ring-1 ring-[#18181B]/8 flex items-center justify-center">
          {renderDonutSvg('h-72 w-72 sm:h-80 sm:w-80')}
        </div>
      </ChartFullViewModal>
    </div>
  );
};