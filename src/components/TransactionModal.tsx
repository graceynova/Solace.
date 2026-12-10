import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  FinanceCategory,
  FinanceSubCategory,
  FinanceTransaction,
  LanguageCode,
  TransactionType,
} from '../types/finance';
import { convertCurrencyAmount, formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { AmountCalculator } from './AmountCalculator';
import { CategoryManagerModal } from './CategoryManagerModal';
import { ExchangeRateSettingsModal } from './ExchangeRateSettingsModal';
import { MinimalDatePicker } from './MinimalDatePicker';
import { TransactionAccountPickerModal } from './TransactionAccountPickerModal';
import { TransactionTagPickerModal } from './TransactionTagPickerModal';

export interface TransactionModalProps {
  open?: boolean;
  isOpen?: boolean;
  editingTx?: FinanceTransaction | null;
  editingTransaction?: FinanceTransaction | null;
  defaultDate?: string;
  onClose: () => void;
}

const GRID_COLS = 4;
const MAX_RECEIPT_IMAGES = 3;
const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;

function getCategoryLabel(
  cat: { name?: string; nameEn?: string; id?: string } | undefined,
  lang: LanguageCode
): string {
  if (!cat) return '';
  if (lang === 'en' && cat.nameEn && String(cat.nameEn).trim()) {
    return String(cat.nameEn).trim();
  }
  if (cat.name && String(cat.name).trim()) {
    return String(cat.name).trim();
  }
  return String(cat.id || 'Category');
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

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  isOpen,
  editingTx,
  editingTransaction,
  defaultDate,
  onClose,
}) => {
  const modalVisible = Boolean(open ?? isOpen);
  const targetTx = editingTx ?? editingTransaction ?? null;

  const {
    state,
    activeProfile,
    switchProfile,
    addTransaction,
    updateTransaction,
    addTag,
    setExchangeRate,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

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
        (tg) => tg.profileId === activeProfile.id || !tg.profileId
      ),
    [state.tags, activeProfile.id]
  );

  const currencies = useMemo(
    () => Object.keys(state.exchangeRatesToTHB || { THB: 1 }),
    [state.exchangeRatesToTHB]
  );

  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState<string>('');
  const [currency, setCurrency] = useState<string>(baseCurrency);
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subCategoryId, setSubCategoryId] = useState<string | undefined>(
    undefined
  );
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [date, setDate] = useState<string>(defaultDate || getTodayDateString());
  const [timeStr, setTimeStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [receiptImages, setReceiptImages] = useState<string[]>([]);

  // Custom FX rate / actual charged base amount override for this transaction
  const [customRateToBase, setCustomRateToBase] = useState<number | null>(null);
  const [customBaseAmount, setCustomBaseAmount] = useState<number | null>(null);

  // Sub-modals & Popovers
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [accountPickerTarget, setAccountPickerTarget] = useState<
    'from' | 'to' | null
  >(null);
  const [tagPickerOpen, setTagPickerOpen] = useState<boolean>(false);
  const [fxModalOpen, setFxModalOpen] = useState<boolean>(false);
  const [datePickerOpen, setDatePickerOpen] = useState<boolean>(false);
  const [categoryManagerOpen, setCategoryManagerOpen] =
    useState<boolean>(false);
  const [inspectReceiptUrl, setInspectReceiptUrl] = useState<string | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string>('');

  // กรองเฉพาะหมวดหมู่ที่เปิดใช้งาน (inUse !== false) และเรียงตามลำดับที่ตั้งไว้
  const availableCategories = useMemo(() => {
    const list = (state.categories || [])
      .filter(
        (c) =>
          (c.profileId === activeProfile.id || !c.profileId) &&
          c.inUse !== false
      )
      .sort((a, b) => {
        const ao = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
        const bo = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
        return ao - bo;
      });

    if (type === 'transfer') return list;
    const filtered = list.filter(
      (c) => !c.type || c.type === type || c.type === 'both'
    );
    return filtered.length > 0 ? filtered : list;
  }, [state.categories, activeProfile.id, type]);

  // จัดกลุ่ม Subcategories ตาม parentCategoryId
  const subCategoriesByParent = useMemo(() => {
    const map: Record<string, FinanceSubCategory[]> = {};
    for (const sub of state.subCategories || []) {
      if (sub.profileId && sub.profileId !== activeProfile.id) continue;
      if (!map[sub.parentCategoryId]) {
        map[sub.parentCategoryId] = [];
      }
      map[sub.parentCategoryId].push(sub);
    }
    return map;
  }, [state.subCategories, activeProfile.id]);

  // แบ่งหมวดหมู่เป็นแถวละ 4 คอลัมน์ เพื่อกางแถบ Subcategory ใต้แถวของหมวดที่เลือกได้ทันที
  const categoryRows = useMemo(() => {
    const rows: FinanceCategory[][] = [];
    for (let i = 0; i < availableCategories.length; i += GRID_COLS) {
      rows.push(availableCategories.slice(i, i + GRID_COLS));
    }
    return rows;
  }, [availableCategories]);

  useEffect(() => {
    if (!modalVisible) return;
    setErrorMsg('');
    setProfileMenuOpen(false);
    setAccountPickerTarget(null);
    setTagPickerOpen(false);
    setFxModalOpen(false);
    setDatePickerOpen(false);
    setInspectReceiptUrl(null);

    if (targetTx) {
      setType(targetTx.type);
      setAmountStr(String(targetTx.amount));
      setCurrency(targetTx.currency);
      setAccountId(targetTx.accountId || '');
      setToAccountId(targetTx.toAccountId || '');
      setCategoryId(targetTx.categoryId);
      setSubCategoryId(targetTx.subCategoryId);
      setSelectedTagIds(targetTx.tagIds || []);
      setDate(targetTx.date);
      setTimeStr(targetTx.time || '');
      setNote(targetTx.note || '');
      setReceiptImages(targetTx.receiptImages || []);

      const isForeign =
        targetTx.currency.toUpperCase() !== baseCurrency.toUpperCase();
      if (isForeign && targetTx.exchangeRateToBase > 0) {
        setCustomRateToBase(targetTx.exchangeRateToBase);
        setCustomBaseAmount(
          Number.isFinite(targetTx.baseAmount) ? targetTx.baseAmount : null
        );
      } else {
        setCustomRateToBase(null);
        setCustomBaseAmount(null);
      }
    } else {
      const defaultAcc = profileAccounts[0]?.id || '';
      const secondAcc =
        profileAccounts.find((a) => a.id !== defaultAcc)?.id || '';
      const defaultCat =
        (state.categories || []).find(
          (c) =>
            (c.profileId === activeProfile.id || !c.profileId) &&
            c.inUse !== false &&
            (!c.type || c.type === 'expense' || c.type === 'both')
        )?.id ||
        state.categories[0]?.id ||
        '';

      setType('expense');
      setAmountStr('');
      setCurrency(profileAccounts[0]?.currency || baseCurrency);
      setAccountId(defaultAcc);
      setToAccountId(secondAcc);
      setCategoryId(defaultCat);
      setSubCategoryId(undefined);
      setSelectedTagIds([]);
      setDate(defaultDate || getTodayDateString());
      setTimeStr('');
      setNote('');
      setReceiptImages([]);
      setCustomRateToBase(null);
      setCustomBaseAmount(null);
    }
  }, [
    modalVisible,
    targetTx,
    defaultDate,
    profileAccounts,
    state.categories,
    activeProfile.id,
    baseCurrency,
  ]);

  // เมื่อสลับแท็บ Expense / Income ให้เลือกหมวดแรกของฝั่งนั้นอัตโนมัติ (เฉพาะตอนสร้างรายการใหม่)
  useEffect(() => {
    if (!modalVisible || targetTx || type === 'transfer') return;
    if (
      availableCategories.length > 0 &&
      !availableCategories.some((c) => c.id === categoryId)
    ) {
      setCategoryId(availableCategories[0].id);
      setSubCategoryId(undefined);
    }
  }, [type, modalVisible, targetTx, availableCategories, categoryId]);

  // ล็อกการเลื่อนหน้าเว็บด้านหลังขณะเปิด Modal เต็มจอ
  useEffect(() => {
    if (!modalVisible) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [modalVisible]);

  if (!modalVisible) return null;

  const numericAmount = Number(amountStr) || 0;
  const isForeignCurrency =
    currency.toUpperCase() !== baseCurrency.toUpperCase();

  const defaultRateToBase = convertCurrencyAmount(
    1,
    currency,
    baseCurrency,
    state.exchangeRatesToTHB
  );

  const effectiveRateToBase =
    isForeignCurrency && customRateToBase && customRateToBase > 0
      ? customRateToBase
      : defaultRateToBase;

  const convertedBaseAmount = !isForeignCurrency
    ? numericAmount
    : customBaseAmount !== null && customRateToBase !== null
    ? customBaseAmount
    : numericAmount * effectiveRateToBase;

  const hasCustomFxOverride =
    isForeignCurrency &&
    customRateToBase !== null &&
    Math.abs(customRateToBase - defaultRateToBase) > 0.00001;

  const selectedAccount = profileAccounts.find((a) => a.id === accountId);
  const selectedToAccount = profileAccounts.find((a) => a.id === toAccountId);

  const handleAmountChange = (nextVal: string) => {
    setAmountStr(nextVal);
    if (errorMsg) setErrorMsg('');
    if (customBaseAmount !== null) {
      setCustomBaseAmount(null);
    }
  };

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    setCustomRateToBase(null);
    setCustomBaseAmount(null);
  };

  const handleApplyFxRate = (
    nextRate: number,
    updateDefaultRate: boolean,
    exactBaseAmount?: number
  ) => {
    if (!Number.isFinite(nextRate) || nextRate <= 0) return;
    setCustomRateToBase(nextRate);
    setCustomBaseAmount(
      typeof exactBaseAmount === 'number' && Number.isFinite(exactBaseAmount)
        ? exactBaseAmount
        : null
    );

    if (updateDefaultRate && isForeignCurrency) {
      const baseToThb =
        state.exchangeRatesToTHB[baseCurrency.toUpperCase()] ?? 1;
      const nextRateToThb = Number((nextRate * baseToThb).toFixed(6));
      if (nextRateToThb > 0) {
        setExchangeRate(currency.toUpperCase(), nextRateToThb);
      }
    }
  };

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleAddReceiptFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = MAX_RECEIPT_IMAGES - receiptImages.length;
    if (remainingSlots <= 0) return;

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    selectedFiles.forEach((file) => {
      if (!file.type.startsWith('image/') || file.size > MAX_RECEIPT_BYTES) {
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setReceiptImages((prev) =>
            prev.length < MAX_RECEIPT_IMAGES
              ? [...prev, reader.result as string]
              : prev
          );
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveReceiptImage = (index: number) => {
    setReceiptImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitTransaction = () => {
    if (numericAmount <= 0) {
      setErrorMsg(t(lang, 'invalidAmountError'));
      return;
    }

    if (type === 'transfer') {
      if (!accountId) {
        setErrorMsg(t(lang, 'selectAccountError'));
        return;
      }
      if (!toAccountId || toAccountId === accountId) {
        setErrorMsg(t(lang, 'differentDestAccountError'));
        return;
      }
    }

    const fallbackCategoryId =
      categoryId || availableCategories[0]?.id || state.categories[0]?.id || '';

    const payload = {
      type,
      amount: numericAmount,
      currency,
      exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId: fallbackCategoryId,
      subCategoryId: type === 'transfer' ? undefined : subCategoryId,
      tagIds: selectedTagIds,
      date: date || getTodayDateString(),
      time: timeStr.trim() || undefined,
      note: note.trim() || undefined,
      receiptImages: receiptImages.length > 0 ? receiptImages : undefined,
    };

    if (targetTx) {
      updateTransaction(targetTx.id, payload);
    } else {
      addTransaction(payload);
    }

    onClose();
  };

  const renderIconContent = (
    iconValue: string | undefined,
    label: string,
    sizeClass = 'h-6 w-6 text-lg'
  ) => {
    if (isImageIcon(iconValue)) {
      return (
        <img
          src={iconValue}
          alt={label}
          className="h-full w-full object-cover"
        />
      );
    }
    return (
      <span
        className={`${sizeClass} flex items-center justify-center leading-none`}
      >
        {iconValue && iconValue.trim() ? iconValue : '•'}
      </span>
    );
  };

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={
          targetTx
            ? lang === 'th'
              ? 'แก้ไขรายการ'
              : 'Edit Transaction'
            : t(lang, 'addTransaction')
        }
        className="fixed inset-0 z-[150] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
      >
        {/* Full-screen on mobile (<768px), Rounded Pop-up on iPad/Desktop (>=768px) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full h-[100dvh] md:h-auto md:max-h-[92vh] md:max-w-lg rounded-none md:rounded-[30px] bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
        >
          {/* ==================== 1. COMPACT TOP HEADER ==================== */}
          <div className="shrink-0 bg-white/95 backdrop-blur-md px-4 sm:px-5 pt-3.5 pb-0 border-b border-[#18181B]/8">
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-xs cursor-pointer shrink-0 transition"
              >
                ✕
              </button>

              {/* Compact Profile Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (state.profiles.length > 1) {
                      setProfileMenuOpen((prev) => !prev);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-full bg-[#F7F7F6] px-2.5 py-1 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/8 max-w-[150px] ${
                    state.profiles.length > 1
                      ? 'hover:bg-[#EFEFEE] cursor-pointer'
                      : 'cursor-default'
                  }`}
                >
                  <span className="truncate">{activeProfile.name}</span>
                  {state.profiles.length > 1 && (
                    <span className="text-[9px] text-[#71717A] shrink-0">▾</span>
                  )}
                </button>

                {profileMenuOpen && state.profiles.length > 1 && (
                  <div className="absolute right-0 mt-1.5 z-30 w-44 rounded-2xl bg-white p-1.5 ring-1 ring-[#18181B]/12 shadow-xl space-y-0.5">
                    {state.profiles.map((prof) => (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => {
                          switchProfile(prof.id);
                          setProfileMenuOpen(false);
                        }}
                        className={`w-full rounded-xl px-3 py-1.5 text-left text-xs truncate transition cursor-pointer ${
                          prof.id === activeProfile.id
                            ? 'bg-[#18181B] text-white'
                            : 'text-[#18181B] hover:bg-[#F7F7F6]'
                        }`}
                      >
                        {prof.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Minimal Underline Type Tabs: Expense | Income | Transfer */}
            <div className="grid grid-cols-3 gap-2">
              {(['expense', 'income', 'transfer'] as TransactionType[]).map(
                (itemType) => {
                  const active = type === itemType;
                  return (
                    <button
                      key={itemType}
                      type="button"
                      onClick={() => {
                        setType(itemType);
                        setErrorMsg('');
                      }}
                      className={`relative py-2 text-xs transition cursor-pointer ${
                        active
                          ? 'text-[#18181B]'
                          : 'text-[#71717A] hover:text-[#18181B]'
                      }`}
                    >
                      <span>{t(lang, itemType)}</span>
                      {active && (
                        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-[2.5px] w-10 rounded-full bg-[#18181B]" />
                      )}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* ==================== 2. SCROLLABLE CATEGORY GRID (FULL FOCUS) ==================== */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-3">
            {errorMsg && (
              <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48] ring-1 ring-rose-500/20">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#71717A]">
                {type === 'transfer'
                  ? lang === 'th'
                    ? 'หมวดหมู่การโอน (ไม่บังคับ)'
                    : 'Transfer Category (Optional)'
                  : t(lang, 'selectCategoryLabel')}
              </span>

              <button
                type="button"
                onClick={() => setCategoryManagerOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2.5 py-1 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/8 transition cursor-pointer"
              >
                <span>⚙</span>
                <span>{lang === 'th' ? 'จัดการหมวดหมู่' : 'Manage'}</span>
              </button>
            </div>

            <div className="space-y-2.5 pb-2">
              {categoryRows.map((rowCats, rowIdx) => {
                const selectedInThisRow = rowCats.find(
                  (c) => c.id === categoryId
                );
                const rowSubs =
                  type !== 'transfer' && selectedInThisRow
                    ? subCategoriesByParent[selectedInThisRow.id] || []
                    : [];

                return (
                  <div key={`cat-row-${rowIdx}`} className="space-y-2">
                    <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                      {rowCats.map((cat) => {
                        const isSelected = categoryId === cat.id;
                        const label = getCategoryLabel(cat, lang);
                        const hasSubs =
                          type !== 'transfer' &&
                          (subCategoriesByParent[cat.id] || []).length > 0;

                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setCategoryId(cat.id);
                              if (categoryId !== cat.id) {
                                setSubCategoryId(undefined);
                              }
                            }}
                            className="group flex flex-col items-center text-center focus:outline-none cursor-pointer"
                          >
                            {/* Border เฉพาะกรอบไอคอนของหมวดที่เลือก (ไม่มี Outline ล้อมชื่อ) */}
                            <div
                              className={`relative h-12 w-12 rounded-2xl bg-[#F7F7F6] group-hover:bg-[#EFEFEE] overflow-hidden flex items-center justify-center transition ${
                                isSelected
                                  ? 'border-2 border-[#18181B] bg-white shadow-2xs'
                                  : 'border border-[#18181B]/8'
                              }`}
                            >
                              {renderIconContent(cat.iconValue, label)}

                              {hasSubs && (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-[#18181B]/45"
                                />
                              )}
                            </div>

                            <span
                              className={`mt-1.5 w-full px-0.5 text-[11px] leading-tight line-clamp-2 ${
                                isSelected
                                  ? 'text-[#18181B]'
                                  : 'text-[#52525B]'
                              }`}
                            >
                              {label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* แถบเลือก Sub-categories ใต้แถวทันทีเมื่อหมวดที่เลือกมีหมวดย่อย */}
                    {selectedInThisRow && rowSubs.length > 0 && (
                      <div className="rounded-2xl bg-[#F7F7F6] p-2.5 ring-1 ring-[#18181B]/8 flex items-start gap-2.5 overflow-x-auto">
                        <button
                          type="button"
                          onClick={() => setSubCategoryId(undefined)}
                          className="flex flex-col items-center text-center w-14 shrink-0 cursor-pointer"
                        >
                          <div
                            className={`h-10 w-10 rounded-xl bg-white overflow-hidden flex items-center justify-center transition ${
                              !subCategoryId
                                ? 'border-2 border-[#18181B]'
                                : 'border border-[#18181B]/10'
                            }`}
                          >
                            {renderIconContent(
                              selectedInThisRow.iconValue,
                              getCategoryLabel(selectedInThisRow, lang),
                              'h-5 w-5 text-base'
                            )}
                          </div>
                          <span className="mt-1 w-full text-[10px] leading-tight text-[#18181B] truncate">
                            {lang === 'th' ? 'ทั่วไป' : 'General'}
                          </span>
                        </button>

                        {rowSubs.map((sub) => {
                          const subSelected = subCategoryId === sub.id;
                          const subLabel = getCategoryLabel(sub, lang);
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => setSubCategoryId(sub.id)}
                              className="flex flex-col items-center text-center w-14 shrink-0 cursor-pointer"
                            >
                              <div
                                className={`h-10 w-10 rounded-xl bg-white overflow-hidden flex items-center justify-center transition ${
                                  subSelected
                                    ? 'border-2 border-[#18181B]'
                                    : 'border border-[#18181B]/10'
                                }`}
                              >
                                {renderIconContent(
                                  sub.iconValue || selectedInThisRow.iconValue,
                                  subLabel,
                                  'h-5 w-5 text-base'
                                )}
                              </div>
                              <span
                                className={`mt-1 w-full text-[10px] leading-tight line-clamp-1 ${
                                  subSelected
                                    ? 'text-[#18181B]'
                                    : 'text-[#52525B]'
                                }`}
                              >
                                {subLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ==================== 3. FLOATING QUICK-ACTION BAR (เหนือเครื่องคิดเลข) ==================== */}
          <div className="shrink-0 bg-white px-3.5 sm:px-4 pt-2 pb-2.5 border-t border-[#18181B]/6">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {/* Account Selector Pill(s) */}
              {type === 'transfer' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAccountPickerTarget('from')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 transition cursor-pointer shrink-0 max-w-[155px]"
                  >
                    <span className="text-[11px] text-[#71717A] shrink-0">
                      {lang === 'th' ? 'จาก' : 'From'}
                    </span>
                    <span className="truncate">
                      {selectedAccount
                        ? selectedAccount.name
                        : lang === 'th'
                        ? 'เลือกบัญชี'
                        : 'Select'}
                    </span>
                  </button>

                  <span className="text-xs text-[#A1A1AA] shrink-0">→</span>

                  <button
                    type="button"
                    onClick={() => setAccountPickerTarget('to')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 transition cursor-pointer shrink-0 max-w-[155px]"
                  >
                    <span className="text-[11px] text-[#71717A] shrink-0">
                      {lang === 'th' ? 'ไป' : 'To'}
                    </span>
                    <span className="truncate">
                      {selectedToAccount
                        ? selectedToAccount.name
                        : lang === 'th'
                        ? 'เลือกบัญชี'
                        : 'Select'}
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setAccountPickerTarget('from')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 transition cursor-pointer shrink-0 max-w-[180px]"
                >
                  <span className="text-xs leading-none shrink-0">💳</span>
                  <span className="truncate">
                    {selectedAccount
                      ? selectedAccount.name
                      : lang === 'th'
                      ? 'ไม่ผูกบัญชี'
                      : 'Unbound'}
                  </span>
                  <span className="text-[10px] text-[#71717A] shrink-0">▾</span>
                </button>
              )}

              {/* Behavior Tag Picker Pill */}
              <button
                type="button"
                onClick={() => setTagPickerOpen(true)}
                aria-label={lang === 'th' ? 'เลือกแท็ก' : 'Select Tags'}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition cursor-pointer shrink-0 ${
                  selectedTagIds.length > 0
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                }`}
              >
                <span>#</span>
                <span>
                  {selectedTagIds.length > 0
                    ? `${selectedTagIds.length}`
                    : lang === 'th'
                    ? 'แท็ก'
                    : 'Tag'}
                </span>
              </button>

              {/* FX Conversion Pill (ช่องเล็กๆ แสดงยอดแปลงเป็นเงินบาท + กดแก้ยอดตัดจริงได้) */}
              {isForeignCurrency && (
                <button
                  type="button"
                  onClick={() => setFxModalOpen(true)}
                  title={
                    lang === 'th'
                      ? 'แตะเพื่อปรับเรทหรือแก้ยอดเงินที่ถูกตัดจริง'
                      : 'Tap to adjust exchange rate or actual charged amount'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs tabular-nums transition cursor-pointer shrink-0 ${
                    hasCustomFxOverride
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/12'
                  }`}
                >
                  {numericAmount > 0 ? (
                    <span>
                      ≈ {formatMoney(convertedBaseAmount, baseCurrency, locale)}
                    </span>
                  ) : (
                    <span>
                      1 {currency} = {Number(effectiveRateToBase.toFixed(2))}{' '}
                      {baseCurrency}
                    </span>
                  )}
                  <span className="text-[10px] opacity-75">✎</span>
                </button>
              )}
            </div>
          </div>

          {/* ==================== 4. STICKY BOTTOM CALCULATOR (ไม่แก้ไข UI เดิม) ==================== */}
          <div className="shrink-0">
            <AmountCalculator
              value={amountStr}
              onChange={handleAmountChange}
              currency={currency}
              availableCurrencies={currencies}
              onChangeCurrency={handleCurrencyChange}
              note={note}
              onChangeNote={setNote}
              date={date}
              onOpenDatePicker={() => setDatePickerOpen(true)}
              receiptImages={receiptImages}
              onAddReceiptFiles={handleAddReceiptFiles}
              onRemoveReceiptImage={handleRemoveReceiptImage}
              onInspectReceiptImage={(url) => setInspectReceiptUrl(url)}
              onSubmitConfirm={handleSubmitTransaction}
              lang={lang}
            />
          </div>
        </div>
      </div>

      {/* Sub-Modal 1: Account Picker (with Unbound option) */}
      <TransactionAccountPickerModal
        open={accountPickerTarget !== null}
        accounts={profileAccounts}
        selectedAccountId={
          accountPickerTarget === 'to' ? toAccountId : accountId
        }
        disabledAccountId={
          type === 'transfer'
            ? accountPickerTarget === 'to'
              ? accountId
              : toAccountId
            : undefined
        }
        allowUnbound={type !== 'transfer'}
        title={
          type === 'transfer'
            ? accountPickerTarget === 'to'
              ? t(lang, 'toAccountLabel')
              : t(lang, 'fromAccountLabel')
            : t(lang, 'accountLabel')
        }
        lang={lang}
        onSelect={(nextId) => {
          if (accountPickerTarget === 'to') {
            setToAccountId(nextId);
          } else {
            setAccountId(nextId);
            const found = profileAccounts.find((a) => a.id === nextId);
            if (found && !isForeignCurrency) {
              setCurrency(found.currency);
            }
          }
          if (errorMsg) setErrorMsg('');
        }}
        onClose={() => setAccountPickerTarget(null)}
      />

      {/* Sub-Modal 2: Behavior Tag Picker (+ Add a tag popup) */}
      <TransactionTagPickerModal
        open={tagPickerOpen}
        tags={profileTags}
        selectedTagIds={selectedTagIds}
        lang={lang}
        onToggleTag={toggleTag}
        onClearTags={() => setSelectedTagIds([])}
        onAddTag={(name) => addTag(name)}
        onClose={() => setTagPickerOpen(false)}
      />

      {/* Sub-Modal 3: Exchange Rate Settings (แก้ยอดตัดจริงเป็นสกุลเงินหลักโดยไม่กระทบยอดที่จ่าย) */}
      <ExchangeRateSettingsModal
        open={fxModalOpen}
        amount={numericAmount}
        currency={currency}
        baseCurrency={baseCurrency}
        currentRate={effectiveRateToBase}
        defaultRate={defaultRateToBase}
        lang={lang}
        onApply={handleApplyFxRate}
        onClose={() => setFxModalOpen(false)}
      />

      {/* Sub-Modal 4: Date & Time Picker */}
      {datePickerOpen && (
        <div
          onClick={() => setDatePickerOpen(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[170] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-sm rounded-t-[30px] md:rounded-[30px] bg-white p-5 ring-1 ring-[#18181B]/10 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base text-[#18181B]">
                {lang === 'th' ? 'วันที่และเวลา' : 'Date & Time'}
              </h3>
              <button
                type="button"
                onClick={() => setDatePickerOpen(false)}
                className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {t(lang, 'dateLabel')}
                </label>
                <MinimalDatePicker
                  value={date}
                  onChange={(nextDate) => {
                    if (nextDate) setDate(nextDate);
                  }}
                  lang={lang}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'เวลา (ไม่บังคับ)' : 'Time (Optional)'}
                </label>
                <input
                  type="time"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDatePickerOpen(false)}
              className="w-full rounded-2xl bg-[#18181B] hover:opacity-90 text-white py-2.5 text-xs cursor-pointer transition"
            >
              {lang === 'th' ? 'ตกลง' : 'Done'}
            </button>
          </div>
        </div>
      )}

      {/* Sub-Modal 5: Category Manager */}
      <CategoryManagerModal
        open={categoryManagerOpen}
        initialSide={type === 'income' ? 'income' : 'expense'}
        onClose={() => setCategoryManagerOpen(false)}
      />

      {/* Full-size Receipt Image Preview */}
      {inspectReceiptUrl && (
        <div
          onClick={() => setInspectReceiptUrl(null)}
          className="fixed inset-0 z-[185] flex items-center justify-center bg-black/75 p-4"
        >
          <img
            src={inspectReceiptUrl}
            alt="Receipt preview"
            className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>,
    document.body
  );
};

export default TransactionModal;