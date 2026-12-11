import React, { useEffect, useMemo, useState } from 'react';
import {
  FinanceCategory,
  FinanceTransaction,
  LanguageCode,
} from '../../types/finance';
import { shiftYearMonth } from '../../utils/analyticsCalc';
import { formatMoney } from '../../utils/financeCalc';
import { DropdownSelect } from '../DropdownSelect';
import { ChartFullViewModal, ChartInspectItem } from '../charts/ChartFullViewModal';

export interface ComparisonModePanelProps {
  lang: LanguageCode;
  currency: string;
  selectedYearMonth: string;
  windowInfo?: unknown;
  dimensionFilteredTx: FinanceTransaction[];
  currentWindowTx?: FinanceTransaction[];
  categories: FinanceCategory[];
  onClose: () => void;
}

type RadarAxisDimension = 'categories' | 'months';
type RadarFlowKind = 'expense' | 'income';

interface RadarSeriesConfig {
  id: string;
  targetKey: string;
  color: string;
}

const SERIES_DEFAULT_PALETTE = [
  '#18181B',
  '#F97316',
  '#2563EB',
  '#16A34A',
  '#EC4899',
  '#8B5CF6',
];

function getCategoryName(
  cat: FinanceCategory | undefined,
  fallbackId: string,
  lang: LanguageCode
): string {
  if (!cat) return fallbackId;
  if (lang === 'en' && cat.nameEn && cat.nameEn.trim()) {
    return cat.nameEn.trim();
  }
  return cat.name || fallbackId;
}

function formatMonthShort(ym: string, lang: LanguageCode): string {
  const [yStr, mStr] = ym.split('-');
  const yr = Number(yStr);
  const mo = Number(mStr);
  if (!yr || !mo) return ym;
  const d = new Date(yr, mo - 1, 1);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    month: 'short',
    year: 'numeric',
  });
}

function buildRecentMonthList(anchorYM: string, count: number): string[] {
  const list: string[] = [];
  for (let i = 0; i < count; i += 1) {
    list.push(shiftYearMonth(anchorYM, -i));
  }
  return list;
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

  const [flowKind, setFlowKind] = useState<RadarFlowKind>('expense');
  const [axisDimension, setAxisDimension] =
    useState<RadarAxisDimension>('categories');
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(true);
  const [colorsOpen, setColorsOpen] = useState<boolean>(false);
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [selectedAxisIndex, setSelectedAxisIndex] = useState<number | null>(
    null
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>(buildRecentMonthList(selectedYearMonth, 12));
    for (const tx of dimensionFilteredTx) {
      if (tx.date && tx.date.length >= 7) {
        set.add(tx.date.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [selectedYearMonth, dimensionFilteredTx]);

  const eligibleCategories = useMemo(() => {
    const filtered = categories
      .filter(
        (c) =>
          c.inUse !== false &&
          (!c.type || c.type === flowKind || c.type === 'both')
      )
      .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
    return filtered.length > 0 ? filtered : categories;
  }, [categories, flowKind]);

  const [selectedCategoryAxes, setSelectedCategoryAxes] = useState<string[]>(
    []
  );
  const [selectedMonthAxes, setSelectedMonthAxes] = useState<string[]>(() =>
    buildRecentMonthList(selectedYearMonth, 6).reverse()
  );

  const [seriesList, setSeriesList] = useState<RadarSeriesConfig[]>([]);

  useEffect(() => {
    const defaultCats = eligibleCategories.slice(0, 8).map((c) => c.id);
    setSelectedCategoryAxes((prev) => {
      const validPrev = prev.filter((id) =>
        eligibleCategories.some((c) => c.id === id)
      );
      return validPrev.length >= 3 ? validPrev : defaultCats;
    });
  }, [eligibleCategories]);

  useEffect(() => {
    if (axisDimension === 'categories') {
      const initialMonths = buildRecentMonthList(selectedYearMonth, 4);
      setSeriesList(
        initialMonths.map((ym, idx) => ({
          id: `ser-m-${ym}`,
          targetKey: ym,
          color: SERIES_DEFAULT_PALETTE[idx % SERIES_DEFAULT_PALETTE.length],
        }))
      );
    } else {
      const initialCats = eligibleCategories.slice(0, 3).map((c) => c.id);
      setSeriesList(
        initialCats.map((catId, idx) => ({
          id: `ser-c-${catId}`,
          targetKey: catId,
          color: SERIES_DEFAULT_PALETTE[idx % SERIES_DEFAULT_PALETTE.length],
        }))
      );
    }
    setSelectedAxisIndex(null);
  }, [axisDimension, selectedYearMonth, eligibleCategories]);

  const radarData = useMemo(() => {
    const txs = dimensionFilteredTx.filter((tx) => tx.type === flowKind);

    const axes: Array<{ key: string; label: string }> =
      axisDimension === 'categories'
        ? selectedCategoryAxes
            .map((catId) => {
              const cat = eligibleCategories.find((c) => c.id === catId);
              if (!cat) return null;
              return {
                key: cat.id,
                label: getCategoryName(cat, cat.id, lang),
              };
            })
            .filter((x): x is { key: string; label: string } => x !== null)
        : selectedMonthAxes.map((ym) => ({
            key: ym,
            label: formatMonthShort(ym, lang),
          }));

    const resolvedSeries = seriesList.map((ser) => {
      const label =
        axisDimension === 'categories'
          ? formatMonthShort(ser.targetKey, lang)
          : getCategoryName(
              eligibleCategories.find((c) => c.id === ser.targetKey),
              ser.targetKey,
              lang
            );

      const values = axes.map((ax) => {
        if (axisDimension === 'categories') {
          return txs
            .filter(
              (tx) =>
                tx.date.startsWith(`${ser.targetKey}-`) &&
                tx.categoryId === ax.key
            )
            .reduce((sum, t) => sum + t.baseAmount, 0);
        }
        return txs
          .filter(
            (tx) =>
              tx.date.startsWith(`${ax.key}-`) &&
              tx.categoryId === ser.targetKey
          )
          .reduce((sum, t) => sum + t.baseAmount, 0);
      });

      const total = values.reduce((s, v) => s + v, 0);
      return {
        ...ser,
        label,
        values,
        total,
      };
    });

    let maxVal = 0;
    for (const s of resolvedSeries) {
      for (const v of s.values) {
        if (v > maxVal) maxVal = v;
      }
    }

    return {
      axes,
      series: resolvedSeries,
      maxVal: maxVal > 0 ? maxVal : 1,
    };
  }, [
    dimensionFilteredTx,
    flowKind,
    axisDimension,
    selectedCategoryAxes,
    selectedMonthAxes,
    eligibleCategories,
    seriesList,
    lang,
  ]);

  const radarGeometry = useMemo(() => {
    const size = 340;
    const cx = size / 2;
    const cy = size / 2;
    const maxRadius = 112;
    const levels = [0.25, 0.5, 0.75, 1];
    const axisCount = radarData.axes.length;

    if (axisCount < 3) {
      return {
        size,
        cx,
        cy,
        maxRadius,
        levels,
        axisPoints: [],
        polygons: [],
      };
    }

    const angleStep = (Math.PI * 2) / axisCount;

    const axisPoints = radarData.axes.map((ax, idx) => {
      const angle = -Math.PI / 2 + idx * angleStep;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      return {
        ...ax,
        idx,
        angle,
        outerX: cx + cos * maxRadius,
        outerY: cy + sin * maxRadius,
        labelX: cx + cos * (maxRadius + 24),
        labelY: cy + sin * (maxRadius + 24),
        textAnchor:
          Math.abs(cos) < 0.2
            ? ('middle' as const)
            : cos > 0
              ? ('start' as const)
              : ('end' as const),
      };
    });

    const polygons = radarData.series.map((ser) => {
      const pts = ser.values.map((val, idx) => {
        const angle = -Math.PI / 2 + idx * angleStep;
        const ratio = Math.min(1, Math.max(0, val / radarData.maxVal));
        const r = ratio * maxRadius;
        return {
          x: cx + Math.cos(angle) * r,
          y: cy + Math.sin(angle) * r,
          val,
        };
      });

      const pointsAttr = pts
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');

      return {
        ...ser,
        pts,
        pointsAttr,
      };
    });

    return {
      size,
      cx,
      cy,
      maxRadius,
      levels,
      axisPoints,
      polygons,
    };
  }, [radarData]);

  const toggleCategoryAxis = (catId: string) => {
    setSelectedCategoryAxes((prev) => {
      if (prev.includes(catId)) {
        if (prev.length <= 3) return prev;
        return prev.filter((id) => id !== catId);
      }
      if (prev.length >= 12) return prev;
      return [...prev, catId];
    });
  };

  const applyQuickCategoryCount = (count: number) => {
    const picked = eligibleCategories.slice(0, count).map((c) => c.id);
    if (picked.length >= 3) {
      setSelectedCategoryAxes(picked);
    }
  };

  const toggleMonthAxis = (ym: string) => {
    setSelectedMonthAxes((prev) => {
      if (prev.includes(ym)) {
        if (prev.length <= 3) return prev;
        return prev.filter((m) => m !== ym);
      }
      if (prev.length >= 12) return prev;
      return [...prev, ym].sort((a, b) => a.localeCompare(b));
    });
  };

  const handleAddSeries = () => {
    if (seriesList.length >= 6) return;
    const usedKeys = new Set(seriesList.map((s) => s.targetKey));
    const nextColor =
      SERIES_DEFAULT_PALETTE[seriesList.length % SERIES_DEFAULT_PALETTE.length];

    if (axisDimension === 'categories') {
      const nextMonth =
        availableMonths.find((m) => !usedKeys.has(m)) ||
        shiftYearMonth(selectedYearMonth, -seriesList.length);
      setSeriesList((prev) => [
        ...prev,
        {
          id: `ser-m-${Date.now()}`,
          targetKey: nextMonth,
          color: nextColor,
        },
      ]);
    } else {
      const nextCat =
        eligibleCategories.find((c) => !usedKeys.has(c.id))?.id ||
        eligibleCategories[0]?.id;
      if (!nextCat) return;
      setSeriesList((prev) => [
        ...prev,
        {
          id: `ser-c-${Date.now()}`,
          targetKey: nextCat,
          color: nextColor,
        },
      ]);
    }
  };

  const handleRemoveSeries = (seriesId: string) => {
    if (seriesList.length <= 1) return;
    setSeriesList((prev) => prev.filter((s) => s.id !== seriesId));
  };

  const handleChangeSeriesTarget = (seriesId: string, nextKey: string) => {
    setSeriesList((prev) =>
      prev.map((s) => (s.id === seriesId ? { ...s, targetKey: nextKey } : s))
    );
  };

  const handleChangeSeriesColor = (seriesId: string, nextHex: string) => {
    setSeriesList((prev) =>
      prev.map((s) => (s.id === seriesId ? { ...s, color: nextHex } : s))
    );
  };

  const fullViewInspectItems = useMemo<ChartInspectItem[]>(() => {
    return radarData.axes.map((ax, idx) => {
      const summaryParts = radarData.series.map(
        (s) => `${s.label}: ${formatMoney(s.values[idx] || 0, currency, locale)}`
      );
      const topVal = Math.max(
        0,
        ...radarData.series.map((s) => s.values[idx] || 0)
      );
      return {
        id: String(idx),
        label: ax.label,
        valueText: formatMoney(topVal, currency, locale),
        subText: summaryParts.join(' · '),
        color: radarData.series[0]?.color || '#18181B',
      };
    });
  }, [radarData, currency, locale]);

  const inspectedAxisDetail =
    selectedAxisIndex !== null && radarData.axes[selectedAxisIndex]
      ? {
          axis: radarData.axes[selectedAxisIndex],
          rows: radarData.series.map((s) => ({
            id: s.id,
            label: s.label,
            color: s.color,
            value: s.values[selectedAxisIndex] || 0,
          })),
        }
      : null;

  const renderRadarSvg = (maxHeightClass = 'max-h-[340px]') => {
    if (radarGeometry.axisPoints.length < 3) {
      return (
        <div className="rounded-2xl bg-[#F7F7F6] py-12 px-4 text-center text-xs text-[#71717A]">
          {lang === 'th'
            ? 'กรุณาเลือกมุมอย่างน้อย 3 มุมเพื่อแสดงกราฟ Radar'
            : 'Please select at least 3 axes to render the radar chart.'}
        </div>
      );
    }

    const { size, cx, cy, maxRadius, levels, axisPoints, polygons } =
      radarGeometry;
    const angleStep = (Math.PI * 2) / axisPoints.length;

    return (
      <div className="w-full flex flex-col items-center justify-center">
        <svg
          viewBox={`-36 -16 ${size + 72} ${size + 32}`}
          className={`w-full ${maxHeightClass} select-none overflow-visible tabular-nums`}
        >
          {/* Concentric Web Polygons */}
          {levels.map((lvl) => {
            const pts = axisPoints
              .map((_, i) => {
                const a = -Math.PI / 2 + i * angleStep;
                const r = maxRadius * lvl;
                return `${(cx + Math.cos(a) * r).toFixed(1)},${(
                  cy +
                  Math.sin(a) * r
                ).toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={lvl}
                points={pts}
                fill={lvl === 1 ? 'rgba(24,24,27,0.03)' : 'none'}
                stroke="#18181B"
                strokeOpacity={lvl === 1 ? 0.16 : 0.08}
                strokeWidth="1"
              />
            );
          })}

          {/* Axis Spokes & Tappable Labels */}
          {axisPoints.map((ax) => {
            const isSelected = selectedAxisIndex === ax.idx;
            return (
              <g
                key={ax.key}
                onClick={() =>
                  setSelectedAxisIndex((prev) =>
                    prev === ax.idx ? null : ax.idx
                  )
                }
                className="cursor-pointer"
              >
                <line
                  x1={cx}
                  y1={cy}
                  x2={ax.outerX}
                  y2={ax.outerY}
                  stroke="#18181B"
                  strokeOpacity={isSelected ? 0.45 : 0.12}
                  strokeWidth={isSelected ? '1.8' : '1'}
                />
                <text
                  x={ax.labelX}
                  y={ax.labelY}
                  textAnchor={ax.textAnchor}
                  dominantBaseline="central"
                  className={`text-[11px] transition-colors ${
                    isSelected ? 'fill-[#18181B] font-semibold' : 'fill-[#52525B]'
                  }`}
                >
                  {ax.label.length > 14
                    ? `${ax.label.slice(0, 13)}…`
                    : ax.label}
                </text>
              </g>
            );
          })}

          {/* Series Polygons & Points */}
          {polygons.map((poly) => (
            <g key={poly.id}>
              <polygon
                points={poly.pointsAttr}
                fill={poly.color}
                fillOpacity="0.16"
                stroke={poly.color}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {poly.pts.map((pt, pIdx) => {
                const isAxisSel = selectedAxisIndex === pIdx;
                return (
                  <circle
                    key={`${poly.id}-pt-${pIdx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={isAxisSel ? 5.2 : 3.5}
                    fill={isAxisSel ? poly.color : '#FFFFFF'}
                    stroke={poly.color}
                    strokeWidth="2"
                    onClick={() =>
                      setSelectedAxisIndex((prev) =>
                        prev === pIdx ? null : pIdx
                      )
                    }
                    className="cursor-pointer transition-all"
                  />
                );
              })}
            </g>
          ))}
        </svg>
      </div>
    );
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 space-y-5 overflow-hidden">
      {/* Top Header + Horizontal Scrollable Actions */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl text-[#18181B] tracking-tight leading-snug">
              Multi-Axis Radar Comparison
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? `แสดงสมดุล ${radarData.axes.length} มุม · เทียบ ${radarData.series.length} ชุดข้อมูลพร้อมกัน`
                : `Balance across ${radarData.axes.length} axes · ${radarData.series.length} series`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison mode"
            className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto pb-1 sm:pb-0 -mx-1 px-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setFullViewOpen(true)}
            className="rounded-full gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            ⛶ Full View
          </button>

          <button
            type="button"
            onClick={() => setCustomizeOpen((prev) => !prev)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
              customizeOpen ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            ⚙ {lang === 'th' ? 'ตั้งค่ามุม & เดือน' : 'Axes & Series'}
          </button>

          <button
            type="button"
            onClick={() => setColorsOpen((prev) => !prev)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
              colorsOpen ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            🎨 Colors
          </button>
        </div>
      </div>

      {/* Control Deck: จัดพอดีกรอบ 100% ไม่เลยขอบมือถือ + แถวเลือกมุม Slide แนวนอน */}
      {customizeOpen && (
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 sm:p-4 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            {/* Flow Type */}
            <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-white p-1 ring-1 ring-[#18181B]/8 text-xs w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setFlowKind('expense')}
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer text-center whitespace-nowrap ${
                  flowKind === 'expense'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'รายจ่าย' : 'Expense'}
              </button>
              <button
                type="button"
                onClick={() => setFlowKind('income')}
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer text-center whitespace-nowrap ${
                  flowKind === 'income'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'รายรับ' : 'Income'}
              </button>
            </div>

            {/* Axis Mode Switcher: พอดีกรอบ 2 ช่องบนมือถือไม่เลยขอบ */}
            <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-white p-1 ring-1 ring-[#18181B]/8 text-[11px] sm:text-xs w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setAxisDimension('categories')}
                className={`rounded-lg px-2 sm:px-3 py-1.5 transition cursor-pointer text-center truncate ${
                  axisDimension === 'categories'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'มุม = หมวดหมู่' : 'Corners: Categories'}
              </button>
              <button
                type="button"
                onClick={() => setAxisDimension('months')}
                className={`rounded-lg px-2 sm:px-3 py-1.5 transition cursor-pointer text-center truncate ${
                  axisDimension === 'months'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? 'มุม = เดือนต่างๆ' : 'Corners: Months'}
              </button>
            </div>
          </div>

          {/* Step 1: Select Corners (Horizontal Scroll Strip) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#18181B]">
                {axisDimension === 'categories'
                  ? lang === 'th'
                    ? `1. เลือกหมวดหมู่เป็นมุม (${selectedCategoryAxes.length} มุม · 3–12)`
                    : `1. Category Corners (${selectedCategoryAxes.length} · 3–12)`
                  : lang === 'th'
                    ? `1. เลือกเดือนเป็นมุม (${selectedMonthAxes.length} มุม · 3–12)`
                    : `1. Month Corners (${selectedMonthAxes.length} · 3–12)`}
              </span>

              {axisDimension === 'categories' && (
                <div className="inline-flex items-center gap-1 text-[11px] shrink-0">
                  {[5, 6, 8].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => applyQuickCategoryCount(cnt)}
                      className="rounded-lg bg-white hover:bg-[#EFEFEE] px-2 py-0.5 text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer tabular-nums whitespace-nowrap"
                    >
                      {cnt} {lang === 'th' ? 'มุม' : 'axes'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {axisDimension === 'categories' ? (
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1.5 -mx-0.5 px-0.5 no-scrollbar">
                {eligibleCategories.map((cat) => {
                  const isChecked = selectedCategoryAxes.includes(cat.id);
                  const label = getCategoryName(cat, cat.id, lang);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategoryAxis(cat.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
                        isChecked
                          ? 'bg-[#18181B] text-white'
                          : 'bg-white text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                      }`}
                    >
                      <span>{label}</span>
                      {isChecked && <span className="text-[10px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1.5 -mx-0.5 px-0.5 no-scrollbar">
                {availableMonths.slice(0, 12).map((ym) => {
                  const isChecked = selectedMonthAxes.includes(ym);
                  return (
                    <button
                      key={ym}
                      type="button"
                      onClick={() => toggleMonthAxis(ym)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                        isChecked
                          ? 'bg-[#18181B] text-white'
                          : 'bg-white text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                      }`}
                    >
                      <span>{formatMonthShort(ym, lang)}</span>
                      {isChecked && <span className="text-[10px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 2: Select Overlay Series + Circular Color Picker */}
          <div className="space-y-2 pt-2 border-t border-[#18181B]/8">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#18181B] min-w-0 truncate">
                {axisDimension === 'categories'
                  ? lang === 'th'
                    ? `2. เลือกเดือนเทียบ (${seriesList.length}/6)`
                    : `2. Months to Compare (${seriesList.length}/6)`
                  : lang === 'th'
                    ? `2. เลือกหมวดเทียบ (${seriesList.length}/6)`
                    : `2. Categories to Compare (${seriesList.length}/6)`}
              </span>

              {seriesList.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddSeries}
                  className="rounded-xl gf-tactile-dark px-3 py-1 text-[11px] text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  +{' '}
                  {axisDimension === 'categories'
                    ? lang === 'th'
                      ? 'เพิ่มเดือนเทียบ'
                      : 'Add Month'
                    : lang === 'th'
                      ? 'เพิ่มหมวดเทียบ'
                      : 'Add Category'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {seriesList.map((ser) => (
                <div
                  key={ser.id}
                  className="rounded-2xl bg-white p-2 ring-1 ring-[#18181B]/10 flex items-center gap-2"
                >
                  <label className="relative h-7 w-7 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 cursor-pointer shrink-0 shadow-2xs">
                    <input
                      type="color"
                      value={ser.color}
                      onChange={(e) =>
                        handleChangeSeriesColor(ser.id, e.target.value)
                      }
                      aria-label="Pick series color"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <span
                      style={{ backgroundColor: ser.color }}
                      className="block h-full w-full rounded-full"
                    />
                  </label>

                  <div className="flex-1 min-w-0">
                    <DropdownSelect
                      value={ser.targetKey}
                      onChange={(val) =>
                        handleChangeSeriesTarget(ser.id, val)
                      }
                      ariaLabel="Series target"
                      options={
                        axisDimension === 'categories'
                          ? availableMonths.map((ym) => ({
                              value: ym,
                              label: formatMonthShort(ym, lang),
                            }))
                          : eligibleCategories.map((cat) => ({
                              value: cat.id,
                              label: getCategoryName(cat, cat.id, lang),
                            }))
                      }
                    />
                  </div>

                  {seriesList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSeries(ser.id)}
                      aria-label="Remove series"
                      className="h-7 w-7 rounded-lg hover:bg-rose-50 text-xs text-[#71717A] hover:text-[#E11D48] flex items-center justify-center cursor-pointer shrink-0"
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

      {/* Quick Color Bar (Circular Preview) */}
      {colorsOpen && !customizeOpen && (
        <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 flex flex-wrap items-center gap-2.5 text-xs">
          {radarData.series.map((ser) => (
            <label
              key={ser.id}
              className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer"
            >
              <span className="relative h-4 w-4 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                <input
                  type="color"
                  value={ser.color}
                  onChange={(e) =>
                    handleChangeSeriesColor(ser.id, e.target.value)
                  }
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <span
                  style={{ backgroundColor: ser.color }}
                  className="block h-full w-full rounded-full"
                />
              </span>
              <span className="text-[#18181B]">{ser.label}</span>
            </label>
          ))}
        </div>
      )}

      {/* Active Legend Pills (Horizontal Scroll on Mobile) */}
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto pb-1 sm:pb-0 no-scrollbar text-xs tabular-nums">
        {radarData.series.map((ser) => (
          <div
            key={ser.id}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] px-3 py-1 ring-1 ring-[#18181B]/8 shrink-0 whitespace-nowrap"
          >
            <span
              style={{ backgroundColor: ser.color }}
              className="h-2.5 w-2.5 rounded-full shrink-0"
            />
            <span className="text-[#18181B]">{ser.label}</span>
            <span className="text-[#71717A]">
              ({formatMoney(ser.total, currency, locale)})
            </span>
          </div>
        ))}
      </div>

      {/* Main Radar SVG Stage */}
      {renderRadarSvg('max-h-[340px]')}

      {/* Selected Corner Detail Banner */}
      {inspectedAxisDetail && (
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/10 space-y-2 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#18181B]">
              {lang === 'th' ? 'รายละเอียดมุม:' : 'Corner Detail:'}{' '}
              <strong>{inspectedAxisDetail.axis.label}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedAxisIndex(null)}
              className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
            >
              ✕
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {inspectedAxisDetail.rows.map((r) => (
              <div
                key={r.id}
                className="rounded-xl bg-white px-3 py-2 ring-1 ring-[#18181B]/6 flex items-center justify-between gap-2 text-xs"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    style={{ backgroundColor: r.color }}
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                  />
                  <span className="truncate text-[#18181B]">{r.label}</span>
                </span>
                <span className="text-[#18181B] shrink-0">
                  {formatMoney(r.value, currency, locale)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Breakdown Comparison Rows */}
      <div className="space-y-2 pt-1">
        {radarData.axes.map((ax, idx) => {
          const isSelected = selectedAxisIndex === idx;
          return (
            <button
              key={ax.key}
              type="button"
              onClick={() =>
                setSelectedAxisIndex((prev) => (prev === idx ? null : idx))
              }
              className={`w-full rounded-2xl px-4 py-3 text-left transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 tabular-nums ${
                isSelected
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B]'
              }`}
            >
              <span className="text-xs sm:text-sm truncate">{ax.label}</span>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {radarData.series.map((ser, sIdx) => (
                  <React.Fragment key={ser.id}>
                    {sIdx > 0 && (
                      <span
                        className={
                          isSelected ? 'text-white/50' : 'text-[#A1A1AA]'
                        }
                      >
                        vs
                      </span>
                    )}
                    <span
                      style={{
                        color: isSelected ? '#FFFFFF' : ser.color,
                      }}
                      className="whitespace-nowrap"
                    >
                      {formatMoney(ser.values[idx] || 0, currency, locale)}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Full View Modal (ไร้กรอบ Card ซ้อนบนมือถือ + ซูม 2 นิ้ว + ลากเลื่อน) */}
      <ChartFullViewModal
        open={fullViewOpen}
        title="Multi-Axis Radar Comparison (Full View)"
        subtitle={
          lang === 'th'
            ? `${radarData.axes.length} มุม · เทียบ ${radarData.series.length} ชุดข้อมูล`
            : `${radarData.axes.length} corners · ${radarData.series.length} series`
        }
        lang={lang}
        inspectItems={fullViewInspectItems}
        selectedInspectId={
          selectedAxisIndex !== null ? String(selectedAxisIndex) : null
        }
        onSelectInspectId={(id) =>
          setSelectedAxisIndex(id !== null ? Number(id) : null)
        }
        onClose={() => setFullViewOpen(false)}
      >
        <div className="p-0 sm:rounded-3xl sm:bg-white sm:p-6 sm:ring-1 sm:ring-[#18181B]/8">
          {renderRadarSvg('h-[56dvh] sm:h-[52dvh]')}
        </div>
      </ChartFullViewModal>
    </section>
  );
};