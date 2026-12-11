import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BudgetPeriodMode,
  BudgetTarget,
  FinanceCategory,
  FinanceTransaction,
  LanguageCode,
} from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { MiniCalculatorModal } from './MiniCalculatorModal';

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

function formatGroupDateHeader(dateIso: string, lang: LanguageCode): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateIso;
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/* ==================== 1. CATEGORY BUDGET DETAIL MODAL ==================== */

export interface BudgetDetailModalProps {
  open: boolean;
  budget: BudgetTarget | null;
  category?: FinanceCategory;
  periodMode: BudgetPeriodMode;
  periodLabel: string;
  scaledLimit: number;
  actualAmount: number;
  transactions: FinanceTransaction[];
  currency: string;
  lang: LanguageCode;
  onUpdateMonthlyLimit: (budgetId: string, nextMonthlyAmount: number) => void;
  onDeleteBudget: (budgetId: string) => void;
  onClose: () => void;
}

export const BudgetDetailModal: React.FC<BudgetDetailModalProps> = ({
  open,
  budget,
  category,
  periodMode,
  periodLabel,
  scaledLimit,
  actualAmount,
  transactions,
  currency,
  lang,
  onUpdateMonthlyLimit,
  onDeleteBudget,
  onClose,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const [editCalcOpen, setEditCalcOpen] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setEditCalcOpen(false);
    setConfirmDelete(false);
  }, [open, budget?.id]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editCalcOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, editCalcOpen, onClose]);

  const groupedTransactions = useMemo(() => {
    const sorted = [...transactions].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    const groups: Array<{
      date: string;
      subtotal: number;
      items: FinanceTransaction[];
    }> = [];

    for (const tx of sorted) {
      const last = groups[groups.length - 1];
      if (last && last.date === tx.date) {
        last.items.push(tx);
        last.subtotal += tx.baseAmount;
      } else {
        groups.push({
          date: tx.date,
          subtotal: tx.baseAmount,
          items: [tx],
        });
      }
    }
    return groups;
  }, [transactions]);

  if (!open || !budget) return null;

  const isIncomeTarget = budget.kind === 'income';
  const catName = getCategoryDisplayName(category, budget.categoryId, lang);
  const ratio = scaledLimit > 0 ? actualAmount / scaledLimit : 0;
  const pct = Math.round(ratio * 100);
  const clampedProgress = Math.min(1, Math.max(0, ratio));

  const diffAmount = scaledLimit - actualAmount;
  const isExceeded = !isIncomeTarget && diffAmount < 0;
  const isTargetReached = isIncomeTarget && actualAmount >= scaledLimit;

  const ringRadius = 30;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - clampedProgress);
  const ringStrokeColor = isExceeded
    ? '#E11D48'
    : isIncomeTarget || isTargetReached
      ? '#16A34A'
      : '#18181B';

  const baseMonthlyVal =
    Number(budget.monthlyAmount ?? budget.monthlyLimit) || 0;

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={catName}
        className="fixed inset-0 z-[165] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            animation:
              'budgetDetailPop 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          className="w-full h-[100dvh] md:h-auto md:max-h-[86vh] md:max-w-lg rounded-none md:rounded-[30px] bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg text-[#18181B] truncate">
                  {catName}
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] shrink-0 ${
                    isIncomeTarget
                      ? 'bg-emerald-50 text-[#15803D]'
                      : 'bg-[#F7F7F6] text-[#52525B]'
                  }`}
                >
                  {isIncomeTarget
                    ? lang === 'th'
                      ? 'เป้ารายรับ'
                      : 'Target'
                    : lang === 'th'
                      ? 'งบรายจ่าย'
                      : 'Budget'}
                </span>
              </div>
              <p className="text-[11px] text-[#71717A] mt-0.5">{periodLabel}</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0 transition"
            >
              ✕
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
            {/* Progress Summary Card */}
            <div className="rounded-3xl bg-[#F7F7F6] p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4">
              <div className="flex items-center gap-4">
                {/* Progress Ring with Category Icon */}
                <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
                  <svg className="h-20 w-20 -rotate-90" viewBox="0 0 76 76">
                    <circle
                      cx="38"
                      cy="38"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(24,24,27,0.08)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="38"
                      cy="38"
                      r={ringRadius}
                      fill="none"
                      stroke={ringStrokeColor}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{ transition: 'stroke-dashoffset 400ms ease' }}
                    />
                  </svg>

                  <div className="absolute h-11 w-11 rounded-2xl bg-white ring-1 ring-[#18181B]/8 overflow-hidden flex items-center justify-center">
                    {isImageIcon(category?.iconValue) ? (
                      <img
                        src={category!.iconValue}
                        alt={catName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-lg leading-none">
                        {category?.iconValue || '•'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Numbers */}
                <div className="flex-1 min-w-0 space-y-1 tabular-nums">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[#71717A]">
                      {isIncomeTarget
                        ? lang === 'th'
                          ? 'รายรับจริง'
                          : 'Actual income'
                        : lang === 'th'
                          ? 'ใช้ไปแล้ว'
                          : 'Spent'}
                    </span>
                    <span className="text-xs text-[#71717A]">{pct}%</span>
                  </div>

                  <p className="text-2xl text-[#18181B] tracking-tight truncate">
                    {formatMoney(actualAmount, currency, locale)}
                  </p>

                  <p className="text-xs text-[#52525B] truncate">
                    {lang === 'th' ? 'จากงบ' : 'of'}{' '}
                    {formatMoney(scaledLimit, currency, locale)}
                    {periodMode !== 'monthly' && (
                      <span className="text-[#71717A]">
                        {' '}
                        ({lang === 'th' ? 'ฐานเดือนละ' : 'monthly'}{' '}
                        {formatMoney(baseMonthlyVal, currency, locale)})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Status Banner & Quick Edit Limit via Mini Calculator */}
              <div className="pt-3 border-t border-[#18181B]/8 flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-xs tabular-nums">
                  {isExceeded ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 text-[#E11D48] px-3 py-1 ring-1 ring-rose-500/20">
                      {lang === 'th' ? 'เกินงบ' : 'Exceeded'}{' '}
                      {formatMoney(Math.abs(diffAmount), currency, locale)}
                    </span>
                  ) : isIncomeTarget ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-[#15803D] px-3 py-1 ring-1 ring-emerald-500/20">
                      {isTargetReached
                        ? lang === 'th'
                          ? 'บรรลุเป้าหมายแล้ว'
                          : 'Target reached'
                        : `${lang === 'th' ? 'อีก' : 'To target'} ${formatMoney(
                            Math.max(0, diffAmount),
                            currency,
                            locale
                          )}`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white text-[#18181B] px-3 py-1 ring-1 ring-[#18181B]/10">
                      {lang === 'th' ? 'คงเหลือ' : 'Remaining'}{' '}
                      {formatMoney(Math.max(0, diffAmount), currency, locale)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setEditCalcOpen(true)}
                  className="gf-tactile-light rounded-2xl px-3.5 py-1.5 text-xs text-[#18181B] cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span>✎</span>
                  <span>
                    {lang === 'th' ? 'แก้งบรายเดือน' : 'Edit Monthly Limit'}
                  </span>
                </button>
              </div>
            </div>

            {/* Transaction History inside this Category */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs text-[#71717A] uppercase tracking-wider">
                  {lang === 'th'
                    ? `รายการในหมวดนี้ (${transactions.length})`
                    : `Transactions (${transactions.length})`}
                </h4>
              </div>

              {groupedTransactions.length === 0 ? (
                <div className="rounded-2xl bg-[#F7F7F6] py-8 px-4 text-center text-xs text-[#71717A]">
                  {lang === 'th'
                    ? 'ยังไม่มีรายการในหมวดหมู่นี้สำหรับช่วงเวลาที่เลือก'
                    : 'No transactions recorded in this category for this period.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {groupedTransactions.map((grp) => (
                    <div
                      key={grp.date}
                      className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#71717A] px-1 tabular-nums">
                        <span>{formatGroupDateHeader(grp.date, lang)}</span>
                        <span>
                          {formatMoney(grp.subtotal, currency, locale)}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {grp.items.map((tx) => (
                          <div
                            key={tx.id}
                            className="rounded-xl bg-white px-3.5 py-2.5 ring-1 ring-[#18181B]/6 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs text-[#18181B] truncate">
                                {tx.note || catName}
                              </p>
                              {tx.currency.toUpperCase() !==
                                currency.toUpperCase() && (
                                <p className="text-[10px] text-[#71717A] tabular-nums mt-0.5">
                                  {formatMoney(tx.amount, tx.currency, locale)}
                                </p>
                              )}
                            </div>

                            <span
                              className={`text-xs tabular-nums shrink-0 ${
                                tx.type === 'income'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#18181B]'
                              }`}
                            >
                              {tx.type === 'income' ? '+' : '-'}
                              {formatMoney(tx.baseAmount, currency, locale)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer: Delete Budget */}
          <div className="shrink-0 px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#18181B]/8 bg-white flex items-center justify-between gap-2">
            {confirmDelete ? (
              <div className="flex items-center gap-2 w-full justify-between">
                <span className="text-xs text-[#E11D48]">
                  {lang === 'th'
                    ? 'ยืนยันลบงบหมวดหมู่นี้?'
                    : 'Delete this category budget?'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl bg-[#F7F7F6] px-3 py-1.5 text-xs text-[#52525B] cursor-pointer"
                  >
                    {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteBudget(budget.id);
                      onClose();
                    }}
                    className="rounded-xl bg-[#E11D48] text-white px-3.5 py-1.5 text-xs cursor-pointer"
                  >
                    {lang === 'th' ? 'ลบเลย' : 'Delete'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs text-[#71717A] hover:text-[#E11D48] transition cursor-pointer"
                >
                  {lang === 'th' ? 'ลบงบหมวดนี้' : 'Delete budget'}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="gf-tactile-dark rounded-2xl px-5 py-2 text-xs text-white cursor-pointer"
                >
                  {lang === 'th' ? 'ปิด' : 'Done'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mini Calculator for Editing Monthly Limit */}
      <MiniCalculatorModal
        open={editCalcOpen}
        title={
          lang === 'th'
            ? `แก้งบรายเดือน: ${catName}`
            : `Monthly Limit: ${catName}`
        }
        subtitle={
          lang === 'th'
            ? 'ระบบจะคำนวณสัดส่วนรายสัปดาห์และรายปีให้อัตโนมัติ'
            : 'Weekly & yearly limits scale automatically'
        }
        initialValue={baseMonthlyVal}
        currency={currency}
        lang={lang}
        onConfirm={(nextVal) => {
          onUpdateMonthlyLimit(budget.id, nextVal);
        }}
        onClose={() => setEditCalcOpen(false)}
      />

      <style>{`
        @keyframes budgetDetailPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 14px, 0) scale(0.98);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </>,
    document.body
  );
};

/* ==================== 2. ADD / SET CATEGORY BUDGET MODAL ==================== */

export interface AddCategoryBudgetModalProps {
  open: boolean;
  kind: 'expense' | 'income';
  categories: FinanceCategory[];
  existingBudgets: BudgetTarget[];
  currency: string;
  lang: LanguageCode;
  onSave: (payload: {
    categoryId: string;
    kind: 'expense' | 'income';
    monthlyAmount: number;
    targetTotal?: number;
  }) => void;
  onClose: () => void;
}

export const AddCategoryBudgetModal: React.FC<AddCategoryBudgetModalProps> = ({
  open,
  kind,
  categories,
  existingBudgets,
  currency,
  lang,
  onSave,
  onClose,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [monthlyAmount, setMonthlyAmount] = useState<number>(0);
  const [targetTotal, setTargetTotal] = useState<number>(0);
  const [calcTargetField, setCalcTargetField] = useState<
    'monthly' | 'target' | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const firstAvailable =
      categories.find(
        (c) => !existingBudgets.some((b) => b.categoryId === c.id)
      )?.id ||
      categories[0]?.id ||
      '';
    setSelectedCatId(firstAvailable);
    const existing = existingBudgets.find(
      (b) => b.categoryId === firstAvailable
    );
    setMonthlyAmount(
      existing ? Number(existing.monthlyAmount ?? existing.monthlyLimit) || 0 : 0
    );
    setTargetTotal(existing?.targetTotal || 0);
    setCalcTargetField(null);
    setErrorMsg('');
  }, [open, categories, existingBudgets]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && calcTargetField === null) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, calcTargetField, onClose]);

  if (!open) return null;

  const handleSelectCategory = (catId: string) => {
    setSelectedCatId(catId);
    if (errorMsg) setErrorMsg('');
    const existing = existingBudgets.find((b) => b.categoryId === catId);
    if (existing) {
      setMonthlyAmount(
        Number(existing.monthlyAmount ?? existing.monthlyLimit) || 0
      );
      setTargetTotal(existing.targetTotal || 0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCatId) {
      setErrorMsg(
        lang === 'th' ? 'กรุณาเลือกหมวดหมู่' : 'Please select a category'
      );
      return;
    }
    if (monthlyAmount <= 0) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากดระบุจำนวนเงินต่อเดือน'
          : 'Please enter a monthly amount'
      );
      return;
    }

    onSave({
      categoryId: selectedCatId,
      kind,
      monthlyAmount,
      targetTotal: targetTotal > 0 ? targetTotal : undefined,
    });
    onClose();
  };

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[165] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
      >
        {/* Full-screen on mobile (<768px), Centered Rounded Modal on iPad/Desktop */}
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          style={{
            animation:
              'budgetDetailPop 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          className="w-full h-[100dvh] md:h-auto md:max-h-[88dvh] md:max-w-md rounded-none md:rounded-[30px] bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base text-[#18181B]">
                {kind === 'expense'
                  ? lang === 'th'
                    ? 'ตั้งงบประมาณรายหมวด'
                    : 'Set Category Budget'
                  : lang === 'th'
                    ? 'ตั้งเป้าหมายรายรับรายหมวด'
                    : 'Set Income Target'}
              </h3>
              <p className="text-[11px] text-[#71717A] mt-0.5">
                {lang === 'th'
                  ? 'เลือกหมวดหมู่และแตะช่องตัวเลขเพื่อใช้เครื่องคิดเลข'
                  : 'Pick a category and tap amount fields to use calculator'}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
            {errorMsg && (
              <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48] ring-1 ring-rose-500/20">
                {errorMsg}
              </div>
            )}

            {/* Category Grid */}
            <div className="space-y-2">
              <label className="text-xs text-[#71717A]">
                {lang === 'th' ? 'เลือกหมวดหมู่' : 'Category'}
              </label>

              <div className="grid grid-cols-4 gap-2 max-h-[38dvh] md:max-h-52 overflow-y-auto p-1">
                {categories.map((cat) => {
                  const isSelected = selectedCatId === cat.id;
                  const hasBudgetAlready = existingBudgets.some(
                    (b) => b.categoryId === cat.id
                  );
                  const label = getCategoryDisplayName(cat, cat.id, lang);

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleSelectCategory(cat.id)}
                      className="flex flex-col items-center text-center cursor-pointer"
                    >
                      <div
                        className={`relative h-12 w-12 rounded-2xl bg-[#F7F7F6] overflow-hidden flex items-center justify-center transition ${
                          isSelected
                            ? 'border-2 border-[#18181B] bg-white shadow-2xs'
                            : 'border border-[#18181B]/8'
                        }`}
                      >
                        {isImageIcon(cat.iconValue) ? (
                          <img
                            src={cat.iconValue}
                            alt={label}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-lg leading-none">
                            {cat.iconValue || '•'}
                          </span>
                        )}

                        {hasBudgetAlready && (
                          <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                        )}
                      </div>
                      <span className="mt-1 w-full text-[10px] leading-tight text-[#18181B] line-clamp-2">
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Monthly Amount Trigger (ขนาดตัวหนังสือ text-sm เป็นระเบียบเท่าช่องอื่น) */}
            <div className="space-y-1.5">
              <label className="text-xs text-[#71717A]">
                {kind === 'expense'
                  ? lang === 'th'
                    ? 'งบประมาณต่อเดือน'
                    : 'Monthly Budget Limit'
                  : lang === 'th'
                    ? 'เป้าหมายรายรับต่อเดือน'
                    : 'Monthly Income Target'}
              </label>

              <button
                type="button"
                onClick={() => setCalcTargetField('monthly')}
                className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 ring-1 ring-[#18181B]/10 flex items-center justify-between gap-2 transition cursor-pointer tabular-nums"
              >
                <span className="text-xs text-[#71717A]">{currency}</span>
                <span
                  className={`text-sm ${
                    monthlyAmount > 0 ? 'text-[#18181B]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {monthlyAmount > 0
                    ? formatMoney(monthlyAmount, currency, locale)
                    : lang === 'th'
                      ? 'แตะเพื่อกรอกตัวเลข...'
                      : 'Tap to enter amount...'}
                </span>
              </button>
            </div>

            {/* Optional Cumulative Target Trigger */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th'
                    ? 'เป้าหมายสะสมรวมทั้งปี (ไม่บังคับ)'
                    : 'Cumulative Target (Optional)'}
                </label>
                {targetTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setTargetTotal(0)}
                    className="text-[11px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  >
                    {lang === 'th' ? 'ล้างค่า' : 'Clear'}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCalcTargetField('target')}
                className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 ring-1 ring-[#18181B]/10 flex items-center justify-between gap-2 transition cursor-pointer tabular-nums"
              >
                <span className="text-xs text-[#71717A]">{currency}</span>
                <span
                  className={`text-sm ${
                    targetTotal > 0 ? 'text-[#18181B]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {targetTotal > 0
                    ? formatMoney(targetTotal, currency, locale)
                    : lang === 'th'
                      ? 'เช่น เป้าหมายทั้งปี'
                      : 'e.g. Yearly target'}
                </span>
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#18181B]/8 bg-white grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="gf-tactile-light rounded-2xl py-2.5 text-xs text-[#52525B] cursor-pointer"
            >
              {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="gf-tactile-dark rounded-2xl py-2.5 text-xs text-white cursor-pointer"
            >
              {t(lang, 'saveBtn')}
            </button>
          </div>
        </form>
      </div>

      {/* Mini Calculator */}
      <MiniCalculatorModal
        open={calcTargetField !== null}
        title={
          calcTargetField === 'target'
            ? lang === 'th'
              ? 'เป้าหมายสะสมรวม'
              : 'Cumulative Target'
            : kind === 'expense'
              ? lang === 'th'
                ? 'งบประมาณต่อเดือน'
                : 'Monthly Budget'
              : lang === 'th'
                ? 'เป้าหมายต่อเดือน'
                : 'Monthly Target'
        }
        initialValue={
          calcTargetField === 'target' ? targetTotal : monthlyAmount
        }
        currency={currency}
        allowZero={calcTargetField === 'target'}
        lang={lang}
        onConfirm={(val) => {
          if (calcTargetField === 'target') {
            setTargetTotal(val);
          } else {
            setMonthlyAmount(val);
          }
          if (errorMsg) setErrorMsg('');
        }}
        onClose={() => setCalcTargetField(null)}
      />
    </>,
    document.body
  );
};