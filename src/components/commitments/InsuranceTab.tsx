import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../../store/financeStore';
import { getTodayDateString } from '../../store/seedData';
import {
  BillingCycle,
  InsuranceItem,
  InsuranceStatus,
} from '../../types/finance';
import {
  convertCurrencyAmount,
  formatMoney,
  getDaysUntilDate,
  getMonthlyEquivalent,
} from '../../utils/financeCalc';
import { DotMatrixMoney } from '../DotMatrixMoney';
import { DropdownSelect } from '../DropdownSelect';
import { MinimalDatePicker } from '../MinimalDatePicker';

type InsFilter = 'all' | 'active' | 'inactive';

interface InsuranceFormState {
  name: string;
  provider: string;
  policyNumber: string;
  currency: string;
  premiumAmount: string;
  cycle: BillingCycle;
  status: InsuranceStatus;
  renewalDate: string;
  coverageAmount: string;
  cashValue: string;
  includeCashValueInNetWorth: boolean;
  linkedCategoryId: string;
  linkedAccountId: string;
  note: string;
}

export const InsuranceTab: React.FC = () => {
  const {
    state,
    activeProfile,
    addInsurance,
    updateInsurance,
    deleteInsurance,
    recordInsurancePayment,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const [filter, setFilter] = useState<InsFilter>('all');

  // Form Modal State
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingInsId, setEditingInsId] = useState<string | null>(null);

  // Payment Modal State
  const [payingIns, setPayingIns] = useState<InsuranceItem | null>(null);
  const [payDate, setPayDate] = useState<string>(todayIso);
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payCategoryId, setPayCategoryId] = useState<string>('');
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

  const defaultInsCategoryId = useMemo(() => {
    const match = expenseCategories.find((c) =>
      /insur|health|medical|ประกัน|สุขภาพ/i.test(`${c.name} ${c.nameEn || ''}`)
    );
    return match?.id || '';
  }, [expenseCategories]);

  const makeEmptyForm = (): InsuranceFormState => ({
    name: '',
    provider: '',
    policyNumber: '',
    currency: baseCurrency,
    premiumAmount: '',
    cycle: 'yearly',
    status: 'active',
    renewalDate: todayIso,
    coverageAmount: '',
    cashValue: '',
    includeCashValueInNetWorth: false,
    linkedCategoryId: defaultInsCategoryId,
    linkedAccountId: profileAccounts[0]?.id || '',
    note: '',
  });

  const [form, setForm] = useState<InsuranceFormState>(makeEmptyForm);

  const profileInsurances = useMemo(
    () =>
      (state.insurances || []).filter(
        (ins) => ins.profileId === activeProfile.id
      ),
    [state.insurances, activeProfile.id]
  );

  const filteredInsurances = useMemo(() => {
    return profileInsurances
      .filter((ins) => (filter === 'all' ? true : ins.status === filter))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return (a.renewalDate || '').localeCompare(b.renewalDate || '');
      });
  }, [profileInsurances, filter]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.categories) {
      map.set(c.id, (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id);
    }
    return map;
  }, [state.categories, lang]);

  const cycleLabel = (cycle: BillingCycle) => {
    if (lang === 'th') {
      if (cycle === 'weekly') return 'รายสัปดาห์';
      if (cycle === 'quarterly') return 'ราย 3 เดือน';
      if (cycle === 'yearly') return 'รายปี';
      return 'รายเดือน';
    }
    if (cycle === 'weekly') return 'Weekly';
    if (cycle === 'quarterly') return 'Quarterly';
    if (cycle === 'yearly') return 'Yearly';
    return 'Monthly';
  };

  const openAddModal = () => {
    setEditingInsId(null);
    setForm(makeEmptyForm());
    setFormOpen(true);
  };

  const openEditModal = (ins: InsuranceItem) => {
    setEditingInsId(ins.id);
    setForm({
      name: ins.name,
      provider: ins.provider || '',
      policyNumber: ins.policyNumber || '',
      currency: ins.currency || baseCurrency,
      premiumAmount: String(ins.premiumAmount),
      cycle: ins.cycle,
      status: ins.status,
      renewalDate: ins.renewalDate || todayIso,
      coverageAmount:
        typeof ins.coverageAmount === 'number'
          ? String(ins.coverageAmount)
          : '',
      cashValue:
        typeof ins.cashValue === 'number' ? String(ins.cashValue) : '',
      includeCashValueInNetWorth: Boolean(ins.includeCashValueInNetWorth),
      linkedCategoryId: ins.linkedCategoryId || '',
      linkedAccountId: ins.linkedAccountId || '',
      note: ins.note || '',
    });
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const premiumNum = Math.max(0, Number(form.premiumAmount) || 0);
    if (!cleanName || premiumNum <= 0) return;

    const coverageNum = form.coverageAmount.trim()
      ? Math.max(0, Number(form.coverageAmount) || 0)
      : undefined;
    const cashValNum = form.cashValue.trim()
      ? Math.max(0, Number(form.cashValue) || 0)
      : undefined;

    const payload: Omit<InsuranceItem, 'id' | 'profileId' | 'createdAt'> = {
      name: cleanName,
      provider: form.provider.trim() || undefined,
      policyNumber: form.policyNumber.trim() || undefined,
      currency: form.currency || baseCurrency,
      premiumAmount: premiumNum,
      cycle: form.cycle,
      status: form.status,
      renewalDate: form.renewalDate || todayIso,
      coverageAmount: coverageNum,
      cashValue: cashValNum,
      includeCashValueInNetWorth: Boolean(
        cashValNum && cashValNum > 0 && form.includeCashValueInNetWorth
      ),
      linkedCategoryId: form.linkedCategoryId || undefined,
      linkedAccountId: form.linkedAccountId || undefined,
      note: form.note.trim() || undefined,
    };

    if (editingInsId) {
      updateInsurance(editingInsId, payload);
    } else {
      addInsurance(payload);
    }
    setFormOpen(false);
  };

  const openPayModal = (ins: InsuranceItem) => {
    setPayingIns(ins);
    setPayDate(todayIso);
    setPayAccountId(ins.linkedAccountId || profileAccounts[0]?.id || '');
    setPayCategoryId(ins.linkedCategoryId || defaultInsCategoryId || '');
    setPayCreateTx(true);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingIns) return;
    recordInsurancePayment(payingIns.id, {
      date: payDate || todayIso,
      accountId: payAccountId || undefined,
      categoryId: payCategoryId || undefined,
      createTransaction: payCreateTx,
    });
    setPayingIns(null);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-2xl bg-white p-1 ring-1 ring-[#18181B]/8">
          {(
            [
              { id: 'all', th: 'ทั้งหมด', en: 'All' },
              { id: 'active', th: 'คุ้มครองอยู่ (Active)', en: 'Active' },
              { id: 'inactive', th: 'หมดอายุ / ปิดไว้', en: 'Inactive' },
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
          + {lang === 'th' ? 'เพิ่มกรมธรรม์ประกัน' : 'Add Insurance Policy'}
        </button>
      </div>

      {/* Empty State */}
      {filteredInsurances.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 sm:p-10 ring-1 ring-[#18181B]/8 text-center space-y-3">
          <p className="text-base text-[#18181B]">
            {lang === 'th'
              ? 'ยังไม่มีข้อมูลกรมธรรม์ประกัน'
              : 'No insurance policies added yet'}
          </p>
          <p className="text-xs text-[#71717A] max-w-md mx-auto">
            {lang === 'th'
              ? 'บันทึกประกันสุขภาพ ประกันรถยนต์ หรือประกันออมทรัพย์ไว้ที่นี่ เพื่อดูยอดกันเงินเฉลี่ยต่อเดือนและเตือนวันต่ออายุล่วงหน้า'
              : 'Track health, auto, or savings insurance policies here to monitor monthly reserve costs and renewal dates.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
            >
              + {lang === 'th' ? 'เพิ่มกรมธรรม์แรก' : 'Add First Policy'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredInsurances.map((ins) => {
            const isActive = ins.status === 'active';
            const monthlyReserveBase = convertCurrencyAmount(
              getMonthlyEquivalent(ins.premiumAmount, ins.cycle),
              ins.currency,
              baseCurrency,
              state.exchangeRatesToTHB
            );
            const daysLeft = getDaysUntilDate(ins.renewalDate, todayIso);
            const catLabel = ins.linkedCategoryId
              ? categoryNameMap.get(ins.linkedCategoryId)
              : undefined;

            return (
              <div
                key={ins.id}
                className={`rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4 transition ${
                  !isActive ? 'opacity-65' : ''
                }`}
              >
                {/* Top Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base text-[#18181B] truncate">
                      {ins.name}
                    </h3>
                    <p className="text-xs text-[#71717A] mt-0.5 truncate">
                      {ins.provider ||
                        (lang === 'th' ? 'ไม่ระบุบริษัทประกัน' : 'Insurance')}
                      {ins.policyNumber ? ` · #${ins.policyNumber}` : ''}
                      {catLabel ? ` · ${catLabel}` : ''}
                    </p>
                  </div>

                  {/* Quick Active / Inactive Toggle */}
                  <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 shrink-0">
                    {(
                      [
                        { id: 'active', label: 'Active' },
                        { id: 'inactive', label: 'Off' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          updateInsurance(ins.id, { status: st.id })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[10px] transition cursor-pointer ${
                          ins.status === st.id
                            ? st.id === 'active'
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-[#71717A] text-white'
                            : 'text-[#71717A] hover:text-[#18181B]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Premium & Monthly Reserve */}
                <div className="space-y-1 tabular-nums">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl text-[#18181B]">
                      <DotMatrixMoney
                        value={formatMoney(
                          ins.premiumAmount,
                          ins.currency,
                          locale
                        )}
                      />
                    </span>
                    <span className="text-xs text-[#71717A]">
                      / {cycleLabel(ins.cycle)}
                    </span>
                  </div>

                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th' ? 'ควรกันเงินเฉลี่ย' : 'Monthly reserve'}:{' '}
                    <span className="text-[#18181B]">
                      <DotMatrixMoney
                        value={formatMoney(
                          monthlyReserveBase,
                          baseCurrency,
                          locale
                        )}
                      />
                    </span>{' '}
                    / {lang === 'th' ? 'เดือน' : 'mo'}
                  </p>
                </div>

                {/* Coverage / Cash Value / Renewal Box */}
                <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 space-y-1.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'วันต่ออายุถัดไป' : 'Next renewal'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#18181B]">{ins.renewalDate}</span>
                      {isActive && daysLeft !== null && daysLeft <= 30 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            daysLeft < 0
                              ? 'bg-rose-100 text-[#BE123C]'
                              : 'bg-amber-100 text-[#B45309]'
                          }`}
                        >
                          {daysLeft < 0
                            ? lang === 'th'
                              ? 'เลยกำหนด'
                              : 'Overdue'
                            : daysLeft === 0
                              ? lang === 'th'
                                ? 'วันนี้'
                                : 'Today'
                              : lang === 'th'
                                ? `อีก ${daysLeft} วัน`
                                : `${daysLeft}d`}
                        </span>
                      )}
                    </div>
                  </div>

                  {typeof ins.coverageAmount === 'number' &&
                    ins.coverageAmount > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#71717A]">
                          {lang === 'th' ? 'วงเงินคุ้มครอง' : 'Coverage'}
                        </span>
                        <span className="text-[#18181B]">
                          <DotMatrixMoney
                            value={formatMoney(
                              ins.coverageAmount,
                              ins.currency,
                              locale
                            )}
                          />
                        </span>
                      </div>
                    )}

                  {typeof ins.cashValue === 'number' && ins.cashValue > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#71717A]">
                        {lang === 'th'
                          ? 'มูลค่าสะสม (ออมทรัพย์)'
                          : 'Cash Value'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#15803D]">
                        <DotMatrixMoney
                          value={formatMoney(
                            ins.cashValue,
                            ins.currency,
                            locale
                          )}
                        />
                        {ins.includeCashValueInNetWorth && (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px]">
                            +NW
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(ins)}
                      className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไข' : 'Edit'}
                    </button>

                    {confirmDeleteId === ins.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            deleteInsurance(ins.id);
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
                        onClick={() => setConfirmDeleteId(ins.id)}
                        className="rounded-xl px-2.5 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบ' : 'Delete'}
                      </button>
                    )}
                  </div>

                  {isActive && (
                    <button
                      type="button"
                      onClick={() => openPayModal(ins)}
                      className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'บันทึกจ่ายเบี้ย' : 'Log Premium'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal เพิ่ม / แก้ไขประกัน */}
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
                    INSURANCE POLICY
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {editingInsId
                      ? lang === 'th'
                        ? 'แก้ไขกรมธรรม์ประกัน'
                        : 'Edit Insurance Policy'
                      : lang === 'th'
                        ? 'เพิ่มกรมธรรม์ประกันใหม่'
                        : 'Add Insurance Policy'}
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
                    {lang === 'th' ? 'ชื่อประกัน *' : 'Policy Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={
                      lang === 'th'
                        ? 'เช่น ประกันสุขภาพ, ประกันรถยนต์'
                        : 'e.g. Health Insurance, Car Insurance'
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'บริษัทประกัน' : 'Provider'}
                  </label>
                  <input
                    type="text"
                    value={form.provider}
                    onChange={(e) =>
                      setForm({ ...form, provider: e.target.value })
                    }
                    placeholder="AIA, FWD, Viriyah..."
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ค่าเบี้ยประกัน *' : 'Premium *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={form.premiumAmount}
                    onChange={(e) =>
                      setForm({ ...form, premiumAmount: e.target.value })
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

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'รอบชำระเบี้ย' : 'Cycle'}
                  </label>
                  <DropdownSelect
                    value={form.cycle}
                    onChange={(v) =>
                      setForm({ ...form, cycle: v as BillingCycle })
                    }
                    ariaLabel="Billing Cycle"
                    options={[
                      {
                        value: 'yearly',
                        label: lang === 'th' ? 'รายปี' : 'Yearly',
                      },
                      {
                        value: 'monthly',
                        label: lang === 'th' ? 'รายเดือน' : 'Monthly',
                      },
                      {
                        value: 'quarterly',
                        label: lang === 'th' ? 'ราย 3 เดือน' : 'Quarterly',
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันต่ออายุถัดไป' : 'Next Renewal Date'}
                  </label>
                  <MinimalDatePicker
                    value={form.renewalDate}
                    onChange={(v) => setForm({ ...form, renewalDate: v })}
                    mode="date"
                    lang={lang}
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'เลขกรมธรรม์ (ไม่บังคับ)' : 'Policy No.'}
                  </label>
                  <input
                    type="text"
                    value={form.policyNumber}
                    onChange={(e) =>
                      setForm({ ...form, policyNumber: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'วงเงินคุ้มครอง (ไม่บังคับ)'
                      : 'Coverage Amount (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.coverageAmount}
                    onChange={(e) =>
                      setForm({ ...form, coverageAmount: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'มูลค่าสะสม (ประกันออมทรัพย์)'
                      : 'Cash Value (Savings Policy)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.cashValue}
                    onChange={(e) =>
                      setForm({ ...form, cashValue: e.target.value })
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {Number(form.cashValue) > 0 && (
                <label className="flex items-start justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <p className="text-xs text-[#18181B]">
                      {lang === 'th'
                        ? 'บวกมูลค่าสะสมนี้เข้าใน Total Net Worth'
                        : 'Include cash value in Total Net Worth'}
                    </p>
                    <p className="text-[11px] text-[#71717A]">
                      {lang === 'th'
                        ? 'เหมาะสำหรับประกันชีวิตแบบสะสมทรัพย์ที่มีมูลค่าเวนคืน'
                        : 'Useful for endowment or savings-linked life policies.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.includeCashValueInNetWorth}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        includeCashValueInNetWorth: e.target.checked,
                      })
                    }
                    className="mt-1 h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
                  />
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'ผูก Category ตอนจ่ายเบี้ย'
                      : 'Linked Category'}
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
                    {lang === 'th' ? 'บัญชีที่จ่ายประจำ' : 'Default Account'}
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

      {/* Modal บันทึกจ่ายเบี้ยประกัน */}
      {payingIns &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPayingIns(null)}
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
                    LOG INSURANCE PREMIUM
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5 truncate">
                    {payingIns.name} ·{' '}
                    <DotMatrixMoney
                      value={formatMoney(
                        payingIns.premiumAmount,
                        payingIns.currency,
                        locale
                      )}
                    />
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingIns(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'วันที่ชำระเบี้ย' : 'Payment Date'}
                </label>
                <MinimalDatePicker
                  value={payDate}
                  onChange={setPayDate}
                  mode="date"
                  lang={lang}
                  buttonClassName="bg-[#F7F7F6]"
                />
              </div>

              <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F7F6] p-3 cursor-pointer">
                <span className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'สร้างรายการรายจ่าย (Transaction) และตัดยอดบัญชี'
                    : 'Record expense transaction & deduct account'}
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

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPayingIns(null)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยืนยัน & เลื่อนวันต่ออายุ' : 'Confirm & Renew'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};