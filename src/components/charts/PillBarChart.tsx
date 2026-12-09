import React, { useMemo, useState } from 'react';

export interface PillBarDatum {
  key: string;
  label: string;
  value: number;
  subValue?: number;
  color?: string;
}

interface PillBarChartProps {
  title: string;
  subtitle?: string;
  items: PillBarDatum[];
  formatValue: (value: number) => string;
  subLabel?: string;
  emptyText?: string;
}

const DEFAULT_PILL_COLORS = ['#2FB350', '#F27824', '#F0467A', '#7E9BB8'];

export const PillBarChart: React.FC<PillBarChartProps> = ({
  title,
  subtitle,
  items,
  formatValue,
  subLabel,
  emptyText = 'ยังไม่มีข้อมูลสำหรับกราฟแท่ง',
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    items.length > 0 ? items.length - 1 : 0
  );

  const maxAbsValue = useMemo(() => {
    if (items.length === 0) return 1;
    const peak = Math.max(
      ...items.map((d) => Math.abs(Number.isFinite(d.value) ? d.value : 0)),
      1
    );
    return peak;
  }, [items]);

  const safeIdx =
    items.length > 0 ? Math.min(Math.max(0, activeIndex), items.length - 1) : 0;
  const focused = items[safeIdx] ?? null;

  return (
    <div className="rounded-3xl bg-white p-5 sm:p-6 border border-[#111113]/8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#111113]">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#8E8E93]">{subtitle}</p>
          )}
        </div>

        {focused && (
          <div className="rounded-2xl bg-[#F5F6F8] px-3.5 py-1.5 text-xs font-semibold text-[#111113] border border-[#111113]/8 tabular-nums">
            {focused.label}:{' '}
            <strong className="font-extrabold">
              {formatValue(focused.value)}
            </strong>
            {subLabel && typeof focused.subValue === 'number' && (
              <span className="ml-2 text-[#8E8E93]">
                ({subLabel}: {formatValue(focused.subValue)})
              </span>
            )}
          </div>
        )}
      </div>

      {items.length === 0 || !focused ? (
        <div className="mt-6 flex h-44 items-center justify-center rounded-2xl bg-[#F5F6F8] text-xs text-[#8E8E93]">
          {emptyText}
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto pb-1">
          <div className="flex h-44 min-w-[420px] items-end justify-between gap-2 pt-3">
            {items.map((item, idx) => {
              const safeVal = Number.isFinite(item.value) ? item.value : 0;
              const heightPct =
                safeVal > 0
                  ? Math.max(10, Math.round((Math.abs(safeVal) / maxAbsValue) * 100))
                  : 6;
              const barColor =
                item.color || DEFAULT_PILL_COLORS[idx % DEFAULT_PILL_COLORS.length];
              const isSelected = idx === safeIdx;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex h-full flex-1 flex-col items-center justify-end rounded-2xl px-1 py-2 transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#F5F6F8] border border-[#111113]/10'
                      : 'hover:bg-[#F5F6F8]/70'
                  }`}
                >
                  <div className="flex h-28 w-full items-end justify-center">
                    <div
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: barColor,
                      }}
                      className={`w-4 sm:w-5 rounded-full transition-all duration-300 ${
                        isSelected ? 'scale-x-110' : 'opacity-85'
                      }`}
                      title={`${item.label}: ${formatValue(safeVal)}`}
                    />
                  </div>
                  <span
                    className={`mt-2 text-[11px] tabular-nums ${
                      isSelected
                        ? 'font-bold text-[#111113]'
                        : 'font-medium text-[#8E8E93]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};