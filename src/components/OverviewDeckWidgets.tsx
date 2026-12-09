import React, { useMemo } from 'react';
import { FinanceTransaction } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';

export interface EstimateDueItem {
  id: string;
  groupName: string;
  itemName: string;
  amount: number;
  type: 'income' | 'expense';
  dueDate?: string;
}

interface TopSummaryCardsProps {
  lang: 'th' | 'en';
  currency: string;
  locale: string;
  totalBudget: number;
  monthlyExpense: number;
  monthlyIncome: number;
  netBalance: number;
  trendPoints: number[];
}

export const OverviewTopSummaryCards: React.FC<TopSummaryCardsProps> = ({
  lang,
  currency,
  locale,
  totalBudget,
  monthlyExpense,
  monthlyIncome,
  netBalance,
  trendPoints,
}) => {
  const budgetRemaining = totalBudget - monthlyExpense;
  const isOverBudget = totalBudget > 0 && monthlyExpense > totalBudget;
  const budgetPct =
    totalBudget > 0
      ? Math.min(100, Math.round((monthlyExpense / totalBudget) * 100))
      : 0;

  const incomeGoal = Math.max(monthlyIncome, 1);
  const incomePct = Math.min(100, Math.round((monthlyIncome / incomeGoal) * 100));

  const expenseCap = Math.max(totalBudget, monthlyExpense, 1);
  const expensePct = Math.min(100, Math.round((monthlyExpense / expenseCap) * 100));

  const sparklinePath = useMemo(() => {
    const pts = trendPoints.length >= 2 ? trendPoints : [0, netBalance];
    const minVal = Math.min(...pts);
    const maxVal = Math.max(...pts);
    const span = maxVal - minVal || 1;
    const width = 220;
    const height = 46;
    const padY = 6;

    const coords = pts.map((v, i) => {
      const x = (i / (pts.length - 1)) * width;
      const norm = (v - minVal) / span;
      const y = height - padY - norm * (height - padY * 2);
      return { x, y };
    });

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i];
      const p1 = coords[i + 1];
      const midX = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  }, [trendPoints, netBalance]);

  const isTrendUp =
    trendPoints.length >= 2
      ? trendPoints[trendPoints.length - 1] >= trendPoints[0]
      : netBalance >= 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
      {/* 1. ซ้ายสุด: งบโดยรวม (ยังอยู่ในงบไหม) + Progress bar */}
      <div className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#71717A]">
            {lang === 'th' ? 'งบโดยรวมเดือนนี้' : 'Overall Budget'}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] ${
              totalBudget <= 0
                ? 'bg-[#F7F7F6] text-[#71717A]'
                : isOverBudget
                ? 'bg-rose-50 text-[#E11D48]'
                : 'bg-emerald-50 text-[#15803D]'
            }`}
          >
            {totalBudget <= 0
              ? lang === 'th'
                ? 'ยังไม่ได้ตั้งงบ'
                : 'No budget'
              : isOverBudget
              ? lang === 'th'
                ? 'เกินงบ'
                : 'Over budget'
              : lang === 'th'
              ? 'อยู่ในงบ'
              : 'On track'}
          </span>
        </div>

        <div>
          <p className="text-2xl text-[#18181B]">
            {formatMoney(
              totalBudget > 0 ? Math.abs(budgetRemaining) : 0,
              currency,
              locale
            )}
          </p>
          <p className="text-xs text-[#71717A] mt-0.5">
            {totalBudget <= 0
              ? lang === 'th'
                ? 'ตั้งงบได้ที่หน้า Budgets & Targets'
                : 'Set budget in Budgets & Targets'
              : isOverBudget
              ? lang === 'th'
                ? `เกินงบจาก ${formatMoney(totalBudget, currency, locale)}`
                : `Over ${formatMoney(totalBudget, currency, locale)}`
              : lang === 'th'
              ? `คงเหลือจากงบ ${formatMoney(totalBudget, currency, locale)}`
              : `Left of ${formatMoney(totalBudget, currency, locale)}`}
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#71717A]">
            <span>{lang === 'th' ? 'ใช้ไปแล้ว' : 'Used'}</span>
            <span>{budgetPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#F7F7F6] overflow-hidden ring-1 ring-[#18181B]/6">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isOverBudget ? 'bg-[#E11D48]' : 'bg-[#18181B]'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. Monthly income + Progress bar */}
      <div className="gf-gradient-green-peach rounded-3xl p-5 text-white flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-white/90">
            {lang === 'th' ? 'รายรับเดือนนี้' : 'Monthly income'}
          </span>
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] text-white">
            {incomePct}%
          </span>
        </div>

        <div>
          <p className="text-2xl text-white">
            +{formatMoney(monthlyIncome, currency, locale)}
          </p>
          <p className="text-xs text-white/85 mt-0.5">
            {lang === 'th' ? 'รายรับที่บันทึกแล้วเดือนนี้' : 'Logged this month'}
          </p>
        </div>

        <div className="h-2 w-full rounded-full bg-white/25 overflow-hidden">
          <div
            className="h-full rounded-full bg-white transition-all duration-500"
            style={{ width: `${incomePct}%` }}
          />
        </div>
      </div>

      {/* 3. Monthly expense + Progress bar */}
      <div className="gf-gradient-peach-coral rounded-3xl p-5 text-white flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-white/90">
            {lang === 'th' ? 'รายจ่ายเดือนนี้' : 'Monthly expense'}
          </span>
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] text-white">
            {expensePct}%
          </span>
        </div>

        <div>
          <p className="text-2xl text-white">
            -{formatMoney(monthlyExpense, currency, locale)}
          </p>
          <p className="text-xs text-white/85 mt-0.5">
            {lang === 'th' ? 'รายจ่ายทั้งหมดเดือนนี้' : 'Spent this month'}
          </p>
        </div>

        <div className="h-2 w-full rounded-full bg-white/25 overflow-hidden">
          <div
            className="h-full rounded-full bg-white transition-all duration-500"
            style={{ width: `${expensePct}%` }}
          />
        </div>
      </div>

      {/* 4. Net balance + กราฟเส้นโค้ง smooth ว่าขึ้นหรือลง */}
      <div className="gf-gradient-rose-glow rounded-3xl p-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#71717A]">
            {lang === 'th' ? 'ยอดคงเหลือสุทธิ' : 'Net balance'}
          </span>
          <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] text-[#18181B]">
            {isTrendUp
              ? lang === 'th'
                ? '↗ แนวโน้มขึ้น'
                : '↗ Trending up'
              : lang === 'th'
              ? '↘ แนวโน้มลง'
              : '↘ Trending down'}
          </span>
        </div>

        <div>
          <p className="text-2xl text-[#18181B]">
            {netBalance >= 0 ? '+' : '-'}
            {formatMoney(Math.abs(netBalance), currency, locale)}
          </p>
        </div>

        <div className="pt-0.5">
          <svg
            viewBox="0 0 220 46"
            className="w-full h-11 overflow-visible"
            aria-label="Net balance trend curve"
          >
            <path
              d={sparklinePath}
              fill="none"
              stroke="#18181B"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};

interface MiddleDeckProps {
  lang: 'th' | 'en';
  currency: string;
  locale: string;
  selectedMonth: string;
  todayStr: string;
  transactions: FinanceTransaction[];
  estimateDueItems: EstimateDueItem[];
  onQuickLog: () => void;
  onNavigateBudgets: () => void;
  onNavigateTransactions: () => void;
}

export const OverviewHeadsUpStreakComingCards: React.FC<MiddleDeckProps> = ({
  lang,
  currency,
  locale,
  selectedMonth,
  todayStr,
  transactions,
  estimateDueItems,
  onQuickLog,
  onNavigateBudgets,
  onNavigateTransactions,
}) => {
  const loggedDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.date) set.add(tx.date);
    }
    return set;
  }, [transactions]);

  const hasLoggedToday = loggedDatesSet.has(todayStr);

  // คำนวณ Logging streak ต่อเนื่องย้อนหลังถึงวันนี้หรือเมื่อวาน
  const streakDays = useMemo(() => {
    const base = new Date(`${todayStr}T00:00:00`);
    if (Number.isNaN(base.getTime())) return 0;

    const toKey = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    let count = 0;
    const cursor = new Date(base);
    if (!loggedDatesSet.has(toKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
      if (!loggedDatesSet.has(toKey(cursor))) return 0;
    }

    while (loggedDatesSet.has(toKey(cursor))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }, [loggedDatesSet, todayStr]);

  // แยก Estimate ที่มี Due Date เป็น Heads up (ครบกำหนด/ใกล้ถึงใน 3 วัน) และ Coming up (รายการล่วงหน้า)
  const { headsUpEstimates, comingUpItems } = useMemo(() => {
    const withDue = estimateDueItems
      .filter((item) => Boolean(item.dueDate))
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

    const urgent: EstimateDueItem[] = [];
    const upcoming: EstimateDueItem[] = [];

    const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
    for (const item of withDue) {
      const dueMs = new Date(`${item.dueDate}T00:00:00`).getTime();
      const diffDays = Number.isFinite(dueMs)
        ? Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24))
        : 999;

      if (diffDays <= 3) {
        urgent.push(item);
      } else {
        upcoming.push(item);
      }
    }

    // รวมรายการธุรกรรมล่วงหน้า (อนาคต) เข้า Coming up ด้วย
    const futureTxs = transactions
      .filter((tx) => tx.date > todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4)
      .map((tx) => ({
        id: tx.id,
        groupName: tx.type === 'income' ? 'Income' : 'Expense',
        itemName: tx.note || tx.categoryId || 'Scheduled item',
        amount: tx.baseAmount,
        type: (tx.type === 'income' ? 'income' : 'expense') as
          | 'income'
          | 'expense',
        dueDate: tx.date,
      }));

    return {
      headsUpEstimates: urgent,
      comingUpItems: [...upcoming, ...futureTxs].slice(0, 4),
    };
  }, [estimateDueItems, transactions, todayStr]);

  const headsUpCount = (hasLoggedToday ? 0 : 1) + headsUpEstimates.length;

  // ปฏิทินของเดือนที่เลือก (selectedMonth เช่น "2026-12")
  const calendarMeta = useMemo(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const year = Number(yStr) || 2026;
    const monthIdx = (Number(mStr) || 12) - 1;
    const firstDay = new Date(year, monthIdx, 1);
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const startWeekday = firstDay.getDay();

    const monthLabel = firstDay.toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
    });

    const cells: Array<{
      day: number | null;
      dateKey: string;
      logged: boolean;
      noSpend: boolean;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({
        day: null,
        dateKey: `pad-${i}`,
        logged: false,
        noSpend: false,
        isToday: false,
      });
    }

    let loggedInMonth = 0;
    let noSpendInMonth = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(monthIdx + 1).padStart(
        2,
        '0'
      )}-${String(d).padStart(2, '0')}`;
      const logged = loggedDatesSet.has(dateKey);
      const hasExpenseOnDay = transactions.some(
        (tx) => tx.date === dateKey && tx.type === 'expense'
      );
      const isPastOrToday = dateKey <= todayStr;
      const noSpend = isPastOrToday && !hasExpenseOnDay;

      if (logged) loggedInMonth += 1;
      if (noSpend) noSpendInMonth += 1;

      cells.push({
        day: d,
        dateKey,
        logged,
        noSpend,
        isToday: dateKey === todayStr,
      });
    }

    return {
      monthLabel,
      daysInMonth,
      loggedInMonth,
      noSpendInMonth,
      cells,
    };
  }, [selectedMonth, locale, loggedDatesSet, transactions, todayStr]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 tabular-nums">
      {/* 1. Heads up */}
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg text-[#18181B]">
              {lang === 'th' ? 'แจ้งเตือนด่วน' : 'Heads up'}
            </h2>
            <span className="text-xs text-[#71717A]">
              {headsUpCount}{' '}
              {lang === 'th' ? 'รายการ' : headsUpCount === 1 ? 'thing' : 'things'}
            </span>
          </div>

          {!hasLoggedToday && (
            <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2.5">
              <div>
                <p className="text-sm text-[#18181B]">
                  {lang === 'th'
                    ? 'วันนี้ยังไม่ได้บันทึกรายการ'
                    : 'Nothing logged today'}
                </p>
                <p className="text-xs text-[#71717A]">
                  {lang === 'th'
                    ? 'บันทึกไม่กี่วินาทีเพื่อรักษาสถิติต่อเนื่อง'
                    : 'Takes a few seconds and keeps your streak going.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onQuickLog}
                  className="rounded-xl bg-[#18181B] text-white px-3.5 py-1.5 text-xs hover:opacity-90 cursor-pointer"
                >
                  {lang === 'th' ? 'บันทึกเลย' : 'Log now'}
                </button>
                <button
                  type="button"
                  onClick={onNavigateBudgets}
                  className="rounded-xl bg-white text-[#18181B] ring-1 ring-[#18181B]/10 px-3 py-1.5 text-xs hover:bg-[#EFEFEE] cursor-pointer"
                >
                  {lang === 'th' ? 'ดูประมาณการ' : 'Estimates'}
                </button>
              </div>
            </div>
          )}

          {headsUpEstimates.map((est) => (
            <div
              key={est.id}
              className="rounded-2xl bg-[#F7F7F6] p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm text-[#18181B] truncate">{est.itemName}</p>
                <p className="text-xs text-[#71717A] truncate">
                  {lang === 'th' ? 'ครบกำหนด' : 'Due'} {est.dueDate} •{' '}
                  {est.groupName}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm text-[#18181B]">
                  {formatMoney(est.amount, currency, locale)}
                </p>
                <button
                  type="button"
                  onClick={onQuickLog}
                  className="mt-1 rounded-lg bg-white px-2.5 py-0.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 hover:bg-[#EFEFEE] cursor-pointer"
                >
                  {lang === 'th' ? 'บันทึก' : 'Update'}
                </button>
              </div>
            </div>
          ))}

          {hasLoggedToday && headsUpEstimates.length === 0 && (
            <div className="rounded-2xl bg-[#F7F7F6] p-4 text-xs text-[#71717A] text-center">
              {lang === 'th'
                ? 'ไม่มีรายการแจ้งเตือนเร่งด่วนในตอนนี้ครับ'
                : 'No urgent heads-up items right now.'}
            </div>
          )}
        </div>
      </section>

      {/* 2. Logging streak */}
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg text-[#18181B]">
              {lang === 'th' ? 'สถิติบันทึกต่อเนื่อง' : 'Logging streak'}
            </h2>
            <span className="text-xs text-[#71717A]">
              {calendarMeta.noSpendInMonth}{' '}
              {lang === 'th' ? 'วันไม่มียอดจ่าย' : 'no-spend days'}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-3xl text-[#18181B]">{streakDays}</span>
            <span className="text-xs text-[#71717A]">
              {lang === 'th' ? 'วันติดต่อกัน' : 'days in a row'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <span className="text-[#18181B]">{calendarMeta.monthLabel}</span>
            <span className="text-[#71717A]">
              {calendarMeta.loggedInMonth}/{calendarMeta.daysInMonth}{' '}
              {lang === 'th' ? 'วันที่บันทึก' : 'days logged'}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[#71717A]">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((dLabel, idx) => (
              <span key={`${dLabel}-${idx}`} className="py-0.5">
                {dLabel}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {calendarMeta.cells.map((cell) => {
              if (cell.day === null) {
                return <span key={cell.dateKey} className="h-7" />;
              }
              let styleClass = 'bg-[#F7F7F6] text-[#71717A]';
              if (cell.isToday) {
                styleClass = 'bg-[#18181B] text-white';
              } else if (cell.logged) {
                styleClass = 'bg-rose-100 text-[#18181B]';
              } else if (cell.noSpend) {
                styleClass = 'bg-emerald-100 text-[#15803D]';
              }

              return (
                <span
                  key={cell.dateKey}
                  className={`h-7 rounded-lg flex items-center justify-center ${styleClass}`}
                >
                  {cell.day}
                </span>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#71717A] pt-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-200" />
            {lang === 'th' ? 'บันทึกแล้ว' : 'Logged'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-200" />
            {lang === 'th' ? 'ไม่มียอดจ่าย' : 'No spend'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#18181B]" />
            {lang === 'th' ? 'วันนี้' : 'Today'}
          </span>
        </div>
      </section>

      {/* 3. Coming up */}
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg text-[#18181B]">
              {lang === 'th' ? 'รายการที่กำลังจะมาถึง' : 'Coming up'}
            </h2>
            <button
              type="button"
              onClick={onNavigateTransactions}
              className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
            >
              {lang === 'th' ? 'ดูทั้งหมด' : 'View all'}
            </button>
          </div>

          {comingUpItems.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] p-4 text-xs text-[#71717A] text-center">
              {lang === 'th'
                ? 'ยังไม่มีรายการครบกำหนดล่วงหน้า — เพิ่ม Due Date ได้ที่หน้า Budgets & Targets ครับ'
                : 'No upcoming scheduled items yet. Add due dates in Budgets & Targets.'}
            </div>
          ) : (
            <div className="space-y-2">
              {comingUpItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-[#18181B] truncate">
                      {item.itemName}
                    </p>
                    <p className="text-xs text-[#71717A] truncate">
                      {item.dueDate} • {item.groupName}
                    </p>
                  </div>
                  <span
                    className={`text-sm shrink-0 ${
                      item.type === 'income'
                        ? 'text-[#16A34A]'
                        : 'text-[#18181B]'
                    }`}
                  >
                    {item.type === 'income' ? '+' : ''}
                    {formatMoney(item.amount, currency, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};