import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_DONUT_PALETTE,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../../utils/chartColors';

export interface DonutCategoryItem {
  id: string;
  label: string;
  amount: number;
  color: string;
}

interface DonutSpendingChartProps {
  title: string;
  centerSubLabel: string;
  emptyText: string;
  items: DonutCategoryItem[];
  formatValue: (val: number) => string;
  lang?: 'th' | 'en';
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

export const DonutSpendingChart: React.FC<DonutSpendingChartProps> = ({
  title,
  centerSubLabel,
  emptyText,
  items,
  formatValue,
  lang = 'th',
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [customByCat, setCustomByCat] = useState<Record<string, string>>(
    () => loadCustomChartColors().whereSpendingByCategory
  );

  useEffect(() => {
    const syncColors = () => {
      setCustomByCat(loadCustomChartColors().whereSpendingByCategory);
    };
    window.addEventListener('gf-chart-colors-updated', syncColors);
    window.addEventListener('storage', syncColors);
    return () => {
      window.removeEventListener('gf-chart-colors-updated', syncColors);
      window.removeEventListener('storage', syncColors);
    };
  }, []);

  const handleChangeSliceColor = (catId: string, nextHex: string) => {
    const currentSettings = loadCustomChartColors();
    const nextMap = {
      ...currentSettings.whereSpendingByCategory,
      [catId]: nextHex,
    };
    setCustomByCat(nextMap);
    saveCustomChartColors({
      ...currentSettings,
      whereSpendingByCategory: nextMap,
    });
  };

  const handleResetColors = () => {
    const currentSettings = loadCustomChartColors();
    setCustomByCat({});
    saveCustomChartColors({
      ...currentSettings,
      whereSpendingByCategory: {},
    });
  };

  const { total, segments } = useMemo(() => {
    const sum = items.reduce((acc, item) => acc + Math.max(0, item.amount), 0);
    const cx = 100;
    const cy = 100;
    const outerR = 88;
    const innerR = 48;
    const labelR = (outerR + innerR) / 2;
    let currentAngle = 0;

    const computed = items.map((item, idx) => {
      const safeVal = Math.max(0, item.amount);
      const fraction = sum > 0 ? safeVal / sum : 0;
      const pct = sum > 0 ? Math.round(fraction * 100) : 0;
      const sweepDeg = fraction * 360;
      const startDeg = currentAngle;
      const endDeg = currentAngle + sweepDeg;
      const midDeg = startDeg + sweepDeg / 2;
      currentAngle = endDeg;

      const resolvedColor =
        customByCat[item.id] ||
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
        ...item,
        color: resolvedColor,
        fraction,
        pct,
        pathD,
        labelPos,
        showInsidePct: pct >= 6 && sweepDeg >= 20,
        insideTextColor: getContrastingTextColor(resolvedColor),
      };
    });

    return { total: sum, segments: computed };
  }, [items, customByCat]);

  const activeItem = useMemo(
    () => segments.find((s) => s.id === hoveredId) ?? null,
    [segments, hoveredId]
  );

  return (
    <div className="rounded-3xl gf-frosted-bevel p-5 sm:p-6 flex flex-col justify-between space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-[#18181B]">{title}</h3>

        <div className="flex items-center gap-2">
          {activeItem && (
            <span className="rounded-full bg-[#F7F7F6] px-3 py-0.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/8 tabular-nums">
              {activeItem.label}: {activeItem.pct}%
            </span>
          )}

          {segments.length > 0 && (
            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              aria-label="Pick chart colors"
              className={`rounded-full px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap ${
                pickerOpen
                  ? 'bg-white text-[#18181B] ring-2 ring-[#18181B]'
                  : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
              }`}
            >
              🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
            </button>
          )}
        </div>
      </div>

      {pickerOpen && segments.length > 0 && (
        <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#18181B]">
              {lang === 'th'
                ? 'เลือกสีของแต่ละหมวดหมู่ในกราฟ'
                : 'Customize slice colors'}
            </span>
            <button
              type="button"
              onClick={handleResetColors}
              className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
            >
              {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {segments.slice(0, 7).map((seg) => (
              <label
                key={seg.id}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs ring-1 ring-[#18181B]/8 cursor-pointer"
              >
                <input
                  type="color"
                  value={seg.color}
                  onChange={(e) =>
                    handleChangeSliceColor(seg.id, e.target.value)
                  }
                  className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="truncate max-w-[110px] text-[#18181B]">
                  {seg.label}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {total <= 0 || segments.length === 0 ? (
        <div className="rounded-2xl bg-[#F7F7F6] p-6 text-center text-xs text-[#71717A]">
          {emptyText}
        </div>
      ) : (
        /* บนมือถือและ iPad แนวตั้ง (< xl): Donut ใหญ่เต็มตาอยู่ด้านบน + รายการอยู่ด้านล่างไม่ถูกบีบ */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
          <div className="xl:col-span-5 flex items-center justify-center py-1">
            <div className="relative h-56 w-56 sm:h-60 sm:w-60 xl:h-52 xl:w-52 flex items-center justify-center">
              <svg
                viewBox="0 0 200 200"
                className="h-full w-full overflow-visible"
              >
                {segments.map((seg) => {
                  const isHovered = hoveredId === seg.id;
                  return (
                    <g
                      key={seg.id}
                      onMouseEnter={() => setHoveredId(seg.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() =>
                        setHoveredId((prev) =>
                          prev === seg.id ? null : seg.id
                        )
                      }
                      style={{
                        transform: isHovered ? 'scale(1.035)' : 'scale(1)',
                        transformOrigin: '100px 100px',
                        transition:
                          'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      className="cursor-pointer"
                    >
                      <path
                        d={seg.pathD}
                        fill={seg.color}
                        opacity={hoveredId && !isHovered ? 0.72 : 1}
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

              {/* ตรงกลางวงแหวน */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
                <span className="text-sm sm:text-base font-medium text-[#18181B] tabular-nums leading-tight truncate max-w-[116px]">
                  {formatValue(activeItem ? activeItem.amount : total)}
                </span>
                <span className="text-[11px] text-[#71717A] mt-0.5 truncate max-w-[104px]">
                  {activeItem ? activeItem.label : centerSubLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="xl:col-span-7 space-y-1.5">
            {segments.slice(0, 7).map((seg) => (
              <div
                key={seg.id}
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() =>
                  setHoveredId((prev) => (prev === seg.id ? null : seg.id))
                }
                className={`flex items-center justify-between gap-2.5 rounded-xl px-3 py-1.5 text-xs transition cursor-pointer ${
                  hoveredId === seg.id
                    ? 'bg-[#F7F7F6] ring-1 ring-[#18181B]/12'
                    : 'hover:bg-[#F7F7F6]/70'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full ring-1 ring-[#18181B]/10"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-[#18181B] truncate">{seg.label}</span>
                </div>

                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-[#18181B]">
                    {formatValue(seg.amount)}
                  </span>
                  <span className="w-9 text-right text-[#71717A]">
                    {seg.pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};