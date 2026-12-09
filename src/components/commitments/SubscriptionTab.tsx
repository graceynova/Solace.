import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../../store/financeStore';
import { getTodayDateString } from '../../store/seedData';
import {
  BillingCycle,
  SubscriptionItem,
  SubscriptionStatus,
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

type SubFilter = 'all' | 'active' | 'paused' | 'inactive';

interface SubFormState {
  name: string;
  amount: string;
  currency: string;
  cycle: BillingCycle;
  status: SubscriptionStatus;
  nextBillingDate: string;
  linkedCategoryId: string;
  linkedAccountId: string;
  note: string;
}

export const SubscriptionTab: React.FC = () => {
  const {
    state,
    activeProfile,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    recordSubscriptionPayment,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const [filter, setFilter] = useState<SubFilter>('all');

  // Form Modal State
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);

  // Payment Confirm Modal
  const [payingSub, setPayingSub] = useState<SubscriptionItem | null>(null);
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

  const defaultSubCategoryId = useMemo(() => {
    const match = expenseCategories.find((c) =>
      /member|sub|สมาชิก|รายเดือน/i.test(`${c.name} ${c.nameEn || ''}`)
    );
    return match?.id || '';
  }, [expenseCategories]);

  const makeEmptyForm = (): SubFormState => ({
    name: '',
    amount: '',
    currency: baseCurrency,
    cycle: 'monthly',
    status: 'active',
    nextBillingDate: todayIso,
    linkedCategoryId: defaultSubCategoryId,
    linkedAccountId: profileAccounts[0]?.id || '',
    note: '',
  });

  const [form, setForm] = useState<SubFormState>(makeEmptyForm);

  const profileSubs = useMemo(
    () =>
      (state.subscriptions || []).filter(
        (s) => s.profileId === activeProfile.id
      ),
    [state.subscriptions, activeProfile.id]
  );

  const filteredSubs = useMemo(() => {
    const list = profileSubs.filter((s) =>
      filter === 'all' ? true : s.status === filter
    );
    // เรียง Active ขึ้นก่อน ตามด้วย Paused และ Inactive
    const order: Record<SubscriptionStatus, number> = {
      active: 0,
      paused: 1,
      inactive: 2,
    };
    return [...list].sort((a, b) => order[a.status] - order[b.status]);
  }, [profileSubs, filter]);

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
    setEditingSubId(null);
    setForm(makeEmptyForm());
    setFormOpen(true);
  };

  const openEditModal = (sub: SubscriptionItem) => {
    setEditingSubId(sub.id);
    setForm({
      name: sub.name,
      amount: String(sub.amount),
      currency: sub.currency || baseCurrency,
      cycle: sub.cycle,
      status: sub.status,
      nextBillingDate: sub.nextBillingDate || todayIso,
      linkedCategoryId: sub.linkedCategoryId || '',
      linkedAccountId: sub.linkedAccountId || '',
      note: sub.note || '',
    });
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const amt = Math.max(0, Number(form.amount) || 0);
    if (!cleanName || amt <= 0) return;

    const payload: Omit<SubscriptionItem, 'id' | 'profileId' | 'createdAt'> = {
      name: cleanName,
      amount: amt,
      currency: form.currency || baseCurrency,
      cycle: form.cycle,
      status: form.status,
      nextBillingDate: form.nextBillingDate || todayIso,
      linkedCategoryId: form.linkedCategoryId || undefined,
      linkedAccountId: form.linkedAccountId || undefined,
      note: form.note.trim() || undefined,
    };

    if (editingSubId) {
      updateSubscription(editingSubId, payload);
    } else {
      addSubscription(payload);
    }
    setFormOpen(false);
  };

  const openPayModal = (sub: SubscriptionItem) => {
    setPayingSub(sub);
    setPayDate(todayIso);
    setPayAccountId(sub.linkedAccountId || profileAccounts[0]?.id || '');
    setPayCategoryId(sub.linkedCategoryId || defaultSubCategoryId || '');
    setPayCreateTx(true);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingSub) return;
    recordSubscriptionPayment(payingSub.id, {
      date: payDate || todayIso,
      accountId: payAccountId || undefined,
      categoryId: payCategoryId || undefined,
      createTransaction: payCreateTx,
    });
    setPayingSub(null);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-white p-1 ring-1 ring-[#18181B]/8">
          {(
            [
              { id: 'all', th: 'ทั้งหมด', en: 'All' },
              { id: 'active', th: 'Active', en: 'Active' },
              { id: 'paused', th: 'Paused', en: 'Paused' },
              { id: 'inactive', th: 'Inactive', en: 'Inactive' },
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
          + {lang === 'th' ? 'เพิ่ม Subscription' : 'Add Subscription'}
        </button>
      </div>

      {/* Empty State */}
      {filteredSubs.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 sm:p-10 ring-1 ring-[#18181B]/8 text-center space-y-3">
          <p className="text-base text-[#18181B]">
            {lang === 'th'
              ? 'ยังไม่มีรายการ Subscription ในกลุ่มนี้'
              : 'No subscriptions in this view'}
          </p>
          <p className="text-xs text-[#71717A] max-w-md mx-auto">
            {lang === 'th'
              ? 'รวมบริการรายเดือน/รายปี เช่น Netflix, Spotify, iCloud+ หรือ ChatGPT ไว้เช็กสถานะ Active / Inactive และดูยอดรวมรายเดือนได้ทันที'
              : 'Keep track of Netflix, Spotify, iCloud+, or software memberships with one-tap Active / Inactive status.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
            >
              + {lang === 'th' ? 'เพิ่มบริการแรก' : 'Add First Subscription'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSubs.map((sub) => {
            const isActive = sub.status === 'active';
            const isPaused = sub.status === 'paused';
            const monthlyEquivInBase = convertCurrencyAmount(
              getMonthlyEquivalent(sub.amount, sub.cycle),
              sub.currency,
              baseCurrency,
              state.exchangeRatesToTHB
            );
            const daysLeft = getDaysUntilDate(sub.nextBillingDate, todayIso);
            const catLabel = sub.linkedCategoryId
              ? categoryNameMap.get(sub.linkedCategoryId)
              : undefined;
            const accLabel = sub.linkedAccountId
              ? accountNameMap.get(sub.linkedAccountId)
              : undefined;

            return (
              <div
                key={sub.id}
                className={`rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4 transition ${
                  sub.status === 'inactive' ? 'opacity-65' : ''
                }`}
              >
                {/* Header + Quick Status Switcher */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base text-[#18181B] truncate">
                      {sub.name}
                    </h3>
                    <p className="text-xs text-[#71717A] truncate mt-0.5">
                      {cycleLabel(sub.cycle)}
                      {catLabel ? ` · ${catLabel}` : ''}
                      {accLabel ? ` · ${accLabel}` : ''}
                    </p>
                  </div>

                  {/* Quick 3-State Status Toggle */}
                  <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 shrink-0">
                    {(
                      [
                        { id: 'active', label: 'Active' },
                        { id: 'paused', label: 'Pause' },
                        { id: 'inactive', label: 'Off' },
                      ] as const
                    ).map((st) => {
                      const selected = sub.status === st.id;
                      const activeColor =
                        st.id === 'active'
                          ? 'bg-[#16A34A] text-white'
                          : st.id === 'paused'
                            ? 'bg-amber-500 text-white'
                            : 'bg-[#71717A] text-white';
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            updateSubscription(sub.id, { status: st.id })
                          }
                          className={`rounded-full px-2 py-0.5 text-[10px] transition cursor-pointer ${
                            selected
                              ? activeColor
                              : 'text-[#71717A] hover:text-[#18181B]'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Amount & Monthly Equivalent */}
                <div className="space-y-1 tabular-nums">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl text-[#18181B]">
                      <DotMatrixMoney
                        value={formatMoney(sub.amount, sub.currency, locale)}
                      />
                    </span>
                    <span className="text-xs text-[#71717A]">
                      / {cycleLabel(sub.cycle)}
                    </span>
                  </div>

                  {(sub.cycle !== 'monthly' || sub.currency !== baseCurrency) && (
                    <p className="text-[11px] text-[#71717A]">
                      ≈{' '}
                      <DotMatrixMoney
                        value={formatMoney(
                          monthlyEquivInBase,
                          baseCurrency,
                          locale
                        )}
                      />{' '}
                      / {lang === 'th' ? 'เดือน' : 'mo'}
                    </p>
                  )}
                </div>

                {/* Next Billing Info */}
                <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-[#71717A]">
                    {lang === 'th' ? 'ตัดรอบถัดไป' : 'Next billing'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#18181B]">{sub.nextBillingDate}</span>
                    {isActive && daysLeft !== null && daysLeft <= 7 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          daysLeft < 0
                            ? 'bg-rose-100 text-[#BE123C]'
                            : 'bg-amber-100 text-[#B45309]'
                        }`}
                      >
                        {daysLeft < 0
                          ? lang === 'th'
                            ? 'เลยรอบ'
                            : 'Due'
                          : daysLeft === 0
                            ? lang === 'th'
                              ? 'วันนี้'
                              : 'Today'
                            : `${daysLeft}d`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#18181B]/6">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(sub)}
                      className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไข' : 'Edit'}
                    </button>

                    {confirmDeleteId === sub.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            deleteSubscription(sub.id);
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
                        onClick={() => setConfirmDeleteId(sub.id)}
                        className="rounded-xl px-2.5 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบ' : 'Delete'}
                      </button>
                    )}
                  </div>

                  {isActive ? (
                    <button
                      type="button"
                      onClick={() => openPayModal(sub)}
                      className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'บันทึกจ่ายรอบนี้' : 'Log Payment'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateSubscription(sub.id, { status: 'active' })
                      }
                      className="rounded-xl gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      {isPaused
                        ? lang === 'th'
                          ? 'กลับมา Active'
                          : 'Resume'
                        : lang === 'th'
                          ? 'เปิดใช้งานใหม่'
                          : 'Reactivate'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal เพิ่ม / แก้ไข Subscription */}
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
                    SUBSCRIPTION
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {editingSubId
                      ? lang === 'th'
                        ? 'แก้ไข Subscription'
                        : 'Edit Subscription'
                      : lang === 'th'
                        ? 'เพิ่ม Subscription ใหม่'
                        : 'Add Subscription'}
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
                  {lang === 'th' ? 'ชื่อบริการ *' : 'Service Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Netflix, Spotify, iCloud+, ChatGPT..."
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ราคาต่อรอบ *' : 'Amount *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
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
                    {lang === 'th' ? 'รอบบิล' : 'Billing Cycle'}
                  </label>
                  <DropdownSelect
                    value={form.cycle}
                    onChange={(v) =>
                      setForm({ ...form, cycle: v as BillingCycle })
                    }
                    ariaLabel="Billing Cycle"
                    options={[
                      {
                        value: 'monthly',
                        label: lang === 'th' ? 'รายเดือน' : 'Monthly',
                      },
                      {
                        value: 'yearly',
                        label: lang === 'th' ? 'รายปี' : 'Yearly',
                      },
                      {
                        value: 'quarterly',
                        label: lang === 'th' ? 'ราย 3 เดือน' : 'Quarterly',
                      },
                      {
                        value: 'weekly',
                        label: lang === 'th' ? 'รายสัปดาห์' : 'Weekly',
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'วันตัดรอบถัดไป' : 'Next Billing Date'}
                  </label>
                  <MinimalDatePicker
                    value={form.nextBillingDate}
                    onChange={(v) => setForm({ ...form, nextBillingDate: v })}
                    mode="date"
                    lang={lang}
                    buttonClassName="bg-[#F7F7F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'สถานะการใช้งาน' : 'Status'}
                  </label>
                  <DropdownSelect
                    value={form.status}
                    onChange={(v) =>
                      setForm({ ...form, status: v as SubscriptionStatus })
                    }
                    ariaLabel="Subscription Status"
                    options={[
                      { value: 'active', label: 'Active' },
                      {
                        value: 'paused',
                        label: lang === 'th' ? 'พักชั่วคราว (Paused)' : 'Paused',
                      },
                      {
                        value: 'inactive',
                        label: lang === 'th' ? 'ยกเลิกแล้ว (Inactive)' : 'Inactive',
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'ผูก Category (ไม่บังคับ)'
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
                      ? 'บัญชี / บัตรที่ตัดจ่าย'
                      : 'Payment Account'}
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

      {/* Modal บันทึกจ่ายรอบบิล */}
      {payingSub &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPayingSub(null)}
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
                    LOG SUBSCRIPTION PAYMENT
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5 truncate">
                    {payingSub.name} ·{' '}
                    <DotMatrixMoney
                      value={formatMoney(
                        payingSub.amount,
                        payingSub.currency,
                        locale
                      )}
                    />
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingSub(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'วันที่จ่ายรอบบิล' : 'Payment Date'}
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
                    ? 'บันทึกรายจ่ายลง Transaction และหักยอดบัญชี'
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
                  onClick={() => setPayingSub(null)}
                  className="rounded-xl gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl gf-tactile-dark px-5 py-2 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'ยืนยัน & เลื่อนรอบถัดไป' : 'Confirm & Advance'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};