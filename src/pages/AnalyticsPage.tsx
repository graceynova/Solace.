import React, { useMemo, useState } from 'react';
import { AnalyticsCharts } from '../components/analytics/AnalyticsCharts';
import { AnalyticsFilterDeck } from '../components/analytics/AnalyticsFilterDeck';
import { AnalyticsKpiStrip } from '../components/analytics/AnalyticsKpiStrip';
import { ComparisonModePanel } from '../components/analytics/ComparisonModePanel';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction } from '../types/finance';
import {
  AnalyticsFilterState,
  buildCategorySlices,
  buildMonthlyIncomeExpenseSeries,
  buildTrendLineSeries,
  calculateAnalyticsKpis,
  filterTransactionsByDateWindow,
  filterTransactionsByDimensions,
  resolveAnalyticsDateWindow,
} from '../utils/analyticsCalc';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

interface AnalyticsPageProps {
  onEditTransaction?: (tx: FinanceTransaction) => void;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  onEditTransaction,
}) => {
  const { state, activeProfile, selectedYearMonth, deleteTransaction } =
    useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  const [selectedActionTx, setSelectedActionTx] =
    useState<FinanceTransaction | null>(null);

  const profileAccounts = useMemo(
    () =>
      (state.accounts || []).filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const profileCategories = useMemo(
    () =>
      (state.categories || []).filter(
        (c) => !c.profileId || c.profileId === activeProfile.id
      ),
    [state.categories, activeProfile.id]
  );

  const initialFilter: AnalyticsFilterState = useMemo(
    () => ({
      rangePreset: 'this_month',
      customStartDate: `${selectedYearMonth}-01`,
      customEndDate: todayStr.startsWith(selectedYearMonth)
        ? todayStr
        : `${selectedYearMonth}-28`,
      type: 'all',
      categoryIds: [],
      accountId: 'all',
      tagId: 'all',
    }),
    [selectedYearMonth, todayStr]
  );

  const [filter, setFilter] = useState<AnalyticsFilterState>(initialFilter);
  const [comparisonMode, setComparisonMode] = useState<boolean>(false);
  const [barMonthsCount, setBarMonthsCount] = useState<6 | 12>(6);
  const [trendMode, setTrendMode] = useState<
    'cumulative_savings' | 'daily_expense'
  >('cumulative_savings');
  const [donutFocusType, setDonutFocusType] = useState<'expense' | 'income'>(
    'expense'
  );
  const [drillCategoryId, setDrillCategoryId] = useState<string | null>(null);

  const handleResetFilter = () => {
    setFilter({
      rangePreset: 'this_month',
      customStartDate: `${selectedYearMonth}-01`,
      customEndDate: todayStr.startsWith(selectedYearMonth)
        ? todayStr
        : `${selectedYearMonth}-28`,
      type: 'all',
      categoryIds: [],
      accountId: 'all',
      tagId: 'all',
    });
    setDrillCategoryId(null);
  };

  // 1. คำนวณช่วงวันที่ปัจจุบันและช่วงก่อนหน้าสำหรับเทียบ Delta
  const windowInfo = useMemo(
    () =>
      resolveAnalyticsDateWindow(
        selectedYearMonth,
        filter.rangePreset,
        filter.customStartDate,
        filter.customEndDate,
        todayStr,
        lang
      ),
    [
      selectedYearMonth,
      filter.rangePreset,
      filter.customStartDate,
      filter.customEndDate,
      todayStr,
      lang,
    ]
  );

  // 2. กรองตามมิติต่างๆ (ประเภท, หมวดหมู่, บัญชี, แท็ก)
  const dimensionFilteredTx = useMemo(
    () =>
      filterTransactionsByDimensions(
        state.transactions || [],
        activeProfile.id,
        filter
      ),
    [state.transactions, activeProfile.id, filter]
  );

  // 3. แยกชุดข้อมูลช่วงปัจจุบัน vs ช่วงก่อนหน้า
  const currentWindowTx = useMemo(
    () =>
      filterTransactionsByDateWindow(
        dimensionFilteredTx,
        windowInfo.startDate,
        windowInfo.endDate
      ),
    [dimensionFilteredTx, windowInfo.startDate, windowInfo.endDate]
  );

  const prevWindowTx = useMemo(
    () =>
      filterTransactionsByDateWindow(
        dimensionFilteredTx,
        windowInfo.prevStartDate,
        windowInfo.prevEndDate
      ),
    [dimensionFilteredTx, windowInfo.prevStartDate, windowInfo.prevEndDate]
  );

  // 4. คำนวณ KPI หลัก 4 ตัว + Period-over-Period + Daily Average vs Budget
  const kpiSummary = useMemo(
    () =>
      calculateAnalyticsKpis({
        currentTx: currentWindowTx,
        prevTx: prevWindowTx,
        budgets: state.budgets || [],
        profileId: activeProfile.id,
        selectedCategoryIds: filter.categoryIds,
        window: windowInfo,
      }),
    [
      currentWindowTx,
      prevWindowTx,
      state.budgets,
      activeProfile.id,
      filter.categoryIds,
      windowInfo,
    ]
  );

  // 5. ชุดข้อมูล Grouped Bar Chart (6-12 เดือน)
  const monthlyBars = useMemo(
    () =>
      buildMonthlyIncomeExpenseSeries(
        dimensionFilteredTx,
        windowInfo.endDate.slice(0, 7),
        barMonthsCount,
        lang
      ),
    [dimensionFilteredTx, windowInfo.endDate, barMonthsCount, lang]
  );

  // 6. ชุดข้อมูล Line / Area Trend Chart
  const trendPoints = useMemo(
    () =>
      buildTrendLineSeries({
        currentTx: currentWindowTx,
        startDate: windowInfo.startDate,
        endDate: windowInfo.endDate,
        mode: trendMode,
        lang,
      }),
    [
      currentWindowTx,
      windowInfo.startDate,
      windowInfo.endDate,
      trendMode,
      lang,
    ]
  );

  // 7. ชุดข้อมูล Donut Chart ตามหมวดหมู่
  const categorySlices = useMemo(
    () =>
      buildCategorySlices({
        currentTx: currentWindowTx,
        prevTx: prevWindowTx,
        categories: profileCategories,
        lang,
        focusType: donutFocusType,
      }),
    [
      currentWindowTx,
      prevWindowTx,
      profileCategories,
      lang,
      donutFocusType,
    ]
  );

  // 8. สรุปตาม Behavior Tags
  const tagBreakdown = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const tx of currentWindowTx) {
      if (tx.type !== 'expense') continue;
      for (const tagId of tx.tagIds || []) {
        const prev = map.get(tagId) || { amount: 0, count: 0 };
        prev.amount += tx.baseAmount;
        prev.count += 1;
        map.set(tagId, prev);
      }
    }

    return Array.from(map.entries())
      .map(([tagId, data]) => {
        const tg = (state.tags || []).find((item) => item.id === tagId);
        return {
          id: tagId,
          name: tg?.name || tagId,
          color: tg?.color || '#18181B',
          amount: data.amount,
          count: data.count,
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [currentWindowTx, state.tags]);

  const selectedModalMeta = useMemo(() => {
    if (!selectedActionTx) {
      return {
        categoryName: '',
        categoryIcon: undefined,
        categoryColor: undefined,
        accountName: '',
      };
    }
    const cat = profileCategories.find(
      (c) => c.id === selectedActionTx.categoryId
    );
    const categoryName =
      selectedActionTx.type === 'transfer'
        ? t(lang, 'transfer')
        : (lang === 'en' && cat?.nameEn ? cat.nameEn : cat?.name) ||
          selectedActionTx.categoryId;
    const acc = profileAccounts.find(
      (a) => a.id === selectedActionTx.accountId
    );

    return {
      categoryName,
      categoryIcon: (cat as any)?.iconValue,
      categoryColor: cat?.color,
      accountName: acc?.name || '',
    };
  }, [selectedActionTx, profileCategories, profileAccounts, lang]);

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Zone 1: Unified 3D Frosted Acrylic Header & Multi-Dimensional Filter Deck */}
      <SmoothReveal
        delayMs={getStaggerDelay(0)}
        immediate
        className="relative z-30"
      >
        <AnalyticsFilterDeck
          profileName={activeProfile.name}
          lang={lang}
          filter={filter}
          onChangeFilter={(next) => {
            setFilter(next);
            setDrillCategoryId(null);
          }}
          onResetFilter={handleResetFilter}
          windowInfo={windowInfo}
          categories={profileCategories}
          accounts={profileAccounts}
          tags={state.tags || []}
          comparisonMode={comparisonMode}
          onToggleComparisonMode={() => setComparisonMode((prev) => !prev)}
        />
      </SmoothReveal>

      {/* Comparison Mode (Analyze 2 Columns & Radar Graph) */}
      {comparisonMode && (
        <SmoothReveal
          delayMs={getStaggerDelay(1)}
          immediate
          className="relative z-20"
        >
          <ComparisonModePanel
            lang={lang}
            currency={currency}
            selectedYearMonth={selectedYearMonth}
            windowInfo={windowInfo}
            dimensionFilteredTx={dimensionFilteredTx}
            currentWindowTx={currentWindowTx}
            categories={profileCategories}
            onClose={() => setComparisonMode(false)}
          />
        </SmoothReveal>
      )}

      {/* Zone 2: 3D Frosted Acrylic KPI Strip */}
      <SmoothReveal
        delayMs={getStaggerDelay(1)}
        immediate
        className="relative z-10"
      >
        <AnalyticsKpiStrip
          kpi={kpiSummary}
          currency={currency}
          lang={lang}
          prevPeriodLabel={windowInfo.prevLabel}
        />
      </SmoothReveal>

      {/* Zone 3: Interactive Charts & Bill Amount Ranking TOP 10 */}
      <SmoothReveal delayMs={getStaggerDelay(2)} className="relative z-0">
        <AnalyticsCharts
          lang={lang}
          currency={currency}
          barMonthsCount={barMonthsCount}
          onChangeBarMonthsCount={setBarMonthsCount}
          monthlyBars={monthlyBars}
          trendMode={trendMode}
          onChangeTrendMode={setTrendMode}
          trendPoints={trendPoints}
          donutFocusType={donutFocusType}
          onChangeDonutFocusType={setDonutFocusType}
          categorySlices={categorySlices}
          drillCategoryId={drillCategoryId}
          onSelectDrillCategory={setDrillCategoryId}
          currentWindowTx={currentWindowTx}
          categories={profileCategories}
          accounts={profileAccounts}
          onSelectTransaction={(tx) => setSelectedActionTx(tx)}
        />
      </SmoothReveal>

      {/* Zone 4: Behavior Tag Breakdown */}
      <SmoothReveal delayMs={getStaggerDelay(3)} className="relative z-0">
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg text-[#18181B]">
                {lang === 'th'
                  ? 'รายจ่ายตามแท็กพฤติกรรม'
                  : 'Spending by Behavior Tag'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'คลิกที่แท็กเพื่อกรองข้อมูลทั้งหน้าตามแท็กนั้นทันที'
                  : 'Click any tag pill to filter the entire analytics view'}
              </p>
            </div>
            <span className="text-xs text-[#71717A] tabular-nums">
              {windowInfo.rangeLabel}
            </span>
          </div>

          {tagBreakdown.length === 0 ? (
            <p className="text-xs text-[#71717A] py-4">
              {lang === 'th'
                ? 'ยังไม่มีการติดแท็กในรายการรายจ่ายช่วงเวลานี้'
                : 'No tagged expenses in this period.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 tabular-nums">
              {tagBreakdown.map((tg) => {
                const isSelected = filter.tagId === tg.id;
                return (
                  <button
                    key={tg.id}
                    type="button"
                    onClick={() =>
                      setFilter((prev) => ({
                        ...prev,
                        tagId: isSelected ? 'all' : tg.id,
                      }))
                    }
                    className={`flex items-center justify-between rounded-2xl px-4 py-2.5 text-xs transition cursor-pointer ring-1 ${
                      isSelected
                        ? 'bg-[#18181B] text-white ring-[#18181B]'
                        : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/6'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <span
                        style={{ backgroundColor: tg.color }}
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                      />
                      <span className="truncate">#{tg.name}</span>
                      <span
                        className={
                          isSelected ? 'text-white/70' : 'text-[#71717A]'
                        }
                      >
                        ({tg.count})
                      </span>
                    </span>
                    <span className="shrink-0">
                      {formatMoney(tg.amount, currency, locale)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </SmoothReveal>

      {/* Pop-up เลือก Edit หรือ Delete เมื่อคลิกที่แถวรายการ */}
      <TransactionRowActionModal
        tx={selectedActionTx}
        lang={lang}
        currency={currency}
        categoryName={selectedModalMeta.categoryName}
        categoryIcon={selectedModalMeta.categoryIcon}
        categoryColor={selectedModalMeta.categoryColor}
        accountName={selectedModalMeta.accountName}
        onClose={() => setSelectedActionTx(null)}
        onEdit={(targetTx) => onEditTransaction?.(targetTx)}
        onDelete={deleteTransaction}
      />
    </div>
  );
};