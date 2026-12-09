import React, { useMemo, useState } from 'react';
import { FinanceTransaction } from '../../types/finance';
import { formatMoney, getPreviousMonthPrefix } from '../../utils/financeCalc';

export interface BalanceTrendPoint {
  date: string;
  label: string;
  income: number;
  expense: number;
  cumulativeNet: number;
}

interface BalanceTrendChartProps {
  transactions: FinanceTransaction[];
  selectedYearMonth: string;
  currency: string;
  locale: string;
  title?: string;
  subtitle?: string;
  showPreviousMonthComparison?: boolean;
}

export const BalanceTrendChart: React.FC<BalanceTrendChartProps> = ({
  transactions,
  selectedYearMonth,
  currency,
  locale,
  title = 'Balance Trend',
  subtitle,
  showPreviousMonthComparison = true,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo<BalanceTrendPoint[]>(() => {
    const [yStr, mStr] = selectedYearMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = Number(mStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();

    const dailyIncome = new Map<string, number>();
    const dailyExpense = new Map<string, number>();

    for (const tx of transactions) {
      if (!tx.date.startsWith(selectedYearMonth)) continue;
      if (tx.type === 'income') {
        dailyIncome.set(tx.date, (dailyIncome.get(tx.date) ?? 0) + tx.baseAmount);
      } else if (tx.type === 'expense') {
        dailyExpense.set(tx.date, (dailyExpense.get(tx.date) ?? 0) + tx.baseAmount);
      }
    }

    let runningNet = 0;
    const result: BalanceTrendPoint[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, '0');
      const iso = `${selectedYearMonth}-${dd}`;
      const inc = dailyIncome.get(iso) ?? 0;
      const exp = dailyExpense.get(iso) ?? 0;
      runningNet += inc - exp;

      result.push({
        date: iso,
        label: String(d),
        income: inc,
        expense: exp,
        cumulativeNet: runningNet,
      });
    }

    return result;
  }, [transactions, selectedYearMonth]);

  const previousMonthNet = useMemo(() => {
    if (!showPreviousMonthComparison) return 0;
    const prevYm = getPreviousMonthPrefix(selectedYearMonth);
    return transactions
      .filter((tx) => tx.date.startsWith(prevYm))
      .reduce((sum, tx) => {
        if (tx.type === 'income') return sum + tx.baseAmount;
        if (tx.type === 'expense') return sum - tx.baseAmount;
        return sum;
      }, 0);
  }, [transactions, selectedYearMonth, showPreviousMonthComparison]);

  const maxAbs = useMemo(() => {
    if (points.length === 0) return 1;
    const peak = Math.max(
      ...points.map((p: BalanceTrendPoint) => Math.abs(p.cumulativeNet)),
      Math.abs(previousMonthNet),
      1
    );
    return peak;
  }, [points, previousMonthNet]);

  const activePoint =
    hoverIdx !== null && points[hoverIdx]
      ? points[hoverIdx]
      : points[points.length - 1] ?? null;

  return (
    <div className="rounded-3xl bg-white border border-[#5A3E36]/10 p-5 sm:p-6 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#5A3E36]">{title}</h3>
          {subtitle && <p className="text-xs text-[#8C6D62] mt-0.5">{subtitle}</p>}
        </div>

        {activePoint && (
          <div className="rounded-2xl bg-[#FFF8E6] border border-[#5A3E36]/10 px-3 py-1.5 text-xs font-semibold text-[#5A3E36] tabular-nums">
            {activePoint.date}:{' '}
            <strong className="font-extrabold">
              {formatMoney(activePoint.cumulativeNet, currency, locale)}
            </strong>
          </div>
        )}
      </div>

      {points.length === 0 ? (
        <div className="h-40 rounded-2xl bg-[#FFF8E6] flex items-center justify-center text-xs text-[#8C6D62]">
          No trend data
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex h-36 items-end gap-1 pt-3 overflow-x-auto">
            {points.map((pt: BalanceTrendPoint, idx: number) => {
              const ratio = Math.min(100, Math.round((Math.abs(pt.cumulativeNet) / maxAbs) * 100));
              const heightPct = Math.max(8, ratio);
              const isSelected = activePoint?.date === pt.date;
              const barColor =
                pt.cumulativeNet >= 0 ? '#DFF5ED' : '#FDE2E4';

              return (
                <button
                  key={pt.date}
                  type="button"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onClick={() => setHoverIdx(idx)}
                  className="flex-1 min-w-[10px] h-full flex flex-col items-center justify-end group cursor-pointer"
                  title={`${pt.date}: ${formatMoney(pt.cumulativeNet, currency, locale)}`}
                >
                  <div
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: isSelected ? '#F4C9D6' : barColor,
                    }}
                    className="w-full max-w-[14px] rounded-t-full border border-[#5A3E36]/15 transition-all duration-200"
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#8C6D62] tabular-nums border-t border-[#5A3E36]/10 pt-2.5">
            <span>
              {points[0]?.date} — {points[points.length - 1]?.date}
            </span>
            {showPreviousMonthComparison && (
              <span>
                Prev month net:{' '}
                <strong className="text-[#5A3E36]">
                  {formatMoney(previousMonthNet, currency, locale)}
                </strong>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};