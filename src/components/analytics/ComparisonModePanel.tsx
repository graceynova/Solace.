import React, { useMemo, useState } from 'react';
import { FinanceTransaction, LanguageCode } from '../../types/finance';
import {
  AnalyticsCategoryLike,
  DateRangeWindow,
  formatMonthYearLabel,
  getCategoryDisplayName,
  shiftYearMonth,
} from '../../utils/analyticsCalc';
import { formatMoney } from '../../utils/financeCalc';
import { ChartFullViewModal, ChartInspectItem } from '../charts/ChartFullViewModal';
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

const DEFAULT_SERIES_COLORS = [
  '#18181B',
  '#F27824',
  '#2563EB',
  '#16A34A',
  '#EC4899',
  '#8B5CF6',
];

function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  index: number,
  total: number
): { x: number; y: number } {
  const angle = (Math.PI * 2 * index) / Math.max(1, total) - Math.PI / 2;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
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

  const [focusType, setFocusType] = useState<'expense' | 'income'>('expense');
  const [cornerMode, setCornerMode] = useState<'categories' | 'months'>(
    'categories'
  );
  const [showConfigPanel, setShowConfigPanel] = useState<boolean>(true);
  const [showColorPanel, setShowColorPanel] = useState<boolean>(false);
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [selectedCornerId, setSelectedCornerId] = useState<string | null>(null);

  const monthChoices = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    for (let i = 0; i < 18; i += 1) {
      const ym = shiftYearMonth(selectedYearMonth, -i);
      list.push({
        value: ym,
        label: formatMonthYearLabel(ym, lang),
      });
    }
    return list;
  }, [selectedYearMonth, lang]);

  const eligibleCategories = useMemo(() => {
    const filtered = categories.filter(
      (c) => !c.type || c.type === focusType || c.type === 'both'
    );
    return filtered.length > 0 ? filtered : categories;
  }, [categories, focusType]);

  // 1. Category Corners (default up to 8)
  const [selectedCatCornerIds, setSelectedCatCornerIds] = useState<string[]>(
    () => eligibleCategories.slice(0, 8).map((c) => c.id)
  );

  // Month Corners count (when cornerMode === 'months')
  const [monthCornerCount, setMonthCornerCount] = useState<4 | 6 | 8 | 12>(6);

  // 2. Series to Compare (Months when cornerMode==='categories', Categories when cornerMode==='months')
  const [monthSeries, setMonthSeries] = useState<
    Array<{ id: string; ym: string; color: string }>
  >(() => [
    { id: 'ms-0', ym: selectedYearMonth, color: DEFAULT_SERIES_COLORS[0] },
    {
      id: 'ms-1',
      ym: shiftYearMonth(selectedYearMonth, -1),
      color: DEFAULT_SERIES_COLORS[1],
    },
    {
      id: 'ms-2',
      ym: shiftYearMonth(selectedYearMonth, -2),
      color: DEFAULT_SERIES_COLORS[2],
    },
    {
      id: 'ms-3',
      ym: shiftYearMonth(selectedYearMonth, -3),
      color: DEFAULT_SERIES_COLORS[3],
    },
  ]);

  const [catSeries, setCatSeries] = useState<
    Array<{ id: string; catId: string; color: string }>
  >(() =>
    eligibleCategories.slice(0, 3).map((c, idx) => ({
      id: `cs-${idx}`,
      catId: c.id,
      color: DEFAULT_SERIES_COLORS[idx % DEFAULT_SERIES_COLORS.length],
    }))
  );

  const effectiveCatCornerIds = useMemo(() => {
    const valid = selectedCatCornerIds.filter((id) =>
      eligibleCategories.some((c) => c.id === id)
    );
    if (valid.length >= 3) return valid.slice(0, 12);
    return eligibleCategories.slice(0, Math.min(8, eligibleCategories.length)).map((c) => c.id);
  }, [selectedCatCornerIds, eligibleCategories]);

  const handleToggleCatCorner = (catId: string) => {
    setSelectedCatCornerIds((prev) => {
      const validPrev = prev.filter((id) =>
        eligibleCategories.some((c) => c.id === id)
      );
      if (validPrev.includes(catId)) {
        if (validPrev.length <= 3) return validPrev;
        return validPrev.filter((id) => id !== catId);
      }
      if (validPrev.length >= 12) return validPrev;
      return [...validPrev, catId];
    });
  };

  const handleQuickAxisCount = (count: number) => {
    setSelectedCatCornerIds(
      eligibleCategories.slice(0, Math.min(count, 12)).map((c) => c.id)
    );
  };

  const handleAddMonthSeries = () => {
    if (monthSeries.length >= 6) return;
    const usedYms = new Set(monthSeries.map((s) => s.ym));
    const nextYm =
      monthChoices.find((m) => !usedYms.has(m.value))?.value ||
      shiftYearMonth(selectedYearMonth, -monthSeries.length);
    setMonthSeries((prev) => [
      ...prev,
      {
        id: `ms-${Date.now()}`,
        ym: nextYm,
        color: DEFAULT_SERIES_COLORS[prev.length % DEFAULT_SERIES_COLORS.length],
      },
    ]);
  };

  const handleAddCatSeries = () => {
    if (catSeries.length >= 6 || eligibleCategories.length === 0) return;
    const usedIds = new Set(catSeries.map((s) => s.catId));
    const nextCat =
      eligibleCategories.find((c) => !usedIds.has(c.id)) ||
      eligibleCategories[0];
    setCatSeries((prev) => [
      ...prev,
      {
        id: `cs-${Date.now()}`,
        catId: nextCat.id,
        color: DEFAULT_SERIES_COLORS[prev.length % DEFAULT_SERIES_COLORS.length],
      },
    ]);
  };

  // คำนวณแกนมุมและชุดข้อมูลเรดาร์
  const radarData = useMemo(() => {
    const filteredByType = dimensionFilteredTx.filter(
      (tx) => tx.type === focusType
    );

    if (cornerMode === 'categories') {
      const axes = effectiveCatCornerIds.map((catId) => {
        const catObj = eligibleCategories.find((c) => c.id === catId);
        return {
          id: catId,
          label: getCategoryDisplayName(catObj, catId, lang),
        };
      });

      const series = monthSeries.map((ms) => {
        const totalsByCat = new Map<string, number>();
        let sumAll = 0;
        for (const tx of filteredByType) {
          if (!tx.date.startsWith(`${ms.ym}-`)) continue;
          totalsByCat.set(
            tx.categoryId,
            (totalsByCat.get(tx.categoryId) || 0) + tx.baseAmount
          );
          sumAll += tx.baseAmount;
        }
        const values = axes.map((ax) => totalsByCat.get(ax.id) || 0);
        return {
          id: ms.id,
          label: formatMonthYearLabel(ms.ym, lang),
          color: ms.color,
          total: sumAll,
          values,
        };
      });

      const maxVal = Math.max(
        100,
        ...series.flatMap((s) => s.values)
      );

      return { axes, series, maxVal };
    }

    // cornerMode === 'months'
    const axes = Array.from({ length: monthCornerCount }, (_, idx) => {
      const ym = shiftYearMonth(selectedYearMonth, -(monthCornerCount - 1 - idx));
      return {
        id: ym,
        label: formatMonthYearLabel(ym, lang),
      };
    });

    const resolvedCatSeries =
      catSeries.length > 0
        ? catSeries
        : eligibleCategories.slice(0, 2).map((c, idx) => ({
            id: `cs-fallback-${idx}`,
            catId: c.id,
            color: DEFAULT_SERIES_COLORS[idx % DEFAULT_SERIES_COLORS.length],
          }));

    const series = resolvedCatSeries.map((cs) => {
      const catObj = eligibleCategories.find((c) => c.id === cs.catId);
      const totalsByMonth = new Map<string, number>();
      let sumAll = 0;
      for (const tx of filteredByType) {
        if (tx.categoryId !== cs.catId) continue;
        const ym = tx.date.slice(0, 7);
        totalsByMonth.set(ym, (totalsByMonth.get(ym) || 0) + tx.baseAmount);
        sumAll += tx.baseAmount;
      }
      const values = axes.map((ax) => totalsByMonth.get(ax.id) || 0);
      return {
        id: cs.id,
        label: getCategoryDisplayName(catObj, cs.catId, lang),
        color: cs.color,
        total: sumAll,
        values,
      };
    });

    const maxVal = Math.max(100, ...series.flatMap((s) => s.values));

    return { axes, series, maxVal };
  }, [
    dimensionFilteredTx,
    focusType,
    cornerMode,
    effectiveCatCornerIds,
    eligibleCategories,
    monthSeries,
    monthCornerCount,
    selectedYearMonth,
    catSeries,
    lang,
  ]);

  const inspectItems = useMemo<ChartInspectItem[]>(() => {
    return radarData.axes.map((ax, idx) => {
      const parts = radarData.series.map(
        (s) => `${s.label}: ${formatMoney(s.values[idx] || 0, currency, locale)}`
      );
      const topVal = Math.max(0, ...radarData.series.map((s) => s.values[idx] || 0));
      return {
        id: ax.id,
        label: ax.label,
        valueText: formatMoney(topVal, currency, locale),
        subText: parts.join(' · '),
        color: radarData.series[0]?.color || '#18181B',
      };
    });
  }, [radarData, currency, locale]);

  const renderRadarSvg = (inFullView = false) => {
    const size = 400;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 134;
    const axisCount = Math.max(3, radarData.axes.length);
    const ringLevels = [0.25, 0.5, 0.75, 1];

    return (
      <div className="w-full flex flex-col items-center justify-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className={`w-full overflow-visible ${
            inFullView ? 'max-w-[460px] h-[380px] sm:h-[420px]' : 'max-w-[420px] h-[300px] sm:h-[340px]'
          }`}
        >
          {/* Concentric Polygon Rings */}
          {ringLevels.map((lv) => {
            const pts = radarData.axes
              .map((_, i) => {
                const p = polarPoint(cx, cy, maxR * lv, i, axisCount);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={lv}
                points={pts}
                fill={lv === 1 ? '#FAFAFA' : 'none'}
                stroke="#18181B"
                strokeOpacity="0.1"
                strokeWidth="1"
              />
            );
          })}

          {/* Spokes & Labels */}
          {radarData.axes.map((ax, i) => {
            const edge = polarPoint(cx, cy, maxR, i, axisCount);
            const lbl = polarPoint(cx, cy, maxR + 24, i, axisCount);
            const isSel = selectedCornerId === ax.id;
            const anchor =
              lbl.x < cx - 12 ? 'end' : lbl.x > cx + 12 ? 'start' : 'middle';

            return (
              <g
                key={ax.id}
                onClick={() =>
                  setSelectedCornerId((prev) => (prev === ax.id ? null : ax.id))
                }
                className="cursor-pointer"
              >
                <line
                  x1={cx}
                  y1={cy}
                  x2={edge.x}
                  y2={edge.y}
                  stroke="#18181B"
                  strokeOpacity={isSel ? '0.45' : '0.1'}
                  strokeWidth={isSel ? '1.5' : '1'}
                />
                <text
                  x={lbl.x}
                  y={lbl.y}
                  textAnchor={anchor}
                  dominantBaseline="central"
                  fill={isSel ? '#18181B' : '#52525B'}
                  fontSize="11.5"
                  fontWeight={isSel ? 600 : 400}
                >
                  {ax.label.length > 14 ? `${ax.label.slice(0, 13)}…` : ax.label}
                </text>
              </g>
            );
          })}

          {/* Series Polygons */}
          {radarData.series.map((ser) => {
            const ptsArr = ser.values.map((val, i) => {
              const r = (Math.max(0, val) / radarData.maxVal) * maxR;
              return polarPoint(cx, cy, r, i, axisCount);
            });
            const pointsStr = ptsArr
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ');

            return (
              <g key={ser.id}>
                <polygon
                  points={pointsStr}
                  fill={ser.color}
                  fillOpacity="0.12"
                  stroke={ser.color}
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                {ptsArr.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={selectedCornerId === radarData.axes[i]?.id ? 5 : 3.4}
                    fill="#FFFFFF"
                    stroke={ser.color}
                    strokeWidth="2"
                    onClick={() =>
                      setSelectedCornerId((prev) =>
                        prev === radarData.axes[i]?.id
                          ? null
                          : radarData.axes[i]?.id || null
                      )
                    }
                    className="cursor-pointer"
                  />
                ))}
              </g>
            );
          })}
        </svg>

        {/* Corner Detail Pill when tapped */}
        {selectedCornerId && (() => {
          const axIdx = radarData.axes.findIndex((a) => a.id === selectedCornerId);
          if (axIdx < 0) return null;
          const ax = radarData.axes[axIdx];
          return (
            <div className="mt-2 w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 ring-1 ring-[#18181B]/10 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <span className="font-medium text-[#18181B]">{ax.label}</span>
              <div className="flex flex-wrap items-center gap-3">
                {radarData.series.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: s.color }}
                      className="h-2 w-2 rounded-full"
                    />
                    <span className="text-[#52525B]">{s.label}:</span>
                    <span className="text-[#18181B] font-medium">
                      {formatMoney(s.values[axIdx] || 0, currency, locale)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    );
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 space-y-4">
      {/* Header + Toolbar (เพิ่ม py-1.5 px-1 เพื่อไม่ให้ขอบและเงาปุ่มโดนตัด) */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl text-[#18181B]">
              {lang === 'th'
                ? 'เปรียบเทียบเรดาร์หลายแกน (Multi-Axis Radar)'
                : 'Multi-Axis Radar Comparison'}
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
              {lang === 'th'
                ? `สมดุล ${radarData.axes.length} แกน · ${radarData.series.length} ชุดข้อมูล`
                : `Balance across ${radarData.axes.length} axes · ${radarData.series.length} series`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            ✕
          </button>
        </div>

        {/* Action Buttons Bar: มีระยะขอบบน-ล่างครบไม่ตัดขอบปุ่ม */}
        <div className="flex flex-wrap items-center gap-2.5 py-1.5 px-1 overflow-visible">
          <button
            type="button"
            onClick={() => setFullViewOpen(true)}
            className="rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/15 shadow-xs px-3.5 py-1.5 text-xs transition cursor-pointer whitespace-nowrap"
          >
            ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
          </button>

          <button
            type="button"
            onClick={() => setShowConfigPanel((prev) => !prev)}
            className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer whitespace-nowrap ${
              showConfigPanel
                ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium shadow-xs'
                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/12'
            }`}
          >
            ⚙ {lang === 'th' ? 'แกน & ชุดข้อมูล' : 'Axes & Series'}
          </button>

          <button
            type="button"
            onClick={() => setShowColorPanel((prev) => !prev)}
            className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer whitespace-nowrap ${
              showColorPanel
                ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium shadow-xs'
                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/12'
            }`}
          >
            🎨 {lang === 'th' ? 'สีเส้นกราฟ' : 'Colors'}
          </button>
        </div>
      </div>

      {/* Config Panel: Axes & Series */}
      {showConfigPanel && (
        <div className="rounded-2xl bg-[#F7F7F6] p-4 ring-1 ring-[#18181B]/8 space-y-4">
          {/* Top Switchers: Expense/Income + Corner Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-[#18181B]/10 text-xs">
              <button
                type="button"
                onClick={() => setFocusType('expense')}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                  focusType === 'expense'
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'รายจ่าย' : 'Expense'}
              </button>
              <button
                type="button"
                onClick={() => setFocusType('income')}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                  focusType === 'income'
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'รายรับ' : 'Income'}
              </button>
            </div>

            <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-[#18181B]/10 text-xs">
              <button
                type="button"
                onClick={() => setCornerMode('categories')}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                  cornerMode === 'categories'
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'มุม: หมวดหมู่' : 'Corners: Categories'}
              </button>
              <button
                type="button"
                onClick={() => setCornerMode('months')}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                  cornerMode === 'months'
                    ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'มุม: รายเดือน' : 'Corners: Months'}
              </button>
            </div>
          </div>

          {/* 1. Corners Selection (Capsule Selected = White bg + Black outline ไม่ใช่พื้นดำ) */}
          {cornerMode === 'categories' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#52525B] font-medium tabular-nums">
                  {lang === 'th'
                    ? `1. เลือกหมวดหมู่เป็นมุม (${effectiveCatCornerIds.length} · 3–12)`
                    : `1. Category Corners (${effectiveCatCornerIds.length} · 3–12)`}
                </span>

                <div className="inline-flex items-center gap-1.5">
                  {([5, 6, 8] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleQuickAxisCount(cnt)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                        effectiveCatCornerIds.length === cnt
                          ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                          : 'bg-white/70 text-[#71717A] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                      }`}
                    >
                      {cnt} {lang === 'th' ? 'แกน' : 'axes'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto py-1.5 px-0.5">
                {eligibleCategories.map((cat) => {
                  const isSelected = effectiveCatCornerIds.includes(cat.id);
                  const label = getCategoryDisplayName(cat, cat.id, lang);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleToggleCatCorner(cat.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer shrink-0 whitespace-nowrap ${
                        isSelected
                          ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium shadow-2xs'
                          : 'bg-white/70 text-[#71717A] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                      }`}
                    >
                      {label}
                      {isSelected ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#52525B] font-medium">
                {lang === 'th' ? '1. จำนวนเดือนรอบแกน' : '1. Month Corners'}
              </span>
              <div className="flex items-center gap-1.5">
                {([4, 6, 8, 12] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setMonthCornerCount(cnt)}
                    className={`rounded-full px-3 py-1 transition cursor-pointer ${
                      monthCornerCount === cnt
                        ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                        : 'bg-white/70 text-[#71717A] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                    }`}
                  >
                    {cnt}M
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. Series Selection */}
          <div className="space-y-2.5 pt-2 border-t border-[#18181B]/8">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#52525B] font-medium tabular-nums">
                {cornerMode === 'categories'
                  ? lang === 'th'
                    ? `2. เดือนที่นำมาเปรียบเทียบ (${monthSeries.length}/6)`
                    : `2. Months to Compare (${monthSeries.length}/6)`
                  : lang === 'th'
                    ? `2. หมวดหมู่ที่นำมาเปรียบเทียบ (${catSeries.length}/6)`
                    : `2. Categories to Compare (${catSeries.length}/6)`}
              </span>

              <button
                type="button"
                onClick={
                  cornerMode === 'categories'
                    ? handleAddMonthSeries
                    : handleAddCatSeries
                }
                disabled={
                  (cornerMode === 'categories'
                    ? monthSeries.length
                    : catSeries.length) >= 6
                }
                className="rounded-full bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/20 px-3 py-1 text-xs font-medium cursor-pointer disabled:opacity-40"
              >
                +{' '}
                {cornerMode === 'categories'
                  ? lang === 'th'
                    ? 'เพิ่มเดือน'
                    : 'Add Month'
                  : lang === 'th'
                    ? 'เพิ่มหมวด'
                    : 'Add Category'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {cornerMode === 'categories'
                ? monthSeries.map((ms) => (
                    <div
                      key={ms.id}
                      className="rounded-2xl bg-white p-2 ring-1 ring-[#18181B]/8 flex items-center gap-2"
                    >
                      <input
                        type="color"
                        value={ms.color}
                        onChange={(e) =>
                          setMonthSeries((prev) =>
                            prev.map((item) =>
                              item.id === ms.id
                                ? { ...item, color: e.target.value }
                                : item
                            )
                          )
                        }
                        aria-label="Series color"
                        className="h-6 w-6 rounded-full border-0 bg-transparent cursor-pointer shrink-0 p-0"
                      />

                      <div className="flex-1 min-w-0">
                        <DropdownSelect
                          value={ms.ym}
                          onChange={(val) =>
                            setMonthSeries((prev) =>
                              prev.map((item) =>
                                item.id === ms.id ? { ...item, ym: val } : item
                              )
                            )
                          }
                          ariaLabel="Select month"
                          options={monthChoices}
                        />
                      </div>

                      {monthSeries.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setMonthSeries((prev) =>
                              prev.filter((item) => item.id !== ms.id)
                            )
                          }
                          aria-label="Remove month"
                          className="h-6 w-6 rounded-full hover:bg-[#F7F7F6] text-[11px] text-[#71717A] hover:text-[#E11D48] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))
                : catSeries.map((cs) => (
                    <div
                      key={cs.id}
                      className="rounded-2xl bg-white p-2 ring-1 ring-[#18181B]/8 flex items-center gap-2"
                    >
                      <input
                        type="color"
                        value={cs.color}
                        onChange={(e) =>
                          setCatSeries((prev) =>
                            prev.map((item) =>
                              item.id === cs.id
                                ? { ...item, color: e.target.value }
                                : item
                            )
                          )
                        }
                        aria-label="Series color"
                        className="h-6 w-6 rounded-full border-0 bg-transparent cursor-pointer shrink-0 p-0"
                      />

                      <div className="flex-1 min-w-0">
                        <DropdownSelect
                          value={cs.catId}
                          onChange={(val) =>
                            setCatSeries((prev) =>
                              prev.map((item) =>
                                item.id === cs.id
                                  ? { ...item, catId: val }
                                  : item
                              )
                            )
                          }
                          ariaLabel="Select category"
                          options={eligibleCategories.map((c) => ({
                            value: c.id,
                            label: getCategoryDisplayName(c, c.id, lang),
                          }))}
                        />
                      </div>

                      {catSeries.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCatSeries((prev) =>
                              prev.filter((item) => item.id !== cs.id)
                            )
                          }
                          aria-label="Remove category"
                          className="h-6 w-6 rounded-full hover:bg-[#F7F7F6] text-[11px] text-[#71717A] hover:text-[#E11D48] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
            </div>
          </div>
        </div>
      )}

      {/* Quick Color Panel */}
      {showColorPanel && (
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/8 flex flex-wrap items-center gap-2.5 text-xs">
          {radarData.series.map((s) => (
            <label
              key={s.id}
              className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 ring-1 ring-[#18181B]/10 cursor-pointer"
            >
              <input
                type="color"
                value={s.color}
                onChange={(e) => {
                  const val = e.target.value;
                  if (cornerMode === 'categories') {
                    setMonthSeries((prev) =>
                      prev.map((item) =>
                        item.id === s.id ? { ...item, color: val } : item
                      )
                    );
                  } else {
                    setCatSeries((prev) =>
                      prev.map((item) =>
                        item.id === s.id ? { ...item, color: val } : item
                      )
                    );
                  }
                }}
                className="h-4 w-4 border-0 bg-transparent cursor-pointer p-0"
              />
              <span className="text-[#18181B]">{s.label}</span>
            </label>
          ))}
        </div>
      )}

      {/* Series Totals Legend */}
      <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
        {radarData.series.map((s) => (
          <span
            key={s.id}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] px-3 py-1 ring-1 ring-[#18181B]/8 text-[#18181B]"
          >
            <span
              style={{ backgroundColor: s.color }}
              className="h-2.5 w-2.5 rounded-full shrink-0"
            />
            <span>{s.label}</span>
            <span className="text-[#71717A]">
              ({formatMoney(s.total, currency, locale)})
            </span>
          </span>
        ))}
      </div>

      {/* Main Radar Chart */}
      {renderRadarSvg(false)}

      {/* Full View Modal */}
      <ChartFullViewModal
        open={fullViewOpen}
        title={
          lang === 'th'
            ? 'เปรียบเทียบเรดาร์หลายแกน'
            : 'Multi-Axis Radar Comparison'
        }
        subtitle={`${radarData.axes.length} axes · ${radarData.series.length} series`}
        lang={lang}
        inspectItems={inspectItems}
        selectedInspectId={selectedCornerId}
        onSelectInspectId={setSelectedCornerId}
        onClose={() => setFullViewOpen(false)}
      >
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8">
          {renderRadarSvg(true)}
        </div>
      </ChartFullViewModal>
    </section>
  );
};