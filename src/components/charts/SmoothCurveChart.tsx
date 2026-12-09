import React, { useMemo, useState } from 'react';

export interface SmoothCurveSeries {
  id: string;
  label: string;
  colorStart: string;
  colorEnd: string;
  values: number[];
}

interface SmoothCurveChartProps {
  title: string;
  subtitle?: string;
  labels: string[];
  series: SmoothCurveSeries[];
  formatValue: (value: number) => string;
  highlightIndex?: number;
  emptyText?: string;
}

interface Point {
  x: number;
  y: number;
  value: number;
}

function buildSmoothSplinePath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(
      2
    )}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return path;
}

export const SmoothCurveChart: React.FC<SmoothCurveChartProps> = ({
  title,
  subtitle,
  labels,
  series,
  formatValue,
  highlightIndex,
  emptyText = 'ยังไม่มีข้อมูลสำหรับแสดงกราฟ',
}) => {
  const defaultActiveIdx = useMemo(() => {
    if (
      typeof highlightIndex === 'number' &&
      highlightIndex >= 0 &&
      highlightIndex < labels.length
    ) {
      return highlightIndex;
    }
    return labels.length > 0 ? labels.length - 1 : 0;
  }, [highlightIndex, labels.length]);

  const [activeIndex, setActiveIndex] = useState<number>(defaultActiveIdx);

  const svgWidth = 640;
  const svgHeight = 230;
  const padLeft = 24;
  const padRight = 24;
  const padTop = 32;
  const padBottom = 34;

  const chartData = useMemo(() => {
    if (labels.length === 0 || series.length === 0) {
      return null;
    }

    const allValues: number[] = [];
    for (const s of series) {
      for (let i = 0; i < labels.length; i++) {
        const val = Number.isFinite(s.values[i]) ? s.values[i] : 0;
        allValues.push(val);
      }
    }

    const rawMin = Math.min(...allValues, 0);
    const rawMax = Math.max(...allValues, 1);
    const span = rawMax - rawMin || 1;
    const minVal = rawMin - span * 0.08;
    const maxVal = rawMax + span * 0.12;
    const valueRange = maxVal - minVal || 1;

    const plotW = svgWidth - padLeft - padRight;
    const plotH = svgHeight - padTop - padBottom;

    const mappedSeries = series.map((s) => {
      const points: Point[] = labels.map((_, idx) => {
        const val = Number.isFinite(s.values[idx]) ? s.values[idx] : 0;
        const ratioX = labels.length === 1 ? 0.5 : idx / (labels.length - 1);
        const ratioY = (val - minVal) / valueRange;

        return {
          x: padLeft + ratioX * plotW,
          y: padTop + (1 - ratioY) * plotH,
          value: val,
        };
      });

      return {
        ...s,
        points,
        pathD: buildSmoothSplinePath(points),
      };
    });

    return {
      mappedSeries,
      plotW,
      plotH,
    };
  }, [labels, series]);

  const safeActiveIndex =
    labels.length > 0 ? Math.min(Math.max(0, activeIndex), labels.length - 1) : 0;

  return (
    <div className="rounded-3xl bg-white p-5 sm:p-6 border border-[#111113]/8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#111113]">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#8E8E93]">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#111113]"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  background: `linear-gradient(135deg, ${s.colorStart}, ${s.colorEnd})`,
                }}
              />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {!chartData ? (
        <div className="mt-6 flex h-48 items-center justify-center rounded-2xl bg-[#F5F6F8] text-sm text-[#8E8E93]">
          {emptyText}
        </div>
      ) : (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F5F6F8] px-3.5 py-2 text-xs">
            <span className="font-bold text-[#111113]">
              {labels[safeActiveIndex]}
            </span>
            <div className="flex flex-wrap items-center gap-4">
              {chartData.mappedSeries.map((s) => {
                const pt = s.points[safeActiveIndex];
                return (
                  <span
                    key={s.id}
                    className="flex items-center gap-1.5 tabular-nums text-[#111113]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: s.colorStart }}
                    />
                    <span className="text-[#8E8E93]">{s.label}:</span>
                    <strong className="font-bold">
                      {formatValue(pt ? pt.value : 0)}
                    </strong>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-56 w-full min-w-[340px] select-none overflow-visible"
              role="img"
              aria-label={title}
            >
              <defs>
                {chartData.mappedSeries.map((s) => (
                  <linearGradient
                    key={`grad-${s.id}`}
                    id={`curve-grad-${s.id}`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor={s.colorStart} />
                    <stop offset="100%" stopColor={s.colorEnd} />
                  </linearGradient>
                ))}
              </defs>

              {labels.map((label, idx) => {
                const ratioX = labels.length === 1 ? 0.5 : idx / (labels.length - 1);
                const x = padLeft + ratioX * chartData.plotW;
                const isSelected = idx === safeActiveIndex;

                return (
                  <g key={`${label}-${idx}`}>
                    <line
                      x1={x}
                      y1={padTop - 8}
                      x2={x}
                      y2={svgHeight - padBottom + 4}
                      stroke={isSelected ? '#111113' : '#111113'}
                      strokeOpacity={isSelected ? 0.16 : 0.06}
                      strokeWidth={isSelected ? 1.5 : 1}
                      strokeDasharray={isSelected ? '3 3' : undefined}
                    />
                    <text
                      x={x}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      className={`text-[11px] ${
                        isSelected
                          ? 'fill-[#111113] font-bold'
                          : 'fill-[#8E8E93] font-medium'
                      }`}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {chartData.mappedSeries.map((s) => (
                <path
                  key={`path-${s.id}`}
                  d={s.pathD}
                  fill="none"
                  stroke={`url(#curve-grad-${s.id})`}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {chartData.mappedSeries.map((s) => {
                const pt = s.points[safeActiveIndex];
                if (!pt) return null;
                return (
                  <g key={`marker-${s.id}`}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={11}
                      fill={s.colorStart}
                      fillOpacity={0.22}
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={5}
                      fill={s.colorStart}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}

              {labels.map((_, idx) => {
                const colWidth = chartData.plotW / Math.max(1, labels.length);
                const ratioX = labels.length === 1 ? 0.5 : idx / (labels.length - 1);
                const centerX = padLeft + ratioX * chartData.plotW;
                return (
                  <rect
                    key={`hit-${idx}`}
                    x={centerX - colWidth / 2}
                    y={0}
                    width={colWidth}
                    height={svgHeight}
                    fill="transparent"
                    className="cursor-pointer"
                    onClick={() => setActiveIndex(idx)}
                    onMouseEnter={() => setActiveIndex(idx)}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};