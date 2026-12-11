import React, { useMemo, useState } from 'react';
import { DebtTab } from '../components/commitments/DebtTab';
import { InsuranceTab } from '../components/commitments/InsuranceTab';
import { SinkingFundTab } from '../components/commitments/SinkingFundTab';
import { SubscriptionTab } from '../components/commitments/SubscriptionTab';
import { DotMatrixMoney } from '../components/DotMatrixMoney';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  calculateAccountNetWorth,
  calculateDebtSummary,
  calculateInsuranceSummary,
  calculateLiquidBalanceTotal,
  calculateSinkingFundSummary,
  calculateSubscriptionSummary,
  formatMoney,
} from '../utils/financeCalc';
import { getStaggerDelay } from '../utils/motion';

type CommitmentTabKey = 'debts' | 'subscriptions' | 'sinking_funds' | 'insurance';

export const CommitmentsPage: React.FC = () => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const [activeTab, setActiveTab] = useState<CommitmentTabKey>('debts');

  const debtSummary = useMemo(
    () =>
      calculateDebtSummary(
        state.debts,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB
      ),
    [state.debts, activeProfile.id, currency, state.exchangeRatesToTHB]
  );

  const subSummary = useMemo(
    () =>
      calculateSubscriptionSummary(
        state.subscriptions,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB
      ),
    [state.subscriptions, activeProfile.id, currency, state.exchangeRatesToTHB]
  );

  const fundSummary = useMemo(
    () =>
      calculateSinkingFundSummary(
        state.sinkingFunds,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB,
        todayIso
      ),
    [
      state.sinkingFunds,
      activeProfile.id,
      currency,
      state.exchangeRatesToTHB,
      todayIso,
    ]
  );

  const insSummary = useMemo(
    () =>
      calculateInsuranceSummary(
        state.insurances,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB,
        todayIso
      ),
    [
      state.insurances,
      activeProfile.id,
      currency,
      state.exchangeRatesToTHB,
      todayIso,
    ]
  );

  const liquidBalance = useMemo(
    () =>
      calculateLiquidBalanceTotal(
        state.accounts,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB
      ),
    [state.accounts, activeProfile.id, currency, state.exchangeRatesToTHB]
  );

  const totalNetWorth = useMemo(
    () =>
      calculateAccountNetWorth(
        state.accounts,
        activeProfile.id,
        currency,
        state.exchangeRatesToTHB,
        state.debts,
        state.insurances
      ),
    [
      state.accounts,
      activeProfile.id,
      currency,
      state.exchangeRatesToTHB,
      state.debts,
      state.insurances,
    ]
  );

  const totalMonthlyPlannedOutflow =
    debtSummary.monthlyPaymentTotal +
    subSummary.activeMonthlyTotal +
    insSummary.activeMonthlyReserve +
    fundSummary.monthlyRecommendedTotal;

  const tabs: Array<{
    id: CommitmentTabKey;
    labelTh: string;
    labelEn: string;
    count: number;
  }> = [
    {
      id: 'debts',
      labelTh: 'หนี้สิน / ผ่อนของ',
      labelEn: 'Debt & Installments',
      count: debtSummary.activeCount,
    },
    {
      id: 'subscriptions',
      labelTh: 'Subscriptions',
      labelEn: 'Subscriptions',
      count: subSummary.activeCount,
    },
    {
      id: 'sinking_funds',
      labelTh: 'Sinking Fund',
      labelEn: 'Sinking Funds',
      count: fundSummary.activeCount,
    },
    {
      id: 'insurance',
      labelTh: 'ประกัน (Insurance)',
      labelEn: 'Insurance',
      count: insSummary.activeCount,
    },
  ];

  return (
    <div className="space-y-6 pb-28 lg:pb-10">
      {/* Header Card */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {lang === 'th' ? 'หนี้สินและแผนรายจ่าย' : 'Plans & Bills'}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'ติดตามภาระผ่อน, Subscription, กระปุกกันเงิน และประกัน โดยเชื่อมยอดหนี้เข้า Total Net Worth อัตโนมัติ'
                : 'Track debts, active subscriptions, sinking funds & insurance — automatically synced with Total Net Worth.'}
            </p>
          </div>

          {/* Equal-Width Balance vs Net Worth Cards (รองรับตัวเลขหลักล้านเห็นครบทุกหลัก) */}
          <div className="grid grid-cols-2 w-full lg:w-auto lg:min-w-[360px] gap-2.5 tabular-nums shrink-0">
            <div className="rounded-2xl bg-[#F7F7F6] px-3 sm:px-4 py-2.5 ring-1 ring-[#18181B]/8 min-w-0 flex flex-col justify-between">
              <p className="text-[10px] uppercase tracking-wider text-[#71717A] truncate">
                {lang === 'th' ? 'เงินสดพร้อมใช้' : 'Total Balance'}
              </p>
              <p
                style={{ fontSize: 'clamp(11.5px, 3.1vw, 15px)' }}
                className="text-[#18181B] mt-1 whitespace-nowrap overflow-x-auto no-scrollbar"
              >
                <DotMatrixMoney
                  value={formatMoney(liquidBalance.total, currency, locale)}
                />
              </p>
            </div>

            <div className="rounded-2xl bg-[#F7F7F6] px-3 sm:px-4 py-2.5 ring-1 ring-[#18181B]/8 min-w-0 flex flex-col justify-between">
              <p className="text-[10px] uppercase tracking-wider text-[#71717A] truncate">
                {lang === 'th' ? 'มูลค่าสุทธิ (หักหนี้แล้ว)' : 'Total Net Worth'}
              </p>
              <p
                style={{ fontSize: 'clamp(11.5px, 3.1vw, 15px)' }}
                className="text-[#18181B] mt-1 whitespace-nowrap overflow-x-auto no-scrollbar"
              >
                <DotMatrixMoney
                  value={formatMoney(totalNetWorth, currency, locale)}
                />
              </p>
            </div>
          </div>
        </div>
      </SmoothReveal>

      {/* 4 Frosted Acrylic KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch tabular-nums">
        {/* 1. Remaining Debt */}
        <SmoothReveal
          delayMs={getStaggerDelay(1)}
          immediate
          className="h-full min-w-0"
        >
          <button
            type="button"
            onClick={() => setActiveTab('debts')}
            className={`w-full h-full text-left gf-kpi-frosted rounded-3xl p-5 flex flex-col justify-between space-y-3 transition cursor-pointer ${
              activeTab === 'debts'
                ? 'ring-2 ring-[#18181B]'
                : 'hover:brightness-[0.99]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#52525B]">
                {lang === 'th' ? 'ยอดหนี้คงเหลือรวม' : 'Remaining Debt'}
              </span>
              <span className="rounded-full bg-rose-50 text-[#BE123C] px-2.5 py-0.5 text-[10px] whitespace-nowrap shrink-0">
                {debtSummary.activeCount}{' '}
                {lang === 'th' ? 'รายการ' : 'active'}
              </span>
            </div>

            <div className="text-2xl text-[#18181B] truncate">
              <DotMatrixMoney
                value={formatMoney(
                  debtSummary.totalRemainingDebt,
                  currency,
                  locale
                )}
              />
            </div>

            <div className="text-[11px] text-[#71717A] flex items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
              <span>{lang === 'th' ? 'ค่างวด/เดือน' : 'Monthly'}</span>
              <span className="text-[#18181B]">
                <DotMatrixMoney
                  value={formatMoney(
                    debtSummary.monthlyPaymentTotal,
                    currency,
                    locale
                  )}
                />
              </span>
            </div>
          </button>
        </SmoothReveal>

        {/* 2. Active Subscriptions */}
        <SmoothReveal
          delayMs={getStaggerDelay(2)}
          immediate
          className="h-full min-w-0"
        >
          <button
            type="button"
            onClick={() => setActiveTab('subscriptions')}
            className={`w-full h-full text-left gf-kpi-frosted rounded-3xl p-5 flex flex-col justify-between space-y-3 transition cursor-pointer ${
              activeTab === 'subscriptions'
                ? 'ring-2 ring-[#18181B]'
                : 'hover:brightness-[0.99]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#52525B]">
                {lang === 'th' ? 'Subscriptions / เดือน' : 'Active Subs / mo'}
              </span>
              <span className="rounded-full bg-emerald-50 text-[#15803D] px-2.5 py-0.5 text-[10px] whitespace-nowrap shrink-0">
                {subSummary.activeCount} Active
              </span>
            </div>

            <div className="text-2xl text-[#18181B] truncate">
              <DotMatrixMoney
                value={formatMoney(
                  subSummary.activeMonthlyTotal,
                  currency,
                  locale
                )}
              />
            </div>

            <div className="text-[11px] text-[#71717A] flex items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
              <span>{lang === 'th' ? 'ประมาณการต่อปี' : 'Est. yearly'}</span>
              <span className="text-[#18181B]">
                <DotMatrixMoney
                  value={formatMoney(
                    subSummary.activeYearlyTotal,
                    currency,
                    locale
                  )}
                />
              </span>
            </div>
          </button>
        </SmoothReveal>

        {/* 3. Sinking Funds */}
        <SmoothReveal
          delayMs={getStaggerDelay(3)}
          immediate
          className="h-full min-w-0"
        >
          <button
            type="button"
            onClick={() => setActiveTab('sinking_funds')}
            className={`w-full h-full text-left gf-kpi-frosted rounded-3xl p-5 flex flex-col justify-between space-y-3 transition cursor-pointer ${
              activeTab === 'sinking_funds'
                ? 'ring-2 ring-[#18181B]'
                : 'hover:brightness-[0.99]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#52525B]">
                {lang === 'th' ? 'Sinking Fund สะสม' : 'Sinking Funds'}
              </span>
              <span className="rounded-full bg-sky-50 text-[#0369A1] px-2.5 py-0.5 text-[10px] whitespace-nowrap shrink-0">
                {fundSummary.activeCount}{' '}
                {lang === 'th' ? 'กระปุก' : 'active'}
              </span>
            </div>

            <div className="text-2xl text-[#18181B] truncate">
              <DotMatrixMoney
                value={formatMoney(fundSummary.totalSaved, currency, locale)}
              />
            </div>

            <div className="text-[11px] text-[#71717A] flex items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
              <span>{lang === 'th' ? 'เป้าหมายรวม' : 'Total target'}</span>
              <span className="text-[#18181B]">
                <DotMatrixMoney
                  value={formatMoney(fundSummary.totalTarget, currency, locale)}
                />
              </span>
            </div>
          </button>
        </SmoothReveal>

        {/* 4. Insurance Reserve */}
        <SmoothReveal
          delayMs={getStaggerDelay(4)}
          immediate
          className="h-full min-w-0"
        >
          <button
            type="button"
            onClick={() => setActiveTab('insurance')}
            className={`w-full h-full text-left gf-kpi-frosted rounded-3xl p-5 flex flex-col justify-between space-y-3 transition cursor-pointer ${
              activeTab === 'insurance'
                ? 'ring-2 ring-[#18181B]'
                : 'hover:brightness-[0.99]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#52525B]">
                {lang === 'th' ? 'กันเงินประกัน / เดือน' : 'Insurance / mo'}
              </span>
              <span className="rounded-full bg-amber-50 text-[#B45309] px-2.5 py-0.5 text-[10px] whitespace-nowrap shrink-0">
                {insSummary.activeCount}{' '}
                {lang === 'th' ? 'กรมธรรม์' : 'policies'}
              </span>
            </div>

            <div className="text-2xl text-[#18181B] truncate">
              <DotMatrixMoney
                value={formatMoney(
                  insSummary.activeMonthlyReserve,
                  currency,
                  locale
                )}
              />
            </div>

            <div className="text-[11px] text-[#71717A] flex items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
              <span>
                {insSummary.upcomingWithin30DaysCount > 0
                  ? lang === 'th'
                    ? `ใกล้ต่ออายุ ${insSummary.upcomingWithin30DaysCount} ฉบับ`
                    : `${insSummary.upcomingWithin30DaysCount} renewing soon`
                  : lang === 'th'
                    ? 'เบี้ยรวมต่อปี'
                    : 'Yearly total'}
              </span>
              <span className="text-[#18181B]">
                <DotMatrixMoney
                  value={formatMoney(
                    insSummary.activeYearlyPremium,
                    currency,
                    locale
                  )}
                />
              </span>
            </div>
          </button>
        </SmoothReveal>
      </div>

      {/* Horizontal Scrollable Tactile 4-Tab Bar + Monthly Commitment Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-1">
        <div className="flex flex-nowrap items-center gap-2.5 overflow-x-auto pb-1.5 -mx-1 px-1 no-scrollbar">
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-2xl px-4 py-2 text-xs inline-flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap ${
                  isSelected ? 'gf-tactile-dark' : 'gf-tactile-light'
                }`}
              >
                <span>{lang === 'th' ? tab.labelTh : tab.labelEn}</span>
                {tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-[#F3F3F1] text-[#52525B]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="text-xs text-[#71717A] tabular-nums shrink-0">
          {lang === 'th' ? 'ภาระ+กันเงินเฉลี่ยรวม/เดือน:' : 'Total monthly plan:'}{' '}
          <span className="text-[#18181B] whitespace-nowrap">
            <DotMatrixMoney
              value={formatMoney(totalMonthlyPlannedOutflow, currency, locale)}
            />
          </span>
        </div>
      </div>

      {/* Active Tab Content */}
      <div>
        {activeTab === 'debts' && <DebtTab />}
        {activeTab === 'subscriptions' && <SubscriptionTab />}
        {activeTab === 'sinking_funds' && <SinkingFundTab />}
        {activeTab === 'insurance' && <InsuranceTab />}
      </div>
    </div>
  );
};