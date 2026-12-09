import {
  BudgetTarget,
  FinanceCategory,
  FinanceTransaction,
  LanguageCode,
} from '../types/finance';
import {
  calculateBudgetProgress,
  calculateMonthlyTotals,
  formatMoney,
  getMonthPrefix,
  getPreviousMonthPrefix,
} from './financeCalc';

export interface SmartInsightCard {
  id: string;
  tone: 'praise' | 'nudge' | 'neutral';
  badge: string;
  headline: string;
  detail: string;
}

interface BuildSmartInsightsParams {
  transactions: FinanceTransaction[];
  categories: FinanceCategory[];
  budgets: BudgetTarget[];
  profileId: string;
  yearMonth: string;
  currency: string;
  lang: LanguageCode;
}

export function buildSmartFinanceInsights({
  transactions,
  categories,
  budgets,
  profileId,
  yearMonth,
  currency,
  lang,
}: BuildSmartInsightsParams): SmartInsightCard[] {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const prevYearMonth = getPreviousMonthPrefix(yearMonth);

  const curTotals = calculateMonthlyTotals(transactions, profileId, yearMonth);
  const prevTotals = calculateMonthlyTotals(
    transactions,
    profileId,
    prevYearMonth
  );

  const categoryNameMap = new Map<string, string>();
  for (const cat of categories) {
    categoryNameMap.set(
      cat.id,
      (lang === 'en' && cat.nameEn ? cat.nameEn : cat.name) || cat.id
    );
  }

  const curByCat = new Map<string, number>();
  const prevByCat = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.profileId !== profileId || tx.type !== 'expense') continue;
    const ym = getMonthPrefix(tx.date);
    if (ym === yearMonth) {
      curByCat.set(tx.categoryId, (curByCat.get(tx.categoryId) || 0) + tx.baseAmount);
    } else if (ym === prevYearMonth) {
      prevByCat.set(
        tx.categoryId,
        (prevByCat.get(tx.categoryId) || 0) + tx.baseAmount
      );
    }
  }

  const insights: SmartInsightCard[] = [];

  // 1. เทียบรายจ่ายเดือนนี้กับเดือนก่อน
  if (prevTotals.expense > 0 && curTotals.expense > 0) {
    const diff = curTotals.expense - prevTotals.expense;
    const pct = Math.round((Math.abs(diff) / prevTotals.expense) * 100);
    if (diff < 0 && pct >= 3) {
      insights.push({
        id: 'spend-down',
        tone: 'praise',
        badge: lang === 'th' ? 'ประหยัดขึ้น' : 'Spending Down',
        headline:
          lang === 'th'
            ? `เก่งมาก! เดือนนี้ใช้จ่ายลดลง ${pct}%`
            : `Great job! Spending is down ${pct}%`,
        detail:
          lang === 'th'
            ? `ประหยัดกว่าเดือนก่อนไป ${formatMoney(Math.abs(diff), currency, locale)} รักษาจังหวะนี้ไว้เลยนะ`
            : `You saved ${formatMoney(Math.abs(diff), currency, locale)} compared to last month. Keep it up!`,
      });
    } else if (diff > 0 && pct >= 8) {
      insights.push({
        id: 'spend-up',
        tone: 'nudge',
        badge: lang === 'th' ? 'เตือนเบาๆ' : 'Gentle Check-in',
        headline:
          lang === 'th'
            ? `เดือนนี้รายจ่ายสูงกว่าเดือนก่อน ${pct}%`
            : `Spending is up ${pct}% vs last month`,
        detail:
          lang === 'th'
            ? `เพิ่มขึ้น ${formatMoney(diff, currency, locale)} ลองพักรายจ่ายจุกจิกช่วงที่เหลือของเดือนดูนะ`
            : `Up by ${formatMoney(diff, currency, locale)}. Worth pacing non-essentials for the rest of the month.`,
      });
    }
  }

  // 2. หมวดหมู่ที่ใช้จ่ายมากที่สุดเดือนนี้
  if (curByCat.size > 0 && curTotals.expense > 0) {
    const sortedCur = Array.from(curByCat.entries()).sort((a, b) => b[1] - a[1]);
    const [topCatId, topAmount] = sortedCur[0];
    const topName = categoryNameMap.get(topCatId) || topCatId;
    const sharePct = Math.round((topAmount / curTotals.expense) * 100);

    insights.push({
      id: 'top-category',
      tone: sharePct >= 45 ? 'nudge' : 'neutral',
      badge: lang === 'th' ? 'หมวดที่ใช้เยอะสุด' : 'Top Spend',
      headline:
        lang === 'th'
          ? `เงินส่วนใหญ่ไหลไปที่ "${topName}" (${sharePct}%)`
          : `Most spend went to "${topName}" (${sharePct}%)`,
      detail:
        lang === 'th'
          ? `ยอดรวม ${formatMoney(topAmount, currency, locale)} ในเดือนนี้ ${
              sharePct >= 45
                ? 'ลองตั้งงบย่อยคุมหมวดนี้ดูจะช่วยให้เหลือเก็บมากขึ้น'
                : 'สัดส่วนยังดูสมดุลดีเลย'
            }`
          : `Totaling ${formatMoney(topAmount, currency, locale)} this month. ${
              sharePct >= 45
                ? 'Setting a soft cap here could boost your savings.'
                : 'Your spending mix looks nicely balanced.'
            }`,
    });
  }

  // 3. หมวดที่ลดการใช้จ่ายลงได้เยอะเทียบเดือนก่อน
  let bestSavedCat: { name: string; saved: number; pct: number } | null = null;
  for (const [catId, prevAmt] of prevByCat.entries()) {
    if (prevAmt <= 0) continue;
    const curAmt = curByCat.get(catId) || 0;
    const saved = prevAmt - curAmt;
    if (saved > 0) {
      const pct = Math.round((saved / prevAmt) * 100);
      if (!bestSavedCat || saved > bestSavedCat.saved) {
        bestSavedCat = {
          name: categoryNameMap.get(catId) || catId,
          saved,
          pct,
        };
      }
    }
  }

  if (bestSavedCat && bestSavedCat.pct >= 15) {
    insights.push({
      id: 'category-improved',
      tone: 'praise',
      badge: lang === 'th' ? 'ลดรายจ่ายได้เยี่ยม' : 'Category Win',
      headline:
        lang === 'th'
          ? `ใช้หมวด "${bestSavedCat.name}" น้อยลง ${bestSavedCat.pct}%`
          : `"${bestSavedCat.name}" is down ${bestSavedCat.pct}%`,
      detail:
        lang === 'th'
          ? `ลดลงจากเดือนก่อน ${formatMoney(bestSavedCat.saved, currency, locale)} วินัยการเงินดีขึ้นชัดเจนเลย!`
          : `Down ${formatMoney(bestSavedCat.saved, currency, locale)} from last month—solid financial discipline!`,
    });
  }

  // 4. การคุมงบประมาณ (Budgets)
  const budgetSummaries = calculateBudgetProgress(
    budgets,
    transactions,
    profileId,
    yearMonth
  ).filter((b) => b.budget.kind === 'expense');

  if (budgetSummaries.length > 0) {
    const overBudgets = budgetSummaries.filter((b) => b.remaining < 0);
    if (overBudgets.length === 0) {
      insights.push({
        id: 'budget-on-track',
        tone: 'praise',
        badge: lang === 'th' ? 'คุมงบเก่งมาก' : 'Budget Master',
        headline:
          lang === 'th'
            ? `คุมงบอยู่ครบทั้ง ${budgetSummaries.length} หมวด!`
            : `On track across all ${budgetSummaries.length} budgets!`,
        detail:
          lang === 'th'
            ? 'ยังไม่มีหมวดไหนเกินงบที่ตั้งไว้เลย เยี่ยมมาก'
            : 'Zero categories over budget so far. Smooth sailing!',
      });
    } else {
      const worst = [...overBudgets].sort((a, b) => a.remaining - b.remaining)[0];
      const worstName =
        categoryNameMap.get(worst.budget.categoryId) || worst.budget.categoryId;
      insights.push({
        id: 'budget-over',
        tone: 'nudge',
        badge: lang === 'th' ? 'งบตึงนิดหน่อย' : 'Budget Watch',
        headline:
          lang === 'th'
            ? `หมวด "${worstName}" เกินงบไปเล็กน้อย`
            : `"${worstName}" is slightly over budget`,
        detail:
          lang === 'th'
            ? `เกินอยู่ ${formatMoney(Math.abs(worst.remaining), currency, locale)} ลองเกลี่ยงบจากหมวดอื่นมาช่วยได้นะ`
            : `Over by ${formatMoney(Math.abs(worst.remaining), currency, locale)}. Try balancing from another category.`,
      });
    }
  }

  // 5. อัตราการออมสุทธิเดือนนี้
  if (curTotals.income > 0) {
    const net = curTotals.income - curTotals.expense;
    const saveRate = Math.round((net / curTotals.income) * 100);
    if (saveRate >= 20) {
      insights.push({
        id: 'savings-strong',
        tone: 'praise',
        badge: lang === 'th' ? 'การเงินแข็งแรง' : 'Healthy Savings',
        headline:
          lang === 'th'
            ? `เดือนนี้เหลือเก็บถึง ${saveRate}% ของรายรับ`
            : `You're saving ${saveRate}% of your income`,
        detail:
          lang === 'th'
            ? `ยอดสุทธิ +${formatMoney(net, currency, locale)} การเงินกำลังไปในทิศทางที่ดีมาก`
            : `Net +${formatMoney(net, currency, locale)} this month. Your financial health is looking great!`,
      });
    } else if (net < 0) {
      insights.push({
        id: 'savings-negative',
        tone: 'nudge',
        badge: lang === 'th' ? 'เช็กกระแสเงินสด' : 'Cashflow Check',
        headline:
          lang === 'th'
            ? 'รายจ่ายเดือนนี้นำรายรับอยู่นิดหน่อย'
            : 'Expenses are ahead of income',
        detail:
          lang === 'th'
            ? `ติดลบสุทธิ ${formatMoney(Math.abs(net), currency, locale)} ค่อยๆ ปรับลดรายจ่ายไม่จำเป็นดูนะ`
            : `Net -${formatMoney(Math.abs(net), currency, locale)}. Small daily trims will bring it back to green.`,
      });
    }
  }

  // Fallback กรณียังไม่มีรายการธุรกรรมพอให้วิเคราะห์
  if (insights.length === 0) {
    insights.push({
      id: 'starter-ready',
      tone: 'neutral',
      badge: lang === 'th' ? 'พร้อมเริ่มต้น' : 'Smart Summary',
      headline:
        lang === 'th'
          ? 'เริ่มบันทึกรายรับ-รายจ่ายเพื่อดูวิเคราะห์อัจฉริยะ'
          : 'Log a few entries to unlock smart insights',
      detail:
        lang === 'th'
          ? 'เมื่อมีข้อมูลมากขึ้น หลังบัตรนี้จะช่วยสรุปแนวโน้มการเงินและให้กำลังใจคุณทุกวัน'
          : 'Once you log transactions, this card will highlight trends, wins, and gentle reminders.',
    });
  }

  return insights;
}