import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CHART_COLORS,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../../utils/chartColors';
import { ChartFullViewModal, ChartInspectItem } from './ChartFullViewModal';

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
  formatValue,
  formatCompactValue,
  lang = 'th',
}) => {
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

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

    const width = 620;
    const height = 220;
    const padLeft = 52;
    const padRight = 20;
    const padTop = 22;
    const padBottom = 30;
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
      val: p.lastMonthCum,
    }));

    const currentCoords = safePoints
      .filter((p) => p.currentMonthCum !== null)
      .map((p) => ({
        day: p.day,
        x: getX(p.day),
        y: getY(p.currentMonthCum as number),
        val: p.currentMonthCum as number,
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

    const xTicks = [1, 5, 10, 15, 20, 25, maxDay].filter(
      (d, idx, arr) => d <= maxDay && arr.indexOf(d) === idx
    );

    const todayX =
      todayDay && todayDay >= 1 && todayDay <= maxDay ? getX(todayDay) : null;

    const interactivePoints = safePoints.map((p) => ({
      day: p.day,
      x: getX(p.day),
      curY: p.currentMonthCum !== null ? getY(p.currentMonthCum) : null,
      lastY: getY(p.lastMonthCum),
      currentMonthCum: p.currentMonthCum,
      lastMonthCum: p.lastMonthCum,
    }));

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
      interactivePoints,
    };
  }, [points, todayDay]);

  const activePoint = useMemo(() => {
    if (selectedDay === null) return null;
    return (
      chartData.interactivePoints.find((p) => p.day === selectedDay) || null
    );
  }, [selectedDay, chartData.interactivePoints]);

  const inspectItems = useMemo<ChartInspectItem[]>(() => {
    return points.map((p) => ({
      id: String(p.day),
      label: lang === 'th' ? `วันที่ ${p.day}` : `Day ${p.day}`,
      valueText:
        p.currentMonthCum !== null
          ? formatValue(p.currentMonthCum)
          : formatValue(p.lastMonthCum),
      subText:
        p.currentMonthCum !== null
          ? `${currentMonthLabel}: ${formatValue(
              p.currentMonthCum
            )} · ${lastMonthLabel}: ${formatValue(p.lastMonthCum)}`
          : `${lastMonthLabel}: ${formatValue(p.lastMonthCum)}`,
      color: p.currentMonthCum !== null ? lineColors.current : lineColors.last,
    }));
  }, [
    points,
    lang,
    formatValue,
    currentMonthLabel,
    lastMonthLabel,
    lineColors.current,
    lineColors.last,
  ]);

  const renderSvgChart = (inFullView: boolean) => (
    <div className="space-y-2">
      {/* แถบสรุปจุดที่แตะดูรายละเอียด (Inline Mode) */}
      {!inFullView && activePoint && (
        <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <span className="text-[#18181B] font-medium">
            {lang === 'th' ? `วันที่ ${activePoint.day}` : `Day ${activePoint.day}`}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {activePoint.currentMonthCum !== null && (
              <span className="inline-flex items-center gap-1.5 text-[#18181B]">
                <span
                  style={{ backgroundColor: lineColors.current }}
                  className="h-2 w-2 rounded-full shrink-0"
                />
                <span>
                  {currentMonthLabel}: {formatValue(activePoint.currentMonthCum)}
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-[#52525B]">
              <span
                style={{ backgroundColor: lineColors.last }}
                className="h-2 w-2 rounded-full shrink-0"
              />
              <span>
                {lastMonthLabel}: {formatValue(activePoint.lastMonthCum)}
              </span>
            </span>
          </div>
        </div>
      )}

      {/* บนมือถือขยายความกว้างออกด้านข้างให้เลื่อน Scroll ดูง่าย ส่วน Full View ขยายเต็มจอ */}
      <div
        className={
          inFullView
            ? 'w-full overflow-hidden'
            : 'w-full overflow-x-auto pb-1.5 -mx-1 px-1'
        }
      >
        <div className={inFullView ? 'w-full' : 'min-w-[600px] sm:min-w-0'}>
          <svg
            viewBox={`0 0 ${chartData.width} ${chartData.height}`}
            className={`w-full ${
              inFullView ? 'h-[52dvh] sm:h-[360px]' : 'h-60 sm:h-52'
            } overflow-visible select-none`}
          >
            <defs>
              <linearGradient
                id={
                  inFullView
                    ? 'spendingCustomAreaFillFull'
                    : 'spendingCustomAreaFill'
                }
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
                  x={chartData.padLeft - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  fill="#71717A"
                  fontSize="11"
                  className="tabular-nums"
                >
                  {formatCompactValue(tick.val)}
                </text>
              </g>
            ))}

            {chartData.currentAreaPath && (
              <path
                d={chartData.currentAreaPath}
                fill={`url(#${
                  inFullView
                    ? 'spendingCustomAreaFillFull'
                    : 'spendingCustomAreaFill'
                })`}
              />
            )}

            {chartData.lastLinePath && (
              <path
                d={chartData.lastLinePath}
                fill="none"
                stroke={lineColors.last}
                strokeOpacity="0.72"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
            )}

            {chartData.currentLinePath && (
              <path
                d={chartData.currentLinePath}
                fill="none"
                stroke={lineColors.current}
                strokeWidth="2.8"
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
                  fontSize="11"
                >
                  {todayLabel}
                </text>
              </g>
            )}

            {/* เส้นแนวตั้งไฮไลต์วันที่แตะเลือก */}
            {activePoint && (
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={chartData.padTop}
                y2={chartData.padTop + chartData.plotH}
                stroke={lineColors.current}
                strokeOpacity="0.35"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            )}

            {/* จุดสำหรับแตะดูรายละเอียดรายวัน */}
            {chartData.interactivePoints.map((pt) => {
              const isSel = selectedDay === pt.day;
              const targetY = pt.curY !== null ? pt.curY : pt.lastY;
              return (
                <g key={pt.day}>
                  <circle
                    cx={pt.x}
                    cy={targetY}
                    r={12}
                    fill="transparent"
                    className="cursor-pointer"
                    onClick={() =>
                      setSelectedDay((prev) => (prev === pt.day ? null : pt.day))
                    }
                  />
                  {isSel && (
                    <>
                      <circle
                        cx={pt.x}
                        cy={pt.lastY}
                        r={4.2}
                        fill="#FFFFFF"
                        stroke={lineColors.last}
                        strokeWidth="2"
                        className="pointer-events-none"
                      />
                      {pt.curY !== null && (
                        <circle
                          cx={pt.x}
                          cy={pt.curY}
                          r={5.2}
                          fill={lineColors.current}
                          stroke="#FFFFFF"
                          strokeWidth="2"
                          className="pointer-events-none"
                        />
                      )}
                    </>
                  )}
                </g>
              );
            })}

            {chartData.xTicks.map((d) => (
              <text
                key={d}
                x={chartData.getX(d)}
                y={chartData.padTop + chartData.plotH + 18}
                textAnchor="middle"
                fill="#71717A"
                fontSize="11"
                className="tabular-nums"
              >
                {d}
              </text>
            ))}
          </svg>
        </div>
      </div>

      {!inFullView && (
        <p className="sm:hidden text-[10px] text-[#71717A] text-right">
          {lang === 'th'
            ? '← เลื่อนซ้าย-ขวาเพื่อดูรายวัน · แตะจุดเพื่อดูยอด →'
            : '← Scroll horizontally for daily view · Tap point to inspect →'}
        </p>
      )}
    </div>
  );

  return (
    <div className="rounded-3xl gf-frosted-bevel p-5 sm:p-6 flex flex-col justify-between space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[#18181B]">{title}</h3>
          <p className="text-xs text-[#71717A] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#18181B]">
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
            onClick={() => setFullViewOpen(true)}
            className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-xs transition cursor-pointer whitespace-nowrap"
          >
            ⛶ Full View
          </button>

          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-label="Pick chart colors"
            className={`rounded-xl px-2.5 py-1 text-xs transition cursor-pointer ring-1 whitespace-nowrap ${
              pickerOpen
                ? 'bg-[#18181B] text-white ring-[#18181B]'
                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
            }`}
          >
            🎨 {lang === 'th' ? 'สีกราฟ' : 'Colors'}
          </button>
        </div>
      </div>

      {/* แถบเลือกปรับสีเส้น (Color Preview ทรงวงกลม) */}
      {pickerOpen && (
        <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer">
              <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                <input
                  type="color"
                  value={lineColors.current}
                  onChange={(e) => handleUpdateColor('current', e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <span
                  style={{ backgroundColor: lineColors.current }}
                  className="block h-full w-full rounded-full"
                />
              </span>
              <span className="text-[#18181B]">{currentMonthLabel}</span>
            </label>

            <label className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#18181B]/10 cursor-pointer">
              <span className="relative h-5 w-5 rounded-full overflow-hidden ring-1 ring-[#18181B]/20 shrink-0 shadow-2xs">
                <input
                  type="color"
                  value={lineColors.last}
                  onChange={(e) => handleUpdateColor('last', e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <span
                  style={{ backgroundColor: lineColors.last }}
                  className="block h-full w-full rounded-full"
                />
              </span>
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

      {renderSvgChart(false)}

      {/* Full View Modal (ไม่มี Card ซ้อนด้านในบนมือถือ) */}
      <ChartFullViewModal
        open={fullViewOpen}
        title={`${title} (Full View)`}
        subtitle={subtitle}
        lang={lang}
        inspectItems={inspectItems}
        selectedInspectId={selectedDay !== null ? String(selectedDay) : null}
        onSelectInspectId={(id) =>
          setSelectedDay(id !== null ? Number(id) : null)
        }
        onClose={() => setFullViewOpen(false)}
      >
        <div className="p-0 sm:rounded-3xl sm:bg-white sm:p-6 sm:ring-1 sm:ring-[#18181B]/8">
          {renderSvgChart(true)}
        </div>
      </ChartFullViewModal>
    </div>
  );
};