import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction, TransactionType } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { AmountCalculator } from './AmountCalculator';
import { CategoryIconBadge } from './CategoryIconBadge';
import { DropdownSelect } from './DropdownSelect';
import { TagBadgePill } from './TagBadgePill';

export interface TransactionModalProps {
  open: boolean;
  editingTx?: FinanceTransaction | null;
  defaultDate?: string;
  onClose: () => void;
}

interface TimePickerState {
  hour12: number; // 1..12
  minute: number; // 0..59
  period: 'AM' | 'PM';
}

const MAX_RECEIPT_IMAGES = 3;
const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;

function getCategoryLabel(cat: any, lang: 'th' | 'en'): string {
  if (!cat) return '';
  if (lang === 'en' && cat.nameEn && String(cat.nameEn).trim()) {
    return String(cat.nameEn).trim();
  }
  if (cat.name && String(cat.name).trim()) {
    return String(cat.name).trim();
  }
  return String(cat.id || 'Category');
}

function getAccountBadgeText(name: string): string {
  const clean = (name || '').trim();
  if (!clean) return '💳';
  if (/k-?plus|kbank|กสิกร/i.test(clean)) return 'K+';
  if (/scb|ไทยพาณิชย์/i.test(clean)) return 'SCB';
  if (/bbl|กรุงเทพ/i.test(clean)) return 'BBL';
  if (/ktb|กรุงไทย/i.test(clean)) return 'KTB';
  if (/cash|เงินสด/i.test(clean)) return '💵';
  return clean.slice(0, 2).toUpperCase();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getInitialTimeState(rawTime?: string): TimePickerState {
  if (rawTime && /^\d{1,2}:\d{2}/.test(rawTime)) {
    const [hStr, mStr] = rawTime.split(':');
    const h24 = Number(hStr);
    const min = Number(mStr);
    if (Number.isFinite(h24) && Number.isFinite(min)) {
      const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return {
        hour12: h12,
        minute: Math.max(0, Math.min(59, min)),
        period,
      };
    }
  }
  const now = new Date();
  const h24 = now.getHours();
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12: h12,
    minute: now.getMinutes(),
    period,
  };
}

function formatTime24(tState: TimePickerState): string {
  let h24 = tState.hour12 % 12;
  if (tState.period === 'PM') h24 += 12;
  return `${pad2(h24)}:${pad2(tState.minute)}`;
}

function stepHour12(current: number, delta: number): number {
  const zeroBased = (((current - 1 + delta) % 12) + 12) % 12;
  return zeroBased + 1;
}

function stepMinute(current: number, delta: number): number {
  return (((current + delta) % 60) + 60) % 60;
}

// ตารางปฏิทินเรียงวันจันทร์ - อาทิตย์ (Mon - Sun) ตามแบบภาพ Reference
function buildMondayFirstMonthCells(
  year: number,
  monthZeroBased: number
): Array<{ iso: string | null; day: number | null }> {
  const sundayFirstDow = new Date(year, monthZeroBased, 1).getDay(); // 0=Sun..6=Sat
  const mondayFirstOffset = (sundayFirstDow + 6) % 7; // 0=Mon..6=Sun
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();

  const cells: Array<{ iso: string | null; day: number | null }> = [];
  for (let i = 0; i < mondayFirstOffset; i++) {
    cells.push({ iso: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: `${year}-${pad2(monthZeroBased + 1)}-${pad2(d)}`,
      day: d,
    });
  }
  return cells;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  editingTx,
  defaultDate,
  onClose,
}) => {
  const {
    state,
    activeProfile,
    addTransaction,
    updateTransaction,
    addTag,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;
  const todayIso = getTodayDateString();

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (a) => a.profileId === activeProfile.id && !a.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const profileTags = useMemo(
    () =>
      (state.tags || []).filter(
        (tg: any) => !tg.profileId || tg.profileId === activeProfile.id
      ),
    [state.tags, activeProfile.id]
  );

  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState<string>('');
  const [currency, setCurrency] = useState<string>(baseCurrency);
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [doNotBindAccount, setDoNotBindAccount] = useState<boolean>(false);
  const [categoryId, setCategoryId] = useState<string>('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState<string>('');
  const [pendingSelectTagName, setPendingSelectTagName] = useState<
    string | null
  >(null);

  const [date, setDate] = useState<string>(defaultDate || todayIso);
  const [txTime, setTxTime] = useState<TimePickerState>(() =>
    getInitialTimeState()
  );

  // สถานะของ Centered Select Date & Time Modal
  const [dateModalOpen, setDateModalOpen] = useState<boolean>(false);
  const [draftDate, setDraftDate] = useState<string>(defaultDate || todayIso);
  const [draftTime, setDraftTime] = useState<TimePickerState>(() =>
    getInitialTimeState()
  );
  const [calViewYear, setCalViewYear] = useState<number>(
    () =>
      Number((defaultDate || todayIso).slice(0, 4)) || new Date().getFullYear()
  );
  const [calViewMonth, setCalViewMonth] = useState<number>(
    () => (Number((defaultDate || todayIso).slice(5, 7)) || 1) - 1
  );

  const [note, setNote] = useState<string>('');
  const [receiptImages, setReceiptImages] = useState<string[]>([]);
  const [inspectReceiptUrl, setInspectReceiptUrl] = useState<string | null>(
    null
  );
  const [tagsPopoverOpen, setTagsPopoverOpen] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const availableCategories = useMemo(() => {
    const list = (state.categories || []).filter(
      (c: any) => !c.profileId || c.profileId === activeProfile.id
    );
    if (type === 'transfer') return list;
    const filtered = list.filter(
      (c: any) => !c.type || c.type === type || c.type === 'both'
    );
    return filtered.length > 0 ? filtered : list;
  }, [state.categories, activeProfile.id, type]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setDateModalOpen(false);
    setTagsPopoverOpen(false);
    setInspectReceiptUrl(null);
    setPendingSelectTagName(null);

    if (editingTx) {
      const isUnbound =
        editingTx.type !== 'transfer' && !editingTx.accountId;
      setType(editingTx.type);
      setAmountStr(String(editingTx.amount));
      setCurrency(editingTx.currency);
      setDoNotBindAccount(isUnbound);
      setAccountId(editingTx.accountId || profileAccounts[0]?.id || '');
      setToAccountId(
        editingTx.toAccountId ||
          profileAccounts.find((a) => a.id !== editingTx.accountId)?.id ||
          profileAccounts[0]?.id ||
          ''
      );
      setCategoryId(editingTx.categoryId);
      setSelectedTagIds(editingTx.tagIds || []);
      setDate(editingTx.date);
      setDraftDate(editingTx.date);
      const initTime = getInitialTimeState((editingTx as any).time);
      setTxTime(initTime);
      setDraftTime(initTime);
      setCalViewYear(
        Number(editingTx.date.slice(0, 4)) || new Date().getFullYear()
      );
      setCalViewMonth((Number(editingTx.date.slice(5, 7)) || 1) - 1);
      setNote(editingTx.note || '');
      setReceiptImages(
        Array.isArray(editingTx.receiptImages)
          ? editingTx.receiptImages.slice(0, MAX_RECEIPT_IMAGES)
          : []
      );
    } else {
      const initDate = defaultDate || getTodayDateString();
      const defaultAcc = profileAccounts[0]?.id || '';
      const secondAcc =
        profileAccounts.find((a) => a.id !== defaultAcc)?.id || defaultAcc;
      const defaultCat =
        state.categories.find(
          (c: any) => !c.type || c.type === 'expense' || c.type === 'both'
        )?.id ||
        state.categories[0]?.id ||
        '';
      const initTime = getInitialTimeState();

      setType('expense');
      setAmountStr('');
      setCurrency(baseCurrency);
      setDoNotBindAccount(false);
      setAccountId(defaultAcc);
      setToAccountId(secondAcc);
      setCategoryId(defaultCat);
      setSelectedTagIds([]);
      setDate(initDate);
      setDraftDate(initDate);
      setTxTime(initTime);
      setDraftTime(initTime);
      setCalViewYear(
        Number(initDate.slice(0, 4)) || new Date().getFullYear()
      );
      setCalViewMonth((Number(initDate.slice(5, 7)) || 1) - 1);
      setNote('');
      setReceiptImages([]);
    }
  }, [
    open,
    editingTx,
    defaultDate,
    profileAccounts,
    state.categories,
    baseCurrency,
  ]);

  useEffect(() => {
    if (!pendingSelectTagName) return;
    const found = profileTags.find(
      (tg: any) =>
        String(tg.name || '').trim().toLowerCase() ===
        pendingSelectTagName.toLowerCase()
    );
    if (found) {
      setSelectedTagIds((prev) =>
        prev.includes(found.id) ? prev : [...prev, found.id]
      );
      setPendingSelectTagName(null);
    }
  }, [profileTags, pendingSelectTagName]);

  useEffect(() => {
    if (type === 'transfer') {
      setDoNotBindAccount(false);
    }
  }, [type]);

  useEffect(() => {
    if (!open || editingTx || type === 'transfer') return;
    if (
      availableCategories.length > 0 &&
      !availableCategories.some((c: any) => c.id === categoryId)
    ) {
      setCategoryId(availableCategories[0].id);
    }
  }, [type, open, editingTx, availableCategories, categoryId]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const monthCells = useMemo(
    () => buildMondayFirstMonthCells(calViewYear, calViewMonth),
    [calViewYear, calViewMonth]
  );

  const calMonthTitle = useMemo(() => {
    const d = new Date(calViewYear, calViewMonth, 1);
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [calViewYear, calViewMonth, locale]);

  if (!open) return null;

  const currencies = Object.keys(state.exchangeRatesToTHB);
  const effectiveUnbound = type !== 'transfer' && doNotBindAccount;

  const fromAccObj =
    profileAccounts.find((a) => a.id === accountId) || profileAccounts[0];
  const toAccObj =
    profileAccounts.find((a) => a.id === toAccountId) ||
    profileAccounts.find((a) => a.id !== fromAccObj?.id) ||
    fromAccObj;

  const numericAmount = Number(amountStr);
  const txRateToTHB = state.exchangeRatesToTHB[currency] ?? 1;
  const baseRateToTHB = state.exchangeRatesToTHB[baseCurrency] ?? 1;
  const exchangeRateToBase =
    baseRateToTHB > 0 ? txRateToTHB / baseRateToTHB : 1;
  const convertedBaseAmount = Number.isFinite(numericAmount)
    ? numericAmount * exchangeRateToBase
    : 0;

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleCreateTag = () => {
    const clean = newTagName.trim();
    if (!clean) return;
    addTag(clean);
    setPendingSelectTagName(clean);
    setNewTagName('');
  };

  const handleOpenCenteredDateModal = () => {
    setTagsPopoverOpen(false);
    const activeIso = date || todayIso;
    const parts = activeIso.split('-').map(Number);
    if (parts.length === 3 && parts[0] && parts[1]) {
      setCalViewYear(parts[0]);
      setCalViewMonth(parts[1] - 1);
    }
    setDraftDate(activeIso);
    setDraftTime(txTime);
    setDateModalOpen(true);
  };

  const handleStepCalMonth = (delta: number) => {
    const next = new Date(calViewYear, calViewMonth + delta, 1);
    setCalViewYear(next.getFullYear());
    setCalViewMonth(next.getMonth());
  };

  const handleConfirmCenteredDate = () => {
    setDate(draftDate || todayIso);
    setTxTime(draftTime);
    setDateModalOpen(false);
  };

  const handleAddReceiptFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = MAX_RECEIPT_IMAGES - receiptImages.length;
    if (remainingSlots <= 0) return;

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    selectedFiles.forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      if (file.size > MAX_RECEIPT_BYTES) {
        setErrorMsg(
          lang === 'th'
            ? 'ขนาดรูปบิลแต่ละรูปต้องไม่เกิน 3 MB ครับ'
            : 'Each receipt image must be under 3 MB'
        );
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setReceiptImages((prev) =>
            prev.length >= MAX_RECEIPT_IMAGES
              ? prev
              : [...prev, reader.result as string]
          );
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveReceiptImage = (idx: number) => {
    setReceiptImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSwapTransferAccounts = () => {
    if (!fromAccObj || !toAccObj) return;
    const prevFrom = accountId;
    setAccountId(toAccountId);
    setToAccountId(prevFrom);
  };

  const handleSubmitConfirm = () => {
    setErrorMsg('');

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMsg(t(lang, 'invalidAmountError'));
      return;
    }

    if (!effectiveUnbound && !accountId) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณาเลือกบัญชี/กระเป๋าเงิน หรือติ๊กไม่ผูกบัญชีส่วนตัว'
          : 'Please select an account or check "Do not bind personal account"'
      );
      return;
    }

    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณาเลือกบัญชีปลายทางที่ไม่ซ้ำกับบัญชีต้นทาง'
          : 'Please select a different destination account'
      );
      return;
    }

    const txInput: any = {
      type,
      amount: numericAmount,
      currency,
      exchangeRateToBase,
      accountId: effectiveUnbound ? '' : accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId:
        type === 'transfer'
          ? ''
          : categoryId || availableCategories[0]?.id || 'uncategorized',
      tagIds: selectedTagIds,
      date: date || getTodayDateString(),
      time: formatTime24(txTime),
      note: note.trim() || undefined,
      receiptImages: receiptImages.length > 0 ? receiptImages : undefined,
      createdAt: editingTx?.createdAt || new Date().toISOString(),
    };

    if (editingTx) {
      updateTransaction(editingTx.id, {
        ...txInput,
        baseAmount: convertedBaseAmount,
      });
    } else {
      addTransaction(txInput);
    }

    onClose();
  };

  const weekdayHeadersMonFirst =
    lang === 'th'
      ? ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const prevHour12 = stepHour12(draftTime.hour12, -1);
  const nextHour12 = stepHour12(draftTime.hour12, 1);
  const prevMin = stepMinute(draftTime.minute, -1);
  const nextMin = stepMinute(draftTime.minute, 1);

  const modalContent = (
    <div
      className="fixed inset-0 z-[150] flex flex-col md:items-center md:justify-center bg-[#F5F3EE] md:bg-black/40 md:backdrop-blur-xs p-0 md:p-4 md:overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full h-[100dvh] md:h-auto md:max-w-md rounded-none md:rounded-[32px] bg-[#F5F3EE] ring-0 md:ring-1 md:ring-[#18181B]/12 shadow-none md:shadow-2xl flex flex-col justify-between overflow-hidden md:my-auto md:max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 md:px-5 pt-[max(1rem,env(safe-area-inset-top))] md:pt-4 pb-2 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-white/80 hover:bg-white text-xs text-[#18181B] flex items-center justify-center cursor-pointer ring-1 ring-[#18181B]/8"
            >
              ✕
            </button>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs text-[#18181B] ring-1 ring-[#18181B]/8">
              <span>📒</span>
              <span className="truncate max-w-36">{activeProfile.name}</span>
            </div>
          </div>

          {/* 3 Mode Tabs */}
          <div className="grid grid-cols-3 text-center border-b border-[#18181B]/8">
            {(['expense', 'income', 'transfer'] as TransactionType[]).map(
              (txType) => {
                const isActive = type === txType;
                const label =
                  txType === 'expense'
                    ? lang === 'th'
                      ? 'รายจ่าย'
                      : 'Expenses'
                    : txType === 'income'
                      ? lang === 'th'
                        ? 'รายรับ'
                        : 'Income'
                      : lang === 'th'
                        ? 'โอนย้าย'
                        : 'Transfer';

                return (
                  <button
                    key={txType}
                    type="button"
                    onClick={() => setType(txType)}
                    className={`relative pb-2.5 text-sm transition cursor-pointer ${
                      isActive
                        ? 'text-[#18181B]'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    <span>{label}</span>
                    {isActive && (
                      <span className="absolute inset-x-6 bottom-0 h-[3px] rounded-full bg-[#18181B]" />
                    )}
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* Middle Content Area */}
        <div
          onClick={() => {
            if (tagsPopoverOpen) setTagsPopoverOpen(false);
          }}
          className="px-4 md:px-5 py-2 overflow-y-auto flex-1 space-y-3"
        >
          {errorMsg && (
            <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48] ring-1 ring-rose-500/20">
              {errorMsg}
            </div>
          )}

          {type === 'transfer' ? (
            <div className="py-2 space-y-3">
              <div className="rounded-3xl bg-white/90 p-4 sm:p-5 ring-1 ring-[#18181B]/8 shadow-2xs space-y-4">
                <div className="grid grid-cols-11 items-center gap-2 text-center">
                  <div className="col-span-5 flex flex-col items-center space-y-2">
                    <span className="text-[11px] text-[#71717A]">
                      {lang === 'th' ? 'บัญชีต้นทาง' : 'Payment account'}
                    </span>

                    <div
                      style={{
                        backgroundColor: fromAccObj?.accentColor || '#10B981',
                      }}
                      className="h-14 w-14 rounded-full text-white text-base flex items-center justify-center shadow-sm ring-4 ring-white"
                    >
                      {fromAccObj?.iconType === 'custom' &&
                      fromAccObj?.iconValue ? (
                        <img
                          src={fromAccObj.iconValue}
                          alt={fromAccObj.name}
                          className="h-full w-full object-cover rounded-full"
                        />
                      ) : (
                        <span>
                          {getAccountBadgeText(fromAccObj?.name || '')}
                        </span>
                      )}
                    </div>

                    <div className="w-full">
                      <DropdownSelect
                        value={accountId}
                        onChange={(val) => setAccountId(val)}
                        ariaLabel="Payment account"
                        options={profileAccounts.map((acc) => ({
                          value: acc.id,
                          label: acc.name,
                        }))}
                      />
                    </div>

                    <p className="text-xs text-[#71717A] tabular-nums">
                      {fromAccObj
                        ? formatMoney(
                            fromAccObj.balance,
                            fromAccObj.currency,
                            locale
                          )
                        : '-'}
                    </p>
                  </div>

                  <div className="col-span-1 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={handleSwapTransferAccounts}
                      title={
                        lang === 'th' ? 'สลับบัญชีต้นทาง-ปลายทาง' : 'Swap accounts'
                      }
                      className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-sm cursor-pointer ring-1 ring-[#18181B]/10"
                    >
                      ⇄
                    </button>
                  </div>

                  <div className="col-span-5 flex flex-col items-center space-y-2">
                    <span className="text-[11px] text-[#71717A]">
                      {lang === 'th' ? 'บัญชีปลายทาง' : 'Receive account'}
                    </span>

                    <div
                      style={{
                        backgroundColor: toAccObj?.accentColor || '#0EA5E9',
                      }}
                      className="h-14 w-14 rounded-full text-white text-base flex items-center justify-center shadow-sm ring-4 ring-white"
                    >
                      {toAccObj?.iconType === 'custom' &&
                      toAccObj?.iconValue ? (
                        <img
                          src={toAccObj.iconValue}
                          alt={toAccObj.name}
                          className="h-full w-full object-cover rounded-full"
                        />
                      ) : (
                        <span>{getAccountBadgeText(toAccObj?.name || '')}</span>
                      )}
                    </div>

                    <div className="w-full">
                      <DropdownSelect
                        value={toAccountId}
                        onChange={(val) => setToAccountId(val)}
                        ariaLabel="Receive account"
                        options={profileAccounts.map((acc) => ({
                          value: acc.id,
                          label: acc.name,
                        }))}
                      />
                    </div>

                    <p className="text-xs text-[#71717A] tabular-nums">
                      {toAccObj
                        ? formatMoney(
                            toAccObj.balance,
                            toAccObj.currency,
                            locale
                          )
                        : '-'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2.5 py-1">
              {availableCategories.map((cat: any) => {
                const isSelected = categoryId === cat.id;
                const label = getCategoryLabel(cat, lang);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 text-center transition cursor-pointer ${
                      isSelected
                        ? 'bg-white ring-2 ring-[#18181B] shadow-2xs'
                        : 'hover:bg-white/60'
                    }`}
                  >
                    <CategoryIconBadge
                      iconValue={cat.iconValue}
                      color={cat.color}
                      label={label}
                      size="md"
                    />
                    <span className="text-[11px] text-[#18181B] leading-tight line-clamp-2 w-full">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Dock + Floating Behavior Tags Popover */}
        <div className="relative shrink-0 space-y-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] md:pb-0">
          {tagsPopoverOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                animation:
                  'txPopoverSlideUp 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
              className="absolute inset-x-3 bottom-full mb-2 z-30 rounded-3xl bg-white p-4 ring-1 ring-[#18181B]/12 shadow-[0_20px_50px_-14px_rgba(24,24,27,0.28)] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs text-[#18181B]">
                    {lang === 'th'
                      ? 'เลือก Behavior Tag'
                      : 'Select Behavior Tags'}
                  </span>
                  {selectedTagIds.length > 0 && (
                    <span className="ml-2 rounded-full bg-[#18181B] text-white px-2 py-0.5 text-[10px] tabular-nums">
                      {selectedTagIds.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setTagsPopoverOpen(false)}
                  className="h-6 w-6 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[11px] text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {profileTags.length === 0 ? (
                <p className="text-xs text-[#71717A] py-1">
                  {lang === 'th'
                    ? 'ยังไม่มีแท็ก พิมพ์ชื่อแท็กด้านล่างเพื่อสร้างและเลือกได้เลย'
                    : 'No tags yet. Create one below.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto py-0.5">
                  {profileTags.map((tg: any) => {
                    const active = selectedTagIds.includes(tg.id);
                    return (
                      <button
                        key={tg.id}
                        type="button"
                        onClick={() => toggleTag(tg.id)}
                        className={`inline-flex items-center gap-1 rounded-full p-0.5 transition cursor-pointer ${
                          active
                            ? 'ring-2 ring-[#18181B] bg-[#18181B]/5 scale-[1.02]'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        <TagBadgePill
                          name={active ? `✓ ${tg.name}` : tg.name}
                          color={tg.color}
                          compact
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-1 border-t border-[#18181B]/8">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateTag();
                    }
                  }}
                  placeholder={
                    lang === 'th'
                      ? 'สร้างแท็กใหม่ เช่น Impulse...'
                      : 'New tag e.g. Impulse...'
                  }
                  className="flex-1 rounded-xl bg-[#F7F7F6] px-3 py-1.5 text-xs text-[#18181B] focus:bg-white focus:ring-1 focus:ring-[#18181B]/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateTag}
                  className="rounded-xl bg-[#18181B] hover:opacity-90 text-white px-3 py-1.5 text-xs cursor-pointer shrink-0"
                >
                  + {lang === 'th' ? 'เพิ่ม' : 'Add'}
                </button>
              </div>
            </div>
          )}

          {/* แถบเลือกบัญชี + ปุ่มแท็ก */}
          <div className="px-4 flex flex-wrap items-center justify-between gap-2">
            {type !== 'transfer' ? (
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                {!effectiveUnbound ? (
                  <div className="min-w-[140px] max-w-[200px]">
                    <DropdownSelect
                      value={accountId}
                      onChange={(val) => setAccountId(val)}
                      ariaLabel={t(lang, 'accountLabel')}
                      options={profileAccounts.map((acc) => ({
                        value: acc.id,
                        label: acc.name,
                      }))}
                    />
                  </div>
                ) : (
                  <span className="rounded-xl bg-white/85 px-3 py-1.5 text-xs text-[#71717A] ring-1 ring-[#18181B]/10">
                    {lang === 'th'
                      ? 'ไม่ผูกบัญชีส่วนตัว'
                      : 'Unbound account'}
                  </span>
                )}

                <label className="inline-flex items-center gap-1 text-[11px] text-[#52525B] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={doNotBindAccount}
                    onChange={(e) => setDoNotBindAccount(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#18181B] cursor-pointer"
                  />
                  <span>{lang === 'th' ? 'ไม่ผูกบัญชี' : 'Do not bind'}</span>
                </label>
              </div>
            ) : (
              <div className="text-xs text-[#71717A]">
                {lang === 'th' ? 'โอนย้ายระหว่างบัญชี' : 'Account transfer'}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTagsPopoverOpen((prev) => !prev)}
              aria-label="Behavior Tags"
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs ring-1 transition cursor-pointer shrink-0 ${
                selectedTagIds.length > 0 || tagsPopoverOpen
                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                  : 'bg-white text-[#18181B] ring-[#18181B]/12 hover:bg-[#F7F7F6]'
              }`}
            >
              <span>🏷️</span>
              {selectedTagIds.length > 0 && (
                <span className="tabular-nums">{selectedTagIds.length}</span>
              )}
            </button>
          </div>

          {selectedTagIds.length > 0 && (
            <div className="px-4 flex flex-wrap gap-1.5">
              {selectedTagIds.map((tId) => {
                const tgObj = profileTags.find((item: any) => item.id === tId);
                if (!tgObj) return null;
                return (
                  <TagBadgePill
                    key={tgObj.id}
                    name={tgObj.name}
                    color={tgObj.color}
                    compact
                    onRemove={() => toggleTag(tgObj.id)}
                  />
                );
              })}
            </div>
          )}

          {currency !== baseCurrency &&
            Number.isFinite(numericAmount) &&
            numericAmount > 0 && (
              <p className="px-5 text-[11px] text-[#71717A] tabular-nums text-right">
                ≈ {formatMoney(convertedBaseAmount, baseCurrency, locale)}
              </p>
            )}

          <AmountCalculator
            value={amountStr}
            onChange={(nextVal) => setAmountStr(nextVal)}
            currency={currency}
            availableCurrencies={currencies}
            onChangeCurrency={(nextCur) => setCurrency(nextCur)}
            note={note}
            onChangeNote={setNote}
            date={date}
            onOpenDatePicker={handleOpenCenteredDateModal}
            receiptImages={receiptImages}
            onAddReceiptFiles={handleAddReceiptFiles}
            onRemoveReceiptImage={handleRemoveReceiptImage}
            onInspectReceiptImage={(url) => setInspectReceiptUrl(url)}
            onSubmitConfirm={handleSubmitConfirm}
            lang={lang}
          />
        </div>
      </div>

      {/* Pop-up เลือกวันที่และเวลา (Select date + Time) ตรงกลางหน้าจอตามแบบ Reference */}
      {dateModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setDateModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'th' ? 'เลือกวันที่' : 'Select date'}
            className="fixed inset-0 z-[160] flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                animation:
                  'txCenterDatePop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
              className="w-full max-w-[340px] rounded-[28px] bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-[0_24px_60px_-16px_rgba(24,24,27,0.28)] space-y-5 select-none"
            >
              {/* หัวข้อ Select date */}
              <div className="text-center">
                <h3 className="text-base text-[#18181B]">
                  {lang === 'th' ? 'เลือกวันที่' : 'Select date'}
                </h3>
              </div>

              {/* แถบเปลี่ยนเดือน */}
              <div className="flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={() => handleStepCalMonth(-1)}
                  aria-label="Previous month"
                  className="h-7 w-7 rounded-full bg-[#18181B] hover:bg-[#27272A] text-white flex items-center justify-center text-xs transition cursor-pointer shrink-0"
                >
                  ‹
                </button>

                <span className="text-sm text-[#18181B] tabular-nums min-w-[140px] text-center">
                  {calMonthTitle}
                </span>

                <button
                  type="button"
                  onClick={() => handleStepCalMonth(1)}
                  aria-label="Next month"
                  className="h-7 w-7 rounded-full bg-[#18181B] hover:bg-[#27272A] text-white flex items-center justify-center text-xs transition cursor-pointer shrink-0"
                >
                  ›
                </button>
              </div>

              {/* ตารางปฏิทิน Mon - Sun */}
              <div className="space-y-2 tabular-nums">
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[#71717A]">
                  {weekdayHeadersMonFirst.map((wd) => (
                    <span key={wd} className="py-0.5">
                      {wd}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-y-1.5 gap-x-1 text-center">
                  {monthCells.map((cell, idx) => {
                    if (!cell.day || !cell.iso) {
                      return (
                        <div
                          key={`blank-${idx}`}
                          className="h-9 w-9 mx-auto"
                        />
                      );
                    }

                    const isSelected = cell.iso === draftDate;
                    const isToday = cell.iso === todayIso;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => setDraftDate(cell.iso!)}
                        className={`h-9 w-9 mx-auto rounded-full text-xs flex items-center justify-center transition cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-[#18181B] text-[#18181B] bg-[#F7F7F6]'
                            : isToday
                              ? 'text-[#18181B] bg-[#F3F3F1] hover:bg-[#EAEAE7]'
                              : 'text-[#71717A] hover:bg-[#F7F7F6] hover:text-[#18181B]'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ส่วนเลือกเวลา Time (ชั่วโมง : นาที AM/PM) */}
              <div className="pt-1 flex items-center justify-between gap-3 tabular-nums">
                <span className="text-sm text-[#18181B] shrink-0">
                  {lang === 'th' ? 'เวลา' : 'Time'}
                </span>

                <div className="relative flex-1 max-w-[215px]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 rounded-xl bg-[#F3F3F1]"
                  />

                  <div className="relative z-10 grid grid-cols-3 text-center">
                    <div
                      onWheel={(e) => {
                        e.preventDefault();
                        const delta = e.deltaY > 0 ? 1 : -1;
                        setDraftTime((prev) => ({
                          ...prev,
                          hour12: stepHour12(prev.hour12, delta),
                        }));
                      }}
                      className="flex flex-col items-center"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            hour12: prevHour12,
                          }))
                        }
                        className="h-5 text-[11px] text-[#A1A1AA] hover:text-[#52525B] cursor-pointer"
                      >
                        {pad2(prevHour12)}
                      </button>
                      <span className="h-8 flex items-center justify-center text-sm text-[#18181B]">
                        {pad2(draftTime.hour12)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            hour12: nextHour12,
                          }))
                        }
                        className="h-5 text-[11px] text-[#A1A1AA] hover:text-[#52525B] cursor-pointer"
                      >
                        {pad2(nextHour12)}
                      </button>
                    </div>

                    <div
                      onWheel={(e) => {
                        e.preventDefault();
                        const delta = e.deltaY > 0 ? 1 : -1;
                        setDraftTime((prev) => ({
                          ...prev,
                          minute: stepMinute(prev.minute, delta),
                        }));
                      }}
                      className="flex flex-col items-center"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            minute: prevMin,
                          }))
                        }
                        className="h-5 text-[11px] text-[#A1A1AA] hover:text-[#52525B] cursor-pointer"
                      >
                        {pad2(prevMin)}
                      </button>
                      <span className="h-8 flex items-center justify-center text-sm text-[#18181B]">
                        {pad2(draftTime.minute)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            minute: nextMin,
                          }))
                        }
                        className="h-5 text-[11px] text-[#A1A1AA] hover:text-[#52525B] cursor-pointer"
                      >
                        {pad2(nextMin)}
                      </button>
                    </div>

                    <div
                      onWheel={(e) => {
                        e.preventDefault();
                        setDraftTime((prev) => ({
                          ...prev,
                          period: prev.period === 'AM' ? 'PM' : 'AM',
                        }));
                      }}
                      className="flex flex-col items-center"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            period: 'AM',
                          }))
                        }
                        className={`h-5 text-[11px] cursor-pointer ${
                          draftTime.period === 'PM'
                            ? 'text-[#A1A1AA] hover:text-[#52525B]'
                            : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        AM
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            period: prev.period === 'AM' ? 'PM' : 'AM',
                          }))
                        }
                        className="h-8 flex items-center justify-center text-sm text-[#18181B] cursor-pointer"
                      >
                        {draftTime.period}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftTime((prev) => ({
                            ...prev,
                            period: 'PM',
                          }))
                        }
                        className={`h-5 text-[11px] cursor-pointer ${
                          draftTime.period === 'AM'
                            ? 'text-[#A1A1AA] hover:text-[#52525B]'
                            : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        PM
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* แถบล่าง: ปุ่ม ✕ ยกเลิก และ ปุ่ม ✓ ยืนยัน */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setDateModalOpen(false)}
                  aria-label="Cancel date selection"
                  className="h-9 w-9 rounded-full hover:bg-[#F7F7F6] text-[#18181B] text-base flex items-center justify-center transition cursor-pointer"
                >
                  ✕
                </button>

                <button
                  type="button"
                  onClick={handleConfirmCenteredDate}
                  aria-label="Confirm date selection"
                  className="h-9 w-9 rounded-full hover:bg-[#F7F7F6] text-[#18181B] text-base flex items-center justify-center transition cursor-pointer"
                >
                  ✓
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Pop-up ขยายดูรูปบิลเมื่อแตะที่รูปตัวอย่างขนาดเล็ก */}
      {inspectReceiptUrl && (
        <div
          onClick={() => setInspectReceiptUrl(null)}
          className="fixed inset-0 z-[165] flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full rounded-3xl bg-white p-3 space-y-2"
          >
            <img
              src={inspectReceiptUrl}
              alt="Receipt Full Preview"
              className="w-full max-h-[75vh] object-contain rounded-2xl"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectReceiptUrl(null)}
                className="rounded-xl gf-tactile-dark px-4 py-1.5 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'ปิดรูปภาพ' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes txPopoverSlideUp {
          0% {
            opacity: 0;
            transform: translate3d(0, 10px, 0) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }

        @keyframes txCenterDatePop {
          0% {
            opacity: 0;
            transform: translate3d(0, 8px, 0) scale(0.95);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};

export default TransactionModal;