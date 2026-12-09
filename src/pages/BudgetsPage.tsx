import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DropdownSelect } from '../components/DropdownSelect';
import { MinimalDatePicker } from '../components/MinimalDatePicker';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { useFinance } from '../store/financeStore';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

export const BudgetsPage: React.FC = () => {
  const {
    state,
    activeProfile,
    selectedYearMonth,
    setSelectedYearMonth,
    setCarryOverEnabled,
    addBudget,
    deleteBudget,
    addEstimateGroup,
    addEstimateItem,
    deleteEstimateItem,
    deleteEstimateGroup,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;

  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [categoryId, setCategoryId] = useState<string>(
    state.categories[0]?.id ?? ''
  );
  const [monthlyAmountStr, setMonthlyAmountStr] = useState<string>('');
  const [targetTotalStr, setTargetTotalStr] = useState<string>('');
  const [newGroupTitle, setNewGroupTitle] = useState<string>('');
  const [newGroupKind, setNewGroupKind] = useState<'income' | 'expense'>(
    'expense'
  );
  const [subDrafts, setSubDrafts] = useState<
    Record<string, { label: string; amount: string }>
  >({});

  // Refs สำหรับแสงสะท้อนบนการ์ด 3D Frosted Acrylic ของ Monthly Estimate (GPU-only ไม่กระตุก)
  const estimateCardRef = useRef<HTMLDivElement | null>(null);
  const estimateGlareRef = useRef<HTMLDivElement | null>(null);
  const estimateBoundsRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const estimateRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (estimateRafRef.current !== null) {
        window.cancelAnimationFrame(estimateRafRef.current);
      }
    };
  }, []);

  const handleEstimateMouseEnter = () => {
    const el = estimateCardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    estimateBoundsRef.current = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (estimateGlareRef.current) {
      estimateGlareRef.current.style.opacity = '0.8';
    }
  };

  const handleEstimateMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const glareEl = estimateGlareRef.current;
    if (!glareEl) return;

    let bounds = estimateBoundsRef.current;
    if (!bounds && estimateCardRef.current) {
      const rect = estimateCardRef.current.getBoundingClientRect();
      bounds = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      estimateBoundsRef.current = bounds;
    }
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;

    const relX = e.clientX - bounds.left;
    const relY = e.clientY - bounds.top;

    if (estimateRafRef.current !== null) {
      window.cancelAnimationFrame(estimateRafRef.current);
    }

    estimateRafRef.current = window.requestAnimationFrame(() => {
      if (!estimateGlareRef.current) return;
      estimateGlareRef.current.style.transform = `translate3d(${relX.toFixed(
        1
      )}px, ${relY.toFixed(1)}px, 0)`;
    });
  };

  const handleEstimateMouseLeave = () => {
    if (estimateRafRef.current !== null) {
      window.cancelAnimationFrame(estimateRafRef.current);
      estimateRafRef.current = null;
    }
    estimateBoundsRef.current = null;
    if (estimateGlareRef.current) {
      estimateGlareRef.current.style.opacity = '0';
    }
  };

  const filteredCategories = useMemo(
    () =>
      state.categories.filter(
        (c) => c.type === kind || c.type === 'both' || !c.type
      ),
    [state.categories, kind]
  );

  const activeCategoryId = useMemo(() => {
    if (categoryId && filteredCategories.some((c) => c.id === categoryId)) {
      return categoryId;
    }
    return filteredCategories[0]?.id ?? state.categories[0]?.id ?? '';
  }, [categoryId, filteredCategories, state.categories]);

  const monthBudgets = useMemo(
    () =>
      state.budgets.filter(
        (b) => b.profileId === activeProfile.id && b.kind === kind
      ),
    [state.budgets, activeProfile.id, kind]
  );

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      if (!tx.date.startsWith(`${selectedYearMonth}-`)) continue;
      if (tx.type !== kind) continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) || 0) + tx.baseAmount);
    }
    return map;
  }, [state.transactions, activeProfile.id, selectedYearMonth, kind]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.categories) {
      map.set(c.id, lang === 'en' && c.nameEn ? c.nameEn : c.name);
    }
    return map;
  }, [state.categories, lang]);

  const profileEstimates = useMemo(
    () => state.estimates.filter((g) => g.profileId === activeProfile.id),
    [state.estimates, activeProfile.id]
  );

  const totalBudgetSum = useMemo(
    () =>
      monthBudgets.reduce((sum, b) => sum + (Number(b.monthlyAmount) || 0), 0),
    [monthBudgets]
  );

  const totalActualSum = useMemo(
    () =>
      monthBudgets.reduce(
        (sum, b) => sum + (spentByCategory.get(b.categoryId) || 0),
        0
      ),
    [monthBudgets, spentByCategory]
  );

  const totalEstimateAmount = useMemo(
    () =>
      profileEstimates.reduce(
        (sum, grp) =>
          sum +
          grp.items.reduce((acc, it) => acc + (Number(it.amount) || 0), 0),
        0
      ),
    [profileEstimates]
  );

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const numericLimit = Number(monthlyAmountStr);
    if (
      !activeCategoryId ||
      !Number.isFinite(numericLimit) ||
      numericLimit <= 0
    ) {
      return;
    }
    const parsedTarget = Number(targetTotalStr);
    addBudget({
      categoryId: activeCategoryId,
      kind,
      monthlyAmount: numericLimit,
      targetTotal:
        Number.isFinite(parsedTarget) && parsedTarget > 0
          ? parsedTarget
          : undefined,
    });
    setMonthlyAmountStr('');
    setTargetTotalStr('');
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupTitle.trim();
    if (!trimmed) return;
    addEstimateGroup(trimmed, newGroupKind);
    setNewGroupTitle('');
  };

  const handleAddSubItem = (groupId: string) => {
    const draft = subDrafts[groupId] || { label: '', amount: '' };
    const cleanLabel = draft.label.trim();
    const amt = Number(draft.amount);
    if (!cleanLabel || !Number.isFinite(amt) || amt <= 0) return;
    addEstimateItem(groupId, cleanLabel, amt);
    setSubDrafts((prev) => ({
      ...prev,
      [groupId]: { label: '', amount: '' },
    }));
  };

  const pageTitle =
    lang === 'th' ? 'งบประมาณและเป้าหมาย' : 'Budgets & Targets';
  const totalBudgetLabel = lang === 'th' ? 'งบประมาณรวม' : 'Total Budget';
  const totalActualLabel = lang === 'th' ? 'ใช้จ่ายจริงรวม' : 'Total Actual';
  const budgetKindLabel = lang === 'th' ? 'งบประมาณ' : 'Budget';
  const targetKindLabel = lang === 'th' ? 'เป้าหมาย' : 'Target';

  // พื้นผิว 3D Frosted Acrylic Card แบบนิ่งคมชัด ไม่มี perspective เอียง
  const frostedAcrylicEstimateStyle: React.CSSProperties = {
    background: `
      radial-gradient(85% 70% at 10% 12%, rgba(215, 242, 238, 0.52) 0%, transparent 58%),
      radial-gradient(85% 70% at 90% 88%, rgba(248, 226, 230, 0.44) 0%, transparent 58%),
      rgba(255, 255, 255, 0.84)
    `,
    backdropFilter: 'blur(14px) saturate(135%)',
    WebkitBackdropFilter: 'blur(14px) saturate(135%)',
    boxShadow: `
      0 0 0 1px rgba(24, 24, 27, 0.06),
      0 20px 42px -16px rgba(24, 24, 27, 0.14),
      0 4px 0 0 rgba(255, 255, 255, 0.88),
      inset 0 2px 1.5px rgba(255, 255, 255, 0.98),
      inset 1.5px 0 1px rgba(255, 255, 255, 0.85),
      inset 0 -3px 5px rgba(24, 24, 27, 0.04)
    `,
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {pageTitle}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
              {totalBudgetLabel}:{' '}
              {formatMoney(totalBudgetSum, currency, locale)} •{' '}
              {totalActualLabel}: {formatMoney(totalActualSum, currency, locale)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-36">
              <MinimalDatePicker
                value={selectedYearMonth}
                onChange={(nextYM) => {
                  if (nextYM) setSelectedYearMonth(nextYM);
                }}
                mode="month"
                lang={lang}
                align="right"
                ariaLabel="Select month"
                buttonClassName="bg-[#F7F7F6]"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setCarryOverEnabled(!activeProfile.carryOverEnabled)
              }
              className={`rounded-2xl px-3.5 py-2 text-xs cursor-pointer ${
                activeProfile.carryOverEnabled
                  ? 'gf-tactile-dark'
                  : 'gf-tactile-light'
              }`}
            >
              {t(lang, 'carryOver')}:{' '}
              {activeProfile.carryOverEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </SmoothReveal>

      {/* Set Budget or Target Form */}
      <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg text-[#18181B]">
              {lang === 'th'
                ? 'กำหนดงบประมาณ (Expense) หรือเป้าหมาย (Income)'
                : 'Set Budget or Target'}
            </h2>

            <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1">
              {(['expense', 'income'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs transition cursor-pointer ${
                    kind === k
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {k === 'expense' ? budgetKindLabel : targetKindLabel}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSaveBudget}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
          >
            <div className="sm:col-span-4">
              <DropdownSelect
                value={activeCategoryId}
                onChange={(val) => setCategoryId(val)}
                ariaLabel="Category"
                options={filteredCategories.map((c) => ({
                  value: c.id,
                  label: lang === 'en' && c.nameEn ? c.nameEn : c.name,
                }))}
              />
            </div>

            <input
              type="number"
              step="any"
              min="0"
              required
              value={monthlyAmountStr}
              onChange={(e) => setMonthlyAmountStr(e.target.value)}
              placeholder={
                lang === 'th' ? 'วงเงิน / เป้าหมายต่อเดือน' : 'Monthly amount'
              }
              className="sm:col-span-3 rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
            />

            <input
              type="number"
              step="any"
              min="0"
              value={targetTotalStr}
              onChange={(e) => setTargetTotalStr(e.target.value)}
              placeholder={
                lang === 'th' ? 'ยอดรวมเป้าหมาย (ถ้ามี)' : 'Target total (opt)'
              }
              className="sm:col-span-3 rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
            />

            <button
              type="submit"
              className="sm:col-span-2 rounded-2xl gf-tactile-dark px-4 py-2.5 text-xs cursor-pointer"
            >
              {lang === 'th' ? 'บันทึก' : 'Save'}
            </button>
          </form>
        </section>
      </SmoothReveal>

      {/* Active Budget / Target Cards */}
      <SmoothReveal delayMs={getStaggerDelay(2)}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
          {monthBudgets.map((b) => {
            const actual = spentByCategory.get(b.categoryId) || 0;
            const limit = Number(b.monthlyAmount) || 0;
            const pct =
              limit > 0 ? Math.min(100, Math.round((actual / limit) * 100)) : 0;
            const remaining = limit - actual;

            return (
              <div
                key={b.id}
                className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-[#18181B]">
                      {categoryNameMap.get(b.categoryId) || b.categoryId}
                    </p>
                    <p className="text-xs text-[#71717A]">
                      {b.kind === 'income' ? targetKindLabel : budgetKindLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteBudget(b.id)}
                    className="text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-[#18181B]">
                    {formatMoney(actual, currency, locale)} /{' '}
                    {formatMoney(limit, currency, locale)}
                  </span>
                  <span className="text-[#71717A]">{pct}%</span>
                </div>

                <div className="h-2 w-full rounded-full bg-[#F7F7F6] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      b.kind === 'expense' && remaining < 0
                        ? 'bg-[#E11D48]'
                        : 'bg-[#18181B]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <p className="text-xs text-[#71717A]">
                  {b.kind === 'expense'
                    ? remaining >= 0
                      ? `${
                          lang === 'th' ? 'เหลืองบอีก' : 'Remaining'
                        }: ${formatMoney(remaining, currency, locale)}`
                      : `${
                          lang === 'th' ? 'เกินงบ' : 'Over budget'
                        }: ${formatMoney(Math.abs(remaining), currency, locale)}`
                    : `${
                        lang === 'th' ? 'อีกเท่าไหร่ถึงเป้า' : 'To target'
                      }: ${formatMoney(Math.max(0, remaining), currency, locale)}`}
                </p>
              </div>
            );
          })}
        </div>
      </SmoothReveal>

      {/* Monthly Estimate: 3D Frosted Acrylic Card (No Mascot, No Perspective) */}
      <SmoothReveal delayMs={getStaggerDelay(3)}>
        <section
          ref={estimateCardRef}
          onMouseEnter={handleEstimateMouseEnter}
          onMouseMove={handleEstimateMouseMove}
          onMouseLeave={handleEstimateMouseLeave}
          style={frostedAcrylicEstimateStyle}
          className="relative w-full rounded-[32px] border border-white/95 p-5 sm:p-7 space-y-5"
        >
          {/* ชั้นแสงสะท้อนนุ่มๆ ผ่าน GPU translate3d */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px]"
          >
            <div
              ref={estimateGlareRef}
              style={{
                position: 'absolute',
                left: '-200px',
                top: '-200px',
                width: '400px',
                height: '400px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 45%, transparent 72%)',
                opacity: 0,
                transition: 'opacity 220ms ease',
                willChange: 'transform, opacity',
              }}
            />
          </div>

          <div className="relative z-10 space-y-5">
            {/* Header ของการ์ด Monthly Estimate */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#18181B]/8">
              <div className="space-y-0.5">
                <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                  {lang === 'th' ? 'วางแผนรายเดือน' : 'MONTHLY PLANNER'}
                </span>
                <div className="flex flex-wrap items-baseline gap-3">
                  <h2 className="text-xl sm:text-2xl tracking-tight text-[#18181B]">
                    {lang === 'th' ? 'ประมาณการรายเดือน' : 'Monthly Estimate'}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-0.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/8 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] tabular-nums">
                    <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                    <span>
                      {lang === 'th' ? 'ยอดรวม' : 'Total'}{' '}
                      {formatMoney(totalEstimateAmount, currency, locale)}
                    </span>
                  </span>
                </div>
              </div>

              <span className="rounded-full bg-white/85 px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/8 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] tabular-nums">
                {selectedYearMonth}
              </span>
            </div>

            {/* แถบสร้างหมวดหลักใหม่ (Category Group Bar) */}
            <form
              onSubmit={handleCreateGroup}
              style={{
                boxShadow:
                  'inset 0 1.5px 1px rgba(255,255,255,0.95), 0 4px 12px -6px rgba(24,24,27,0.06)',
              }}
              className="rounded-2xl bg-white/70 p-3.5 ring-1 ring-white/90 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
            >
              <span className="sm:col-span-3 text-xs text-[#52525B] px-1">
                {lang === 'th' ? 'เพิ่มหมวดหลัก' : 'New Category Group'}
              </span>

              <input
                type="text"
                required
                value={newGroupTitle}
                onChange={(e) => setNewGroupTitle(e.target.value)}
                placeholder={
                  lang === 'th'
                    ? 'เช่น บิลรายเดือน / เงินเดือน'
                    : 'e.g. Monthly bills / Salary'
                }
                className="sm:col-span-5 rounded-xl bg-white/90 focus:bg-white px-3.5 py-2 text-xs text-[#18181B] placeholder:text-[#8E8E93] ring-1 ring-[#18181B]/8 focus:outline-none transition"
              />

              <div className="sm:col-span-2">
                <DropdownSelect
                  value={newGroupKind}
                  onChange={(val) =>
                    setNewGroupKind(val === 'income' ? 'income' : 'expense')
                  }
                  ariaLabel="Estimate Type"
                  options={[
                    { value: 'expense', label: t(lang, 'expense') },
                    { value: 'income', label: t(lang, 'income') },
                  ]}
                />
              </div>

              <button
                type="submit"
                className="sm:col-span-2 rounded-xl gf-tactile-light px-3 py-2 text-xs cursor-pointer"
              >
                + {lang === 'th' ? 'เพิ่ม' : 'Add'}
              </button>
            </form>

            {/* รายการกลุ่มหลักและรายการย่อย */}
            {profileEstimates.length === 0 ? (
              <div className="rounded-2xl bg-white/65 ring-1 ring-white/90 p-8 text-center text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'ยังไม่มีรายการประมาณการรายเดือน ลองเพิ่มหมวดหลักด้านบนได้เลยครับ'
                  : 'No monthly estimate groups yet. Create a category group above to start.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {profileEstimates.map((grp) => {
                  const draft = subDrafts[grp.id] || {
                    label: '',
                    amount: '',
                  };
                  const groupTotal = grp.items.reduce(
                    (acc, it) => acc + (Number(it.amount) || 0),
                    0
                  );
                  const isIncomeGroup = grp.kind === 'income';

                  return (
                    <div
                      key={grp.id}
                      style={{
                        boxShadow:
                          'inset 0 1.5px 1px rgba(255,255,255,0.96), 0 8px 20px -10px rgba(24,24,27,0.08)',
                      }}
                      className="rounded-2xl bg-white/75 p-4 ring-1 ring-white/95 flex flex-col justify-between space-y-3.5 tabular-nums"
                    >
                      <div className="space-y-3">
                        {/* หัวกลุ่ม */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`h-7 w-7 rounded-xl flex items-center justify-center text-xs shrink-0 ring-1 ${
                                isIncomeGroup
                                  ? 'bg-emerald-500/12 text-[#15803D] ring-emerald-600/20'
                                  : 'bg-rose-500/12 text-[#BE123C] ring-rose-600/20'
                              }`}
                            >
                              {isIncomeGroup ? '+' : '−'}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm text-[#18181B] truncate">
                                {grp.title}
                              </p>
                              <p className="text-xs text-[#71717A]">
                                {formatMoney(groupTotal, currency, locale)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => deleteEstimateGroup(grp.id)}
                            aria-label={`Delete ${grp.title}`}
                            className="h-7 w-7 rounded-full bg-white/90 hover:bg-rose-50 text-xs text-[#71717A] hover:text-[#E11D48] flex items-center justify-center ring-1 ring-[#18181B]/8 transition cursor-pointer shrink-0"
                          >
                            ✕
                          </button>
                        </div>

                        {/* รายการย่อย */}
                        {grp.items.length > 0 && (
                          <div className="divide-y divide-[#18181B]/6 rounded-xl bg-white/90 px-3.5 ring-1 ring-[#18181B]/6">
                            {grp.items.map((sub) => (
                              <div
                                key={sub.id}
                                className="py-2.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-[#18181B] truncate">
                                  {sub.label}
                                </span>
                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="text-[#18181B]">
                                    {formatMoney(sub.amount, currency, locale)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      deleteEstimateItem(grp.id, sub.id)
                                    }
                                    aria-label={`Remove ${sub.label}`}
                                    className="text-[#71717A] hover:text-[#E11D48] transition cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* แถบเพิ่มรายการย่อย */}
                      <div className="grid grid-cols-12 gap-2 pt-1">
                        <input
                          type="text"
                          value={draft.label}
                          onChange={(e) =>
                            setSubDrafts((prev) => ({
                              ...prev,
                              [grp.id]: { ...draft, label: e.target.value },
                            }))
                          }
                          placeholder={
                            lang === 'th' ? 'ชื่อรายการย่อย' : 'Sub-item name'
                          }
                          className="col-span-6 rounded-xl bg-white/95 focus:bg-white px-3 py-2 text-xs text-[#18181B] placeholder:text-[#8E8E93] ring-1 ring-[#18181B]/8 focus:outline-none"
                        />

                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={draft.amount}
                          onChange={(e) =>
                            setSubDrafts((prev) => ({
                              ...prev,
                              [grp.id]: { ...draft, amount: e.target.value },
                            }))
                          }
                          placeholder="0.00"
                          className="col-span-4 rounded-xl bg-white/95 focus:bg-white px-3 py-2 text-xs text-[#18181B] placeholder:text-[#8E8E93] ring-1 ring-[#18181B]/8 focus:outline-none"
                        />

                        <button
                          type="button"
                          onClick={() => handleAddSubItem(grp.id)}
                          className="col-span-2 rounded-xl gf-tactile-light py-2 text-xs cursor-pointer text-center"
                        >
                          + {lang === 'th' ? 'เพิ่ม' : 'Add'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ปุ่มเสร็จสิ้นด้านล่าง */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  if (newGroupTitle.trim()) {
                    addEstimateGroup(newGroupTitle.trim(), newGroupKind);
                    setNewGroupTitle('');
                  }
                }}
                className="w-full rounded-full gf-tactile-dark py-3 text-xs tracking-wide cursor-pointer"
              >
                {lang === 'th' ? 'เสร็จสิ้น' : 'Done'}
              </button>
            </div>
          </div>
        </section>
      </SmoothReveal>
    </div>
  );
};