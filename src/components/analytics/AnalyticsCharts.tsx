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
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  const [barPickerOpen, setBarPickerOpen] = useState<boolean>(false);
  const [trendPickerOpen, setTrendPickerOpen] = useState<boolean>(false);
  const [donutPickerOpen, setDonutPickerOpen] = useState<boolean>(false);

  const [barColors, setBarColors] = useState<{ income: string; expense: string }>(
    () => loadCustomChartColors().incomeVsExpense
  );
  const [trendLineColor, setTrendLineColor] = useState<string>(
    () => loadCustomChartColors().cumulativeTrend.line
  );
  const [customByCat, setCustomByCat] = useState<Record<string, string>>(
    () => loadCustomChartColors().whereSpendingByCategory
  );

  useEffect(() => {
    const syncColors = () => {
      const cfg = loadCustomChartColors();
      setBarColors(cfg.incomeVsExpense);
      setTrendLineColor(cfg.cumulativeTrend.line);
      setCustomByCat(cfg.whereSpendingByCategory);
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
    return {
      item,
      netVal,
      leftPct: clampedLeftPct,
    };
  }, [hoveredBarIdx, monthlyBars]);

  const trendSvg = useMemo(() => {
    const width = 640;
    const height = 210;
    const padLeft = 48;
    const padRight = 16;
    const padTop = 18;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (trendPoints.length === 0) {
      return {
        width,
        height,
        padLeft,
        padRight,
        padTop,
        padBottom,
        innerW,
        innerH,
        linePath: '',
        areaPath: '',
        pts: [] as Array<{ x: number; y: number; label: string; value: number }>,
        yTicks: [] as Array<{ y: number; val: number }>,
        zeroY: padTop + innerH,
      };
    }

    const vals = trendPoints.map((p) => p.value);
    const rawMin = Math.min(0, ...vals);
    const rawMax = Math.max(0, ...vals);
    const span = rawMax - rawMin || 1;
    const minV = rawMin - span * 0.08;
    const maxV = rawMax + span * 0.1;
    const range = maxV - minV || 1;

    const getX = (idx: number) =>
      trendPoints.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (trendPoints.length - 1)) * innerW;
    const getY = (val: number) => padTop + ((maxV - val) / range) * innerH;

    const pts = trendPoints.map((p, idx) => ({
      x: getX(idx),
      y: getY(p.value),
      label: p.label,
      value: p.value,
    }));

    let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      linePath += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }

    const zeroY = Math.max(padTop, Math.min(padTop + innerH, getY(0)));
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(
      1
    )} ${zeroY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

    const yTicks = [0, 0.5, 1].map((frac) => {
      const val = minV + (1 - frac) * range;
      return { y: padTop + frac * innerH, val };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      innerW,
      innerH,
      linePath,
      areaPath,
      pts,
      yTicks,
      zeroY,
    };
  }, [trendPoints]);

  const { donutTotal, donutSegments } = useMemo(() => {
    const sum = categorySlices.reduce(
      (acc, item) => acc + Math.max(0, item.amount),
      0
    );
    const cx = 100;
    const cy = 100;
    const outerR = 88;
    const innerR = 48;
    const labelR = (outerR + innerR) / 2;
    let currentAngle = 0;

    const computed = categorySlices.map((item, idx) => {
      const id = item.categoryId || item.id || `cat-${idx}`;
      const label = item.label || item.name || id;
      const safeVal = Math.max(0, item.amount);
      const fraction = sum > 0 ? safeVal / sum : 0;
      const pct =
        typeof item.percentage === 'number'
          ? Math.round(item.percentage)
          : typeof item.sharePct === 'number'
            ? Math.round(item.sharePct)
            : sum > 0
              ? Math.round(fraction * 100)
              : 0;
      const sweepDeg = fraction * 360;
      const startDeg = currentAngle;
      const endDeg = currentAngle + sweepDeg;
      const midDeg = startDeg + sweepDeg / 2;
      currentAngle = endDeg;

      const resolvedColor =
        customByCat[id] ||
        item.color ||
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
        id,
        label,
        icon: item.icon,
        amount: safeVal,
        color: resolvedColor,
        pct,
        pathD,
        labelPos,
        showInsidePct: pct >= 6 && sweepDeg >= 20,
        insideTextColor: getContrastingTextColor(resolvedColor),
      };
    });

    return { donutTotal: sum, donutSegments: computed };
  }, [categorySlices, customByCat]);

  const activeDonutSlice = useMemo(() => {
    const targetId = hoveredSliceId || drillCategoryId;
    if (!targetId) return null;
    return donutSegments.find((s) => s.id === targetId) || null;
  }, [donutSegments, hoveredSliceId, drillCategoryId]);

  const categoryById = useMemo(() => {
    const map = new Map<string, FinanceCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.id, a.name);
    return map;
  }, [accounts]);

  const drillTransactions = useMemo(() => {
    return currentWindowTx
      .filter((tx) => {
        if (tx.type !== donutFocusType) return false;
        if (drillCategoryId) {
          return (tx.categoryId || 'uncategorized') === drillCategoryId;
        }
        return true;
      })
      .sort((a, b) => b.baseAmount - a.baseAmount)
      .slice(0, 12);
  }, [currentWindowTx, donutFocusType, drillCategoryId]);

  return (
    <div className="space-y-6">
      {/* 1. Income vs Expense Monthly Bar Chart */}
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-medium text-[#18181B]">
              {lang === 'th'
                ? 'รายรับเทียบรายจ่ายรายเดือน'
                : 'Income vs Expense'}
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'ชี้หรือแตะแท่งกราฟเพื่อดูยอดรายรับ รายจ่าย และคงเหลือสุทธิ'
                : 'Hover or tap any month column to inspect income, expense & net'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 text-xs">
              {([6, 12] as const).map((mCount) => (
                <button
                  key={mCount}
                  type="button"
                  onClick={() => onChangeBarMonthsCount(mCount)}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    barMonthsCount === mCount
                      ? 'bg-[#18181B] text-white shadow-2xs'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {mCount}M
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setBarPickerOpen((prev) => !prev)}
              className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
                barPickerOpen
                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                  : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
              }`}
            >
              🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
            </button>
          </div>
        </div>

        {barPickerOpen && (
          <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-[#18181B]/8 cursor-pointer">
                <span
                  style={{ backgroundColor: barColors.income }}
                  className="relative h-5 w-5 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                >
                  <input
                    type="color"
                    value={barColors.income}
                    onChange={(e) =>
                      handleUpdateBarColor('income', e.target.value)
                    }
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </span>
                <span className="text-[#18181B]">
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-[#18181B]/8 cursor-pointer">
                <span
                  style={{ backgroundColor: barColors.expense }}
                  className="relative h-5 w-5 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                >
                  <input
                    type="color"
                    value={barColors.expense}
                    onChange={(e) =>
                      handleUpdateBarColor('expense', e.target.value)
                    }
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </span>
                <span className="text-[#18181B]">
                  {lang === 'th' ? 'รายจ่าย' : 'Expense'}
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

        <div className="relative pt-10 pb-1">
          {hoveredBarTooltipMeta && (
            <div
              style={{ left: `${hoveredBarTooltipMeta.leftPct}%` }}
              className="pointer-events-none absolute top-0 -translate-x-1/2 z-20 rounded-2xl bg-[#18181B] text-white px-3 py-2 text-[11px] shadow-lg whitespace-nowrap tabular-nums"
            >
              <div className="font-medium text-white/80 mb-0.5">
                {hoveredBarTooltipMeta.item.label}
              </div>
              <div className="flex items-center gap-3">
                <span style={{ color: '#86EFAC' }}>
                  +
                  {formatMoney(
                    hoveredBarTooltipMeta.item.income,
                    currency,
                    locale
                  )}
                </span>
                <span style={{ color: '#FDA4AF' }}>
                  -
                  {formatMoney(
                    hoveredBarTooltipMeta.item.expense,
                    currency,
                    locale
                  )}
                </span>
                <span className="text-white/90">
                  Net: {hoveredBarTooltipMeta.netVal >= 0 ? '+' : '-'}
                  {formatMoney(
                    Math.abs(hoveredBarTooltipMeta.netVal),
                    currency,
                    locale
                  )}
                </span>
              </div>
            </div>
          )}

          <div
            className="grid gap-1.5 sm:gap-2.5 items-end h-48 border-b border-[#18181B]/8 pb-2"
            style={{
              gridTemplateColumns: `repeat(${Math.max(
                1,
                monthlyBars.length
              )}, minmax(0, 1fr))`,
            }}
          >
            {monthlyBars.map((bar, idx) => {
              const incPct = Math.max(
                bar.income > 0 ? 4 : 0,
                Math.round((bar.income / maxBarValue) * 100)
              );
              const expPct = Math.max(
                bar.expense > 0 ? 4 : 0,
                Math.round((bar.expense / maxBarValue) * 100)
              );
              const isHovered = hoveredBarIdx === idx;

              return (
                <button
                  key={bar.yearMonth || bar.month || `${bar.label}-${idx}`}
                  type="button"
                  onMouseEnter={() => setHoveredBarIdx(idx)}
                  onMouseLeave={() => setHoveredBarIdx(null)}
                  onClick={() =>
                    setHoveredBarIdx((prev) => (prev === idx ? null : idx))
                  }
                  className={`h-full flex flex-col justify-end items-center gap-1.5 rounded-xl px-0.5 pt-1 transition cursor-pointer ${
                    isHovered ? 'bg-[#F7F7F6]' : 'hover:bg-[#F7F7F6]/60'
                  }`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-1 px-0.5">
                    <div
                      style={{
                        height: `${incPct}%`,
                        backgroundColor: barColors.income,
                      }}
                      className="w-1/2 max-w-[14px] rounded-t-md transition-all duration-300"
                    />
                    <div
                      style={{
                        height: `${expPct}%`,
                        backgroundColor: barColors.expense,
                      }}
                      className="w-1/2 max-w-[14px] rounded-t-md transition-all duration-300"
                    />
                  </div>
                  <span className="text-[10px] text-[#71717A] truncate w-full text-center tabular-nums">
                    {bar.shortLabel || bar.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Cumulative Net Trend / Daily Expense Curve */}
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-medium text-[#18181B]">
              {trendMode === 'cumulative_savings'
                ? lang === 'th'
                  ? 'แนวโน้มเงินคงเหลือสะสม (Cumulative Net Trend)'
                  : 'Cumulative Net Trend'
                : lang === 'th'
                  ? 'กราฟรายจ่ายรายวัน'
                  : 'Daily Expense Curve'}
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              {hoveredTrendIdx !== null && trendSvg.pts[hoveredTrendIdx]
                ? `${trendSvg.pts[hoveredTrendIdx].label}: ${formatMoney(
                    trendSvg.pts[hoveredTrendIdx].value,
                    currency,
                    locale
                  )}`
                : lang === 'th'
                  ? 'ชี้หรือแตะบนกราฟเพื่อดูยอดสะสมแต่ละวัน'
                  : 'Hover or tap points to inspect daily values'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 text-xs">
              <button
                type="button"
                onClick={() => onChangeTrendMode('cumulative_savings')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  trendMode === 'cumulative_savings'
                    ? 'bg-[#18181B] text-white shadow-2xs'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'สะสมสุทธิ' : 'Net Trend'}
              </button>
              <button
                type="button"
                onClick={() => onChangeTrendMode('daily_expense')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  trendMode === 'daily_expense'
                    ? 'bg-[#18181B] text-white shadow-2xs'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'จ่ายรายวัน' : 'Daily Spend'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTrendPickerOpen((prev) => !prev)}
              className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
                trendPickerOpen
                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                  : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
              }`}
            >
              🎨 {lang === 'th' ? 'สีเส้นกราฟ' : 'Line Color'}
            </button>
          </div>
        </div>

        {trendPickerOpen && (
          <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2.5 rounded-xl bg-white px-3 py-1.5 ring-1 ring-[#18181B]/8 cursor-pointer">
              <span
                style={{ backgroundColor: trendLineColor }}
                className="relative h-5 w-5 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
              >
                <input
                  type="color"
                  value={trendLineColor}
                  onChange={(e) => handleUpdateTrendColor(e.target.value)}
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                />
              </span>
              <span className="text-[#18181B]">
                {lang === 'th' ? 'เลือกสีเส้นกราฟ' : 'Pick line color'}
              </span>
              <span className="font-mono text-[11px] text-[#71717A] uppercase">
                {trendLineColor}
              </span>
            </label>

            <button
              type="button"
              onClick={handleResetTrendColor}
              className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
            >
              {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
            </button>
          </div>
        )}

        {trendSvg.pts.length === 0 ? (
          <div className="rounded-2xl bg-[#F7F7F6] p-8 text-center text-xs text-[#71717A]">
            {lang === 'th'
              ? 'ยังไม่มีข้อมูลในช่วงเวลานี้'
              : 'No data available for this period'}
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${trendSvg.width} ${trendSvg.height}`}
              className="w-full h-52 overflow-visible"
            >
              <defs>
                <linearGradient
                  id="analyticsTrendFillGrad"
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
                    stopOpacity="0.01"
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
                    strokeOpacity="0.06"
                    strokeWidth="1"
                  />
                  <text
                    x={trendSvg.padLeft - 8}
                    y={tick.y + 3}
                    textAnchor="end"
                    fill="#71717A"
                    fontSize="10"
                    className="tabular-nums"
                  >
                    {formatCompactAxis(tick.val, currency)}
                  </text>
                </g>
              ))}

              {trendSvg.areaPath && (
                <path
                  d={trendSvg.areaPath}
                  fill="url(#analyticsTrendFillGrad)"
                />
              )}

              {trendSvg.linePath && (
                <path
                  d={trendSvg.linePath}
                  fill="none"
                  stroke={trendLineColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {trendSvg.pts.map((pt, idx) => {
                const isActive = hoveredTrendIdx === idx;
                const step = Math.max(1, Math.ceil(trendSvg.pts.length / 7));
                const showXLabel =
                  idx === 0 ||
                  idx === trendSvg.pts.length - 1 ||
                  idx % step === 0;
                return (
                  <g
                    key={idx}
                    onMouseEnter={() => setHoveredTrendIdx(idx)}
                    onMouseLeave={() => setHoveredTrendIdx(null)}
                    onClick={() =>
                      setHoveredTrendIdx((prev) => (prev === idx ? null : idx))
                    }
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r={10} fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? 4.5 : 2.2}
                      fill={isActive ? '#FFFFFF' : trendLineColor}
                      stroke={trendLineColor}
                      strokeWidth={isActive ? 2.5 : 0}
                    />
                    {showXLabel && (
                      <text
                        x={pt.x}
                        y={trendSvg.height - 6}
                        textAnchor="middle"
                        fill="#71717A"
                        fontSize="10"
                        className="tabular-nums"
                      >
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* 3. Category Breakdown Donut + Top Transactions (ความสูงเท่ากันขนานกันบนคอม & iPad) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 h-full rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-start space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div>
              <h3 className="text-base sm:text-lg font-medium text-[#18181B]">
                {lang === 'th'
                  ? 'สัดส่วนตามหมวดหมู่ (Donut)'
                  : 'Category Breakdown'}
              </h3>
              <p className="text-xs text-[#71717A] mt-0.5">
                {lang === 'th'
                  ? 'คลิกชิ้นกราฟเพื่อกรองดูรายการเฉพาะหมวดนั้น'
                  : 'Tap any slice to drill down into transactions'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 text-xs">
                <button
                  type="button"
                  onClick={() => onChangeDonutFocusType('expense')}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    donutFocusType === 'expense'
                      ? 'bg-[#18181B] text-white shadow-2xs'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expense'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDonutFocusType('income')}
                  className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    donutFocusType === 'income'
                      ? 'bg-[#18181B] text-white shadow-2xs'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </button>
              </div>

              {donutSegments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDonutPickerOpen((prev) => !prev)}
                  className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
                    donutPickerOpen
                      ? 'bg-[#18181B] text-white ring-[#18181B]'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                  }`}
                >
                  🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
                </button>
              )}
            </div>
          </div>

          {donutPickerOpen && donutSegments.length > 0 && (
            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3.5 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#18181B]">
                  {lang === 'th'
                    ? `เลือกสีครบทุกชิ้น (${donutSegments.length} หมวดหมู่)`
                    : `Customize all slice colors (${donutSegments.length})`}
                </span>
                <button
                  type="button"
                  onClick={handleResetSliceColors}
                  className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
                >
                  {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
                </button>
              </div>

              <div className="max-h-40 overflow-y-auto pr-1 flex flex-wrap gap-2">
                {donutSegments.map((seg) => (
                  <label
                    key={seg.id}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs ring-1 ring-[#18181B]/8 cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: seg.color }}
                      className="relative h-5 w-5 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                    >
                      <input
                        type="color"
                        value={seg.color}
                        onChange={(e) =>
                          handleUpdateSliceColor(seg.id, e.target.value)
                        }
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                      />
                    </span>
                    <span className="truncate max-w-[120px] text-[#18181B]">
                      {seg.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {donutTotal <= 0 || donutSegments.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-2xl bg-[#F7F7F6] p-8 text-center text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ไม่มีข้อมูลหมวดหมู่ในช่วงเวลานี้'
                : 'No category data in this period'}
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-5 flex items-start justify-center pt-1">
                <div className="relative h-52 w-52 flex items-center justify-center">
                  <svg
                    viewBox="0 0 200 200"
                    className="h-full w-full overflow-visible"
                  >
                    {donutSegments.map((seg) => {
                      const isActive =
                        hoveredSliceId === seg.id || drillCategoryId === seg.id;
                      const dimmed =
                        Boolean(hoveredSliceId || drillCategoryId) && !isActive;

                      return (
                        <g
                          key={seg.id}
                          onMouseEnter={() => setHoveredSliceId(seg.id)}
                          onMouseLeave={() => setHoveredSliceId(null)}
                          onClick={() =>
                            onSelectDrillCategory(
                              drillCategoryId === seg.id ? null : seg.id
                            )
                          }
                          style={{
                            transform: isActive ? 'scale(1.04)' : 'scale(1)',
                            transformOrigin: '100px 100px',
                            transition:
                              'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                          className="cursor-pointer"
                        >
                          <path
                            d={seg.pathD}
                            fill={seg.color}
                            opacity={dimmed ? 0.55 : 1}
                          />
                          {seg.showInsidePct && (
                            <text
                              x={seg.labelPos.x}
                              y={seg.labelPos.y}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill={seg.insideTextColor}
                              style={{ fontSize: '11.5px' }}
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
                    <span className="text-sm font-medium text-[#18181B] tabular-nums leading-tight truncate max-w-[96px]">
                      {formatMoney(
                        activeDonutSlice ? activeDonutSlice.amount : donutTotal,
                        currency,
                        locale
                      )}
                    </span>
                    <span className="text-[11px] text-[#71717A] mt-0.5 truncate max-w-[90px]">
                      {activeDonutSlice
                        ? activeDonutSlice.label
                        : donutFocusType === 'expense'
                          ? lang === 'th'
                            ? 'รายจ่ายรวม'
                            : 'Total Expense'
                          : lang === 'th'
                            ? 'รายรับรวม'
                            : 'Total Income'}
                    </span>
                  </div>
                </div>
              </div>

              {/* รายการ Breakdown ข้างๆ: ใช้ Tint สีหม่นลงแทนขอบดำเมื่อ Selected เพื่อไม่ให้ขอบล้น/โดนตัด */}
              <div className="sm:col-span-7 max-h-[280px] overflow-y-auto pr-1 space-y-1 tabular-nums">
                {donutSegments.map((seg) => {
                  const isSelected = drillCategoryId === seg.id;
                  const isDimmed =
                    Boolean(drillCategoryId) && !isSelected;

                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onMouseEnter={() => setHoveredSliceId(seg.id)}
                      onMouseLeave={() => setHoveredSliceId(null)}
                      onClick={() =>
                        onSelectDrillCategory(isSelected ? null : seg.id)
                      }
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition cursor-pointer focus:outline-none ${
                        isSelected
                          ? 'bg-[#18181B]/[0.09] font-medium'
                          : isDimmed
                            ? 'opacity-65 hover:opacity-100 hover:bg-[#18181B]/[0.04]'
                            : 'hover:bg-[#18181B]/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: seg.color }}
                          className="h-3 w-3 rounded-full shrink-0 ring-1 ring-black/10"
                        />
                        <span className="truncate text-[#18181B]">
                          {seg.label}
                        </span>
                      </span>
                      <span className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[#18181B]">
                          {formatMoney(seg.amount, currency, locale)}
                        </span>
                        <span className="w-9 text-right text-[#71717A]">
                          {seg.pct}%
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Drill-down Top Transactions Panel (ความสูงขนานเท่ากับ Category Breakdown Card) */}
        <div className="lg:col-span-5 h-full rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-start space-y-3.5">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="text-base font-medium text-[#18181B] truncate">
                {drillCategoryId
                  ? donutSegments.find((s) => s.id === drillCategoryId)
                      ?.label || (lang === 'th' ? 'รายการในหมวด' : 'Category Items')
                  : lang === 'th'
                    ? 'รายการยอดสูงสุด'
                    : 'Top Transactions'}
              </h3>
              <p className="text-xs text-[#71717A] mt-0.5">
                {drillTransactions.length}{' '}
                {lang === 'th' ? 'รายการล่าสุด' : 'items shown'}
              </p>
            </div>

            {drillCategoryId && (
              <button
                type="button"
                onClick={() => onSelectDrillCategory(null)}
                className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2.5 py-1 text-xs text-[#52525B] ring-1 ring-[#18181B]/10 cursor-pointer shrink-0"
              >
                {lang === 'th' ? 'ดูทุกหมวด' : 'All'}
              </button>
            )}
          </div>

          {drillTransactions.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-2xl bg-[#F7F7F6] p-6 text-center text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ไม่มีรายการธุรกรรมที่ตรงกับเงื่อนไข'
                : 'No matching transactions'}
            </div>
          ) : (
            <div className="flex-1 divide-y divide-[#18181B]/6 max-h-[280px] overflow-y-auto pr-1 tabular-nums">
              {drillTransactions.map((tx) => {
                const cat = categoryById.get(tx.categoryId);
                const catLabel =
                  (lang === 'en' && cat?.nameEn ? cat.nameEn : cat?.name) ||
                  tx.categoryId;
                const accName = accountNameById.get(tx.accountId) || '';

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onSelectTransaction?.(tx)}
                    className="w-full py-2.5 px-1.5 rounded-xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-2.5 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <CategoryIconBadge
                        iconValue={cat?.iconValue}
                        color={cat?.color}
                        label={catLabel}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm text-[#18181B] truncate">
                          {tx.note?.trim() || catLabel}
                        </p>
                        <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                          {[tx.date, accName].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-xs sm:text-sm font-medium shrink-0 ${
                        tx.type === 'income'
                          ? 'text-[#16A34A]'
                          : 'text-[#E11D48]'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, tx.currency, locale)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};