import React, { useMemo, useState } from 'react';
import {
  AddCategoryBudgetModal,
  BudgetDetailModal,
} from '../components/BudgetDetailModal';
import { DropdownSelect } from '../components/DropdownSelect';
import { MiniCalculatorModal } from '../components/MiniCalculatorModal';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { SavingsPlanSection } from '../components/SavingsPlanSection';
import { SmartHelperSection } from '../components/SmartHelperSection';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  BudgetPeriodMode,
  FinanceCategory,
  LanguageCode,
} from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

type BudgetsPageTab = 'budgets' | 'savings' | 'smart_helper';
type BudgetsPeriodChoice = 'monthly' | 'yearly';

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

function getCategoryDisplayName(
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIsoLocal(iso: string): Date {
  const parts = (iso || '').split('-');
  if (parts.length !== 3) return new Date();
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

interface PeriodWindowInfo {
  startIso: string;
  endIso: string;
  label: string;
  remainingDays: number;
}

function resolvePeriodWindow(
  mode: BudgetsPeriodChoice,
  selectedYM: string,
  selectedYear: string,
  todayIso: string,
  lang: LanguageCode
): PeriodWindowInfo {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const todayDate = parseIsoLocal(todayIso);
  todayDate.setHours(0, 0, 0, 0);

  if (mode === 'yearly') {
    const yr = Number(selectedYear) || todayDate.getFullYear();
    const startDate = new Date(yr, 0, 1);
    const endDate = new Date(yr, 11, 31);
    const startIso = `${yr}-01-01`;
    const endIso = `${yr}-12-31`;

    let remainingDays = 0;
    if (todayDate <= endDate) {
      const effectiveStart = todayDate > startDate ? todayDate : startDate;
      remainingDays =
        Math.floor(
          (endDate.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24)
        ) + 1;
    }

    return {
      startIso,
      endIso,
      label: lang === 'th' ? `ทั้งปี ${yr}` : `Full Year ${yr}`,
      remainingDays,
    };
  }

  // Monthly mode
  const [yStr, mStr] = (selectedYM || todayIso.slice(0, 7)).split('-');
  const yr = Number(yStr) || todayDate.getFullYear();
  const mo = (Number(mStr) || todayDate.getMonth() + 1) - 1;
  const firstDay = new Date(yr, mo, 1);
  const lastDay = new Date(yr, mo + 1, 0);

  let remainingDays = 0;
  if (todayDate <= lastDay) {
    const effectiveStart = todayDate > firstDay ? todayDate : firstDay;
    remainingDays =
      Math.floor(
        (lastDay.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24)
      ) + 1;
  }

  return {
    startIso: toIsoDate(firstDay),
    endIso: toIsoDate(lastDay),
    label: firstDay.toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
    }),
    remainingDays,
  };
}

export const BudgetsPage: React.FC = () => {
  const {
    state,
    activeProfile,
    selectedYearMonth,
    setSelectedYearMonth,
    setCarryOverEnabled,
    setOverallBudget,
    upsertBudget,
    updateBudget,
    deleteBudget,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  // Top-level Section Tab: 'budgets' | 'savings' | 'smart_helper'
  const [activeTab, setActiveTab] = useState<BudgetsPageTab>('budgets');

  // Budgets & Targets Controls (Monthly / Yearly)
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [periodMode, setPeriodMode] = useState<BudgetsPeriodChoice>('monthly');
  const [selectedYear, setSelectedYear] = useState<string>(
    selectedYearMonth.slice(0, 4) || todayStr.slice(0, 4)
  );

  // Modals in Budgets Tab
  const [addBudgetModalOpen, setAddBudgetModalOpen] = useState<boolean>(false);
  const [overallCalcOpen, setOverallCalcOpen] = useState<boolean>(false);
  const [inspectBudgetId, setInspectBudgetId] = useState<string | null>(null);

  const periodWindow = useMemo(
    () =>
      resolvePeriodWindow(
        periodMode,
        selectedYearMonth,
        selectedYear,
        todayStr,
        lang
      ),
    [periodMode, selectedYearMonth, selectedYear, todayStr, lang]
  );

  const periodScaleFactor = periodMode === 'yearly' ? 12 : 1;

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

  const categoryMap = useMemo(() => {
    const map = new Map<string, FinanceCategory>();
    for (const cat of state.categories || []) {
      map.set(cat.id, cat);
    }
    return map;
  }, [state.categories]);

  const availableCategoriesForKind = useMemo(() => {
    return (state.categories || [])
      .filter(
        (c) =>
          (c.profileId === activeProfile.id || !c.profileId) &&
          c.inUse !== false &&
          (c.type === kind || c.type === 'both' || !c.type)
      )
      .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
  }, [state.categories, activeProfile.id, kind]);

  const profileBudgets = useMemo(
    () =>
      (state.budgets || []).filter(
        (b) => b.profileId === activeProfile.id && b.kind === kind
      ),
    [state.budgets, activeProfile.id, kind]
  );

  const periodTransactions = useMemo(() => {
    return (state.transactions || []).filter(
      (tx) =>
        tx.profileId === activeProfile.id &&
        tx.type === kind &&
        tx.date >= periodWindow.startIso &&
        tx.date <= periodWindow.endIso
    );
  }, [
    state.transactions,
    activeProfile.id,
    kind,
    periodWindow.startIso,
    periodWindow.endIso,
  ]);

  const actualByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodTransactions) {
      map.set(tx.categoryId, (map.get(tx.categoryId) || 0) + tx.baseAmount);
    }
    return map;
  }, [periodTransactions]);

  const sumCategoryMonthlyBudgets = useMemo(
    () =>
      profileBudgets.reduce(
        (sum, b) => sum + (Number(b.monthlyAmount ?? b.monthlyLimit) || 0),
        0
      ),
    [profileBudgets]
  );

  const overallConfig = useMemo(
    () =>
      (state.overallBudgets || []).find(
        (o) => o.profileId === activeProfile.id && o.kind === kind
      ),
    [state.overallBudgets, activeProfile.id, kind]
  );

  const effectiveOverallMonthly =
    overallConfig && overallConfig.monthlyAmount > 0
      ? overallConfig.monthlyAmount
      : sumCategoryMonthlyBudgets;

  const scaledOverallLimit = roundMoney2(
    effectiveOverallMonthly * periodScaleFactor
  );

  const totalActualInPeriod = useMemo(
    () => periodTransactions.reduce((sum, tx) => sum + tx.baseAmount, 0),
    [periodTransactions]
  );

  const overallDiff = roundMoney2(scaledOverallLimit - totalActualInPeriod);
  const overallExceeded = kind === 'expense' && overallDiff < 0;
  const overallRatio =
    scaledOverallLimit > 0 ? totalActualInPeriod / scaledOverallLimit : 0;
  const overallPct = Math.round(overallRatio * 100);
  const overallClamped = Math.min(1, Math.max(0, overallRatio));

  const dailySafeAvg =
    periodWindow.remainingDays > 0
      ? roundMoney2(Math.max(0, overallDiff) / periodWindow.remainingDays)
      : 0;

  const showSmartSyncBanner =
    Boolean(overallConfig && overallConfig.monthlyAmount > 0) &&
    sumCategoryMonthlyBudgets > 0 &&
    Math.abs(overallConfig!.monthlyAmount - sumCategoryMonthlyBudgets) >= 1;

  const inspectedBudget = useMemo(
    () => profileBudgets.find((b) => b.id === inspectBudgetId) || null,
    [profileBudgets, inspectBudgetId]
  );

  const inspectedBudgetTransactions = useMemo(() => {
    if (!inspectedBudget) return [];
    return periodTransactions.filter(
      (tx) => tx.categoryId === inspectedBudget.categoryId
    );
  }, [inspectedBudget, periodTransactions]);

  const heroRingRadius = 38;
  const heroRingCircumference = 2 * Math.PI * heroRingRadius;
  const heroRingOffset = heroRingCircumference * (1 - overallClamped);
  const heroRingColor = overallExceeded
    ? '#E11D48'
    : kind === 'income'
    ? '#16A34A'
    : '#18181B';

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* ==================== 1. TOP PAGE HEADER & 3-MODE SWITCHER ==================== */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-[28px] bg-white p-4 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl tracking-tight text-[#18181B]">
                {lang === 'th' ? 'งบประมาณ & เป้าหมาย' : 'Budgets & Targets'}
              </h1>
              <p className="text-xs text-[#71717A] mt-0.5">
                {lang === 'th'
                  ? 'วางแผนงบรายจ่าย เป้าหมายรายรับ แผนออมเงิน และผู้ช่วยวิเคราะห์อัจฉริยะ'
                  : 'Budgets, income targets, savings plans & smart behavior helper'}
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() =>
                  setCarryOverEnabled(!activeProfile.carryOverEnabled)
                }
                className={`rounded-full px-3.5 py-2 text-xs transition cursor-pointer ${
                  activeProfile.carryOverEnabled
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F7F7F6] text-[#71717A] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                }`}
              >
                {t(lang, 'carryOver')}:{' '}
                {activeProfile.carryOverEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* 3-Tab Segmented Switcher: Budgets | Savings Plan | Smart Helper */}
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F3F3F1] p-1 ring-1 ring-[#18181B]/6">
            <button
              type="button"
              onClick={() => setActiveTab('budgets')}
              className={`rounded-xl py-2 px-2 text-xs transition cursor-pointer truncate ${
                activeTab === 'budgets'
                  ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'งบ & เป้าหมาย' : 'Budgets'}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('savings')}
              className={`rounded-xl py-2 px-2 text-xs transition cursor-pointer truncate ${
                activeTab === 'savings'
                  ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'แผนออมเงิน' : 'Savings Plan'}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('smart_helper')}
              className={`rounded-xl py-2 px-2 text-xs transition cursor-pointer truncate ${
                activeTab === 'smart_helper'
                  ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? '✦ Smart Helper' : '✦ Smart Helper'}
            </button>
          </div>
        </div>
      </SmoothReveal>

      {/* ==================== TAB 1: BUDGETS & TARGETS ==================== */}
      {activeTab === 'budgets' && (
        <>
          {/* Filter Bar: Expense / Income + Monthly / Yearly + Date Picker */}
          <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
            <div className="rounded-[26px] bg-white p-3.5 sm:px-5 sm:py-4 ring-1 ring-[#18181B]/8 flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Left: Expense Budget vs Income Target */}
              <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 self-start">
                {(['expense', 'income'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`rounded-xl px-4 py-1.5 text-xs transition cursor-pointer ${
                      kind === k
                        ? 'bg-[#18181B] text-white shadow-2xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {k === 'expense'
                      ? lang === 'th'
                        ? 'งบรายจ่าย'
                        : 'Budget'
                      : lang === 'th'
                      ? 'เป้ารายรับ'
                      : 'Target'}
                  </button>
                ))}
              </div>

              {/* Right: Period Mode (Monthly / Yearly) + Period Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1">
                  {(
                    [
                      {
                        id: 'monthly',
                        label: lang === 'th' ? 'รายเดือน' : 'Monthly',
                      },
                      {
                        id: 'yearly',
                        label: lang === 'th' ? 'รายปี' : 'Yearly',
                      },
                    ] as Array<{ id: BudgetsPeriodChoice; label: string }>
                  ).map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPeriodMode(pm.id)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs transition cursor-pointer ${
                        periodMode === pm.id
                          ? 'bg-white text-[#18181B] shadow-2xs ring-1 ring-[#18181B]/8'
                          : 'text-[#71717A] hover:text-[#18181B]'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                {periodMode === 'monthly' ? (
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
          </SmoothReveal>

          {/* Hero Overall Budget Summary Frosted Card */}
          <SmoothReveal delayMs={getStaggerDelay(2)} immediate>
            <section className="gf-frosted rounded-[28px] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                {/* Left: Overall Ring + Main Figures */}
                <div className="flex items-center gap-4 sm:gap-5">
                  <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 92 92">
                      <circle
                        cx="46"
                        cy="46"
                        r={heroRingRadius}
                        fill="none"
                        stroke="rgba(24,24,27,0.08)"
                        strokeWidth="7"
                      />
                      <circle
                        cx="46"
                        cy="46"
                        r={heroRingRadius}
                        fill="none"
                        stroke={heroRingColor}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={heroRingCircumference}
                        strokeDashoffset={heroRingOffset}
                        style={{ transition: 'stroke-dashoffset 450ms ease' }}
                      />
                    </svg>

                    <div className="absolute text-center tabular-nums">
                      <span className="text-sm text-[#18181B]">
                        {overallPct}%
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0 tabular-nums">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-[#52525B]">
                        {kind === 'expense'
                          ? lang === 'th'
                            ? 'งบรวม'
                            : 'Total Budget'
                          : lang === 'th'
                          ? 'เป้ารายรับรวม'
                          : 'Total Target'}{' '}
                        · {periodWindow.label}
                      </span>
                    </div>

                    {/* Tappable Overall Budget Amount -> Opens Mini Calculator */}
                    <button
                      type="button"
                      onClick={() => setOverallCalcOpen(true)}
                      title={
                        lang === 'th'
                          ? 'แตะเพื่อแก้ไขงบรวมด้วยเครื่องคิดเลข'
                          : 'Tap to edit overall budget via calculator'
                      }
                      className="group inline-flex items-baseline gap-2 text-left cursor-pointer"
                    >
                      <span className="text-2xl sm:text-3xl text-[#18181B] tracking-tight group-hover:opacity-75 transition">
                        {formatMoney(scaledOverallLimit, currency, locale)}
                      </span>
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-[#52525B] ring-1 ring-[#18181B]/10 group-hover:bg-white">
                        ✎ {lang === 'th' ? 'แก้งบ' : 'Edit'}
                      </span>
                    </button>

                    <p className="text-xs text-[#52525B]">
                      {kind === 'expense'
                        ? lang === 'th'
                          ? 'ใช้ไปแล้ว'
                          : 'Spent'
                        : lang === 'th'
                        ? 'รับจริงแล้ว'
                        : 'Earned'}
                      :{' '}
                      <span className="text-[#18181B]">
                        {formatMoney(totalActualInPeriod, currency, locale)}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Right: Remaining / Exceeded + Daily Safe Average Pills */}
                <div className="grid grid-cols-2 sm:grid-cols-1 gap-2.5 sm:min-w-[195px] tabular-nums">
                  <div className="rounded-2xl bg-white/85 px-3.5 py-2.5 ring-1 ring-[#18181B]/8">
                    <p className="text-[11px] text-[#71717A]">
                      {overallExceeded
                        ? lang === 'th'
                          ? 'เกินงบรวม'
                          : 'Exceeded'
                        : kind === 'income'
                        ? lang === 'th'
                          ? 'อีกเท่าไหร่ถึงเป้า'
                          : 'To target'
                        : lang === 'th'
                        ? 'คงเหลือให้ใช้'
                        : 'Remaining'}
                    </p>
                    <p
                      className={`text-sm sm:text-base mt-0.5 ${
                        overallExceeded
                          ? 'text-[#E11D48]'
                          : kind === 'income'
                          ? 'text-[#16A34A]'
                          : 'text-[#18181B]'
                      }`}
                    >
                      {formatMoney(Math.abs(overallDiff), currency, locale)}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white/85 px-3.5 py-2.5 ring-1 ring-[#18181B]/8">
                    <p className="text-[11px] text-[#71717A]">
                      {kind === 'expense'
                        ? lang === 'th'
                          ? `เฉลี่ยใช้ได้/วัน (${periodWindow.remainingDays} วัน)`
                          : `Daily safe (${periodWindow.remainingDays}d)`
                        : lang === 'th'
                        ? `เฉลี่ยต้องรับ/วัน (${periodWindow.remainingDays} วัน)`
                        : `Daily pace (${periodWindow.remainingDays}d)`}
                    </p>
                    <p className="text-sm sm:text-base text-[#18181B] mt-0.5">
                      {formatMoney(dailySafeAvg, currency, locale)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Smart Sync Banner when Category Sum != Overall Budget */}
              {showSmartSyncBanner && (
                <div className="rounded-2xl bg-white/90 px-4 py-3 ring-1 ring-[#18181B]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <p className="text-[#52525B] tabular-nums">
                    {lang === 'th'
                      ? `ผลรวมงบรายหมวดคือ ${formatMoney(
                          sumCategoryMonthlyBudgets,
                          currency,
                          locale
                        )}/เดือน ต้องการซิงก์เป็นงบรวมหรือไม่?`
                      : `Category budgets sum to ${formatMoney(
                          sumCategoryMonthlyBudgets,
                          currency,
                          locale
                        )}/mo. Sync as overall budget?`}
                  </p>

                  <button
                    type="button"
                    onClick={() =>
                      setOverallBudget(kind, sumCategoryMonthlyBudgets)
                    }
                    className="gf-tactile-light rounded-xl px-3.5 py-1.5 text-xs text-[#18181B] cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    {lang === 'th' ? 'ซิงก์เป็นงบรวม' : 'Sync Total'}
                  </button>
                </div>
              )}
            </section>
          </SmoothReveal>

          {/* Category Budget / Target Cards Section */}
          <SmoothReveal delayMs={getStaggerDelay(3)}>
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg text-[#18181B]">
                    {kind === 'expense'
                      ? lang === 'th'
                        ? 'งบประมาณแยกตามหมวดหมู่'
                        : 'Category Budgets'
                      : lang === 'th'
                      ? 'เป้าหมายรายรับแยกตามหมวดหมู่'
                      : 'Category Income Targets'}
                  </h2>
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th'
                      ? 'แตะที่การ์ดเพื่อดูรายการธุรกรรมทั้งหมดหรือแก้ไขยอดงบ'
                      : 'Tap any card to inspect transactions or edit limit'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setAddBudgetModalOpen(true)}
                  className="gf-tactile-dark rounded-2xl px-4 py-2 text-xs text-white cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                >
                  <span>+</span>
                  <span>
                    {kind === 'expense'
                      ? lang === 'th'
                        ? 'ตั้งงบหมวด'
                        : 'Add Budget'
                      : lang === 'th'
                      ? 'ตั้งเป้าหมวด'
                      : 'Add Target'}
                  </span>
                </button>
              </div>

              {profileBudgets.length === 0 ? (
                <div className="rounded-[28px] bg-white p-8 ring-1 ring-[#18181B]/8 text-center space-y-3">
                  <p className="text-sm text-[#18181B]">
                    {kind === 'expense'
                      ? lang === 'th'
                        ? 'ยังไม่ได้ตั้งงบประมาณรายหมวดหมู่'
                        : 'No category budgets set yet'
                      : lang === 'th'
                      ? 'ยังไม่ได้ตั้งเป้าหมายรายรับรายหมวดหมู่'
                      : 'No category income targets set yet'}
                  </p>
                  <p className="text-xs text-[#71717A] max-w-md mx-auto">
                    {lang === 'th'
                      ? 'กดปุ่ม "+ ตั้งงบหมวด" ด้านบนเพื่อกำหนดวงเงินรายหมวดด้วยเครื่องคิดเลข'
                      : 'Tap "+ Add Budget" above to set limits per category using the mini calculator.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {profileBudgets.map((b) => {
                    const cat = categoryMap.get(b.categoryId);
                    const catName = getCategoryDisplayName(
                      cat,
                      b.categoryId,
                      lang
                    );
                    const baseMonthly =
                      Number(b.monthlyAmount ?? b.monthlyLimit) || 0;
                    const scaledLimit = roundMoney2(
                      baseMonthly * periodScaleFactor
                    );
                    const actual = actualByCategory.get(b.categoryId) || 0;
                    const diff = roundMoney2(scaledLimit - actual);
                    const isExceeded = kind === 'expense' && diff < 0;
                    const isReached = kind === 'income' && actual >= scaledLimit;

                    const ratio = scaledLimit > 0 ? actual / scaledLimit : 0;
                    const pct = Math.round(ratio * 100);
                    const clamped = Math.min(1, Math.max(0, ratio));

                    const r = 22;
                    const circ = 2 * Math.PI * r;
                    const dashOffset = circ * (1 - clamped);
                    const strokeColor = isExceeded
                      ? '#E11D48'
                      : kind === 'income' || isReached
                      ? '#16A34A'
                      : '#18181B';

                    const catDailySafe =
                      periodWindow.remainingDays > 0
                        ? roundMoney2(
                            Math.max(0, diff) / periodWindow.remainingDays
                          )
                        : 0;

                    return (
                      <div
                        key={b.id}
                        onClick={() => setInspectBudgetId(b.id)}
                        className="rounded-[26px] bg-white p-4 sm:p-5 ring-1 ring-[#18181B]/8 hover:ring-[#18181B]/20 transition cursor-pointer flex flex-col justify-between gap-3.5"
                      >
                        <div className="flex items-center gap-3.5">
                          {/* Mini Ring + Category Icon */}
                          <div className="relative h-14 w-14 shrink-0 flex items-center justify-center">
                            <svg
                              className="h-14 w-14 -rotate-90"
                              viewBox="0 0 56 56"
                            >
                              <circle
                                cx="28"
                                cy="28"
                                r={r}
                                fill="none"
                                stroke="rgba(24,24,27,0.08)"
                                strokeWidth="4.5"
                              />
                              <circle
                                cx="28"
                                cy="28"
                                r={r}
                                fill="none"
                                stroke={strokeColor}
                                strokeWidth="4.5"
                                strokeLinecap="round"
                                strokeDasharray={circ}
                                strokeDashoffset={dashOffset}
                              />
                            </svg>

                            <div className="absolute h-8 w-8 rounded-xl bg-[#F7F7F6] overflow-hidden flex items-center justify-center">
                              {isImageIcon(cat?.iconValue) ? (
                                <img
                                  src={cat!.iconValue}
                                  alt={catName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="text-sm leading-none">
                                  {cat?.iconValue || '•'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Title & Amounts */}
                          <div className="flex-1 min-w-0 tabular-nums">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm text-[#18181B] truncate">
                                {catName}
                              </h3>
                              <span className="text-[11px] text-[#71717A] shrink-0">
                                {pct}%
                              </span>
                            </div>

                            <p className="text-base text-[#18181B] mt-0.5 truncate">
                              {formatMoney(actual, currency, locale)}
                              <span className="text-xs text-[#71717A]">
                                {' '}
                                / {formatMoney(scaledLimit, currency, locale)}
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* Bottom Status Row */}
                        <div className="pt-2.5 border-t border-[#18181B]/6 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                          {isExceeded ? (
                            <span className="rounded-full bg-rose-50 text-[#E11D48] px-2.5 py-0.5">
                              {lang === 'th' ? 'เกินงบ' : 'Exceeded'}{' '}
                              {formatMoney(Math.abs(diff), currency, locale)}
                            </span>
                          ) : kind === 'income' ? (
                            <span className="rounded-full bg-emerald-50 text-[#15803D] px-2.5 py-0.5">
                              {isReached
                                ? lang === 'th'
                                  ? '✓ ถึงเป้าแล้ว'
                                  : '✓ Reached'
                                : `${lang === 'th' ? 'อีก' : 'To go'} ${formatMoney(
                                    Math.max(0, diff),
                                    currency,
                                    locale
                                  )}`}
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#F7F7F6] text-[#18181B] px-2.5 py-0.5">
                              {lang === 'th' ? 'เหลือ' : 'Left'}{' '}
                              {formatMoney(Math.max(0, diff), currency, locale)}
                            </span>
                          )}

                          {kind === 'expense' &&
                            !isExceeded &&
                            periodWindow.remainingDays > 0 && (
                              <span className="text-[#71717A] truncate">
                                ~{formatMoney(catDailySafe, currency, locale)}/
                                {lang === 'th' ? 'วัน' : 'd'}
                              </span>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </SmoothReveal>
        </>
      )}

      {/* ==================== TAB 2: SAVINGS PLAN (MONTHLY / YEARLY + LONG-PRESS ICON) ==================== */}
      {activeTab === 'savings' && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <SavingsPlanSection />
        </SmoothReveal>
      )}

      {/* ==================== TAB 3: SMART HELPER (BEHAVIOR ANALYSIS & TILT CARDS) ==================== */}
      {activeTab === 'smart_helper' && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <SmartHelperSection />
        </SmoothReveal>
      )}

      {/* ==================== MODALS & MINI CALCULATORS ==================== */}
      {/* 1. Overall Monthly Budget Calculator */}
      <MiniCalculatorModal
        open={overallCalcOpen}
        title={
          kind === 'expense'
            ? lang === 'th'
              ? 'ตั้งงบประมาณรวมต่อเดือน'
              : 'Overall Monthly Budget'
            : lang === 'th'
            ? 'ตั้งเป้าหมายรายรับรวมต่อเดือน'
            : 'Overall Monthly Target'
        }
        subtitle={
          lang === 'th'
            ? 'ระบบจะคำนวณสัดส่วนรายปีให้อัตโนมัติ'
            : 'Scales automatically for yearly view'
        }
        initialValue={effectiveOverallMonthly}
        currency={currency}
        lang={lang}
        onConfirm={(nextMonthlyVal) => {
          setOverallBudget(kind, nextMonthlyVal);
        }}
        onClose={() => setOverallCalcOpen(false)}
      />

      {/* 2. Add Category Budget / Target Modal */}
      <AddCategoryBudgetModal
        open={addBudgetModalOpen}
        kind={kind}
        categories={availableCategoriesForKind}
        existingBudgets={profileBudgets}
        currency={currency}
        lang={lang}
        onSave={(payload) => upsertBudget(payload)}
        onClose={() => setAddBudgetModalOpen(false)}
      />

      {/* 3. Category Budget Detail Modal (with Transactions & Mini Calc Edit) */}
      <BudgetDetailModal
        open={inspectedBudget !== null}
        budget={inspectedBudget}
        category={
          inspectedBudget
            ? categoryMap.get(inspectedBudget.categoryId)
            : undefined
        }
        periodMode={periodMode as BudgetPeriodMode}
        periodLabel={periodWindow.label}
        scaledLimit={
          inspectedBudget
            ? roundMoney2(
                (Number(
                  inspectedBudget.monthlyAmount ?? inspectedBudget.monthlyLimit
                ) || 0) * periodScaleFactor
              )
            : 0
        }
        actualAmount={
          inspectedBudget
            ? actualByCategory.get(inspectedBudget.categoryId) || 0
            : 0
        }
        transactions={inspectedBudgetTransactions}
        currency={currency}
        lang={lang}
        onUpdateMonthlyLimit={(budgetId, nextMonthlyAmount) => {
          updateBudget(budgetId, {
            monthlyAmount: nextMonthlyAmount,
            monthlyLimit: nextMonthlyAmount,
          });
        }}
        onDeleteBudget={(budgetId) => deleteBudget(budgetId)}
        onClose={() => setInspectBudgetId(null)}
      />
    </div>
  );
};

export default BudgetsPage;