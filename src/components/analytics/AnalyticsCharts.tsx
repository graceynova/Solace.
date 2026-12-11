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
  currentWindowTx: FinanceTransaction[];
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  onSelectTransaction?: (tx: FinanceTransaction) => void;
}

type FullViewChartKind = 'bar' | 'trend' | 'donut' | null;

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
  currentWindowTx,
  categories,
  accounts,
  onSelectTransaction,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredSliceKey, setHoveredSliceKey] = useState<string | null>(null);
  const [fullViewChart, setFullViewChart] = useState<FullViewChartKind>(null);

  const [rankingType, setRankingType] = useState<'expense' | 'income'>(
    'expense'
  );

  const [barPickerOpen, setBarPickerOpen] = useState<boolean>(false);
  const [barColors, setBarColors] = useState<{
    income: string;
    expense: string;
  }>(() => loadCustomChartColors().incomeVsExpense);

  const [trendPickerOpen, setTrendPickerOpen] = useState<boolean>(false);
  const [trendLineColor, setTrendLineColor] = useState<string>(
    () => loadCustomChartColors().cumulativeTrend.line
  );

  const [donutPickerOpen, setDonutPickerOpen] = useState<boolean>(false);
  const [customByCat, setCustomByCat] = useState<Record<string, string>>(
    () => loadCustomChartColors().whereSpendingByCategory
  );

  useEffect(() => {
    const syncColors = () => {
      const loaded = loadCustomChartColors();
      setBarColors(loaded.incomeVsExpense);
      setTrendLineColor(loaded.cumulativeTrend.line);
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
    const clampedLeftPct = Math.max(22, Math.min(78, rawCenterPct));
    const netVal =
      typeof item.net === 'number' ? item.net : item.income - item.expense;
    return {
      item,
      netVal,
      leftPct: clampedLeftPct,
    };
  }, [hoveredBarIdx, monthlyBars]);

  const trendSvg = useMemo(() => {
    const width = Math.min(2400, Math.max(660, trendPoints.length * 26));
    const height = 236;
    const padLeft = 52;
    const padRight = 20;
    const padTop = 18;
    const padBottom = 30;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (trendPoints.length === 0) {
      return {
        width,
        height,
        padLeft,
        padRight,
        padTop,
        innerH,
        coords: [] as Array<{
          x: number;
          y: number;
          xPct: number;
          point: { date?: string; day?: string; label: string; value: number };
        }>,
        linePath: '',
        areaPath: '',
        zeroY: padTop + innerH / 2,
        minVal: 0,
        maxVal: 0,
      };
    }

    const vals = trendPoints.map((p) => p.value);
    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);
    if (trendMode === 'daily_expense') {
      minVal = Math.min(0, minVal);
    }
    if (minVal === maxVal) {
      minVal -= 100;
      maxVal += 100;
    }
    const span = maxVal - minVal || 1;

    const coords = trendPoints.map((pt, idx) => {
      const x =
        trendPoints.length === 1
          ? padLeft + innerW / 2
          : padLeft + (idx / (trendPoints.length - 1)) * innerW;
      const ratio = (pt.value - minVal) / span;
      const y = padTop + (1 - ratio) * innerH;
      const clampedTooltipX = Math.max(96, Math.min(width - 96, x));
      const xPct = (clampedTooltipX / width) * 100;
      return { x, y, xPct, point: pt };
    });

    const linePath = coords
      .map(
        (c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
      )
      .join(' ');

    const zeroRatio = (0 - minVal) / span;
    const clampedZeroRatio = Math.max(0, Math.min(1, zeroRatio));
    const zeroY = padTop + (1 - clampedZeroRatio) * innerH;

    const firstX = coords[0].x.toFixed(1);
    const lastX = coords[coords.length - 1].x.toFixed(1);
    const areaPath = `${linePath} L ${lastX} ${zeroY.toFixed(1)} L ${firstX} ${zeroY.toFixed(1)} Z`;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      innerH,
      coords,
      linePath,
      areaPath,
      zeroY,
      minVal,
      maxVal,
    };
  }, [trendPoints, trendMode]);

  const donutGeometry = useMemo(() => {
    const total = categorySlices.reduce((s, item) => s + item.amount, 0);
    const cx = 100;
    const cy = 100;
    const outerR = 88;
    const innerR = 48;
    const labelR = (outerR + innerR) / 2;
    let currentAngle = 0;

    const segments = categorySlices.map((slice, idx) => {
      const key = slice.categoryId || slice.id || `slice-${idx}`;
      const displayName = slice.name || slice.label || key;
      const pctVal =
        typeof slice.sharePct === 'number'
          ? slice.sharePct
          : typeof slice.percentage === 'number'
            ? slice.percentage
            : total > 0
              ? Math.round((slice.amount / total) * 100)
              : 0;
      const fraction = total > 0 ? slice.amount / total : 0;
      const sweepDeg = fraction * 360;
      const startDeg = currentAngle;
      const endDeg = currentAngle + sweepDeg;
      const midDeg = startDeg + sweepDeg / 2;
      currentAngle = endDeg;

      const resolvedColor =
        customByCat[key] ||
        (slice.color && slice.color !== '#18181B'
          ? slice.color
          : DEFAULT_DONUT_PALETTE[idx % DEFAULT_DONUT_PALETTE.length]);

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
        name: displayName,
        icon: slice.icon,
        amount: slice.amount,
        sharePct: pctVal,
        color: resolvedColor,
        pathD,
        labelPos,
        showInsidePct: pctVal >= 6 && sweepDeg >= 20,
        insideTextColor: getContrastingTextColor(resolvedColor),
      };
    });

    return { total, segments };
  }, [categorySlices, customByCat]);

  const activeDonutSlice = useMemo(() => {
    if (!hoveredSliceKey) return null;
    return (
      donutGeometry.segments.find((s) => s.key === hoveredSliceKey) || null
    );
  }, [hoveredSliceKey, donutGeometry.segments]);

  const billRankingTop10 = useMemo(() => {
    const catMap = new Map<
      string,
      { name: string; iconValue?: string; color?: string }
    >();
    categories.forEach((c) => {
      const label =
        (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id;
      catMap.set(c.id, {
        name: label,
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
  }, [
    currentWindowTx,
    rankingType,
    drillCategoryId,
    categories,
    accounts,
    lang,
    customByCat,
  ]);

  const fullViewInspectItems = useMemo<ChartInspectItem[]>(() => {
    if (fullViewChart === 'bar') {
      return monthlyBars.map((b, idx) => {
        const netVal =
          typeof b.net === 'number' ? b.net : b.income - b.expense;
        return {
          id: b.yearMonth || b.month || `bar-${idx}`,
          label: b.shortLabel || b.month || b.label,
          valueText: formatMoney(netVal, currency, locale),
          subText: `${lang === 'th' ? 'รับ' : 'In'} ${formatMoney(
            b.income,
            currency,
            locale
          )} · ${lang === 'th' ? 'จ่าย' : 'Out'} ${formatMoney(
            b.expense,
            currency,
            locale
          )}`,
          color: netVal >= 0 ? barColors.income : barColors.expense,
        };
      });
    }
    if (fullViewChart === 'trend') {
      return trendPoints.map((pt, idx) => ({
        id: pt.date || pt.day || `pt-${idx}`,
        label: pt.label,
        valueText: formatMoney(pt.value, currency, locale),
        color: trendLineColor,
      }));
    }
    if (fullViewChart === 'donut') {
      return donutGeometry.segments.map((seg) => ({
        id: seg.key,
        label: seg.name,
        valueText: formatMoney(seg.amount, currency, locale),
        subText: `${seg.sharePct}%`,
        color: seg.color,
      }));
    }
    return [];
  }, [
    fullViewChart,
    monthlyBars,
    trendPoints,
    donutGeometry.segments,
    currency,
    locale,
    lang,
    barColors.income,
    barColors.expense,
    trendLineColor,
  ]);

  const renderBarStage = (inFullView = false) => {
    const needsHorizontalScroll = monthlyBars.length > 6;

    return (
      <div
        onMouseLeave={() => setHoveredBarIdx(null)}
        className="relative pt-4 select-none"
      >
        <div
          aria-hidden="true"
          style={{
            left: hoveredBarTooltipMeta
              ? `${hoveredBarTooltipMeta.leftPct}%`
              : '50%',
            opacity: hoveredBarTooltipMeta ? 1 : 0,
            transform: hoveredBarTooltipMeta
              ? 'translate3d(-50%, 0, 0) scale(1)'
              : 'translate3d(-50%, 6px, 0) scale(0.96)',
            transition:
              'left 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="pointer-events-none absolute -top-2 z-20 min-w-[205px] rounded-2xl bg-white/92 backdrop-blur-md px-3.5 py-2.5 ring-1 ring-[#18181B]/12 shadow-[0_14px_32px_-12px_rgba(24,24,27,0.22)] tabular-nums"
        >
          {hoveredBarTooltipMeta && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 border-b border-[#18181B]/8 pb-1">
                <span className="text-xs text-[#18181B]">
                  {hoveredBarTooltipMeta.item.label}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    hoveredBarTooltipMeta.netVal >= 0
                      ? 'bg-emerald-50 text-[#15803D]'
                      : 'bg-rose-50 text-[#BE123C]'
                  }`}
                >
                  {hoveredBarTooltipMeta.netVal >= 0 ? '+' : '-'}
                  {formatMoney(
                    Math.abs(hoveredBarTooltipMeta.netVal),
                    currency,
                    locale
                  )}
                </span>
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 text-[#71717A]">
                    <span
                      style={{ backgroundColor: barColors.income }}
                      className="h-2 w-2 rounded-full"
                    />
                    <span>{lang === 'th' ? 'รายรับ' : 'Income'}</span>
                  </span>
                  <span style={{ color: barColors.income }}>
                    +
                    {formatMoney(
                      hoveredBarTooltipMeta.item.income,
                      currency,
                      locale
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 text-[#71717A]">
                    <span
                      style={{ backgroundColor: barColors.expense }}
                      className="h-2 w-2 rounded-full"
                    />
                    <span>{lang === 'th' ? 'รายจ่าย' : 'Expense'}</span>
                  </span>
                  <span style={{ color: barColors.expense }}>
                    -
                    {formatMoney(
                      hoveredBarTooltipMeta.item.expense,
                      currency,
                      locale
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div
          className={
            needsHorizontalScroll && !inFullView
              ? 'w-full overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar'
              : 'w-full overflow-hidden'
          }
        >
          <div
            className={
              needsHorizontalScroll && !inFullView
                ? 'min-w-[460px] sm:min-w-0 px-1'
                : 'w-full px-1'
            }
          >
            <div
              className={`${
                inFullView ? 'h-64 sm:h-72' : 'h-52'
              } flex items-end justify-between gap-1.5 sm:gap-2 border-b border-[#18181B]/10 pb-2 tabular-nums`}
            >
              {monthlyBars.map((pt, idx) => {
                const barKey = pt.yearMonth || pt.month || `bar-${idx}`;
                const incPct = Math.max(
                  2,
                  Math.round((pt.income / maxBarValue) * 100)
                );
                const expPct = Math.max(
                  2,
                  Math.round((pt.expense / maxBarValue) * 100)
                );
                const isHovered = hoveredBarIdx === idx;
                const isDimmed = hoveredBarIdx !== null && !isHovered;

                return (
                  <div
                    key={barKey}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onClick={() =>
                      setHoveredBarIdx((prev) => (prev === idx ? null : idx))
                    }
                    className={`flex-1 min-w-0 h-full rounded-xl px-0.5 pt-2 flex flex-col justify-end items-center cursor-pointer transition-colors duration-200 ${
                      isHovered ? 'bg-[#18181B]/[0.05]' : 'bg-transparent'
                    }`}
                  >
                    <div className="w-full h-full flex items-end justify-center gap-0.5 sm:gap-1">
                      <div
                        style={{
                          height: `${pt.income > 0 ? incPct : 0}%`,
                          backgroundColor: barColors.income,
                          opacity: isDimmed ? 0.38 : 1,
                          transform: isHovered ? 'scaleX(1.12)' : 'scaleX(1)',
                        }}
                        className="w-2 sm:w-2.5 rounded-t-md transition-all duration-200 ease-out shrink-0"
                      />
                      <div
                        style={{
                          height: `${pt.expense > 0 ? expPct : 0}%`,
                          backgroundColor: barColors.expense,
                          opacity: isDimmed ? 0.38 : 1,
                          transform: isHovered ? 'scaleX(1.12)' : 'scaleX(1)',
                        }}
                        className="w-2 sm:w-2.5 rounded-t-md transition-all duration-200 ease-out shrink-0"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-2 text-[10px] text-[#71717A] tabular-nums">
              {monthlyBars.map((pt, idx) => {
                const barKey = pt.yearMonth || pt.month || `bar-lbl-${idx}`;
                const displayShort =
                  pt.shortLabel || pt.month || pt.label.slice(0, 3);
                return (
                  <div
                    key={barKey}
                    className={`flex-1 min-w-0 text-center truncate transition-colors duration-150 ${
                      hoveredBarIdx === idx ? 'text-[#18181B]' : ''
                    }`}
                  >
                    {displayShort}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {needsHorizontalScroll && !inFullView && (
          <p className="sm:hidden text-[10px] text-[#71717A] text-right mt-1">
            {lang === 'th'
              ? '← เลื่อนซ้าย-ขวาเพื่อดูครบ 12 เดือน →'
              : '← Scroll horizontally to view all 12 months →'}
          </p>
        )}
      </div>
    );
  };

  const renderTrendStage = (inFullView = false) => {
    const maxLabels = Math.max(6, Math.floor((trendSvg.width - 72) / 64));
    const labelStep = Math.max(
      1,
      Math.ceil(trendSvg.coords.length / maxLabels)
    );
    const midY = trendSvg.padTop + trendSvg.innerH / 2;

    return (
      <div
        onMouseLeave={() => setHoveredTrendIdx(null)}
        className="w-full select-none"
      >
        <div
          className={
            inFullView
              ? 'w-full overflow-hidden'
              : 'w-full overflow-x-auto pb-1.5 -mx-1 px-1'
          }
        >
          <div
            style={
              inFullView ? undefined : { width: `${trendSvg.width}px` }
            }
            className={
              inFullView
                ? 'w-full relative pt-10'
                : 'sm:!w-full relative pt-10'
            }
          >
            {hoveredTrendIdx !== null && trendSvg.coords[hoveredTrendIdx] && (
              <div
                style={{
                  left: `${trendSvg.coords[hoveredTrendIdx].xPct}%`,
                  transform: 'translate3d(-50%, 0, 0)',
                  transition: 'left 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="pointer-events-none absolute top-0 z-20 rounded-2xl bg-white/95 backdrop-blur-md ring-1 ring-[#18181B]/12 shadow-[0_10px_24px_-8px_rgba(24,24,27,0.2)] px-3 py-1.5 text-xs flex items-center gap-2 whitespace-nowrap tabular-nums"
              >
                <span
                  style={{ backgroundColor: trendLineColor }}
                  className="h-2 w-2 rounded-full shrink-0"
                />
                <span className="text-[#71717A]">
                  {trendSvg.coords[hoveredTrendIdx].point.label}
                </span>
                <span className="text-[#18181B] font-medium">
                  {formatMoney(
                    trendSvg.coords[hoveredTrendIdx].point.value,
                    currency,
                    locale
                  )}
                </span>
              </div>
            )}

            <svg
              viewBox={`0 0 ${trendSvg.width} ${trendSvg.height}`}
              className={`w-full ${
                inFullView ? 'h-[48dvh] sm:h-72' : 'h-[236px] sm:h-60'
              } overflow-visible select-none tabular-nums`}
            >
              <defs>
                <linearGradient
                  id={
                    inFullView
                      ? 'analyticsTrendCustomFillFull'
                      : 'analyticsTrendCustomFill'
                  }
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor={trendLineColor}
                    stopOpacity="0.24"
                  />
                  <stop
                    offset="100%"
                    stopColor={trendLineColor}
                    stopOpacity="0.02"
                  />
                </linearGradient>
              </defs>

              {/* เส้นกริดแนวนอน บน / กลาง / ล่าง */}
              <line
                x1={trendSvg.padLeft}
                y1={trendSvg.padTop}
                x2={trendSvg.width - trendSvg.padRight}
                y2={trendSvg.padTop}
                stroke="#18181B"
                strokeOpacity="0.06"
              />
              <line
                x1={trendSvg.padLeft}
                y1={midY}
                x2={trendSvg.width - trendSvg.padRight}
                y2={midY}
                stroke="#18181B"
                strokeOpacity="0.06"
              />
              <line
                x1={trendSvg.padLeft}
                y1={trendSvg.zeroY}
                x2={trendSvg.width - trendSvg.padRight}
                y2={trendSvg.zeroY}
                stroke="#18181B"
                strokeOpacity="0.16"
                strokeDasharray="4 4"
              />

              {hoveredTrendIdx !== null && trendSvg.coords[hoveredTrendIdx] && (
                <line
                  x1={trendSvg.coords[hoveredTrendIdx].x}
                  y1={trendSvg.padTop}
                  x2={trendSvg.coords[hoveredTrendIdx].x}
                  y2={trendSvg.height - 28}
                  stroke={trendLineColor}
                  strokeOpacity="0.3"
                  strokeDasharray="3 3"
                />
              )}

              <text
                x={trendSvg.padLeft - 8}
                y={trendSvg.padTop + 6}
                textAnchor="end"
                className="fill-[#71717A] text-[11px]"
              >
                {formatCompactAxis(trendSvg.maxVal, currency)}
              </text>
              <text
                x={trendSvg.padLeft - 8}
                y={trendSvg.height - 34}
                textAnchor="end"
                className="fill-[#71717A] text-[11px]"
              >
                {formatCompactAxis(trendSvg.minVal, currency)}
              </text>

              {trendSvg.areaPath && (
                <path
                  d={trendSvg.areaPath}
                  fill={`url(#${
                    inFullView
                      ? 'analyticsTrendCustomFillFull'
                      : 'analyticsTrendCustomFill'
                  })`}
                />
              )}
              {trendSvg.linePath && (
                <path
                  d={trendSvg.linePath}
                  fill="none"
                  stroke={trendLineColor}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {trendSvg.coords.map((c, idx) => {
                const ptId = c.point.date || c.point.day || `pt-${idx}`;
                const isHovered = hoveredTrendIdx === idx;
                const isLast = idx === trendSvg.coords.length - 1;
                const farEnoughFromLast =
                  trendSvg.coords.length - 1 - idx >=
                  Math.ceil(labelStep * 0.5);
                const showLabel =
                  trendSvg.coords.length <= 10 ||
                  idx === 0 ||
                  isLast ||
                  (idx % labelStep === 0 && farEnoughFromLast);

                return (
                  <g key={ptId}>
                    {showLabel && (
                      <text
                        x={c.x}
                        y={trendSvg.height - 8}
                        textAnchor="middle"
                        className="fill-[#71717A] text-[11px]"
                      >
                        {c.point.label}
                      </text>
                    )}
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={15}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredTrendIdx(idx)}
                      onClick={() =>
                        setHoveredTrendIdx((prev) =>
                          prev === idx ? null : idx
                        )
                      }
                    />
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isHovered ? 6 : 3.8}
                      fill={isHovered ? trendLineColor : '#FFFFFF'}
                      stroke={trendLineColor}
                      strokeWidth="2.3"
                      className="pointer-events-none transition-all duration-150"
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {!inFullView && (
          <p className="sm:hidden text-[10px] text-[#71717A] text-right mt-1">
            {lang === 'th'
              ? '← เลื่อนซ้าย-ขวาเพื่อดูรายวัน · แตะจุดเพื่อดูยอด →'
              : '← Scroll horizontally for daily view · Tap point to inspect →'}
          </p>
        )}
      </div>
    );
  };

  const renderDonutStage = (inFullView = false) => (
    <div className="flex-1 flex flex-col justify-start gap-4 min-h-0">
      <div className="flex justify-center pt-1 shrink-0">
        <div
          className={`relative ${
            inFullView ? 'h-60 w-60 sm:h-52 sm:w-52' : 'h-44 w-44'
          } flex items-center justify-center tabular-nums`}
        >
          <svg
            viewBox="0 0 200 200"
            className="h-full w-full overflow-visible"
          >
            {donutGeometry.segments.map((seg) => {
              const isActive =
                hoveredSliceKey === seg.key || drillCategoryId === seg.key;
              return (
                <g
                  key={seg.key}
                  onMouseEnter={() => setHoveredSliceKey(seg.key)}
                  onMouseLeave={() => setHoveredSliceKey(null)}
                  onClick={() => {
                    setHoveredSliceKey(seg.key);
                    onSelectDrillCategory(
                      drillCategoryId === seg.key ? null : seg.key
                    );
                  }}
                  style={{
                    transform: isActive ? 'scale(1.035)' : 'scale(1)',
                    transformOrigin: '100px 100px',
                    transition:
                      'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="cursor-pointer"
                >
                  <path
                    d={seg.pathD}
                    fill={seg.color}
                    opacity={hoveredSliceKey && !isActive ? 0.72 : 1}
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
                      {seg.sharePct}%
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span className="text-[10px] text-[#71717A] truncate max-w-[92px]">
              {activeDonutSlice
                ? activeDonutSlice.name
                : lang === 'th'
                  ? 'รวมทั้งหมด'
                  : 'Total'}
            </span>
            <span className="text-sm text-[#18181B] mt-0.5 truncate max-w-[100px]">
              {formatMoney(
                activeDonutSlice
                  ? activeDonutSlice.amount
                  : donutGeometry.total,
                currency,
                locale
              )}
            </span>
          </div>
        </div>
      </div>

      <div
        className={`${
          inFullView ? 'hidden sm:flex' : 'flex'
        } flex-col gap-1.5 max-h-[146px] overflow-y-auto pr-1 tabular-nums`}
      >
        {donutGeometry.segments.map((seg) => {
          const isDrilled = drillCategoryId === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onClick={() => {
                setHoveredSliceKey(seg.key);
                onSelectDrillCategory(isDrilled ? null : seg.key);
              }}
              onMouseEnter={() => setHoveredSliceKey(seg.key)}
              onMouseLeave={() => setHoveredSliceKey(null)}
              className={`w-full flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs transition cursor-pointer shrink-0 ${
                isDrilled
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                <CategoryIconBadge
                  iconValue={seg.icon}
                  color={seg.color}
                  label={seg.name}
                  size="sm"
                />
                <span className="truncate">{seg.name}</span>
                <span
                  className={`text-[11px] shrink-0 ${
                    isDrilled ? 'text-white/75' : 'text-[#71717A]'
                  }`}
                >
                  {seg.sharePct}%
                </span>
              </span>
              <span className="shrink-0">
                {formatMoney(seg.amount, currency, locale)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* แถวกราฟที่ 1: Grouped Bar Chart (Income vs Expense) + Smooth Trend Line Chart */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        {/* Grouped Bar Chart: Income vs Expense */}
        <section className="md:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {lang === 'th'
                  ? 'รายรับเทียบรายจ่ายรายเดือน'
                  : 'Income vs Expense'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'เปรียบเทียบกระแสเงินสดเข้า-ออกย้อนหลัง'
                  : 'Monthly cash inflow vs outflow'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setFullViewChart('bar')}
                className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ Full View
              </button>

              <button
                type="button"
                onClick={() => setBarPickerOpen((prev) => !prev)}
                aria-label="Pick Income vs Expense colors"
                className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 whitespace-nowrap ${
                  barPickerOpen
                    ? 'bg-[#18181B] text-white ring-[#18181B]'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
              </button>

              <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
                {([6, 12] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => onChangeBarMonthsCount(cnt)}
                    className={`rounded-lg px-2.5 py-1 transition cursor-pointer tabular-nums ${
                      barMonthsCount === cnt
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {cnt}M
                  </button>
                ))}
              </div>
            </div>
          </div>

          {barPickerOpen && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer">
                  <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                    <input
                      type="color"
                      value={barColors.income}
                      onChange={(e) =>
                        handleUpdateBarColor('income', e.target.value)
                      }
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <span
                      style={{ backgroundColor: barColors.income }}
                      className="block h-full w-full rounded-full"
                    />
                  </span>
                  <span className="text-[#18181B]">
                    {lang === 'th' ? 'สีรายรับ' : 'Income'}
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer">
                  <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                    <input
                      type="color"
                      value={barColors.expense}
                      onChange={(e) =>
                        handleUpdateBarColor('expense', e.target.value)
                      }
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <span
                      style={{ backgroundColor: barColors.expense }}
                      className="block h-full w-full rounded-full"
                    />
                  </span>
                  <span className="text-[#18181B]">
                    {lang === 'th' ? 'สีรายจ่าย' : 'Expense'}
                  </span>
                </label>
              </div>

              <button
                type="button"
                onClick={handleResetBarColors}
                className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
              >
                {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-4 text-[11px] text-[#71717A]">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: barColors.income }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span>{lang === 'th' ? 'รายรับ' : 'Income'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{ backgroundColor: barColors.expense }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span>{lang === 'th' ? 'รายจ่าย' : 'Expense'}</span>
            </span>
          </div>

          {renderBarStage(false)}
        </section>

        {/* Smooth Line / Area Trend Chart: Cumulative Net Trend */}
        <section className="md:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {trendMode === 'cumulative_savings'
                  ? lang === 'th'
                    ? 'แนวโน้มเงินออมสุทธิสะสม'
                    : 'Cumulative Net Trend'
                  : lang === 'th'
                    ? 'แนวโน้มรายจ่ายรายวัน'
                    : 'Daily Expense Trend'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'แตะหรือชี้กราฟเพื่อดูตัวเลขรายจุด'
                  : 'Tap or hover data points for exact values'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFullViewChart('trend')}
                className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ Full View
              </button>

              <button
                type="button"
                onClick={() => setTrendPickerOpen((prev) => !prev)}
                aria-label="Pick Cumulative Net Trend color"
                className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 whitespace-nowrap ${
                  trendPickerOpen
                    ? 'bg-[#18181B] text-white ring-[#18181B]'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
              </button>

              <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeTrendMode('cumulative_savings')}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    trendMode === 'cumulative_savings'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'สุทธิสะสม' : 'Net'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTrendMode('daily_expense')}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    trendMode === 'daily_expense'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายวัน' : 'Daily'}
                </button>
              </div>
            </div>
          </div>

          {trendPickerOpen && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer">
                  <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                    <input
                      type="color"
                      value={trendLineColor}
                      onChange={(e) => handleUpdateTrendColor(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <span
                      style={{ backgroundColor: trendLineColor }}
                      className="block h-full w-full rounded-full"
                    />
                  </span>
                  <span className="text-[#18181B]">
                    {lang === 'th' ? 'สีเส้นกราฟ' : 'Line Color'}
                  </span>
                </label>

                <div className="flex items-center gap-1.5">
                  {TREND_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleUpdateTrendColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select color ${hex}`}
                      className={`h-6 w-6 rounded-full cursor-pointer transition ${
                        trendLineColor.toUpperCase() === hex.toUpperCase()
                          ? 'ring-2 ring-[#18181B] ring-offset-2'
                          : 'ring-1 ring-[#18181B]/15 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetTrendColor}
                className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
              >
                {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
              </button>
            </div>
          )}

          {renderTrendStage(false)}
        </section>
      </div>

      {/* แถวกราฟที่ 2: Category Breakdown & Bill Amount Ranking TOP 10 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        {/* Category Breakdown */}
        <section className="md:col-span-5 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-start space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {lang === 'th' ? 'สัดส่วนตามหมวดหมู่' : 'Category Breakdown'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'แตะชิ้นกราฟเพื่อดูรายละเอียดหรือกรองรายการ'
                  : 'Tap a slice to inspect or filter ranking'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setFullViewChart('donut')}
                className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
              >
                ⛶ Full View
              </button>

              {donutGeometry.segments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDonutPickerOpen((prev) => !prev)}
                  className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
                    donutPickerOpen
                      ? 'bg-[#18181B] text-white ring-[#18181B]'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                  }`}
                >
                  🎨
                </button>
              )}

              <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onChangeDonutFocusType('expense');
                    setRankingType('expense');
                    onSelectDrillCategory(null);
                  }}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    donutFocusType === 'expense'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expense'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeDonutFocusType('income');
                    setRankingType('income');
                    onSelectDrillCategory(null);
                  }}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    donutFocusType === 'income'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </button>
              </div>
            </div>
          </div>

          {donutPickerOpen && donutGeometry.segments.length > 0 && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 space-y-2 text-xs shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[#18181B]">
                  {lang === 'th' ? 'ปรับสีหมวดหมู่' : 'Slice colors'}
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
                {donutGeometry.segments.slice(0, 8).map((seg) => (
                  <label
                    key={seg.key}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 ring-1 ring-[#18181B]/10 cursor-pointer"
                  >
                    <span className="relative h-4 w-4 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                      <input
                        type="color"
                        value={seg.color}
                        onChange={(e) =>
                          handleUpdateSliceColor(seg.key, e.target.value)
                        }
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      <span
                        style={{ backgroundColor: seg.color }}
                        className="block h-full w-full rounded-full"
                      />
                    </span>
                    <span className="truncate max-w-[90px] text-[#18181B]">
                      {seg.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {donutGeometry.segments.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] py-12 text-center text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ไม่มีข้อมูลในช่วงเวลานี้'
                : 'No data in this period'}
            </div>
          ) : (
            renderDonutStage(false)
          )}
        </section>

        {/* Bill Amount Ranking TOP 10 */}
        <section className="md:col-span-7 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-start space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                Bill Amount Ranking TOP 10
              </h2>
              <p className="text-xs text-[#71717A]">
                {drillCategoryId
                  ? lang === 'th'
                    ? 'กำลังกรองตามหมวดที่เลือก (เลื่อนดูอันดับที่ 6–10 ได้)'
                    : 'Filtered by selected category (scroll for #6–10)'
                  : lang === 'th'
                    ? 'แสดง 5 อันดับแรก เลื่อนลงเพื่อดูอันดับที่ 6–10 · แตะเพื่อแก้ไข/ลบ'
                    : 'Showing top 5, scroll for #6–10 · Tap to edit or delete'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {drillCategoryId && (
                <button
                  type="button"
                  onClick={() => onSelectDrillCategory(null)}
                  className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer"
                >
                  {lang === 'th' ? 'แสดงทุกหมวด' : 'All'}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setRankingType((prev) =>
                    prev === 'expense' ? 'income' : 'expense'
                  )
                }
                className="rounded-full gf-tactile-dark px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  {rankingType === 'expense' ? 'Expenses' : 'Income'}
                </span>
                <span>⇄</span>
              </button>
            </div>
          </div>

          {billRankingTop10.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] py-12 text-center text-xs text-[#71717A]">
              {rankingType === 'expense'
                ? lang === 'th'
                  ? 'ไม่มีรายการรายจ่ายในช่วงเวลานี้'
                  : 'No expense bills in this period'
                : lang === 'th'
                  ? 'ไม่มีรายการรายรับในช่วงเวลานี้'
                  : 'No income records in this period'}
            </div>
          ) : (
            <div
              className={`${
                billRankingTop10.length >= 5 ? 'h-[330px]' : 'max-h-[330px]'
              } overflow-y-auto pr-1 divide-y divide-[#18181B]/8 tabular-nums`}
            >
              {billRankingTop10.map((entry, idx) => {
                const accountText =
                  entry.accountName ||
                  (lang === 'th' ? 'ไม่ผูกบัญชีส่วนตัว' : 'Unbound account');
                const noteText = entry.tx.note?.trim();
                const subtitleLine = noteText
                  ? `${accountText} · ${noteText}`
                  : accountText;

                return (
                  <button
                    key={entry.tx.id}
                    type="button"
                    onClick={() => onSelectTransaction?.(entry.tx)}
                    className="w-full h-[66px] px-2 rounded-2xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-3 text-left shrink-0"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <CategoryIconBadge
                        iconValue={entry.categoryIcon}
                        color={entry.categoryColor}
                        label={entry.categoryName}
                        rank={idx + 1}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[#18181B] truncate">
                          {entry.categoryName}
                        </p>
                        <p className="text-xs text-[#71717A] truncate mt-0.5">
                          {subtitleLine}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm ${
                          rankingType === 'income'
                            ? 'text-[#16A34A]'
                            : 'text-[#E11D48]'
                        }`}
                      >
                        {rankingType === 'income' ? '+' : '-'}
                        {formatMoney(entry.tx.baseAmount, currency, locale)}
                      </p>
                      <p className="text-[11px] text-[#71717A] mt-0.5">
                        {entry.tx.date}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Full View Modal (ไร้กรอบ Card ซ้อนบนมือถือ + ซูม 2 นิ้ว + ลากเลื่อน) */}
      <ChartFullViewModal
        open={fullViewChart !== null}
        title={
          fullViewChart === 'bar'
            ? lang === 'th'
              ? 'รายรับเทียบรายจ่ายรายเดือน (Full View)'
              : 'Income vs Expense (Full View)'
            : fullViewChart === 'trend'
              ? trendMode === 'cumulative_savings'
                ? lang === 'th'
                  ? 'แนวโน้มเงินออมสุทธิสะสม (Full View)'
                  : 'Cumulative Net Trend (Full View)'
                : lang === 'th'
                  ? 'แนวโน้มรายจ่ายรายวัน (Full View)'
                  : 'Daily Expense Trend (Full View)'
              : lang === 'th'
                ? 'สัดส่วนตามหมวดหมู่ (Full View)'
                : 'Category Breakdown (Full View)'
        }
        lang={lang}
        inspectItems={fullViewInspectItems}
        selectedInspectId={
          fullViewChart === 'bar'
            ? hoveredBarIdx !== null && monthlyBars[hoveredBarIdx]
              ? monthlyBars[hoveredBarIdx].yearMonth ||
                monthlyBars[hoveredBarIdx].month ||
                `bar-${hoveredBarIdx}`
              : null
            : fullViewChart === 'trend'
              ? hoveredTrendIdx !== null && trendPoints[hoveredTrendIdx]
                ? trendPoints[hoveredTrendIdx].date ||
                  trendPoints[hoveredTrendIdx].day ||
                  `pt-${hoveredTrendIdx}`
                : null
              : hoveredSliceKey
        }
        onSelectInspectId={(id) => {
          if (fullViewChart === 'bar') {
            if (!id) {
              setHoveredBarIdx(null);
            } else {
              const found = monthlyBars.findIndex(
                (b, i) => (b.yearMonth || b.month || `bar-${i}`) === id
              );
              setHoveredBarIdx(found >= 0 ? found : null);
            }
          } else if (fullViewChart === 'trend') {
            if (!id) {
              setHoveredTrendIdx(null);
            } else {
              const found = trendPoints.findIndex(
                (p, i) => (p.date || p.day || `pt-${i}`) === id
              );
              setHoveredTrendIdx(found >= 0 ? found : null);
            }
          } else {
            setHoveredSliceKey(id);
          }
        }}
        onClose={() => setFullViewChart(null)}
      >
        <div className="p-0 sm:rounded-3xl sm:bg-white sm:p-6 sm:ring-1 sm:ring-[#18181B]/8">
          {fullViewChart === 'bar' && renderBarStage(true)}
          {fullViewChart === 'trend' && renderTrendStage(true)}
          {fullViewChart === 'donut' && renderDonutStage(true)}
        </div>
      </ChartFullViewModal>
    </div>
  );
};