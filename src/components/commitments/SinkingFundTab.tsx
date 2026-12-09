import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../../store/financeStore';
import { getTodayDateString } from '../../store/seedData';
import { SinkingFundItem, SinkingFundStatus } from '../../types/finance';
import {
  calculateSinkingFundMonthlyNeeded,
  convertCurrencyAmount,
  formatMoney,
} from '../../utils/financeCalc';
import { DotMatrixMoney } from '../DotMatrixMoney';
import { DropdownSelect } from '../DropdownSelect';
import { MinimalDatePicker } from '../MinimalDatePicker';

type FundFilter = 'all' | 'active' | 'completed' | 'paused';

interface FundFormState {
  name: string;
  currency: string;
  targetAmount: string;
  savedAmount: string;
  targetDate: string;
  linkedAccountId: string;
  linkedCategoryId: string;
  status: SinkingFundStatus;
  note: string;
}

export const SinkingFundTab: React.FC = () => {
  const {
    state,
    activeProfile,
    addSinkingFund,
    updateSinkingFund,
    deleteSinkingFund,
    contributeSinkingFund,
    spendFromSinkingFund,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const [filter, setFilter] = useState<FundFilter>('all');

  // Form Modal State
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingFundId, setEditingFundId] = useState<string | null>(null);

  // Top-Up (Contribute) Modal State
  const [contributingFund, setContributingFund] =
    useState<SinkingFundItem | null>(null);
  const [topUpAmountStr, setTopUpAmountStr] = useState<string>('');
  const [topUpDate, setTopUpDate] = useState<string>(todayIso);
  const [topUpCreateTransfer, setTopUpCreateTransfer] =
    useState<boolean>(false);
  const [topUpFromAccId, setTopUpFromAccId] = useState<string>('');
  const [topUpToAccId, setTopUpToAccId] = useState<string>('');
  const [topUpNote, setTopUpNote] = useState<string>('');

  // Spend from Fund Modal State
  const [spendingFund, setSpendingFund] = useState<SinkingFundItem | null>(
    null
  );
  const [spendAmountStr, setSpendAmountStr] = useState<string>('');
  const [spendDate, setSpendDate] = useState<string>(todayIso);
  const [spendAccountId, setSpendAccountId] = useState<string>('');
  const [spendCategoryId, setSpendCategoryId] = useState<string>('');
  const [spendNote, setSpendNote] = useState<string>('');
  const [spendCreateExpense, setSpendCreateExpense] = useState<boolean>(true);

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

  const makeEmptyForm = (): FundFormState => ({
    name: '',
    currency: baseCurrency,
    targetAmount: '',
    savedAmount: '0',
    targetDate: '',
    linkedAccountId: profileAccounts[0]?.id || '',
    linkedCategoryId: '',
    status: 'active',
    note: '',
  });

  const [form, setForm] = useState<FundFormState>(makeEmptyForm);

  const profileFunds = useMemo(
    () =>
      (state.sinkingFunds || []).filter(
        (f) => f.profileId === activeProfile.id
      ),
    [state.sinkingFunds, activeProfile.id]
  );

  const filteredFunds = useMemo(() => {
    return profileFunds.filter((f) => {
      if (filter === 'all') return true;
      if (filter === 'completed') {
        return f.status === 'completed' || f.savedAmount >= f.targetAmount;
      }
      if (filter === 'paused') return f.status === 'paused';
      return f.status === 'active' && f.savedAmount < f.targetAmount;
    });
  }, [profileFunds, filter]);

  const accountNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.accounts) {
      map.set(a.id, a.name);
    }
    return map;
  }, [state.accounts]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.categories) {
      map.set(c.id, (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id);
    }
    return map;
  }, [state.categories, lang]);

  const openAddModal = () => {
    setEditingFundId(null);
    setForm(makeEmptyForm());
    setFormOpen(true);
  };

  const openEditModal = (fund: SinkingFundItem) => {
    setEditingFundId(fund.id);
    setForm({
      name: fund.name,
      currency: fund.currency || baseCurrency,
      targetAmount: String(fund.targetAmount),
      savedAmount: String(fund.savedAmount),
      targetDate: fund.targetDate || '',
      linkedAccountId: fund.linkedAccountId || '',
      linkedCategoryId: fund.linkedCategoryId || '',
      status: fund.status,
      note: fund.note || '',
    });
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const targetNum = Math.max(0, Number(form.targetAmount) || 0);
    const savedNum = Math.max(0, Number(form.savedAmount) || 0);
    if (!cleanName || targetNum <= 0) return;

    const resolvedStatus: SinkingFundStatus =
      savedNum >= targetNum ? 'completed' : form.status;

    const payload: Omit<SinkingFundItem, 'id' | 'profileId' | 'createdAt'> = {
      name: cleanName,
      currency: form.currency || baseCurrency,
      targetAmount: targetNum,
      savedAmount: savedNum,
      targetDate: form.targetDate || undefined,
      linkedAccountId: form.linkedAccountId || undefined,
      linkedCategoryId: form.linkedCategoryId || undefined,
      status: resolvedStatus,
      note: form.note.trim() || undefined,
    };

    if (editingFundId) {
      updateSinkingFund(editingFundId, payload);
    } else {
      addSinkingFund(payload);
    }
    setFormOpen(false);
  };

  const openTopUpModal = (fund: SinkingFundItem) => {
    const calc = calculateSinkingFundMonthlyNeeded(fund, todayIso);
    const suggested =
      calc.monthlyNeeded && calc.monthlyNeeded > 0
        ? Math.min(Math.ceil(calc.monthlyNeeded), calc.remaining)
        : calc.remaining > 0
          ? calc.remaining
          : 0;

    const firstAcc = profileAccounts[0]?.id || '';
    const secondAcc =
      fund.linkedAccountId && fund.linkedAccountId !== firstAcc
        ? fund.linkedAccountId
        : profileAccounts.find((a) => a.id !== firstAcc)?.id || '';

    setContributingFund(fund);
    setTopUpAmountStr(suggested > 0 ? String(suggested) : '');
    setTopUpDate(todayIso);
    setTopUpCreateTransfer(false);
    setTopUpFromAccId(firstAcc);
    setTopUpToAccId(secondAcc);
    setTopUpNote('');
  };

  const handleConfirmTopUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributingFund) return;
    const amt = Number(topUpAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) return;

    contributeSinkingFund(contributingFund.id, {
      amount: amt,
      date: topUpDate || todayIso,
      createTransfer: topUpCreateTransfer,
      fromAccountId: topUpCreateTransfer ? topUpFromAccId : undefined,
      toAccountId: topUpCreateTransfer ? topUpToAccId : undefined,
      note: topUpNote.trim() || undefined,
    });
    setContributingFund(null);
  };

  const openSpendModal = (fund: SinkingFundItem) => {
    setSpendingFund(fund);
    setSpendAmountStr(fund.savedAmount > 0 ? String(fund.savedAmount) : '');
    setSpendDate(todayIso);
    setSpendAccountId(fund.linkedAccountId || profileAccounts[0]?.id || '');
    setSpendCategoryId(fund.linkedCategoryId || expenseCategories[0]?.id || '');
    setSpendNote('');
    setSpendCreateExpense(true);
  };

  const handleConfirmSpend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spendingFund) return;
    const amt = Number(spendAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) return;

    spendFromSinkingFund(spendingFund.id, {
      amount: amt,
      date: spendDate || todayIso,
      accountId: spendAccountId || undefined,
      categoryId: spendCategoryId || undefined,
      note: spendNote.trim() || undefined,
      createExpense: spendCreateExpense,
    });
    setSpendingFund(null);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-white p-1 ring-1 ring-[#18181B]/8">
          {(
            [
              { id: 'all', th: 'ทั้งหมด', en: 'All' },
              { id: 'active', th: 'กำลังเก็บ', en: 'Saving' },
              { id: 'completed', th: 'ครบเป้าแล้ว', en: 'Reached' },
              { id: 'paused', th: 'พักไว้', en: 'Paused' },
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
          + {lang === 'th' ? 'สร้างกระปุก Sinking Fund' : 'Add Sinking Fund'}
        </button>
      </div>

      {/* Empty State */}
      {filteredFunds.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 sm:p-10 ring-1 ring-[#18181B]/8 text-center space-y-3">
          <p className="text-base text-[#18181B]">
            {lang === 'th'
              ? 'ยังไม่มีกระปุก Sinking Fund'
              : 'No sinking funds created yet'}
          </p>
          <p className="text-xs text-[#71717A] max-w-md mx-auto">
            {lang === 'th'
              ? 'กันเงินล่วงหน้าสำหรับค่าใช้จ่ายก้อนใหญ่ เช่น ทริปเที่ยว, ค่าซ่อมรถ, เปลี่ยนมือถือ หรือกองทุนฉุกเฉิน โดยไม่กระทบงบใช้จ่ายรายเดือน'
              : 'Set aside money gradually for planned goals like travel, car maintenance, upgrades, or emergencies without distorting monthly spending budgets.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
            >
              + {lang === 'th' ? 'สร้างกระปุกแรก' : 'Create First Fund'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredFunds.map((fund) => {
            const isCompleted =
              fund.status === 'completed' ||
              (fund.targetAmount > 0 && fund.savedAmount >= fund.targetAmount);
            const pct =
              fund.targetAmount > 0
                ? Math.min(
                    100,
                    Math.round((fund.savedAmount / fund.targetAmount) * 100)
                  )
                : 0;

            const calc = calculateSinkingFundMonthlyNeeded(fund, todayIso);
            const savedInBase = convertCurrencyAmount(
              fund.savedAmount,
              fund.currency,
              baseCurrency,
              state.exchangeRatesToTHB
            );

            const linkedAccLabel = fund.linkedAccountId
              ? accountNameMap.get(fund.linkedAccountId)
              : undefined;
            const linkedCatLabel = fund.linkedCategoryId
              ? categoryNameMap.get(fund.linkedCategoryId)
              : undefined;

            return (
              <div
                key={fund.id}
                className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base text-[#18181B] truncate">
                        {fund.name}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${
                          isCompleted
                            ? 'bg-emerald-50 text-[#15803D] ring-emerald-500/20'
                            : fund.status === 'paused'
                              ? 'bg-[#F7F7F6] text-[#71717A] ring-[#18181B]/10'
                              : 'bg-sky-50 text-[#0369A1] ring-sky-500/20'
                        }`}
                      >
                        {isCompleted
                          ? lang === 'th'
                            ? 'ครบเป้าแล้ว'
                            : 'Goal Reached'
                          : fund.status === 'paused'
                            ? lang === 'th'
                              ? 'พักชั่วคราว'
                              : 'Paused'
                            : lang === 'th'
                              ? 'กำลังเก็บ'
                              : 'Saving'}
                      </span>
                    </div>

                    <p className="text-xs text-[#71717A] mt-0.5 truncate">
                      {linkedAccLabel ||
                        (lang === 'th' ? 'กันไว้ในยอดรวม' : 'Tracked virtually')}
                      {linkedCatLabel ? ` · ${linkedCatLabel}` : ''}
                    </p>
                  </div>

                  {fund.targetDate && (
                    <span className="shrink-0 rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[10px] text-[#71717A] ring-1 ring-[#18181B]/8 tabular-nums">
                      {fund.targetDate}
                    </span>
                  )}
                </div>

                {/* Saved vs Target & Progress */}
                <div className="space-y-2 tabular-nums">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th' ? 'ยอดที่กันเก็บไว้แล้ว' : 'Saved So Far'}
                      </p>
                      <p className="text-2xl text-[#18181B] mt-0.5">
                        <DotMatrixMoney
                          value={formatMoney(
                            fund.savedAmount,
                            fund.currency,
                            locale
                          )}
                        />
                      </p>
                      {fund.currency !== baseCurrency && (
                        <p className="text-[11px] text-[#71717A]">
                          ≈ {formatMoney(savedInBase, baseCurrency, locale)}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th' ? 'ความคืบหน้า' : 'Progress'}
                      </p>
                      <p className="text-sm text-[#18181B]">{pct}%</p>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#F3F3F1] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isCompleted ? 'bg-[#16A34A]' : 'bg-[#18181B]'
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#71717A]">
                    <span>
                      {lang === 'th' ? 'เป้าหมาย' : 'Target'}:{' '}
                      <DotMatrixMoney
                        value={formatMoney(
                          fund.targetAmount,
                          fund.currency,
                          locale
                        )}
                      />
                    </span>
                    {!isCompleted && (
                      <span>
                        {lang === 'th' ? 'ขาดอีก' : 'Left'}:{' '}
                        <DotMatrixMoney
                          value={formatMoney(
                            calc.remaining,
                            fund.currency,
                            locale
                          )}
                        />
                      </span>
                    )}
                  </div>
                </div>

                {/* Monthly Plan Recommendation */}
                <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  {isCompleted ? (
                    <span className="text-[#15803D]">
                      {lang === 'th'
                        ? 'พร้อมนำไปใช้จ่ายตามแผนแล้ว'
                        : 'Ready to spend when needed'}
                    </span>
                  ) : calc.monthlyNeeded && calc.monthsLeft ? (
                    <>
                      <span className="text-[#71717A]">
                        {lang === 'th'
                          ? `แนะนำเก็บ (${calc.monthsLeft} เดือน)`
                          : `Pace (${calc.monthsLeft} mo left)`}
                      </span>
                      <span className="text-[#18181B]">
                        <DotMatrixMoney
                          value={formatMoney(
                            calc.monthlyNeeded,
                            fund.currency,
                            locale
                          )}
                        />{' '}
                        / {lang === 'th' ? 'เดือน' : 'mo'}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#71717A]">
                      {lang === 'th'
                        ? 'ตั้งวันที่เป้าหมายเพื่อคำนวณยอดออมต่อเดือนอัตโนมัติ'
                        : 'Add a target date to calculate recommended monthly savings'}
                    </span>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(fund)}
                      className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไข' : 'Edit'}
                    </button>

                    {confirmDeleteId === fund.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            deleteSinkingFund(fund.id);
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
                        onClick={() => setConfirmDeleteId(fund.id)}
                        className="rounded-xl px-2.5 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบ' : 'Delete'}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {fund.savedAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => openSpendModal(fund)}
                        className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
                      >
                        {lang === 'th' ? 'ใช้เงินกระปุก' : 'Spend'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openTopUpModal(fund)}
                      className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      + {lang === 'th' ? 'เติมกระปุก' : 'Top Up'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal สร้าง / แก้ไข Sinking Fund */}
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
                    SINKING FUND
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {editingFundId
                      ? lang === 'th'
                        ? 'แก้ไขกระปุก Sinking Fund'
                        : 'Edit Sinking Fund'
                      : lang === 'th'
                        ? 'สร้างกระปุก Sinking Fund ใหม่'
                        : 'Create Sinking Fund'}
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

              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ชื่อกระปุก / เป้าหมาย *' : 'Fund Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={
                    lang === 'th'
                      ? 'เช่น ทริปญี่ปุ่น, ซ่อมรถ, กองทุนฉุกเฉิน'
                      : 'e.g. Japan Trip, Car Repair, Emergency Fund'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'เป้าหมายรวม *' : 'Target Amount *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={form.targetAmount}
                    onChange={(e) =>
                      setForm({ ...form, targetAmount: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'เก็บได้แล้วตอนนี้' : 'Saved So Far'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.savedAmount}
                    onChange={(e) =>
                      setForm({ ...form, savedAmount: e.target.value })
                    }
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'วันที่ต้องการใช้เงิน (ไม่บังคับ)'
                      : 'Target Date (Optional)'}
                  </label>
                  <MinimalDatePicker
                    value={form.targetDate}
                    onChange={(v) => setForm({ ...form, targetDate: v })}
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
                      setForm({ ...form, status: v as SinkingFundStatus })
                    }
                    ariaLabel="Fund Status"
                    options={[
                      {
                        value: 'active',
                        label: lang === 'th' ? 'กำลังเก็บ (Active)' : 'Active',
                      },
                      {
                        value: 'paused',
                        label: lang === 'th' ? 'พักไว้ (Paused)' : 'Paused',
                      },
                      {
                        value: 'completed',
                        label:
                          lang === 'th' ? 'ครบเป้าแล้ว (Completed)' : 'Completed',
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'บัญชีที่กันเงินเก็บไว้ (ไม่บังคับ)'
                      : 'Savings Account (Optional)'}
                  </label>
                  <DropdownSelect
                    value={form.linkedAccountId}
                    onChange={(v) => setForm({ ...form, linkedAccountId: v })}
                    ariaLabel="Savings Account"
                    options={[
                      {
                        value: '',
                        label: lang === 'th' ? 'กันไว้ในยอดรวม' : 'Virtual bucket',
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
                    {lang === 'th'
                      ? 'หมวดหมู่เมื่อนำไปใช้จ่ายจริง'
                      : 'Category When Spent'}
                  </label>
                  <DropdownSelect
                    value={form.linkedCategoryId}
                    onChange={(v) => setForm({ ...form, linkedCategoryId: v })}
                    ariaLabel="Spend Category"
                    options={[
                      {
                        value: '',
                        label: lang === 'th' ? 'เลือกตอนใช้เงิน' : 'Choose later',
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
                  {lang === 'th' ? 'บันทึก' : 'Save'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal เติมเงินเข้ากระปุก (ไม่นับเป็นรายจ่าย) */}
      {contributingFund &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setContributingFund(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[145] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <form
              onSubmit={handleConfirmTopUp}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    TOP UP SINKING FUND
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5 truncate">
                    {contributingFund.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setContributingFund(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? `ยอดที่เติม (${contributingFund.currency})`
                      : `Top-Up Amount (${contributingFund.currency})`}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={topUpAmountStr}
                    onChange={(e) => setTopUpAmountStr(e.target.value)}
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันที่เติม' : 'Date'}
                  </label>
                  <MinimalDatePicker
                    value={topUpDate}
                    onChange={setTopUpDate}
                    mode="date"
                    lang={lang}
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>
              </div>

              <label className="flex items-start justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3 cursor-pointer">
                <div className="space-y-0.5">
                  <p className="text-xs text-[#18181B]">
                    {lang === 'th'
                      ? 'โอนย้ายเงินจริงระหว่างบัญชี (Transfer)'
                      : 'Record account-to-account transfer'}
                  </p>
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th'
                      ? 'ไม่นับเป็นรายจ่ายเดือนนี้ เพื่อให้ตัวเลขงบประมาณไม่เพี้ยน'
                      : 'Logged as a transfer (not an expense) so budgets stay accurate.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={topUpCreateTransfer}
                  onChange={(e) => setTopUpCreateTransfer(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
                />
              </label>

              {topUpCreateTransfer && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'จากบัญชี' : 'From Account'}
                    </label>
                    <DropdownSelect
                      value={topUpFromAccId}
                      onChange={setTopUpFromAccId}
                      ariaLabel="From Account"
                      options={profileAccounts.map((a) => ({
                        value: a.id,
                        label: a.name,
                      }))}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'เข้าบัญชีออม' : 'To Account'}
                    </label>
                    <DropdownSelect
                      value={topUpToAccId}
                      onChange={setTopUpToAccId}
                      ariaLabel="To Account"
                      options={profileAccounts.map((a) => ({
                        value: a.id,
                        label: a.name,
                      }))}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setContributingFund(null)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  + {lang === 'th' ? 'ยืนยันเติมเงิน' : 'Confirm Top Up'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal นำเงินจากกระปุกไปใช้จ่ายจริง */}
      {spendingFund &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setSpendingFund(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[145] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <form
              onSubmit={handleConfirmSpend}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    SPEND FROM SINKING FUND
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5 truncate">
                    {spendingFund.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSpendingFund(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? `ยอดที่ใช้จริง (${spendingFund.currency})`
                      : `Spend Amount (${spendingFund.currency})`}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={spendAmountStr}
                    onChange={(e) => setSpendAmountStr(e.target.value)}
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันที่จ่าย' : 'Date'}
                  </label>
                  <MinimalDatePicker
                    value={spendDate}
                    onChange={setSpendDate}
                    mode="date"
                    lang={lang}
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3 cursor-pointer">
                <span className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'สร้างรายการรายจ่าย (Expense) และหักยอดบัญชี'
                    : 'Create expense transaction & deduct account'}
                </span>
                <input
                  type="checkbox"
                  checked={spendCreateExpense}
                  onChange={(e) => setSpendCreateExpense(e.target.checked)}
                  className="h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
                />
              </label>

              {spendCreateExpense && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'บัญชีที่จ่ายออก' : 'Account'}
                    </label>
                    <DropdownSelect
                      value={spendAccountId}
                      onChange={setSpendAccountId}
                      ariaLabel="Spend Account"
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
                      value={spendCategoryId}
                      onChange={setSpendCategoryId}
                      ariaLabel="Spend Category"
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
                  {lang === 'th' ? 'รายละเอียด' : 'Note'}
                </label>
                <input
                  type="text"
                  value={spendNote}
                  onChange={(e) => setSpendNote(e.target.value)}
                  placeholder={spendingFund.name}
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSpendingFund(null)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยืนยันใช้เงินกระปุก' : 'Confirm Spend'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};