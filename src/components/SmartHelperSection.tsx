import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceCategory, LanguageCode } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { DropdownSelect } from './DropdownSelect';
import { MinimalDatePicker } from './MinimalDatePicker';

type SmartKind = 'expense' | 'income';
type SmartPeriod = 'monthly' | 'yearly';

type InsightTone =
  | 'exceeded'
  | 'near_limit'
  | 'great_control'
  | 'no_spend'
  | 'above_target'
  | 'below_target'
  | 'no_income'
  | 'trend_only';

interface SmartInsightCardData {
  id: string;
  isOverall: boolean;
  title: string;
  iconValue: string;
  actualAmount: number;
  budgetOrTargetAmount: number;
  predictedAmount: number;
  historicalAvgAmount: number;
  txCount: number;
  tone: InsightTone;
  badgeLabel: string;
  headline: string;
  narrative: string;
  actionTip: string;
}

function roundMoney2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function isImageIcon(val?: string): boolean {
  if (!val || typeof val !== 'string') return false;
  return (
    val.startsWith('data:image/') ||
    val.startsWith('http://') ||
    val.startsWith('https://') ||
    val.startsWith('/')
  );
}

function getCategoryLabel(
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

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const yr = Number(yStr) || 2026;
  const mo = (Number(mStr) || 1) - 1;
  const d = new Date(yr, mo + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getToneAccent(tone: InsightTone): {
  pillBg: string;
  pillText: string;
  barFill: string;
  glowStyle: string;
} {
  switch (tone) {
    case 'exceeded':
    case 'below_target':
      return {
        pillBg: 'bg-rose-50 ring-1 ring-rose-500/20',
        pillText: 'text-[#E11D48]',
        barFill: 'bg-[#E11D48]',
        glowStyle:
          'radial-gradient(circle at 85% 18%, rgba(225, 29, 72, 0.14), transparent 55%)',
      };
    case 'near_limit':
      return {
        pillBg: 'bg-amber-50 ring-1 ring-amber-500/20',
        pillText: 'text-amber-700',
        barFill: 'bg-amber-500',
        glowStyle:
          'radial-gradient(circle at 85% 18%, rgba(245, 158, 11, 0.15), transparent 55%)',
      };
    case 'great_control':
    case 'above_target':
      return {
        pillBg: 'bg-emerald-50 ring-1 ring-emerald-500/20',
        pillText: 'text-[#15803D]',
        barFill: 'bg-[#16A34A]',
        glowStyle:
          'radial-gradient(circle at 85% 18%, rgba(22, 163, 74, 0.15), transparent 55%)',
      };
    case 'no_spend':
    case 'no_income':
    case 'trend_only':
    default:
      return {
        pillBg: 'bg-[#F7F7F6] ring-1 ring-[#18181B]/10',
        pillText: 'text-[#18181B]',
        barFill: 'bg-[#18181B]',
        glowStyle:
          'radial-gradient(circle at 85% 18%, rgba(24, 24, 27, 0.08), transparent 55%)',
      };
  }
}

export const SmartHelperSection: React.FC = () => {
  const {
    state,
    activeProfile,
    selectedYearMonth,
    setSelectedYearMonth,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  const [kind, setKind] = useState<SmartKind>('expense');
  const [period, setPeriod] = useState<SmartPeriod>('monthly');
  const [selectedYear, setSelectedYear] = useState<string>(
    selectedYearMonth.slice(0, 4) || todayStr.slice(0, 4)
  );

  // Active Card Index + Flip between Numeric Forecast & Smart Narrative
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [showNarrative, setShowNarrative] = useState<boolean>(false);

  // 3D Hover Tilt & Touch Swipe refs
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; gx: number; gy: number }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 30,
  });
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const yearOptions = useMemo(() => {
    const currentYr = Number(todayStr.slice(0, 4)) || 2026;
    const set = new Set<string>([
      String(currentYr - 1),
      String(currentYr),
      String(currentYr + 1),
      selectedYear,
    ]);
    for (const tx of state.transactions) {
      if (tx.profileId === activeProfile.id && tx.date.length >= 4) {
        set.add(tx.date.slice(0, 4));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayStr, selectedYear, state.transactions, activeProfile.id]);

  // คำนวณสัดส่วนเวลาที่ผ่านไปในรอบปัจจุบัน เพื่อพยากรณ์ยอดสิ้นรอบ
  const elapsedProgressRatio = useMemo(() => {
    if (period === 'monthly') {
      const currentYM = todayStr.slice(0, 7);
      if (selectedYearMonth < currentYM) return 1;
      if (selectedYearMonth > currentYM) return 0;
      const [yStr, mStr] = selectedYearMonth.split('-');
      const totalDays = new Date(Number(yStr), Number(mStr), 0).getDate();
      const dayOfMonth = Number(todayStr.slice(8, 10)) || 1;
      return Math.min(1, Math.max(0.1, dayOfMonth / Math.max(28, totalDays)));
    }

    const currentYear = todayStr.slice(0, 4);
    if (selectedYear < currentYear) return 1;
    if (selectedYear > currentYear) return 0;
    const monthNum = Number(todayStr.slice(5, 7)) || 1;
    return Math.min(1, Math.max(0.08, monthNum / 12));
  }, [period, selectedYearMonth, selectedYear, todayStr]);

  const periodDisplayLabel = useMemo(() => {
    if (period === 'yearly') {
      return lang === 'th' ? `ปี ${selectedYear}` : `Year ${selectedYear}`;
    }
    const [yStr, mStr] = selectedYearMonth.split('-');
    const d = new Date(Number(yStr), (Number(mStr) || 1) - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [period, selectedYear, selectedYearMonth, lang, locale]);

  // สร้างการ์ดวิเคราะห์พฤติกรรมทั้งหมด (ภาพรวม + รายหมวดหมู่)
  const insightCards = useMemo<SmartInsightCardData[]>(() => {
    const profileTxs = (state.transactions || []).filter(
      (tx) => tx.profileId === activeProfile.id && tx.type === kind
    );
    const profileCategories = (state.categories || []).filter(
      (c) =>
        (c.profileId === activeProfile.id || !c.profileId) &&
        c.inUse !== false &&
        (c.type === kind || c.type === 'both' || !c.type)
    );
    const profileBudgets = (state.budgets || []).filter(
      (b) => b.profileId === activeProfile.id && b.kind === kind
    );
    const overallConfig = (state.overallBudgets || []).find(
      (o) => o.profileId === activeProfile.id && o.kind === kind
    );

    const periodPrefix =
      period === 'monthly' ? `${selectedYearMonth}-` : `${selectedYear}-`;
    const scaleFactor = period === 'yearly' ? 12 : 1;

    // ธุรกรรมในรอบปัจจุบัน
    const currentPeriodTxs = profileTxs.filter((tx) =>
      tx.date.startsWith(periodPrefix)
    );

    // ธุรกรรมย้อนหลัง 3 รอบ (3 เดือนก่อน หรือ 3 ปีก่อน) เพื่อหาค่าเฉลี่ยพฤติกรรมจริง
    const priorPrefixes: string[] =
      period === 'monthly'
        ? [
            `${shiftYearMonth(selectedYearMonth, -1)}-`,
            `${shiftYearMonth(selectedYearMonth, -2)}-`,
            `${shiftYearMonth(selectedYearMonth, -3)}-`,
          ]
        : [
            `${Number(selectedYear) - 1}-`,
            `${Number(selectedYear) - 2}-`,
            `${Number(selectedYear) - 3}-`,
          ];

    const calcHistoricalAvgForCategory = (catId: string | null): number => {
      let sum = 0;
      let activePeriods = 0;
      for (const pref of priorPrefixes) {
        const subSum = profileTxs
          .filter(
            (tx) =>
              tx.date.startsWith(pref) &&
              (catId === null || tx.categoryId === catId)
          )
          .reduce((s, t) => s + t.baseAmount, 0);
        if (subSum > 0) {
          sum += subSum;
          activePeriods += 1;
        }
      }
      return activePeriods > 0 ? roundMoney2(sum / activePeriods) : 0;
    };

    const buildCardAnalysis = (params: {
      id: string;
      isOverall: boolean;
      title: string;
      iconValue: string;
      actual: number;
      budgetOrTarget: number;
      histAvg: number;
      txCount: number;
    }): SmartInsightCardData => {
      const {
        id,
        isOverall,
        title,
        iconValue,
        actual,
        budgetOrTarget,
        histAvg,
        txCount,
      } = params;

      // พยากรณ์ยอดสิ้นรอบจากความเร็วการใช้จ่าย/รายรับปัจจุบัน ผสมกับค่าเฉลี่ยย้อนหลัง
      let predicted = actual;
      if (elapsedProgressRatio > 0 && elapsedProgressRatio < 1) {
        const runRateProjection = actual / elapsedProgressRatio;
        predicted =
          histAvg > 0
            ? roundMoney2(runRateProjection * 0.65 + histAvg * 0.35)
            : roundMoney2(runRateProjection);
      } else if (elapsedProgressRatio === 0) {
        predicted = histAvg > 0 ? histAvg : budgetOrTarget;
      }

      const periodWord =
        period === 'yearly'
          ? lang === 'th'
            ? 'ปีนี้'
            : 'this year'
          : lang === 'th'
          ? 'เดือนนี้'
          : 'this month';

      const nextPeriodWord =
        period === 'yearly'
          ? lang === 'th'
            ? 'ปีหน้า'
            : 'next year'
          : lang === 'th'
          ? 'เดือนหน้า'
          : 'next month';

      // -------------------- ฝั่งรายจ่าย (EXPENSE) --------------------
      if (kind === 'expense') {
        if (budgetOrTarget > 0) {
          const diff = roundMoney2(budgetOrTarget - actual);
          const ratio = actual / budgetOrTarget;

          if (actual === 0) {
            return {
              ...params,
              actualAmount: actual,
              budgetOrTargetAmount: budgetOrTarget,
              predictedAmount: predicted,
              historicalAvgAmount: histAvg,
              tone: 'no_spend',
              badgeLabel:
                lang === 'th' ? 'ยังไม่มีรายจ่าย' : 'Zero Spend Yet',
              headline:
                lang === 'th'
                  ? `ยังไม่ได้ใช้จ่ายหมวด${title}เลยใน${periodWord}`
                  : `No spending in ${title} yet ${periodWord}`,
              narrative:
                lang === 'th'
                  ? `เยี่ยมเลย! ${periodWord}เธอยังไม่ได้ใช้เงินในหมวด "${title}" เลย จากงบที่ตั้งไว้ ${formatMoney(
                      budgetOrTarget,
                      currency,
                      locale
                    )}${
                      histAvg > 0
                        ? ` (ปกติเฉลี่ยอยู่ที่ ${formatMoney(
                            histAvg,
                            currency,
                            locale
                          )})`
                        : ''
                    }`
                  : `Great start! You haven't spent anything in "${title}" ${periodWord} out of your ${formatMoney(
                      budgetOrTarget,
                      currency,
                      locale
                    )} budget.`,
              actionTip:
                lang === 'th'
                  ? 'หากไม่จำเป็นต้องซื้อเพิ่ม เงินก้อนนี้สามารถโยกไปเติมใน Savings Plan ได้ทันที'
                  : 'Keep it up—any unspent amount can go straight into your Savings Plan.',
            };
          }

          if (diff < 0) {
            const overBy = Math.abs(diff);
            return {
              ...params,
              actualAmount: actual,
              budgetOrTargetAmount: budgetOrTarget,
              predictedAmount: predicted,
              historicalAvgAmount: histAvg,
              tone: 'exceeded',
              badgeLabel:
                lang === 'th' ? 'เกินงบที่ตั้งไว้' : 'Over Budget',
              headline:
                lang === 'th'
                  ? `โอ้ ${periodWord}เธอใช้จ่ายหมวด${title}เกินงบไป ${formatMoney(
                      overBy,
                      currency,
                      locale
                    )}`
                  : `Heads up! You exceeded ${title} by ${formatMoney(
                      overBy,
                      currency,
                      locale
                    )}`,
              narrative:
                lang === 'th'
                  ? `โอ้ ${periodWord}เธอใช้จ่ายหมวด "${title}" ไปทั้งหมด ${formatMoney(
                      actual,
                      currency,
                      locale
                    )} ซึ่งเกินงบ ${formatMoney(
                      budgetOrTarget,
                      currency,
                      locale
                    )} ที่ตั้งไว้ไป ${formatMoney(
                      overBy,
                      currency,
                      locale
                    )} แล้วนะ ${nextPeriodWord}ลองพยายามกันใหม่นะ`
                  : `You spent ${formatMoney(
                      actual,
                      currency,
                      locale
                    )} in "${title}", going ${formatMoney(
                      overBy,
                      currency,
                      locale
                    )} over your ${formatMoney(
                      budgetOrTarget,
                      currency,
                      locale
                    )} limit. Let's tighten this up ${nextPeriodWord}!`,
              actionTip:
                lang === 'th'
                  ? 'ลองชะลอรายการที่ไม่เร่งด่วนในหมวดนี้ หรือเกลี่ยงบจากหมวดอื่นที่ยังเหลือมาช่วยพยุง'
                  : 'Pause non-essential purchases in this category for the rest of the period.',
            };
          }

          if (ratio >= 0.8) {
            return {
              ...params,
              actualAmount: actual,
              budgetOrTargetAmount: budgetOrTarget,
              predictedAmount: predicted,
              historicalAvgAmount: histAvg,
              tone: 'near_limit',
              badgeLabel:
                lang === 'th' ? 'ใกล้เต็มงบแล้ว' : 'Near Limit',
              headline:
                lang === 'th'
                  ? `หมวด${title}ใช้ไปแล้ว ${Math.round(
                      ratio * 100
                    )}% เหลืออีก ${formatMoney(diff, currency, locale)}`
                  : `${title} is at ${Math.round(ratio * 100)}% of budget`,
              narrative:
                lang === 'th'
                  ? `${periodWord}เธอใช้จ่ายหมวด "${title}" ไปแล้ว ${formatMoney(
                      actual,
                      currency,
                      locale
                    )} เหลืองบให้ใช้อีก ${formatMoney(
                      diff,
                      currency,
                      locale
                    )} หากใช้ในจังหวะเดิมคาดว่าสิ้นรอบจะอยู่ที่ประมาณ ${formatMoney(
                      predicted,
                      currency,
                      locale
                    )}`
                  : `You've used ${formatMoney(
                      actual,
                      currency,
                      locale
                    )} in "${title}" with ${formatMoney(
                      diff,
                      currency,
                      locale
                    )} left. At this pace, you'll finish around ${formatMoney(
                      predicted,
                      currency,
                      locale
                    )}.`,
              actionTip:
                lang === 'th'
                  ? 'ระวังรายการย่อยช่วงปลายรอบ จะช่วยให้จบไม่เกินงบที่ตั้งไว้พอดี'
                  : 'Keep an eye on small impulse spends so you finish right under budget.',
            };
          }

          return {
            ...params,
            actualAmount: actual,
            budgetOrTargetAmount: budgetOrTarget,
            predictedAmount: predicted,
            historicalAvgAmount: histAvg,
            tone: 'great_control',
            badgeLabel:
              lang === 'th' ? 'คุมงบได้ดีมาก' : 'On Track',
            headline:
              lang === 'th'
                ? `เธอทำได้ดีมากเลย! หมวด${title}ยังเหลืออีก ${formatMoney(
                    diff,
                    currency,
                    locale
                  )}`
                : `You're doing great! ${formatMoney(
                    diff,
                    currency,
                    locale
                  )} left in ${title}`,
            narrative:
              lang === 'th'
                ? `เธอทำได้ดีมากเลย! ${periodWord}เธอใช้หมวด "${title}" ไปเพียง ${formatMoney(
                    actual,
                    currency,
                    locale
                  )} จากงบ ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )} ประหยัดกว่างบที่ตั้งไว้ถึง ${formatMoney(
                    diff,
                    currency,
                    locale
                  )}`
                : `You're doing great! You spent only ${formatMoney(
                    actual,
                    currency,
                    locale
                  )} out of ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )} in "${title}", staying ${formatMoney(
                    diff,
                    currency,
                    locale
                  )} under budget.`,
            actionTip:
              lang === 'th'
                ? `คาดการณ์สิ้นรอบจะใช้ประมาณ ${formatMoney(
                    predicted,
                    currency,
                    locale
                  )} รักษาวินัยแบบนี้ต่อไปได้เลย`
                : `Projected end-of-period spend is ~${formatMoney(
                    predicted,
                    currency,
                    locale
                  )}. Keep up the steady pace!`,
          };
        }

        // กรณีหมวดรายจ่ายที่ไม่ได้ตั้ง Budget ไว้ -> วิเคราะห์เทียบกับค่าเฉลี่ยย้อนหลัง
        const diffFromAvg = histAvg > 0 ? roundMoney2(actual - histAvg) : 0;
        return {
          ...params,
          actualAmount: actual,
          budgetOrTargetAmount: 0,
          predictedAmount: predicted,
          historicalAvgAmount: histAvg,
          tone: actual === 0 ? 'no_spend' : 'trend_only',
          badgeLabel:
            lang === 'th' ? 'วิเคราะห์จากสถิติจริง' : 'Behavior Insight',
          headline:
            actual === 0
              ? lang === 'th'
                ? `${periodWord}ยังไม่มีรายจ่ายในหมวด${title}`
                : `No spending in ${title} ${periodWord}`
              : lang === 'th'
              ? `คาดการณ์สิ้นรอบหมวด${title} ~${formatMoney(
                  predicted,
                  currency,
                  locale
                )}`
              : `Projected ${title} spend: ~${formatMoney(
                  predicted,
                  currency,
                  locale
                )}`,
          narrative:
            actual === 0
              ? lang === 'th'
                ? `${periodWord}เธอยังไม่มียอดใช้จ่ายในหมวด "${title}"${
                    histAvg > 0
                      ? ` (ค่าเฉลี่ยก่อนหน้านี้อยู่ที่ ${formatMoney(
                          histAvg,
                          currency,
                          locale
                        )})`
                      : ''
                  }`
                : `You haven't logged any expenses in "${title}" ${periodWord}.`
              : lang === 'th'
              ? `${periodWord}เธอใช้หมวด "${title}" ไปแล้ว ${formatMoney(
                  actual,
                  currency,
                  locale
                )} (${txCount} รายการ)${
                  histAvg > 0
                    ? diffFromAvg > 0
                      ? ` ซึ่งสูงกว่าค่าเฉลี่ยเดิมอยู่ ${formatMoney(
                          diffFromAvg,
                          currency,
                          locale
                        )}`
                      : ` ซึ่งต่ำกว่าค่าเฉลี่ยเดิมอยู่ ${formatMoney(
                          Math.abs(diffFromAvg),
                          currency,
                          locale
                        )}`
                    : ''
                }`
              : `You've spent ${formatMoney(
                  actual,
                  currency,
                  locale
                )} across ${txCount} entries in "${title}" ${periodWord}.`,
          actionTip:
            lang === 'th'
              ? `หากอยากคุมหมวดนี้ให้ชัดขึ้น แนะนำตั้งงบประมาณไว้ที่ประมาณ ${formatMoney(
                  Math.max(predicted, histAvg, actual),
                  currency,
                  locale
                )}`
              : `Consider setting a budget around ${formatMoney(
                  Math.max(predicted, histAvg, actual),
                  currency,
                  locale
                )} to track it closely.`,
        };
      }

      // -------------------- ฝั่งรายรับ (INCOME) --------------------
      if (budgetOrTarget > 0) {
        const diff = roundMoney2(actual - budgetOrTarget);
        const ratio = actual / budgetOrTarget;

        if (actual === 0) {
          return {
            ...params,
            actualAmount: actual,
            budgetOrTargetAmount: budgetOrTarget,
            predictedAmount: predicted,
            historicalAvgAmount: histAvg,
            tone: 'no_income',
            badgeLabel:
              lang === 'th' ? 'ยังไม่มีรายรับเข้า' : 'No Income Yet',
            headline:
              lang === 'th'
                ? `ยังไม่มีรายรับจากช่องทาง${title}ใน${periodWord}`
                : `No income recorded from ${title} ${periodWord}`,
            narrative:
              lang === 'th'
                ? `${periodWord}ยังไม่มีรายรับเข้าในช่องทาง "${title}" จากเป้าหมายที่ตั้งไว้ ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )}`
                : `No income has arrived in "${title}" ${periodWord} toward your ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )} target.`,
            actionTip:
              lang === 'th'
                ? 'หากเป็นรายรับช่วงปลายรอบ ระบบจะอัปเดตคำวิเคราะห์ให้ทันทีเมื่อบันทึกยอดเข้า'
                : 'Once income is logged for this channel, the projection updates automatically.',
          };
        }

        if (diff >= 0) {
          return {
            ...params,
            actualAmount: actual,
            budgetOrTargetAmount: budgetOrTarget,
            predictedAmount: predicted,
            historicalAvgAmount: histAvg,
            tone: 'above_target',
            badgeLabel:
              lang === 'th' ? 'ทะลุเป้าหมายแล้ว' : 'Above Target',
            headline:
              lang === 'th'
                ? `สุดยอด! ช่องทาง${title}ได้มากกว่าเป้าที่ตั้งไว้ ${formatMoney(
                    diff,
                    currency,
                    locale
                  )}`
                : `Awesome! ${title} beat your target by ${formatMoney(
                    diff,
                    currency,
                    locale
                  )}`,
            narrative:
              lang === 'th'
                ? `ยินดีด้วย! ${periodWord}ช่องทาง "${title}" ทำรายรับได้ถึง ${formatMoney(
                    actual,
                    currency,
                    locale
                  )} สูงกว่าเป้า ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )} ที่ตั้งไว้ถึง ${formatMoney(diff, currency, locale)}`
                : `Congrats! "${title}" brought in ${formatMoney(
                    actual,
                    currency,
                    locale
                  )}, beating your ${formatMoney(
                    budgetOrTarget,
                    currency,
                    locale
                  )} target by ${formatMoney(diff, currency, locale)}.`,
            actionTip:
              lang === 'th'
                ? 'ส่วนต่างรายรับที่เกินเป้านี้เหมาะมากสำหรับแบ่งเข้า Savings Plan หรือสำรองฉุกเฉิน'
                : 'Consider routing this extra income straight into your Savings Plan.',
          };
        }

        const missing = Math.abs(diff);
        return {
          ...params,
          actualAmount: actual,
          budgetOrTargetAmount: budgetOrTarget,
          predictedAmount: predicted,
          historicalAvgAmount: histAvg,
          tone: 'below_target',
          badgeLabel:
            lang === 'th' ? 'ยังต่ำกว่าเป้าหมาย' : 'Below Target',
          headline:
            lang === 'th'
              ? `ช่องทาง${title}ได้น้อยกว่าเป้าอยู่ ${formatMoney(
                  missing,
                  currency,
                  locale
                )} (${Math.round(ratio * 100)}%)`
              : `${title} is ${formatMoney(
                  missing,
                  currency,
                  locale
                )} short of target`,
          narrative:
            lang === 'th'
              ? `${periodWord}รายรับจาก "${title}" อยู่ที่ ${formatMoney(
                  actual,
                  currency,
                  locale
                )} ซึ่งยังน้อยกว่าเป้า ${formatMoney(
                  budgetOrTarget,
                  currency,
                  locale
                )} อยู่ ${formatMoney(
                  missing,
                  currency,
                  locale
                )} คาดการณ์สิ้นรอบจะอยู่ที่ประมาณ ${formatMoney(
                  predicted,
                  currency,
                  locale
                )}`
              : `"${title}" has generated ${formatMoney(
                  actual,
                  currency,
                  locale
                )} so far—${formatMoney(
                  missing,
                  currency,
                  locale
                )} below your ${formatMoney(
                  budgetOrTarget,
                  currency,
                  locale
                )} target.`,
          actionTip:
            lang === 'th'
              ? 'ลองเร่งปิดงานเสริมหรือติดตามยอดค้างรับในช่องทางนี้เพื่อดันยอดให้ถึงเป้า'
              : 'Follow up on pending payouts or boost activity in this channel to close the gap.',
        };
      }

      // กรณีหมวดรายรับที่ไม่ได้ตั้ง Target ไว้ -> วิเคราะห์เทียบกับค่าเฉลี่ยเดิม
      const diffFromAvg = histAvg > 0 ? roundMoney2(actual - histAvg) : 0;
      return {
        ...params,
        actualAmount: actual,
        budgetOrTargetAmount: 0,
        predictedAmount: predicted,
        historicalAvgAmount: histAvg,
        tone:
          actual === 0
            ? 'no_income'
            : diffFromAvg >= 0
            ? 'above_target'
            : 'below_target',
        badgeLabel:
          lang === 'th' ? 'วิเคราะห์ช่องทางรายรับ' : 'Channel Insight',
        headline:
          actual === 0
            ? lang === 'th'
              ? `${periodWord}ยังไม่มีรายรับในช่องทาง${title}`
              : `No income in ${title} ${periodWord}`
            : diffFromAvg >= 0
            ? lang === 'th'
              ? `ช่องทาง${title}เติบโตดี คาดสิ้นรอบ ~${formatMoney(
                  predicted,
                  currency,
                  locale
                )}`
              : `${title} trending strong (~${formatMoney(
                  predicted,
                  currency,
                  locale
                )})`
            : lang === 'th'
            ? `ช่องทาง${title}ได้น้อยลงจากค่าเฉลี่ยเดิม ${formatMoney(
                Math.abs(diffFromAvg),
                currency,
                locale
              )}`
            : `${title} is down ${formatMoney(
                Math.abs(diffFromAvg),
                currency,
                locale
              )} vs average`,
        narrative:
          actual === 0
            ? lang === 'th'
              ? `${periodWord}ยังไม่มีรายการรายรับเข้าในช่องทาง "${title}"`
              : `No income entries recorded for "${title}" ${periodWord}.`
            : lang === 'th'
            ? `${periodWord}ช่องทาง "${title}" มีรายรับเข้ามา ${formatMoney(
                actual,
                currency,
                locale
              )}${
                histAvg > 0
                  ? diffFromAvg >= 0
                    ? ` เพิ่มขึ้นจากค่าเฉลี่ยเดิม ${formatMoney(
                        diffFromAvg,
                        currency,
                        locale
                      )}`
                    : ` ลดลงจากค่าเฉลี่ยเดิม ${formatMoney(
                        Math.abs(diffFromAvg),
                        currency,
                        locale
                      )}`
                  : ''
              }`
            : `"${title}" earned ${formatMoney(
                actual,
                currency,
                locale
              )} ${periodWord}.`,
        actionTip:
          lang === 'th'
            ? 'ตั้งเป้าหมายรายรับในแท็บ "งบ & เป้าหมาย" เพื่อให้ผู้ช่วยช่วยติดตามความคืบหน้าได้แม่นยำขึ้น'
            : 'Set an income target in the Budgets tab to track milestone progress automatically.',
      };
    };

    // 1. การ์ดใบแรก: ภาพรวมทั้งหมด (Overall)
    const sumCatMonthly = profileBudgets.reduce(
      (s, b) => s + (Number(b.monthlyAmount ?? b.monthlyLimit) || 0),
      0
    );
    const overallMonthly =
      overallConfig && overallConfig.monthlyAmount > 0
        ? overallConfig.monthlyAmount
        : sumCatMonthly;
    const overallBudgetScaled = roundMoney2(overallMonthly * scaleFactor);
    const overallActual = roundMoney2(
      currentPeriodTxs.reduce((s, t) => s + t.baseAmount, 0)
    );
    const overallHistAvg = calcHistoricalAvgForCategory(null);

    const cards: SmartInsightCardData[] = [
      buildCardAnalysis({
        id: 'overall',
        isOverall: true,
        title:
          kind === 'expense'
            ? lang === 'th'
              ? 'ภาพรวมรายจ่ายทั้งหมด'
              : 'Overall Expenses'
            : lang === 'th'
            ? 'ภาพรวมรายรับทุกช่องทาง'
            : 'Overall Income',
        iconValue: kind === 'expense' ? '✦' : '◈',
        actual: overallActual,
        budgetOrTarget: overallBudgetScaled,
        histAvg: overallHistAvg,
        txCount: currentPeriodTxs.length,
      }),
    ];

    // 2. การ์ดรายหมวดหมู่ (รวมหมวดที่มีงบ/เป้า และหมวดที่มีรายการจริง)
    const orderedCatIds = new Set<string>();
    profileBudgets.forEach((b) => orderedCatIds.add(b.categoryId));
    currentPeriodTxs.forEach((tx) => {
      if (tx.categoryId) orderedCatIds.add(tx.categoryId);
    });
    profileCategories.forEach((c) => orderedCatIds.add(c.id));

    for (const catId of orderedCatIds) {
      const cat = profileCategories.find((c) => c.id === catId);
      const budgetItem = profileBudgets.find((b) => b.categoryId === catId);
      const catTxs = currentPeriodTxs.filter((tx) => tx.categoryId === catId);
      const catActual = roundMoney2(
        catTxs.reduce((s, t) => s + t.baseAmount, 0)
      );
      const catBudgetScaled = budgetItem
        ? roundMoney2(
            (Number(budgetItem.monthlyAmount ?? budgetItem.monthlyLimit) || 0) *
              scaleFactor
          )
        : 0;
      const catHistAvg = calcHistoricalAvgForCategory(catId);

      // แสดงเฉพาะหมวดที่มีงบ, มีรายการจริง หรือมีประวัติย้อนหลัง
      if (catBudgetScaled <= 0 && catActual <= 0 && catHistAvg <= 0) {
        continue;
      }

      cards.push(
        buildCardAnalysis({
          id: catId,
          isOverall: false,
          title: getCategoryLabel(cat, catId, lang),
          iconValue: cat?.iconValue || '•',
          actual: catActual,
          budgetOrTarget: catBudgetScaled,
          histAvg: catHistAvg,
          txCount: catTxs.length,
        })
      );
    }

    return cards;
  }, [
    state.transactions,
    state.categories,
    state.budgets,
    state.overallBudgets,
    activeProfile.id,
    kind,
    period,
    selectedYearMonth,
    selectedYear,
    elapsedProgressRatio,
    lang,
    currency,
    locale,
  ]);

  useEffect(() => {
    setActiveIndex(0);
    setShowNarrative(false);
  }, [kind, period, selectedYearMonth, selectedYear]);

  const safeIndex =
    insightCards.length > 0
      ? Math.min(activeIndex, insightCards.length - 1)
      : 0;
  const activeCard = insightCards[safeIndex] || insightCards[0];

  const handlePrevCard = () => {
    if (insightCards.length <= 1) return;
    setActiveIndex((prev) =>
      prev <= 0 ? insightCards.length - 1 : prev - 1
    );
  };

  const handleNextCard = () => {
    if (insightCards.length <= 1) return;
    setActiveIndex((prev) =>
      prev >= insightCards.length - 1 ? 0 : prev + 1
    );
  };

  // 3D Tilt Mouse Handlers
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 10;
    const rx = (0.5 - py) * 10;
    setTilt({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });
  };

  // Touch Swipe Handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      touchStartXRef.current === null ||
      touchStartYRef.current === null ||
      e.changedTouches.length !== 1
    ) {
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        handleNextCard();
      } else {
        handlePrevCard();
      }
    }
  };

  const toneAccent = activeCard
    ? getToneAccent(activeCard.tone)
    : getToneAccent('trend_only');

  const progressRatio =
    activeCard && activeCard.budgetOrTargetAmount > 0
      ? Math.min(
          1,
          Math.max(0, activeCard.actualAmount / activeCard.budgetOrTargetAmount)
        )
      : 0;

  return (
    <div className="space-y-4">
      {/* 1. Control Bar: Sliding Income / Expense Switcher + Monthly / Yearly */}
      <div className="rounded-[26px] bg-white p-3.5 sm:px-5 sm:py-4 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Sliding Pill Toggle: Expense <-> Income */}
        <div className="relative grid grid-cols-2 rounded-2xl bg-[#F3F3F1] p-1 ring-1 ring-[#18181B]/6 w-full sm:w-64">
          <div
            style={{
              transform:
                kind === 'income' ? 'translateX(100%)' : 'translateX(0%)',
            }}
            className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-[#18181B] shadow-2xs transition-transform duration-250 ease-out"
          />
          <button
            type="button"
            onClick={() => setKind('expense')}
            className={`relative z-10 py-1.5 text-xs transition cursor-pointer ${
              kind === 'expense'
                ? 'text-white'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายจ่าย (Expense)' : 'Expense'}
          </button>
          <button
            type="button"
            onClick={() => setKind('income')}
            className={`relative z-10 py-1.5 text-xs transition cursor-pointer ${
              kind === 'income'
                ? 'text-white'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายรับ (Income)' : 'Income'}
          </button>
        </div>

        {/* Period Toggle: Monthly / Yearly + Picker */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1">
            {(['monthly', 'yearly'] as SmartPeriod[]).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setPeriod(pm)}
                className={`rounded-xl px-3 py-1.5 text-xs transition cursor-pointer ${
                  period === pm
                    ? 'bg-white text-[#18181B] shadow-2xs ring-1 ring-[#18181B]/8'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {pm === 'monthly'
                  ? lang === 'th'
                    ? 'รายเดือน'
                    : 'Monthly'
                  : lang === 'th'
                  ? 'รายปี'
                  : 'Yearly'}
              </button>
            ))}
          </div>

          {period === 'monthly' ? (
            <div className="w-36">
              <MinimalDatePicker
                mode="month"
                value={selectedYearMonth}
                onChange={(ym) => {
                  if (ym) setSelectedYearMonth(ym);
                }}
                lang={lang}
              />
            </div>
          ) : (
            <div className="w-28">
              <DropdownSelect
                value={selectedYear}
                onChange={(yr) => setSelectedYear(yr)}
                ariaLabel="Year"
                options={yearOptions.map((y) => ({ value: y, label: y }))}
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. Frosted Acrylic 3D Hover-Tilt Swipeable Smart Helper Card */}
      {activeCard && (
        <div style={{ perspective: '1100px' }} className="relative">
          <div
            ref={cardRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onClick={() => setShowNarrative((prev) => !prev)}
            style={{
              transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition:
                tilt.rx === 0 && tilt.ry === 0
                  ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'transform 80ms linear',
              backgroundImage: `${toneAccent.glowStyle}, radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.68), rgba(255,255,255,0.22) 60%)`,
            }}
            className="gf-frosted relative rounded-[30px] p-5 sm:p-7 select-none cursor-pointer overflow-hidden space-y-5"
          >
            {/* Card Header: Category Icon + Title + Tone Badge + Flip Pill */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-12 w-12 rounded-2xl bg-white/90 ring-1 ring-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
                  {isImageIcon(activeCard.iconValue) ? (
                    <img
                      src={activeCard.iconValue}
                      alt={activeCard.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xl leading-none">
                      {activeCard.iconValue}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg text-[#18181B] truncate">
                      {activeCard.title}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] ${toneAccent.pillBg} ${toneAccent.pillText}`}
                    >
                      {activeCard.badgeLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#52525B] mt-0.5">
                    {periodDisplayLabel} ·{' '}
                    {lang === 'th'
                      ? `การ์ดที่ ${safeIndex + 1}/${insightCards.length}`
                      : `Card ${safeIndex + 1}/${insightCards.length}`}
                  </p>
                </div>
              </div>

              {/* Flip Mode Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowNarrative((prev) => !prev);
                }}
                className="gf-tactile-light rounded-2xl px-3 py-1.5 text-[11px] text-[#18181B] cursor-pointer shrink-0"
              >
                {showNarrative
                  ? lang === 'th'
                    ? 'ดูตัวเลข'
                    : 'Metrics'
                  : lang === 'th'
                  ? 'อ่านคำวิเคราะห์'
                  : 'Analysis'}
              </button>
            </div>

            {/* Card Body: Toggle between Numeric Forecast & Smart Assistant Commentary */}
            {!showNarrative ? (
              <div className="space-y-4">
                <p className="text-sm sm:text-base text-[#18181B] leading-snug">
                  {activeCard.headline}
                </p>

                {/* 3 Key Behavioral Metrics */}
                <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                  <div className="rounded-2xl bg-white/80 p-3 ring-1 ring-[#18181B]/8">
                    <p className="text-[10px] text-[#71717A]">
                      {kind === 'expense'
                        ? lang === 'th'
                          ? 'ใช้จริงรอบนี้'
                          : 'Actual Spent'
                        : lang === 'th'
                        ? 'รับจริงรอบนี้'
                        : 'Actual Earned'}
                    </p>
                    <p className="text-sm sm:text-base text-[#18181B] mt-1 truncate">
                      {formatMoney(activeCard.actualAmount, currency, locale)}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white/80 p-3 ring-1 ring-[#18181B]/8">
                    <p className="text-[10px] text-[#71717A]">
                      {lang === 'th' ? 'คาดการณ์สิ้นรอบ' : 'Projected End'}
                    </p>
                    <p className="text-sm sm:text-base text-[#18181B] mt-1 truncate">
                      {formatMoney(
                        activeCard.predictedAmount,
                        currency,
                        locale
                      )}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white/80 p-3 ring-1 ring-[#18181B]/8">
                    <p className="text-[10px] text-[#71717A]">
                      {activeCard.budgetOrTargetAmount > 0
                        ? kind === 'expense'
                          ? lang === 'th'
                            ? 'งบที่ตั้งไว้'
                            : 'Budget'
                          : lang === 'th'
                          ? 'เป้าที่ตั้งไว้'
                          : 'Target'
                        : lang === 'th'
                        ? 'เฉลี่ยเดิม'
                        : 'Past Avg'}
                    </p>
                    <p className="text-sm sm:text-base text-[#18181B] mt-1 truncate">
                      {formatMoney(
                        activeCard.budgetOrTargetAmount > 0
                          ? activeCard.budgetOrTargetAmount
                          : activeCard.historicalAvgAmount,
                        currency,
                        locale
                      )}
                    </p>
                  </div>
                </div>

                {/* Progress Bar if Budget/Target Exists */}
                {activeCard.budgetOrTargetAmount > 0 && (
                  <div className="space-y-1.5">
                    <div className="h-2 w-full rounded-full bg-white/80 overflow-hidden ring-1 ring-[#18181B]/8">
                      <div
                        style={{ width: `${Math.round(progressRatio * 100)}%` }}
                        className={`h-full rounded-full transition-all duration-500 ${toneAccent.barFill}`}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/85 p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[#71717A]">
                  <span>✦</span>
                  <span>
                    {lang === 'th'
                      ? 'คำวิเคราะห์จากผู้ช่วยอัจฉริยะ'
                      : 'Smart Assistant Commentary'}
                  </span>
                </div>

                <p className="text-sm text-[#18181B] leading-relaxed">
                  {activeCard.narrative}
                </p>

                <div className="pt-2 border-t border-[#18181B]/8 text-xs text-[#52525B]">
                  💡 {activeCard.actionTip}
                </div>
              </div>
            )}

            {/* Footer Controls: Swipe Hint + Prev/Next Buttons */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[#71717A]"
            >
              <span>
                {lang === 'th'
                  ? 'แตะการ์ดเพื่อสลับคำวิเคราะห์ · ปัดซ้าย-ขวาเพื่อเปลี่ยนหมวด'
                  : 'Tap card to flip analysis · Swipe left/right for next category'}
              </span>

              {insightCards.length > 1 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handlePrevCard}
                    aria-label="Previous category"
                    className="h-8 w-8 rounded-full bg-white/90 hover:bg-white text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-xs cursor-pointer transition"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={handleNextCard}
                    aria-label="Next category"
                    className="h-8 w-8 rounded-full bg-white/90 hover:bg-white text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-xs cursor-pointer transition"
                  >
                    →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Quick Category Pills Strip to Jump Directly */}
      {insightCards.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {insightCards.map((card, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#18181B] text-white shadow-2xs'
                    : 'bg-white hover:bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/8'
                }`}
              >
                {!isImageIcon(card.iconValue) && (
                  <span className="text-xs leading-none">{card.iconValue}</span>
                )}
                <span className="truncate max-w-[130px]">{card.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};