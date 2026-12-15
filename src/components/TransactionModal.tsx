import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { uploadCompressedMediaFile } from '../lib/cloudStorage';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  FinanceCategory,
  FinanceSubCategory,
  FinanceTransaction,
  LanguageCode,
  TransactionType,
} from '../types/finance';
import { BankLogoBadge } from '../utils/bankLogos';
import {
  convertCurrencyAmount,
  formatMoney,
  getEffectiveAccountBalance,
} from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { AmountCalculator } from './AmountCalculator';
import { CategoryManagerModal } from './CategoryManagerModal';
import { ExchangeRateSettingsModal } from './ExchangeRateSettingsModal';
import { MinimalDatePicker } from './MinimalDatePicker';
import { MiniCalculatorModal } from './MiniCalculatorModal';
import {
  EXTERNAL_ACCOUNT_ID,
  TransactionAccountPickerModal,
} from './TransactionAccountPickerModal';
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
const MAX_RECEIPT_BYTES = 15 * 1024 * 1024; // รับไฟล์สลิปจากกล้องมือถือสูงสุด 15 MB แล้วบีบอัดอัตโนมัติ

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

const TagOutlineGlyph: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4 shrink-0"
    aria-hidden="true"
  >
    <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
    <circle cx="7" cy="7" r="1.25" fill="currentColor" />
  </svg>
);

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
    authUserId,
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
  const [isUploadingReceipt, setIsUploadingReceipt] = useState<boolean>(false);

  // Transfer Fee states
  const [feeAmount, setFeeAmount] = useState<number>(0);
  const [feePayer, setFeePayer] = useState<'payment' | 'receive'>('payment');
  const [feeModalOpen, setFeeModalOpen] = useState<boolean>(false);
  const [feeCalcOpen, setFeeCalcOpen] = useState<boolean>(false);

  const [customRateToBase, setCustomRateToBase] = useState<number | null>(null);
  const [customBaseAmount, setCustomBaseAmount] = useState<number | null>(null);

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
    setFeeModalOpen(false);
    setFeeCalcOpen(false);
    setInspectReceiptUrl(null);
    setIsUploadingReceipt(false);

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
      setFeeAmount(0);
      setFeePayer('payment');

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
      setToAccountId('');
      setCategoryId(defaultCat);
      setSubCategoryId(undefined);
      setSelectedTagIds([]);
      setDate(defaultDate || getTodayDateString());
      setTimeStr('');
      setNote('');
      setReceiptImages([]);
      setFeeAmount(0);
      setFeePayer('payment');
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
  const isFromExternal = accountId === EXTERNAL_ACCOUNT_ID;
  const isToExternal = toAccountId === EXTERNAL_ACCOUNT_ID;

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

  // บีบอัดรูปสลิป/ใบเสร็จ (สูงสุด 1200px ~80-150 KB) แล้วอัปโหลดขึ้น Supabase Storage อัตโนมัติ
  const handleAddReceiptFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = MAX_RECEIPT_IMAGES - receiptImages.length;
    if (remainingSlots <= 0) return;

    const selectedFiles = Array.from(files)
      .slice(0, remainingSlots)
      .filter(
        (file) =>
          file.type.startsWith('image/') && file.size <= MAX_RECEIPT_BYTES
      );

    if (selectedFiles.length === 0) return;

    setIsUploadingReceipt(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedFiles) {
        const uploaded = await uploadCompressedMediaFile({
          userId: authUserId,
          file,
          folder: 'receipts',
          preset: 'receipt',
        });
        uploadedUrls.push(uploaded.url);
      }

      if (uploadedUrls.length > 0) {
        setReceiptImages((prev) =>
          [...prev, ...uploadedUrls].slice(0, MAX_RECEIPT_IMAGES)
        );
      }
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const handleRemoveReceiptImage = (index: number) => {
    setReceiptImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSwapTransferAccounts = () => {
    if (!accountId && !toAccountId) return;
    const prevFrom = accountId;
    const prevTo = toAccountId;
    setAccountId(prevTo);
    setToAccountId(prevFrom);
    setErrorMsg('');
  };

  const handleSubmitTransaction = () => {
    if (numericAmount <= 0) {
      setErrorMsg(t(lang, 'invalidAmountError'));
      return;
    }

    if (type === 'transfer') {
      if (!accountId) {
        setErrorMsg(
          lang === 'th'
            ? 'กรุณาเลือก Payment account (บัญชีต้นทาง)'
            : 'Please select a payment account'
        );
        return;
      }
      if (!toAccountId) {
        setErrorMsg(
          lang === 'th'
            ? 'กรุณาเลือก Receive account (บัญชีปลายทาง)'
            : 'Please select a receive account'
        );
        return;
      }
      if (accountId === toAccountId) {
        setErrorMsg(t(lang, 'differentDestAccountError'));
        return;
      }

      const txDate = date || getTodayDateString();
      const txTime = timeStr.trim() || undefined;
      const cleanNote = note.trim();
      const fallbackExpCat =
        state.categories.find(
          (c) =>
            (c.profileId === activeProfile.id || !c.profileId) &&
            c.type === 'expense'
        )?.id ||
        state.categories[0]?.id ||
        'cat-bills';
      const fallbackIncCat =
        state.categories.find(
          (c) =>
            (c.profileId === activeProfile.id || !c.profileId) &&
            c.type === 'income'
        )?.id ||
        state.categories[0]?.id ||
        'cat-salary';

      if (isFromExternal && !isToExternal) {
        addTransaction({
          type: 'income',
          amount: numericAmount,
          currency,
          exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
          accountId: toAccountId,
          categoryId: fallbackIncCat,
          tagIds: selectedTagIds,
          date: txDate,
          time: txTime,
          note:
            cleanNote ||
            (lang === 'th'
              ? 'รับโอนจากบัญชีภายนอก'
              : 'Transfer from External account'),
          receiptImages: receiptImages.length > 0 ? receiptImages : undefined,
        });
      } else if (!isFromExternal && isToExternal) {
        addTransaction({
          type: 'expense',
          amount: numericAmount,
          currency,
          exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
          accountId,
          categoryId: fallbackExpCat,
          tagIds: selectedTagIds,
          date: txDate,
          time: txTime,
          note:
            cleanNote ||
            (lang === 'th'
              ? 'โอนไปบัญชีภายนอก'
              : 'Transfer to External account'),
          receiptImages: receiptImages.length > 0 ? receiptImages : undefined,
        });
      } else {
        const transferPayload = {
          type: 'transfer' as const,
          amount: numericAmount,
          currency,
          exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
          accountId,
          toAccountId,
          categoryId: 'cat-transfer',
          tagIds: selectedTagIds,
          date: txDate,
          time: txTime,
          note: cleanNote || undefined,
          receiptImages: receiptImages.length > 0 ? receiptImages : undefined,
        };

        if (targetTx) {
          updateTransaction(targetTx.id, transferPayload);
        } else {
          addTransaction(transferPayload);
        }
      }

      if (feeAmount > 0) {
        const feeTargetAccountId =
          feePayer === 'receive' && !isToExternal
            ? toAccountId
            : !isFromExternal
              ? accountId
              : !isToExternal
                ? toAccountId
                : '';

        if (feeTargetAccountId) {
          addTransaction({
            type: 'expense',
            amount: feeAmount,
            currency,
            exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
            accountId: feeTargetAccountId,
            categoryId: fallbackExpCat,
            tagIds: [],
            date: txDate,
            time: txTime,
            note: cleanNote
              ? `${lang === 'th' ? 'ค่าธรรมเนียมโอน' : 'Transfer Fee'} (${cleanNote})`
              : lang === 'th'
                ? 'ค่าธรรมเนียมการโอน'
                : 'Transfer Fee',
          });
        }
      }

      onClose();
      return;
    }

    const fallbackCategoryId =
      categoryId || availableCategories[0]?.id || state.categories[0]?.id || '';

    const payload = {
      type,
      amount: numericAmount,
      currency,
      exchangeRateToBase: isForeignCurrency ? effectiveRateToBase : 1,
      baseAmount:
        isForeignCurrency && customBaseAmount !== null
          ? customBaseAmount
          : undefined,
      accountId,
      toAccountId: undefined,
      categoryId: fallbackCategoryId,
      subCategoryId,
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

  const paymentAccBalance = selectedAccount
    ? getEffectiveAccountBalance(selectedAccount, profileAccounts)
    : 0;
  const receiveAccBalance = selectedToAccount
    ? getEffectiveAccountBalance(selectedToAccount, profileAccounts)
    : 0;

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
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full h-[100dvh] md:h-auto md:max-h-[92vh] md:max-w-lg rounded-none md:rounded-[30px] bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
        >
          {/* ==================== 1. COMPACT TOP HEADER ==================== */}
          <div className="shrink-0 bg-white/95 backdrop-blur-md px-4 sm:px-5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-0 border-b border-[#18181B]/8">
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
                        if (itemType === 'transfer' && !targetTx) {
                          setAccountId('');
                          setToAccountId('');
                        }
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

          {/* ==================== 2. MAIN CONTENT AREA ==================== */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-3">
            {errorMsg && (
              <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48] ring-1 ring-rose-500/20">
                {errorMsg}
              </div>
            )}

            {isUploadingReceipt && (
              <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#52525B] ring-1 ring-[#18181B]/8">
                {lang === 'th'
                  ? 'กำลังบีบอัดและแนบรูปสลิป...'
                  : 'Compressing & uploading receipt...'}
              </div>
            )}

            {type === 'transfer' ? (
              /* ==================== TRANSFER CARD ==================== */
              <div className="pt-4 pb-2">
                <div className="rounded-[28px] bg-[#F7F7F6] px-4 py-6 sm:p-7 ring-1 ring-[#18181B]/8 grid grid-cols-11 items-start gap-2">
                  {/* Left: Payment account */}
                  <button
                    type="button"
                    onClick={() => setAccountPickerTarget('from')}
                    className="col-span-5 flex flex-col items-center text-center group cursor-pointer focus:outline-none"
                  >
                    <span className="text-xs text-[#52525B] mb-3 whitespace-nowrap">
                      {lang === 'th' ? 'บัญชีต้นทาง' : 'Payment account'}
                    </span>

                    {selectedAccount ? (
                      <>
                        <BankLogoBadge
                          account={selectedAccount}
                          size="lg"
                          className="group-hover:scale-105 transition-transform"
                        />
                        <span className="mt-2.5 text-xs text-[#18181B] line-clamp-1 w-full px-1">
                          {selectedAccount.name}
                        </span>
                        <span className="mt-0.5 text-[11px] text-[#71717A] tabular-nums">
                          {formatMoney(
                            paymentAccBalance,
                            selectedAccount.currency,
                            locale
                          )}
                        </span>
                      </>
                    ) : isFromExternal ? (
                      <>
                        <div className="h-16 w-16 rounded-full bg-white ring-1 ring-[#18181B]/12 flex items-center justify-center text-xl shadow-2xs group-hover:scale-105 transition-transform">
                          🏦
                        </div>
                        <span className="mt-2.5 text-xs text-[#18181B] line-clamp-1 w-full">
                          {lang === 'th' ? 'บัญชีภายนอก' : 'External account'}
                        </span>
                      </>
                    ) : (
                      <div className="h-16 w-16 rounded-full bg-white group-hover:bg-[#EFEFEE] ring-1 ring-[#18181B]/12 flex items-center justify-center text-2xl text-[#A1A1AA] group-hover:text-[#18181B] shadow-2xs transition">
                        +
                      </div>
                    )}
                  </button>

                  {/* Center: Swap Arrows ⇄ */}
                  <div className="col-span-1 flex items-center justify-center pt-10">
                    <button
                      type="button"
                      onClick={handleSwapTransferAccounts}
                      aria-label={
                        lang === 'th' ? 'สลับบัญชีต้นทาง-ปลายทาง' : 'Swap accounts'
                      }
                      title={lang === 'th' ? 'สลับบัญชี' : 'Swap'}
                      className="h-8 w-8 rounded-full hover:bg-white text-[#52525B] hover:text-[#18181B] flex items-center justify-center text-base cursor-pointer transition"
                    >
                      ⇄
                    </button>
                  </div>

                  {/* Right: Receive account */}
                  <button
                    type="button"
                    onClick={() => setAccountPickerTarget('to')}
                    className="col-span-5 flex flex-col items-center text-center group cursor-pointer focus:outline-none"
                  >
                    <span className="text-xs text-[#52525B] mb-3 whitespace-nowrap">
                      {lang === 'th' ? 'บัญชีปลายทาง' : 'Receive account'}
                    </span>

                    {selectedToAccount ? (
                      <>
                        <BankLogoBadge
                          account={selectedToAccount}
                          size="lg"
                          className="group-hover:scale-105 transition-transform"
                        />
                        <span className="mt-2.5 text-xs text-[#18181B] line-clamp-1 w-full px-1">
                          {selectedToAccount.name}
                        </span>
                        <span className="mt-0.5 text-[11px] text-[#71717A] tabular-nums">
                          {formatMoney(
                            receiveAccBalance,
                            selectedToAccount.currency,
                            locale
                          )}
                        </span>
                      </>
                    ) : isToExternal ? (
                      <>
                        <div className="h-16 w-16 rounded-full bg-white ring-1 ring-[#18181B]/12 flex items-center justify-center text-xl shadow-2xs group-hover:scale-105 transition-transform">
                          🏦
                        </div>
                        <span className="mt-2.5 text-xs text-[#18181B] line-clamp-1 w-full">
                          {lang === 'th' ? 'บัญชีภายนอก' : 'External account'}
                        </span>
                      </>
                    ) : (
                      <div className="h-16 w-16 rounded-full bg-white group-hover:bg-[#EFEFEE] ring-1 ring-[#18181B]/12 flex items-center justify-center text-2xl text-[#A1A1AA] group-hover:text-[#18181B] shadow-2xs transition">
                        +
                      </div>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              /* ==================== EXPENSE / INCOME MODE: CATEGORY GRID ==================== */
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#71717A]">
                    {t(lang, 'selectCategoryLabel')}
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
                    const rowSubs = selectedInThisRow
                      ? subCategoriesByParent[selectedInThisRow.id] || []
                      : [];

                    return (
                      <div key={`cat-row-${rowIdx}`} className="space-y-2">
                        <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                          {rowCats.map((cat) => {
                            const isSelected = categoryId === cat.id;
                            const label = getCategoryLabel(cat, lang);
                            const hasSubs =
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
                                      sub.iconValue ||
                                        selectedInThisRow.iconValue,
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
              </>
            )}
          </div>

          {/* ==================== 3. FLOATING QUICK-ACTION BAR ==================== */}
          <div className="shrink-0 bg-white px-3.5 sm:px-4 pt-2 pb-2.5 border-t border-[#18181B]/6">
            {type === 'transfer' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTagPickerOpen(true)}
                  aria-label={lang === 'th' ? 'เลือกแท็ก' : 'Select Tags'}
                  title={lang === 'th' ? 'แท็กพฤติกรรม' : 'Behavior Tags'}
                  className={`h-9 px-3 rounded-full inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0 ${
                    selectedTagIds.length > 0
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                  }`}
                >
                  <TagOutlineGlyph />
                  {selectedTagIds.length > 0 && (
                    <span className="text-[11px] leading-none tabular-nums">
                      {selectedTagIds.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setFeeModalOpen(true)}
                  className={`h-9 rounded-full px-3.5 text-xs inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 tabular-nums ${
                    feeAmount > 0
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                  }`}
                >
                  <span>{lang === 'th' ? 'ค่าธรรมเนียม' : 'Fee'}</span>
                  {feeAmount > 0 && (
                    <span className="text-[11px] opacity-90">
                      · {formatMoney(feeAmount, currency, locale)}
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setAccountPickerTarget('from')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 transition cursor-pointer shrink-0 max-w-[190px]"
                  >
                    <span className="text-xs leading-none shrink-0">💳</span>
                    <span className="truncate">
                      {selectedAccount
                        ? selectedAccount.name
                        : lang === 'th'
                          ? 'ไม่ผูกบัญชี'
                          : 'Unbound'}
                    </span>
                    <span className="text-[10px] text-[#71717A] shrink-0">
                      ▾
                    </span>
                  </button>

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
                          ≈{' '}
                          {formatMoney(
                            convertedBaseAmount,
                            baseCurrency,
                            locale
                          )}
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

                <button
                  type="button"
                  onClick={() => setTagPickerOpen(true)}
                  aria-label={lang === 'th' ? 'เลือกแท็ก' : 'Select Tags'}
                  title={lang === 'th' ? 'แท็กพฤติกรรม' : 'Behavior Tags'}
                  className={`relative ml-auto h-9 px-3 rounded-full inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0 ${
                    selectedTagIds.length > 0
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                  }`}
                >
                  <TagOutlineGlyph />
                  {selectedTagIds.length > 0 && (
                    <span className="text-[11px] leading-none tabular-nums">
                      {selectedTagIds.length}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* ==================== 4. STICKY BOTTOM CALCULATOR ==================== */}
          <div className="shrink-0 pb-[env(safe-area-inset-bottom)]">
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
              onAddReceiptFiles={(files) => {
                void handleAddReceiptFiles(files);
              }}
              onRemoveReceiptImage={handleRemoveReceiptImage}
              onInspectReceiptImage={(url) => setInspectReceiptUrl(url)}
              onSubmitConfirm={handleSubmitTransaction}
              lang={lang}
            />
          </div>
        </div>
      </div>

      {/* Sub-Modal 1: Account Picker */}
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
        allowExternalAccount={type === 'transfer'}
        showBankLogo={type === 'transfer'}
        title={
          type === 'transfer'
            ? accountPickerTarget === 'to'
              ? lang === 'th'
                ? 'เลือกบัญชีปลายทาง (Receive account)'
                : 'Select Account'
              : lang === 'th'
                ? 'เลือกบัญชีต้นทาง (Payment account)'
                : 'Select Account'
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

      {/* Sub-Modal 2: Transfer Fee Modal */}
      {feeModalOpen && (
        <div
          onClick={() => setFeeModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Fee"
          className="fixed inset-0 z-[175] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[28px] bg-white p-5 ring-1 ring-[#18181B]/10 shadow-2xl space-y-4"
          >
            <h3 className="text-base text-[#18181B]">
              {lang === 'th' ? 'ค่าธรรมเนียม (Fee)' : 'Fee'}
            </h3>

            <div className="flex items-center gap-3">
              <span className="text-base text-[#18181B] font-medium shrink-0">
                {currency === 'THB' ? '฿' : currency}
              </span>
              <button
                type="button"
                onClick={() => setFeeCalcOpen(true)}
                className="flex-1 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 text-left text-sm ring-1 ring-[#18181B]/10 flex items-center justify-between gap-2 cursor-pointer transition tabular-nums"
              >
                <span
                  className={
                    feeAmount > 0 ? 'text-[#18181B]' : 'text-[#A1A1AA]'
                  }
                >
                  {feeAmount > 0
                    ? formatMoney(feeAmount, currency, locale)
                    : lang === 'th'
                      ? 'แตะเพื่อกรอกค่าธรรมเนียม...'
                      : 'Please enter fee...'}
                </span>
                <span className="text-xs text-[#71717A]">⌨</span>
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'บัญชีที่หักค่าธรรมเนียม'
                  : 'Fee Payment Account'}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFeePayer('payment')}
                  className={`relative py-2 text-xs text-center transition cursor-pointer ${
                    feePayer === 'payment'
                      ? 'text-[#18181B]'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  <span>
                    {lang === 'th' ? 'บัญชีต้นทาง' : 'Payment account'}
                  </span>
                  {feePayer === 'payment' && (
                    <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[#18181B]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setFeePayer('receive')}
                  className={`relative py-2 text-xs text-center transition cursor-pointer ${
                    feePayer === 'receive'
                      ? 'text-[#18181B]'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  <span>
                    {lang === 'th' ? 'บัญชีปลายทาง' : 'Receive account'}
                  </span>
                  {feePayer === 'receive' && (
                    <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[#18181B]" />
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#18181B]/8">
              <button
                type="button"
                onClick={() => {
                  setFeeAmount(0);
                  setFeeModalOpen(false);
                }}
                aria-label="Clear fee"
                className="rounded-2xl py-2.5 text-sm text-[#71717A] hover:bg-[#F7F7F6] hover:text-[#18181B] flex items-center justify-center cursor-pointer transition"
              >
                ✕
              </button>
              <button
                type="button"
                onClick={() => setFeeModalOpen(false)}
                aria-label="Confirm fee"
                className="rounded-2xl py-2.5 text-sm text-[#18181B] hover:bg-[#F7F7F6] flex items-center justify-center cursor-pointer transition font-medium"
              >
                ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mini Calculator สำหรับกรอกค่าธรรมเนียมการโอน */}
      <MiniCalculatorModal
        open={feeCalcOpen}
        title={lang === 'th' ? 'ค่าธรรมเนียมการโอน' : 'Transfer Fee'}
        initialValue={feeAmount}
        currency={currency}
        allowZero={true}
        lang={lang}
        onConfirm={(val) => setFeeAmount(val)}
        onClose={() => setFeeCalcOpen(false)}
      />

      {/* Sub-Modal 3: Behavior Tag Picker */}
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

      {/* Sub-Modal 4: Exchange Rate Settings */}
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

      {/* Sub-Modal 5: Date & Time Picker */}
      {datePickerOpen && (
        <div
          onClick={() => setDatePickerOpen(false)}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[170] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-sm rounded-t-[30px] md:rounded-[30px] bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] ring-1 ring-[#18181B]/10 shadow-2xl space-y-4"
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
              className="w-full rounded-2xl gf-tactile-dark py-2.5 text-xs cursor-pointer"
            >
              {lang === 'th' ? 'ตกลง' : 'Done'}
            </button>
          </div>
        </div>
      )}

      {/* Sub-Modal 6: Category Manager */}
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