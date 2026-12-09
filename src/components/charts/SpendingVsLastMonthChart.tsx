import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CHART_COLORS,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../../utils/chartColors';

export interface DailyCumulativePoint {
  day: number;
  currentMonthCum: number | null;
  lastMonthCum: number;
}

interface SpendingVsLastMonthChartProps {
  title: string;
  subtitle: string;
  currentMonthLabel: string;
  lastMonthLabel: string;
  todayLabel: string;
  todayDay: number | null;
  points: DailyCumulativePoint[];
  formatValue: (val: number) => string;
  formatCompactValue: (val: number) => string;
  lang?: 'th' | 'en';
}

export const SpendingVsLastMonthChart: React.FC<
  SpendingVsLastMonthChartProps
> = ({
  title,
  subtitle,
  currentMonthLabel,
  lastMonthLabel,
  todayLabel,
  todayDay,
  points,
  formatCompactValue,
  lang = 'th',
}) => {
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [lineColors, setLineColors] = useState<{
    current: string;
    last: string;
  }>(() => loadCustomChartColors().spendingVsLast);

  useEffect(() => {
    const syncColors = () => {
      setLineColors(loadCustomChartColors().spendingVsLast);
    };
    window.addEventListener('gf-chart-colors-updated', syncColors);
    window.addEventListener('storage', syncColors);
    return () => {
      window.removeEventListener('gf-chart-colors-updated', syncColors);
      window.removeEventListener('storage', syncColors);
    };
  }, []);

  const handleUpdateColor = (key: 'current' | 'last', hex: string) => {
    const currentSettings = loadCustomChartColors();
    const nextPair = {
      ...currentSettings.spendingVsLast,
      [key]: hex,
    };
    setLineColors(nextPair);
    saveCustomChartColors({
      ...currentSettings,
      spendingVsLast: nextPair,
    });
  };

  const handleResetColors = () => {
    const currentSettings = loadCustomChartColors();
    const fallback = { ...DEFAULT_CHART_COLORS.spendingVsLast };
    setLineColors(fallback);
    saveCustomChartColors({
      ...currentSettings,
      spendingVsLast: fallback,
    });
  };

  const chartData = useMemo(() => {
    const safePoints =
      points.length > 0
        ? points
        : [{ day: 1, currentMonthCum: 0, lastMonthCum: 0 }];

    const maxVal = Math.max(
      100,
      ...safePoints.map((p) =>
        Math.max(p.currentMonthCum ?? 0, p.lastMonthCum ?? 0)
      )
    );

    const width = 520;
    const height = 190;
    const padLeft = 46;
    const padRight = 16;
    const padTop = 18;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const maxDay = Math.max(28, safePoints[safePoints.length - 1]?.day || 30);

    const getX = (day: number) =>
      padLeft + ((day - 1) / Math.max(1, maxDay - 1)) * plotW;
    const getY = (val: number) =>
      padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

    const lastCoords = safePoints.map((p) => ({
      day: p.day,
      x: getX(p.day),
      y: getY(p.lastMonthCum),
    }));

    const currentCoords = safePoints
      .filter((p) => p.currentMonthCum !== null)
      .map((p) => ({
        day: p.day,
        x: getX(p.day),
        y: getY(p.currentMonthCum as number),
      }));

    const lastLinePath = lastCoords
      .map(
        (c, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
      )
      .join(' ');

    const currentLinePath = currentCoords
      .map(
        (c, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
      )
      .join(' ');

    const currentAreaPath =
      currentCoords.length > 0
        ? `${currentLinePath} L ${currentCoords[
            currentCoords.length - 1
          ].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${currentCoords[0].x.toFixed(
            1
          )} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      val: maxVal * ratio,
      y: getY(maxVal * ratio),
    }));

    const xTicks = [1, 8, 15, 22, 29].filter((d) => d <= maxDay);

    const todayX =
      todayDay && todayDay >= 1 && todayDay <= maxDay ? getX(todayDay) : null;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotH,
      lastLinePath,
      currentLinePath,
      currentAreaPath,
      yTicks,
      xTicks,
      getX,
      todayX,
    };
  }, [points, todayDay]);

  return (
    <div className="rounded-3xl gf-frosted-bevel p-5 sm:p-6 flex flex-col justify-between space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#18181B]">{title}</h3>
          <p className="text-xs text-[#71717A] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#18181B]">
          <span className="flex items-center gap-1.5">
            <span
              style={{ backgroundColor: lineColors.current }}
              className="h-2.5 w-2.5 rounded-full"
            />
            {currentMonthLabel}
          </span>
          <span className="flex items-center gap-1.5 text-[#71717A]">
            <span
              style={{ borderColor: lineColors.last }}
              className="w-3 border-t-2 border-dashed"
            />
            {lastMonthLabel}
          </span>

          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-label="Pick chart colors"
            className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 ${
              pickerOpen
                ? 'bg-[#18181B] text-white ring-[#18181B]'
                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
            }`}
          >
            🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
          </button>
        </div>
      </div>

      {/* แถบเลือกปรับสีเส้นเดือนนี้และเดือนก่อน */}
      {pickerOpen && (
        <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-[#18181B]/8 cursor-pointer">
              <input
                type="color"
                value={lineColors.current}
                onChange={(e) => handleUpdateColor('current', e.target.value)}
                className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
              />
              <span className="text-[#18181B]">{currentMonthLabel}</span>
            </label>

            <label className="inline-flex items-center gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-[#18181B]/8 cursor-pointer">
              <input
                type="color"
                value={lineColors.last}
                onChange={(e) => handleUpdateColor('last', e.target.value)}
                className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer p-0"
              />
              <span className="text-[#18181B]">{lastMonthLabel}</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleResetColors}
            className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
          >
            {lang === 'th' ? 'รีเซ็ตสีเริ่มต้น' : 'Reset'}
          </button>
        </div>
      )}

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartData.width} ${chartData.height}`}
          className="w-full h-48 overflow-visible"
        >
          <defs>
            <linearGradient
              id="spendingCustomAreaFill"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor={lineColors.current}
                stopOpacity="0.28"
              />
              <stop
                offset="100%"
                stopColor={lineColors.current}
                stopOpacity="0.02"
              />
            </linearGradient>
          </defs>

          {chartData.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={chartData.padLeft}
                x2={chartData.width - chartData.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#18181B"
                strokeOpacity="0.06"
                strokeWidth="1"
              />
              <text
                x={chartData.padLeft - 6}
                y={tick.y + 3}
                textAnchor="end"
                fill="#71717A"
                fontSize="10"
                className="tabular-nums"
              >
                {formatCompactValue(tick.val)}
              </text>
            </g>
          ))}

          {chartData.currentAreaPath && (
            <path
              d={chartData.currentAreaPath}
              fill="url(#spendingCustomAreaFill)"
            />
          )}

          {chartData.lastLinePath && (
            <path
              d={chartData.lastLinePath}
              fill="none"
              stroke={lineColors.last}
              strokeOpacity="0.7"
              strokeWidth="1.85"
              strokeDasharray="4 4"
            />
          )}

          {chartData.currentLinePath && (
            <path
              d={chartData.currentLinePath}
              fill="none"
              stroke={lineColors.current}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}

          {chartData.todayX !== null && (
            <g>
              <line
                x1={chartData.todayX}
                x2={chartData.todayX}
                y1={chartData.padTop}
                y2={chartData.padTop + chartData.plotH}
                stroke="#18181B"
                strokeOpacity="0.35"
                strokeWidth="1.25"
                strokeDasharray="2 2"
              />
              <text
                x={chartData.todayX + 4}
                y={chartData.padTop + 10}
                fill="#18181B"
                fontSize="10"
              >
                {todayLabel}
              </text>
            </g>
          )}

          {chartData.xTicks.map((d) => (
            <text
              key={d}
              x={chartData.getX(d)}
              y={chartData.padTop + chartData.plotH + 16}
              textAnchor="middle"
              fill="#71717A"
              fontSize="10"
              className="tabular-nums"
            >
              {d}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
};