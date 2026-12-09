import {
  BillingCycle,
  BudgetTargetItem,
  DebtItem,
  FinanceAccount,
  FinanceTransaction,
  InsuranceItem,
  MonthlyEstimateGroup,
  SinkingFundItem,
  SubscriptionItem,
} from '../types/finance';

export function convertCurrencyAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  ratesToTHB: Record<string, number>
): number {
  if (!Number.isFinite(amount)) return 0;
  if (fromCurrency === toCurrency) return amount;

  const fromRate = ratesToTHB[fromCurrency] ?? 1;
  const toRate = ratesToTHB[toCurrency] ?? 1;
  if (toRate === 0) return amount;

  const inTHB = amount * fromRate;
  return inTHB / toRate;
}

export function formatMoney(
  amount: number,
  currency: string,
  locale = 'th-TH'
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const normalizedCurrency = (currency || 'THB').toUpperCase();

  if (normalizedCurrency === 'THB') {
    const formattedNum = safeAmount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `฿${formattedNum}`;
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: normalizedCurrency,
      maximumFractionDigits:
        normalizedCurrency === 'JPY' || normalizedCurrency === 'KRW' ? 0 : 2,
    }).format(safeAmount);
  } catch {
    return `${normalizedCurrency} ${safeAmount.toLocaleString(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function getMonthPrefix(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getPreviousMonthPrefix(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function calculateCarryOverBeforeMonth(
  transactions: FinanceTransaction[],
  profileId: string,
  yearMonth: string,
  carryOverEnabled: boolean
): number {
  if (!carryOverEnabled) return 0;
  return transactions
    .filter(
      (tx) =>
        tx.profileId === profileId &&
        tx.date.slice(0, 7) < yearMonth &&
        tx.type !== 'transfer'
    )
    .reduce((sum, tx) => {
      if (tx.type === 'income') return sum + tx.baseAmount;
      if (tx.type === 'expense') return sum - tx.baseAmount;
      return sum;
    }, 0);
}

export function calculateMonthlyTotals(
  transactions: FinanceTransaction[],
  profileId: string,
  yearMonth: string
) {
  const monthTx = transactions.filter(
    (tx) => tx.profileId === profileId && getMonthPrefix(tx.date) === yearMonth
  );

  let income = 0;
  let expense = 0;
  for (const tx of monthTx) {
    if (tx.type === 'income') income += tx.baseAmount;
    else if (tx.type === 'expense') expense += tx.baseAmount;
  }

  return {
    income,
    expense,
    net: income - expense,
    count: monthTx.length,
  };
}

export interface BudgetProgressSummary {
  budget: BudgetTargetItem;
  actualMonthly: number;
  remaining: number;
  progressRatio: number;
  cumulativeTotal: number;
  toTargetRemaining: number | null;
}

export function calculateBudgetProgress(
  budgets: BudgetTargetItem[],
  transactions: FinanceTransaction[],
  profileId: string,
  yearMonth: string
): BudgetProgressSummary[] {
  const profileBudgets = budgets.filter((b) => b.profileId === profileId);

  return profileBudgets.map((budget) => {
    const monthlyTx = transactions.filter(
      (tx) =>
        tx.profileId === profileId &&
        tx.categoryId === budget.categoryId &&
        tx.type === budget.kind &&
        getMonthPrefix(tx.date) === yearMonth
    );
    const actualMonthly = monthlyTx.reduce((s, t) => s + t.baseAmount, 0);

    const cumulativeTotal = transactions
      .filter(
        (tx) =>
          tx.profileId === profileId &&
          tx.categoryId === budget.categoryId &&
          tx.type === budget.kind &&
          getMonthPrefix(tx.date) <= yearMonth
      )
      .reduce((s, t) => s + t.baseAmount, 0);

    const limitAmount =
      Number(budget.monthlyAmount ?? budget.monthlyLimit) || 0;
    const remaining = limitAmount - actualMonthly;

    const progressRatio = limitAmount > 0 ? actualMonthly / limitAmount : 0;

    const toTargetRemaining =
      typeof budget.targetTotal === 'number'
        ? Math.max(0, budget.targetTotal - cumulativeTotal)
        : null;

    return {
      budget: {
        ...budget,
        monthlyLimit: limitAmount,
      },
      actualMonthly,
      remaining,
      progressRatio,
      cumulativeTotal,
      toTargetRemaining,
    };
  });
}

export function calculateEstimateTotals(
  estimates: MonthlyEstimateGroup[],
  profileId: string
) {
  const list = estimates.filter((g) => g.profileId === profileId);
  let estimatedIncome = 0;
  let estimatedExpense = 0;

  for (const group of list) {
    const groupSum = group.items.reduce((acc, item) => acc + item.amount, 0);
    if (group.kind === 'income') estimatedIncome += groupSum;
    else estimatedExpense += groupSum;
  }

  return {
    estimatedIncome,
    estimatedExpense,
    estimatedNet: estimatedIncome - estimatedExpense,
  };
}

/** หาบัญชีธนาคารต้นทางที่บัตรเดบิตใบนี้เชื่อมอยู่ */
export function resolveLinkedParentAccount(
  account: FinanceAccount,
  accounts: FinanceAccount[]
): FinanceAccount | undefined {
  if (!account.linkedAccountId || account.linkedAccountId === account.id) {
    return undefined;
  }
  return accounts.find(
    (a) =>
      a.id === account.linkedAccountId &&
      a.profileId === account.profileId &&
      !a.archived
  );
}

/** คืนยอดคงเหลือจริงของบัญชี/บัตร (ถ้าเป็นบัตรเดบิตที่เชื่อมบัญชี จะดึงยอดจากบัญชีแม่) */
export function getEffectiveAccountBalance(
  account: FinanceAccount,
  accounts: FinanceAccount[]
): number {
  const parent = resolveLinkedParentAccount(account, accounts);
  return parent ? parent.balance : account.balance;
}

/** แปลงค่าใช้จ่ายตามรอบบิลให้เป็นค่าเฉลี่ยต่อเดือน */
export function getMonthlyEquivalent(
  amount: number,
  cycle: BillingCycle
): number {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  switch (cycle) {
    case 'weekly':
      return (safe * 52) / 12;
    case 'quarterly':
      return safe / 3;
    case 'yearly':
      return safe / 12;
    case 'monthly':
    default:
      return safe;
  }
}

/** เลื่อนวันที่ ISO (YYYY-MM-DD) ไปข้างหน้าตามรอบบิลโดยไม่ล้นวันปลายเดือน */
export function advanceDateByCycle(
  isoDate: string,
  cycle: BillingCycle
): string {
  const match = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();

  const targetDay = base.getDate();

  if (cycle === 'weekly') {
    base.setDate(base.getDate() + 7);
  } else {
    const monthsToAdd =
      cycle === 'yearly' ? 12 : cycle === 'quarterly' ? 3 : 1;
    const nextYear = base.getFullYear();
    const nextMonthIdx = base.getMonth() + monthsToAdd;
    const temp = new Date(nextYear, nextMonthIdx, 1);
    const maxDay = new Date(
      temp.getFullYear(),
      temp.getMonth() + 1,
      0
    ).getDate();
    temp.setDate(Math.min(targetDay, maxDay));
    base.setTime(temp.getTime());
  }

  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** นับจำนวนวันคงเหลือจากวันนี้ถึงวันที่กำหนด */
export function getDaysUntilDate(
  targetIso: string | undefined,
  todayIso?: string
): number | null {
  if (!targetIso || !/^\d{4}-\d{2}-\d{2}$/.test(targetIso)) return null;
  const nowStr =
    todayIso ||
    (() => {
      const n = new Date();
      return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(n.getDate()).padStart(2, '0')}`;
    })();

  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [ny, nm, nd] = nowStr.split('-').map(Number);
  const tUtc = Date.UTC(ty, tm - 1, td);
  const nUtc = Date.UTC(ny, nm - 1, nd);
  return Math.round((tUtc - nUtc) / (1000 * 60 * 60 * 24));
}

/** สรุปข้อมูลหนี้สินและรายการผ่อนของโปรไฟล์ */
export function calculateDebtSummary(
  debts: DebtItem[] | undefined,
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>
) {
  const list = (debts || []).filter((d) => d.profileId === profileId);

  let totalRemainingDebt = 0;
  let netWorthDeductibleDebt = 0;
  let monthlyPaymentTotal = 0;
  let activeCount = 0;
  let paidOffCount = 0;

  for (const debt of list) {
    const remBase = Math.max(
      0,
      convertCurrencyAmount(
        debt.remainingAmount,
        debt.currency,
        baseCurrency,
        ratesToTHB
      )
    );
    const monthlyBase = Math.max(
      0,
      convertCurrencyAmount(
        debt.monthlyPayment,
        debt.currency,
        baseCurrency,
        ratesToTHB
      )
    );

    if (debt.status === 'paid_off' || remBase <= 0.005) {
      paidOffCount += 1;
      continue;
    }

    totalRemainingDebt += remBase;
    if (debt.includeInNetWorth) {
      netWorthDeductibleDebt += remBase;
    }
    if (debt.status === 'active') {
      activeCount += 1;
      monthlyPaymentTotal += monthlyBase;
    }
  }

  return {
    totalRemainingDebt,
    netWorthDeductibleDebt,
    monthlyPaymentTotal,
    activeCount,
    paidOffCount,
  };
}

/** สรุปข้อมูล Subscription (แยก Active / Paused / Inactive) */
export function calculateSubscriptionSummary(
  subscriptions: SubscriptionItem[] | undefined,
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>
) {
  const list = (subscriptions || []).filter((s) => s.profileId === profileId);

  let activeMonthlyTotal = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let inactiveCount = 0;

  for (const sub of list) {
    if (sub.status === 'active') {
      activeCount += 1;
      const monthlyInSubCur = getMonthlyEquivalent(sub.amount, sub.cycle);
      activeMonthlyTotal += convertCurrencyAmount(
        monthlyInSubCur,
        sub.currency,
        baseCurrency,
        ratesToTHB
      );
    } else if (sub.status === 'paused') {
      pausedCount += 1;
    } else {
      inactiveCount += 1;
    }
  }

  return {
    activeMonthlyTotal,
    activeYearlyTotal: activeMonthlyTotal * 12,
    activeCount,
    pausedCount,
    inactiveCount,
  };
}

/** คำนวณยอดแนะนำที่ต้องเติมต่อเดือนสำหรับ Sinking Fund แต่ละกระปุก */
export function calculateSinkingFundMonthlyNeeded(
  fund: SinkingFundItem,
  todayIso?: string
): { remaining: number; monthsLeft: number | null; monthlyNeeded: number | null } {
  const remaining = Math.max(0, fund.targetAmount - fund.savedAmount);
  if (remaining <= 0) {
    return { remaining: 0, monthsLeft: 0, monthlyNeeded: 0 };
  }
  const daysLeft = getDaysUntilDate(fund.targetDate, todayIso);
  if (daysLeft === null) {
    return { remaining, monthsLeft: null, monthlyNeeded: null };
  }
  const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30));
  return {
    remaining,
    monthsLeft,
    monthlyNeeded: remaining / monthsLeft,
  };
}

/** สรุปข้อมูล Sinking Fund รวมของโปรไฟล์ */
export function calculateSinkingFundSummary(
  sinkingFunds: SinkingFundItem[] | undefined,
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>,
  todayIso?: string
) {
  const list = (sinkingFunds || []).filter((f) => f.profileId === profileId);

  let totalSaved = 0;
  let totalTarget = 0;
  let monthlyRecommendedTotal = 0;
  let activeCount = 0;
  let completedCount = 0;

  for (const fund of list) {
    const savedBase = Math.max(
      0,
      convertCurrencyAmount(
        fund.savedAmount,
        fund.currency,
        baseCurrency,
        ratesToTHB
      )
    );
    const targetBase = Math.max(
      0,
      convertCurrencyAmount(
        fund.targetAmount,
        fund.currency,
        baseCurrency,
        ratesToTHB
      )
    );

    totalSaved += savedBase;
    totalTarget += targetBase;

    if (fund.status === 'completed' || fund.savedAmount >= fund.targetAmount) {
      completedCount += 1;
    } else if (fund.status === 'active') {
      activeCount += 1;
      const calc = calculateSinkingFundMonthlyNeeded(fund, todayIso);
      if (calc.monthlyNeeded && calc.monthlyNeeded > 0) {
        monthlyRecommendedTotal += convertCurrencyAmount(
          calc.monthlyNeeded,
          fund.currency,
          baseCurrency,
          ratesToTHB
        );
      }
    }
  }

  return {
    totalSaved,
    totalTarget,
    monthlyRecommendedTotal,
    activeCount,
    completedCount,
  };
}

/** สรุปข้อมูลประกัน (Insurance) รวมของโปรไฟล์ */
export function calculateInsuranceSummary(
  insurances: InsuranceItem[] | undefined,
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>,
  todayIso?: string
) {
  const list = (insurances || []).filter((ins) => ins.profileId === profileId);

  let activeMonthlyReserve = 0;
  let totalCashValueForNetWorth = 0;
  let activeCount = 0;
  let inactiveCount = 0;
  let upcomingWithin30DaysCount = 0;

  for (const ins of list) {
    if (ins.status === 'active') {
      activeCount += 1;
      const monthlyInInsCur = getMonthlyEquivalent(
        ins.premiumAmount,
        ins.cycle
      );
      activeMonthlyReserve += convertCurrencyAmount(
        monthlyInInsCur,
        ins.currency,
        baseCurrency,
        ratesToTHB
      );

      const daysLeft = getDaysUntilDate(ins.renewalDate, todayIso);
      if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) {
        upcomingWithin30DaysCount += 1;
      }
    } else {
      inactiveCount += 1;
    }

    if (
      ins.includeCashValueInNetWorth &&
      typeof ins.cashValue === 'number' &&
      ins.cashValue > 0
    ) {
      totalCashValueForNetWorth += convertCurrencyAmount(
        ins.cashValue,
        ins.currency,
        baseCurrency,
        ratesToTHB
      );
    }
  }

  return {
    activeMonthlyReserve,
    activeYearlyPremium: activeMonthlyReserve * 12,
    totalCashValueForNetWorth,
    activeCount,
    inactiveCount,
    upcomingWithin30DaysCount,
  };
}

/**
 * คำนวณมูลค่าสุทธิรวม (Total Net Worth)
 * = (สินทรัพย์ในบัญชีทั้งหมด - บัตรเครดิต) - หนี้คงเหลือที่เลือกหัก Net Worth + มูลค่าสะสมประกันออมทรัพย์ (ถ้าเปิด)
 * โดยไม่นับซ้ำบัตรเดบิตที่เชื่อมบัญชีธนาคาร
 */
export function calculateAccountNetWorth(
  accounts: FinanceAccount[],
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>,
  debts?: DebtItem[],
  insurances?: InsuranceItem[]
): number {
  const activeAccounts = accounts.filter(
    (acc) => acc.profileId === profileId && !acc.archived
  );

  const accountsNet = activeAccounts.reduce((sum, acc) => {
    if (resolveLinkedParentAccount(acc, activeAccounts)) {
      return sum;
    }

    const converted = convertCurrencyAmount(
      acc.balance,
      acc.currency,
      baseCurrency,
      ratesToTHB
    );
    if (acc.kind === 'credit_card') {
      return sum - Math.max(0, converted);
    }
    return sum + converted;
  }, 0);

  const debtSummary = calculateDebtSummary(
    debts,
    profileId,
    baseCurrency,
    ratesToTHB
  );

  const insuranceSummary = calculateInsuranceSummary(
    insurances,
    profileId,
    baseCurrency,
    ratesToTHB
  );

  return (
    accountsNet -
    debtSummary.netWorthDeductibleDebt +
    insuranceSummary.totalCashValueForNetWorth
  );
}

/**
 * คำนวณยอดเงินคงเหลือรวมพร้อมใช้ทั้งหมด (ไม่รวมบัตรเครดิต และไม่นับซ้ำบัตรเดบิตที่เชื่อมบัญชี)
 */
export function calculateLiquidBalanceTotal(
  accounts: FinanceAccount[],
  profileId: string,
  baseCurrency: string,
  ratesToTHB: Record<string, number>
): { total: number; countedAccountsCount: number } {
  const activeAccounts = accounts.filter(
    (acc) => acc.profileId === profileId && !acc.archived
  );

  let total = 0;
  let countedAccountsCount = 0;

  for (const acc of activeAccounts) {
    if (acc.kind === 'credit_card') continue;
    if (resolveLinkedParentAccount(acc, activeAccounts)) continue;

    const converted = convertCurrencyAmount(
      acc.balance,
      acc.currency,
      baseCurrency,
      ratesToTHB
    );
    total += converted;
    countedAccountsCount += 1;
  }

  return { total, countedAccountsCount };
}