import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../../store/financeStore';
import { getTodayDateString } from '../../store/seedData';
import { DebtItem, DebtStatus } from '../../types/finance';
import {
  convertCurrencyAmount,
  formatMoney,
  getDaysUntilDate,
} from '../../utils/financeCalc';
import { DotMatrixMoney } from '../DotMatrixMoney';
import { DropdownSelect } from '../DropdownSelect';
import { MinimalDatePicker } from '../MinimalDatePicker';

type DebtFilter = 'all' | 'active' | 'paid_off';

interface DebtFormState {
  name: string;
  lender: string;
  currency: string;
  totalAmount: string;
  remainingAmount: string;
  monthlyPayment: string;
  totalInstallments: string;
  paidInstallments: string;
  nextDueDate: string;
  includeInNetWorth: boolean;
  linkedCategoryId: string;
  linkedAccountId: string;
  status: DebtStatus;
  note: string;
}

export const DebtTab: React.FC = () => {
  const {
    state,
    activeProfile,
    addDebt,
    updateDebt,
    deleteDebt,
    recordDebtPayment,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const [filter, setFilter] = useState<DebtFilter>('all');

  // Form Modal State
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [remainingTouched, setRemainingTouched] = useState<boolean>(false);

  // Payment Modal State
  const [payingDebt, setPayingDebt] = useState<DebtItem | null>(null);
  const [payAmountStr, setPayAmountStr] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(todayIso);
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payCategoryId, setPayCategoryId] = useState<string>('');
  const [payNote, setPayNote] = useState<string>('');
  const [payCreateTx, setPayCreateTx] = useState<boolean>(true);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const currencies = useMemo(() => {
    const keys = Object.keys(state.exchangeRatesToTHB);
    return keys.includes(baseCurrency) ? keys : [baseCurrency, ...keys];
  }, [state.exchangeRatesToTHB, baseCurrency]);

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (a) => a.profileId === activeProfile.id && !a.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const expenseCategories = useMemo(
    () =>
      state.categories.filter(
        (c) =>
          (!c.profileId || c.profileId === activeProfile.id) &&
          (c.type === 'expense' || c.type === 'both')
      ),
    [state.categories, activeProfile.id]
  );

  const defaultDebtCategoryId = useMemo(() => {
    const match = expenseCategories.find((c) =>
      /debt|หนี้|ผ่อน|loan/i.test(`${c.name} ${c.nameEn || ''}`)
    );
    return match?.id || '';
  }, [expenseCategories]);

  const makeEmptyForm = (): DebtFormState => ({
    name: '',
    lender: '',
    currency: baseCurrency,
    totalAmount: '',
    remainingAmount: '',
    monthlyPayment: '',
    totalInstallments: '',
    paidInstallments: '0',
    nextDueDate: todayIso,
    includeInNetWorth: true,
    linkedCategoryId: defaultDebtCategoryId,
    linkedAccountId: profileAccounts[0]?.id || '',
    status: 'active',
    note: '',
  });

  const [form, setForm] = useState<DebtFormState>(makeEmptyForm);

  const profileDebts = useMemo(
    () =>
      (state.debts || []).filter((d) => d.profileId === activeProfile.id),
    [state.debts, activeProfile.id]
  );

  const filteredDebts = useMemo(() => {
    return profileDebts.filter((d) => {
      if (filter === 'active') return d.status !== 'paid_off' && d.remainingAmount > 0;
      if (filter === 'paid_off') return d.status === 'paid_off' || d.remainingAmount <= 0;
      return true;
    });
  }, [profileDebts, filter]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.categories) {
      map.set(c.id, (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id);
    }
    return map;
  }, [state.categories, lang]);

  const accountNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.accounts) {
      map.set(a.id, a.name);
    }
    return map;
  }, [state.accounts]);

  const openAddModal = () => {
    setEditingDebtId(null);
    setRemainingTouched(false);
    setForm(makeEmptyForm());
    setFormOpen(true);
  };

  const openEditModal = (debt: DebtItem) => {
    setEditingDebtId(debt.id);
    setRemainingTouched(true);
    setForm({
      name: debt.name,
      lender: debt.lender || '',
      currency: debt.currency || baseCurrency,
      totalAmount: String(debt.totalAmount),
      remainingAmount: String(debt.remainingAmount),
      monthlyPayment: String(debt.monthlyPayment),
      totalInstallments:
        typeof debt.totalInstallments === 'number'
          ? String(debt.totalInstallments)
          : '',
      paidInstallments:
        typeof debt.paidInstallments === 'number'
          ? String(debt.paidInstallments)
          : '0',
      nextDueDate: debt.nextDueDate || '',
      includeInNetWorth: debt.includeInNetWorth,
      linkedCategoryId: debt.linkedCategoryId || '',
      linkedAccountId: debt.linkedAccountId || '',
      status: debt.status,
      note: debt.note || '',
    });
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const totalNum = Math.max(0, Number(form.totalAmount) || 0);
    const remNum = Math.max(
      0,
      Number(form.remainingAmount !== '' ? form.remainingAmount : form.totalAmount) || 0
    );
    const monthlyNum = Math.max(0, Number(form.monthlyPayment) || 0);
    const totalInst = form.totalInstallments.trim()
      ? Math.max(1, Math.round(Number(form.totalInstallments) || 0))
      : undefined;
    const paidInst = form.paidInstallments.trim()
      ? Math.max(0, Math.round(Number(form.paidInstallments) || 0))
      : undefined;

    if (!cleanName || totalNum <= 0) return;

    const resolvedStatus: DebtStatus =
      remNum <= 0 ? 'paid_off' : form.status;

    const payload: Omit<DebtItem, 'id' | 'profileId' | 'createdAt'> = {
      name: cleanName,
      lender: form.lender.trim() || undefined,
      currency: form.currency || baseCurrency,
      totalAmount: totalNum,
      remainingAmount: resolvedStatus === 'paid_off' ? 0 : remNum,
      monthlyPayment: monthlyNum,
      totalInstallments: totalInst,
      paidInstallments: paidInst,
      nextDueDate: form.nextDueDate || undefined,
      includeInNetWorth: form.includeInNetWorth,
      linkedCategoryId: form.linkedCategoryId || undefined,
      linkedAccountId: form.linkedAccountId || undefined,
      status: resolvedStatus,
      note: form.note.trim() || undefined,
    };

    if (editingDebtId) {
      updateDebt(editingDebtId, payload);
    } else {
      addDebt(payload);
    }
    setFormOpen(false);
  };

  const openPayModal = (debt: DebtItem) => {
    const suggested =
      debt.monthlyPayment > 0
        ? Math.min(debt.monthlyPayment, debt.remainingAmount)
        : debt.remainingAmount;
    setPayingDebt(debt);
    setPayAmountStr(String(Math.round(suggested * 100) / 100));
    setPayDate(todayIso);
    setPayAccountId(debt.linkedAccountId || profileAccounts[0]?.id || '');
    setPayCategoryId(debt.linkedCategoryId || defaultDebtCategoryId || '');
    setPayNote('');
    setPayCreateTx(true);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDebt) return;
    const amt = Number(payAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) return;

    recordDebtPayment(payingDebt.id, {
      amount: amt,
      date: payDate || todayIso,
      accountId: payAccountId || undefined,
      categoryId: payCategoryId || undefined,
      note: payNote.trim() || undefined,
      createTransaction: payCreateTx,
    });
    setPayingDebt(null);
  };

  const formatDueBadge = (dueDate?: string) => {
    const days = getDaysUntilDate(dueDate, todayIso);
    if (days === null) return null;
    if (days < 0) {
      return {
        text: lang === 'th' ? `เลยกำหนด ${Math.abs(days)} วัน` : `${Math.abs(days)}d overdue`,
        tone: 'bg-rose-50 text-[#BE123C] ring-rose-500/20',
      };
    }
    if (days === 0) {
      return {
        text: lang === 'th' ? 'ครบกำหนดวันนี้' : 'Due today',
        tone: 'bg-amber-50 text-[#B45309] ring-amber-500/25',
      };
    }
    if (days <= 7) {
      return {
        text: lang === 'th' ? `อีก ${days} วัน` : `In ${days}d`,
        tone: 'bg-amber-50 text-[#B45309] ring-amber-500/20',
      };
    }
    return {
      text: dueDate || '',
      tone: 'bg-[#F7F7F6] text-[#71717A] ring-[#18181B]/8',
    };
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Filter Pills + Tactile Add Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white p-1 ring-1 ring-[#18181B]/8">
          {(
            [
              { id: 'all', th: 'ทั้งหมด', en: 'All' },
              { id: 'active', th: 'กำลังผ่อน / ค้างชำระ', en: 'Active' },
              { id: 'paid_off', th: 'ปิดหนี้แล้ว', en: 'Paid Off' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-xl px-3 py-1.5 text-xs transition cursor-pointer ${
                filter === item.id
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? item.th : item.en}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
        >
          + {lang === 'th' ? 'เพิ่มรายการหนี้ / ผ่อนของ' : 'Add Debt / Installment'}
        </button>
      </div>

      {/* Empty State */}
      {filteredDebts.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 sm:p-10 ring-1 ring-[#18181B]/8 text-center space-y-3">
          <p className="text-base text-[#18181B]">
            {lang === 'th'
              ? 'ยังไม่มีรายการหนี้สินหรือผ่อนชำระ'
              : 'No debts or installments tracked yet'}
          </p>
          <p className="text-xs text-[#71717A] max-w-md mx-auto">
            {lang === 'th'
              ? 'เพิ่มรายการผ่อน 0%, ผ่อนสินค้า หรือเงินกู้ไว้ที่นี่ เพื่อให้ระบบหักยอดหนี้คงเหลือออกจาก Total Net Worth อัตโนมัติ'
              : 'Track 0% installments or loans here so remaining balances automatically deduct from your Total Net Worth.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
            >
              + {lang === 'th' ? 'สร้างรายการแรก' : 'Add First Debt'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDebts.map((debt) => {
            const isPaidOff =
              debt.status === 'paid_off' || debt.remainingAmount <= 0.01;
            const paidSoFar = Math.max(0, debt.totalAmount - debt.remainingAmount);
            const paidPct =
              debt.totalAmount > 0
                ? Math.min(100, Math.round((paidSoFar / debt.totalAmount) * 100))
                : isPaidOff
                  ? 100
                  : 0;

            const remainingInBase = convertCurrencyAmount(
              debt.remainingAmount,
              debt.currency,
              baseCurrency,
              state.exchangeRatesToTHB
            );

            const dueBadge = !isPaidOff ? formatDueBadge(debt.nextDueDate) : null;
            const linkedCatLabel = debt.linkedCategoryId
              ? categoryNameMap.get(debt.linkedCategoryId)
              : undefined;
            const linkedAccLabel = debt.linkedAccountId
              ? accountNameMap.get(debt.linkedAccountId)
              : undefined;

            const remainingMonthsEst =
              !isPaidOff && debt.monthlyPayment > 0
                ? Math.ceil(debt.remainingAmount / debt.monthlyPayment)
                : null;

            return (
              <div
                key={debt.id}
                className={`rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4 transition ${
                  isPaidOff ? 'opacity-75' : ''
                }`}
              >
                {/* Top Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base text-[#18181B] truncate">
                        {debt.name}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${
                          isPaidOff
                            ? 'bg-emerald-50 text-[#15803D] ring-emerald-500/20'
                            : debt.status === 'paused'
                              ? 'bg-[#F7F7F6] text-[#71717A] ring-[#18181B]/10'
                              : 'bg-rose-50 text-[#BE123C] ring-rose-500/20'
                        }`}
                      >
                        {isPaidOff
                          ? lang === 'th'
                            ? 'ปิดหนี้แล้ว'
                            : 'Paid Off'
                          : debt.status === 'paused'
                            ? lang === 'th'
                              ? 'พักไว้ชั่วคราว'
                              : 'Paused'
                            : lang === 'th'
                              ? 'กำลังผ่อน'
                              : 'Active'}
                      </span>
                    </div>

                    <p className="text-xs text-[#71717A] mt-0.5 truncate">
                      {debt.lender || (lang === 'th' ? 'ไม่ระบุเจ้าหนี้' : 'Personal debt')}
                      {linkedCatLabel ? ` · ${linkedCatLabel}` : ''}
                      {linkedAccLabel ? ` · ${linkedAccLabel}` : ''}
                    </p>
                  </div>

                  {/* Net Worth Impact Pill */}
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${
                      debt.includeInNetWorth && !isPaidOff
                        ? 'bg-[#18181B]/6 text-[#18181B] ring-[#18181B]/12'
                        : 'bg-[#F7F7F6] text-[#71717A] ring-[#18181B]/8'
                    }`}
                  >
                    {debt.includeInNetWorth
                      ? lang === 'th'
                        ? 'หัก Net Worth'
                        : 'In Net Worth'
                      : lang === 'th'
                        ? 'ไม่หักซ้ำ'
                        : 'Excluded'}
                  </span>
                </div>

                {/* Main Balance & Progress */}
                <div className="space-y-2 tabular-nums">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th' ? 'ยอดหนี้คงเหลือ' : 'Remaining Balance'}
                      </p>
                      <p className="text-2xl text-[#18181B] mt-0.5">
                        <DotMatrixMoney
                          value={formatMoney(
                            debt.remainingAmount,
                            debt.currency,
                            locale
                          )}
                        />
                      </p>
                      {debt.currency !== baseCurrency && !isPaidOff && (
                        <p className="text-[11px] text-[#71717A]">
                          ≈ {formatMoney(remainingInBase, baseCurrency, locale)}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th' ? 'จ่ายแล้ว' : 'Paid'}
                      </p>
                      <p className="text-sm text-[#18181B]">
                        {paidPct}%
                      </p>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#F3F3F1] overflow-hidden">
                    <div
                      style={{ width: `${paidPct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isPaidOff ? 'bg-[#16A34A]' : 'bg-[#18181B]'
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#71717A]">
                    <span>
                      {lang === 'th' ? 'ยอดตั้งต้น' : 'Total'}:{' '}
                      <DotMatrixMoney
                        value={formatMoney(debt.totalAmount, debt.currency, locale)}
                      />
                    </span>
                    {typeof debt.totalInstallments === 'number' ? (
                      <span>
                        {lang === 'th' ? 'งวดที่' : 'Installment'}{' '}
                        {debt.paidInstallments ?? 0}/{debt.totalInstallments}
                      </span>
                    ) : remainingMonthsEst ? (
                      <span>
                        {lang === 'th'
                          ? `คาดว่าเหลือ ~${remainingMonthsEst} เดือน`
                          : `~${remainingMonthsEst} mo left`}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Meta Row: Monthly Payment & Due Date */}
                <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <div>
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'ค่างวด/เดือน: ' : 'Monthly: '}
                    </span>
                    <span className="text-[#18181B]">
                      <DotMatrixMoney
                        value={formatMoney(
                          debt.monthlyPayment,
                          debt.currency,
                          locale
                        )}
                      />
                    </span>
                  </div>

                  {dueBadge && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${dueBadge.tone}`}
                    >
                      {dueBadge.text}
                    </span>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(debt)}
                      className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไข' : 'Edit'}
                    </button>

                    {confirmDeleteId === debt.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            deleteDebt(debt.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-xl bg-[#E11D48] text-white px-2.5 py-1.5 text-xs cursor-pointer"
                        >
                          {lang === 'th' ? 'ยืนยันลบ' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs text-[#71717A] px-1.5 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(debt.id)}
                        className="rounded-xl px-2.5 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบ' : 'Delete'}
                      </button>
                    )}
                  </div>

                  {!isPaidOff && (
                    <button
                      type="button"
                      onClick={() => openPayModal(debt)}
                      className="rounded-xl gf-tactile-dark px-4 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'จ่ายงวดนี้' : 'Pay Installment'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal เพิ่ม / แก้ไขหนี้สิน */}
      {formOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setFormOpen(false)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[140] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <form
              onSubmit={handleSaveForm}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    DEBT & INSTALLMENTS
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {editingDebtId
                      ? lang === 'th'
                        ? 'แก้ไขรายการหนี้ / ผ่อนของ'
                        : 'Edit Debt / Installment'
                      : lang === 'th'
                        ? 'เพิ่มรายการหนี้ / ผ่อนของ'
                        : 'Add Debt / Installment'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ชื่อรายการ *' : 'Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={
                      lang === 'th' ? 'เช่น ผ่อน iPad 0%, กยศ.' : 'e.g. iPad 0% Installment'
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ผู้ให้กู้ / ช่องทางผ่อน' : 'Lender / Platform'}
                  </label>
                  <input
                    type="text"
                    value={form.lender}
                    onChange={(e) => setForm({ ...form, lender: e.target.value })}
                    placeholder={
                      lang === 'th' ? 'เช่น SPayLater, KBank' : 'e.g. Bank, Credit Plan'
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ยอดรวมทั้งหมด *' : 'Total Amount *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={form.totalAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        totalAmount: val,
                        remainingAmount: remainingTouched
                          ? prev.remainingAmount
                          : val,
                      }));
                    }}
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ยอดคงเหลือตอนนี้ *' : 'Remaining *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={form.remainingAmount}
                    onChange={(e) => {
                      setRemainingTouched(true);
                      setForm({ ...form, remainingAmount: e.target.value });
                    }}
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'สกุลเงิน' : 'Currency'}
                  </label>
                  <DropdownSelect
                    value={form.currency}
                    onChange={(v) => setForm({ ...form, currency: v })}
                    ariaLabel="Currency"
                    options={currencies.map((c) => ({ value: c, label: c }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ค่างวดต่อเดือน' : 'Monthly Payment'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.monthlyPayment}
                    onChange={(e) =>
                      setForm({ ...form, monthlyPayment: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'จำนวนงวดทั้งหมด' : 'Total Installments'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.totalInstallments}
                    onChange={(e) =>
                      setForm({ ...form, totalInstallments: e.target.value })
                    }
                    placeholder="10"
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'จ่ายแล้ว (งวด)' : 'Paid Installments'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.paidInstallments}
                    onChange={(e) =>
                      setForm({ ...form, paidInstallments: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันครบกำหนดถัดไป' : 'Next Due Date'}
                  </label>
                  <MinimalDatePicker
                    value={form.nextDueDate}
                    onChange={(v) => setForm({ ...form, nextDueDate: v })}
                    mode="date"
                    lang={lang}
                    allowClear
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'สถานะ' : 'Status'}
                  </label>
                  <DropdownSelect
                    value={form.status}
                    onChange={(v) =>
                      setForm({ ...form, status: v as DebtStatus })
                    }
                    ariaLabel="Debt Status"
                    options={[
                      {
                        value: 'active',
                        label: lang === 'th' ? 'กำลังผ่อน (Active)' : 'Active',
                      },
                      {
                        value: 'paused',
                        label: lang === 'th' ? 'พักไว้ (Paused)' : 'Paused',
                      },
                      {
                        value: 'paid_off',
                        label: lang === 'th' ? 'ปิดหนี้แล้ว (Paid Off)' : 'Paid Off',
                      },
                    ]}
                  />
                </div>
              </div>

              {/* เชื่อม Category และ Account สำหรับตอนกดจ่ายงวด */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'ผูก Category ตอนจ่ายงวด (ไม่บังคับ)'
                      : 'Linked Category (Optional)'}
                  </label>
                  <DropdownSelect
                    value={form.linkedCategoryId}
                    onChange={(v) => setForm({ ...form, linkedCategoryId: v })}
                    ariaLabel="Linked Category"
                    options={[
                      {
                        value: '',
                        label: lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'None',
                      },
                      ...expenseCategories.map((c) => ({
                        value: c.id,
                        label:
                          (lang === 'en' && c.nameEn ? c.nameEn : c.name) ||
                          c.id,
                      })),
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'บัญชีที่หักจ่ายประจำ (ไม่บังคับ)'
                      : 'Default Pay Account (Optional)'}
                  </label>
                  <DropdownSelect
                    value={form.linkedAccountId}
                    onChange={(v) => setForm({ ...form, linkedAccountId: v })}
                    ariaLabel="Linked Account"
                    options={[
                      {
                        value: '',
                        label: lang === 'th' ? 'เลือกตอนจ่าย' : 'Choose when paying',
                      },
                      ...profileAccounts.map((a) => ({
                        value: a.id,
                        label: a.name,
                      })),
                    ]}
                  />
                </div>
              </div>

              {/* สวิตช์หัก Net Worth */}
              <label className="flex items-start justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3.5 cursor-pointer">
                <div className="space-y-0.5">
                  <p className="text-xs text-[#18181B]">
                    {lang === 'th'
                      ? 'หักยอดหนี้คงเหลือออกจาก Total Net Worth'
                      : 'Deduct remaining debt from Total Net Worth'}
                  </p>
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th'
                      ? 'ปิดไว้หากยอดนี้รวมอยู่ในบัตรเครดิตที่ผูกไว้แล้ว เพื่อไม่ให้หัก Net Worth ซ้ำ'
                      : 'Turn off if already counted inside a linked credit card balance.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.includeInNetWorth}
                  onChange={(e) =>
                    setForm({ ...form, includeInNetWorth: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'บันทึกรายการ' : 'Save'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal ยืนยันการจ่ายงวด (Pay Installment) */}
      {payingDebt &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPayingDebt(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[145] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <form
              onSubmit={handleConfirmPayment}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    RECORD DEBT PAYMENT
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5 truncate">
                    {payingDebt.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingDebt(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? `ยอดที่จ่าย (${payingDebt.currency})`
                      : `Payment Amount (${payingDebt.currency})`}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={payAmountStr}
                    onChange={(e) => setPayAmountStr(e.target.value)}
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันที่จ่าย' : 'Payment Date'}
                  </label>
                  <MinimalDatePicker
                    value={payDate}
                    onChange={setPayDate}
                    mode="date"
                    lang={lang}
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3 cursor-pointer">
                <span className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'สร้างรายการรายจ่าย (Transaction) และตัดยอดบัญชีด้วย'
                    : 'Create expense transaction & deduct account balance'}
                </span>
                <input
                  type="checkbox"
                  checked={payCreateTx}
                  onChange={(e) => setPayCreateTx(e.target.checked)}
                  className="h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
                />
              </label>

              {payCreateTx && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'บัญชีที่ตัดเงิน' : 'Account'}
                    </label>
                    <DropdownSelect
                      value={payAccountId}
                      onChange={setPayAccountId}
                      ariaLabel="Pay Account"
                      options={[
                        {
                          value: '',
                          label: lang === 'th' ? 'ไม่ผูกบัญชี' : 'Unbound',
                        },
                        ...profileAccounts.map((a) => ({
                          value: a.id,
                          label: a.name,
                        })),
                      ]}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'หมวดหมู่รายจ่าย' : 'Category'}
                    </label>
                    <DropdownSelect
                      value={payCategoryId}
                      onChange={setPayCategoryId}
                      ariaLabel="Pay Category"
                      options={[
                        {
                          value: '',
                          label: lang === 'th' ? 'ไม่ระบุ' : 'Uncategorized',
                        },
                        ...expenseCategories.map((c) => ({
                          value: c.id,
                          label:
                            (lang === 'en' && c.nameEn ? c.nameEn : c.name) ||
                            c.id,
                        })),
                      ]}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'โน้ตเพิ่มเติม' : 'Note'}
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder={`${payingDebt.name}`}
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPayingDebt(null)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยืนยันจ่ายงวด' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};