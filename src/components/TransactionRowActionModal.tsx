import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import { FinanceTransaction, LanguageCode } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { CategoryIconBadge } from './CategoryIconBadge';
import { TagBadgePill } from './TagBadgePill';

interface TransactionRowActionModalProps {
  tx: FinanceTransaction | null;
  lang: LanguageCode;
  currency: string;
  categoryName: string;
  categoryIcon?: string;
  categoryColor?: string;
  accountName: string;
  onClose: () => void;
  onEdit: (tx: FinanceTransaction) => void;
  onDelete: (txId: string) => void;
}

const EXCLUDED_BUDGET_TX_KEY = 'silkysolace_excluded_budget_tx_v1';

function loadExcludedBudgetTxIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(EXCLUDED_BUDGET_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveExcludedBudgetTxIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXCLUDED_BUDGET_TX_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function formatBillDetailsDateTime(
  dateIso: string,
  timeStr: string | undefined,
  lang: LanguageCode
): string {
  const parts = (dateIso || '').split('-');
  let datePart = dateIso;

  if (parts.length === 3) {
    const yr = Number(parts[0]);
    const mo = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const d = new Date(yr, mo, day);
    if (!Number.isNaN(d.getTime())) {
      datePart =
        lang === 'th'
          ? d.toLocaleDateString('th-TH', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : d.toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
    }
  }

  const cleanTime = (timeStr || '').trim();
  if (!cleanTime) return datePart;

  if (lang === 'en') {
    const [hhRaw, mmRaw] = cleanTime.split(':');
    const hh = Number(hhRaw);
    const mm = Number(mmRaw);
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      const suffix = hh >= 12 ? 'PM' : 'AM';
      const hour12 = hh % 12 === 0 ? 12 : hh % 12;
      return `${datePart} ${hour12}:${String(mm).padStart(2, '0')} ${suffix}`;
    }
  }

  return `${datePart} ${cleanTime.slice(0, 5)}`;
}

export const TransactionRowActionModal: React.FC<
  TransactionRowActionModalProps
> = ({
  tx,
  lang,
  currency,
  categoryName,
  categoryIcon,
  categoryColor,
  accountName,
  onClose,
  onEdit,
  onDelete,
}) => {
  const { state, activeProfile, addTransaction } = useFinance();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [duplicateNotice, setDuplicateNotice] = useState(false);
  const [inspectImageUrl, setInspectImageUrl] = useState<string | null>(null);
  const [excludedIds, setExcludedIds] = useState<string[]>(() =>
    loadExcludedBudgetTxIds()
  );

  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  useEffect(() => {
    setConfirmDelete(false);
    setDuplicateNotice(false);
    setInspectImageUrl(null);
  }, [tx]);

  useEffect(() => {
    if (!tx) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectImageUrl) {
          setInspectImageUrl(null);
        } else if (confirmDelete) {
          setConfirmDelete(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [tx, inspectImageUrl, confirmDelete, onClose]);

  const resolvedMeta = useMemo(() => {
    if (!tx) {
      return {
        catLabel: categoryName,
        catIcon: categoryIcon,
        catColor: categoryColor,
        subCatLabel: '',
        accountDisplay: accountName,
        attachedTags: [] as Array<{ id: string; name: string; color?: string }>,
      };
    }

    const catObj = (state.categories || []).find((c) => c.id === tx.categoryId);
    const catLabel =
      tx.type === 'transfer'
        ? lang === 'th'
          ? 'โอนเงิน (Transfer)'
          : 'Transfer'
        : categoryName ||
          (lang === 'en' && catObj?.nameEn ? catObj.nameEn : catObj?.name) ||
          tx.categoryId;

    const catIcon =
      tx.type === 'transfer'
        ? '⇄'
        : categoryIcon || (catObj as any)?.iconValue;
    const catColor =
      tx.type === 'transfer' ? '#18181B' : categoryColor || catObj?.color;

    const subCatObj = tx.subCategoryId
      ? (state.subCategories || []).find((s) => s.id === tx.subCategoryId)
      : undefined;
    const subCatLabel = subCatObj
      ? (lang === 'en' && subCatObj.nameEn
          ? subCatObj.nameEn
          : subCatObj.name) || ''
      : '';

    const fromAcc = (state.accounts || []).find((a) => a.id === tx.accountId);
    const toAcc = tx.toAccountId
      ? (state.accounts || []).find((a) => a.id === tx.toAccountId)
      : undefined;

    let accountDisplay = accountName;
    if (!accountDisplay) {
      if (tx.type === 'transfer') {
        const fromName =
          fromAcc?.name ||
          (lang === 'th' ? 'บัญชีภายนอก' : 'External account');
        const toName =
          toAcc?.name ||
          (lang === 'th' ? 'บัญชีภายนอก' : 'External account');
        accountDisplay = `${fromName} → ${toName}`;
      } else {
        accountDisplay =
          fromAcc?.name ||
          (lang === 'th' ? 'ไม่ผูกบัญชีส่วนตัว' : 'Unbound account');
      }
    }

    const attachedTags = (tx.tagIds || [])
      .map((tagId) => (state.tags || []).find((item) => item.id === tagId))
      .filter(
        (item): item is { id: string; profileId: string; name: string; color?: string } =>
          Boolean(item)
      );

    return {
      catLabel,
      catIcon,
      catColor,
      subCatLabel,
      accountDisplay,
      attachedTags,
    };
  }, [
    tx,
    categoryName,
    categoryIcon,
    categoryColor,
    accountName,
    state.categories,
    state.subCategories,
    state.accounts,
    state.tags,
    lang,
  ]);

  if (!tx || typeof document === 'undefined') return null;

  const isIncludedInBudget = !excludedIds.includes(tx.id);

  const handleToggleIncludedInBudget = () => {
    const next = isIncludedInBudget
      ? [...excludedIds, tx.id]
      : excludedIds.filter((id) => id !== tx.id);
    setExcludedIds(next);
    saveExcludedBudgetTxIds(next);
  };

  const handleDuplicateTransaction = () => {
    addTransaction({
      type: tx.type,
      amount: tx.amount,
      currency: tx.currency,
      exchangeRateToBase: tx.exchangeRateToBase,
      baseAmount: tx.baseAmount,
      accountId: tx.accountId,
      toAccountId: tx.toAccountId,
      categoryId: tx.categoryId,
      subCategoryId: tx.subCategoryId,
      tagIds: [...(tx.tagIds || [])],
      date: getTodayDateString(),
      time: tx.time,
      note: tx.note,
      receiptImages: tx.receiptImages ? [...tx.receiptImages] : undefined,
    });
    setDuplicateNotice(true);
    window.setTimeout(() => setDuplicateNotice(false), 2000);
  };

  const formattedDateLine = formatBillDetailsDateTime(tx.date, tx.time, lang);
  const noteDisplay = tx.note?.trim() ? tx.note.trim() : '--';

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'th' ? 'รายละเอียดรายการ' : 'Bill Details'}
        className="fixed inset-0 z-[145] flex items-center justify-center bg-[#F3F3F1] md:bg-black/35 md:backdrop-blur-xs p-0 md:p-4"
      >
        {/* Full-screen on mobile (<768px), Rounded Modal on iPad/Desktop (>=768px) */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            animation: 'billDetailSlide 210ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          className="w-full h-[100dvh] md:h-auto md:max-h-[90dvh] md:max-w-lg rounded-none md:rounded-[30px] bg-[#F3F3F1] md:bg-[#F7F7F6] md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Top Navigation Bar (< Back  |  Bill Details) */}
          <div className="shrink-0 px-4 sm:px-5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'th' ? 'ย้อนกลับ' : 'Back'}
              className="h-9 w-9 rounded-full bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8 flex items-center justify-center text-lg leading-none cursor-pointer transition shrink-0"
            >
              ‹
            </button>

            <h2 className="text-base sm:text-lg font-medium text-[#18181B] tracking-tight truncate">
              {lang === 'th' ? 'รายละเอียดรายการ' : 'Bill Details'}
            </h2>

            <span className="w-9 shrink-0" aria-hidden="true" />
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            {/* Duplicate Confirmation Toast */}
            {duplicateNotice && (
              <div className="rounded-2xl bg-emerald-50 ring-1 ring-emerald-500/20 px-4 py-2.5 text-xs text-[#15803D] text-center">
                {lang === 'th'
                  ? '✓ คัดลอกรายการใหม่เรียบร้อยแล้ว (วันที่วันนี้)'
                  : '✓ Duplicated transaction to today'}
              </div>
            )}

            {/* Main White Rounded Bill Card */}
            <div className="rounded-[26px] bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 shadow-[0_6px_24px_-12px_rgba(24,24,27,0.12)] space-y-4">
              {/* Top Row: Category Icon + Name (Left) & Amount (Right) */}
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#18181B]/8">
                <div className="flex items-center gap-3 min-w-0">
                  <CategoryIconBadge
                    iconValue={resolvedMeta.catIcon}
                    color={resolvedMeta.catColor}
                    label={resolvedMeta.catLabel}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-base sm:text-lg font-medium text-[#18181B] truncate leading-snug">
                      {resolvedMeta.catLabel}
                    </p>
                    {resolvedMeta.subCatLabel && (
                      <p className="text-xs text-[#71717A] truncate mt-0.5">
                        {resolvedMeta.subCatLabel}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <p
                    className={`text-lg sm:text-xl font-semibold tracking-tight ${
                      tx.type === 'income'
                        ? 'text-[#16A34A]'
                        : tx.type === 'expense'
                          ? 'text-[#E11D48]'
                          : 'text-[#18181B]'
                    }`}
                  >
                    {tx.type === 'income'
                      ? '+'
                      : tx.type === 'expense'
                        ? '-'
                        : ''}
                    {formatMoney(tx.amount, tx.currency, locale)}
                  </p>

                  {tx.currency.toUpperCase() !== currency.toUpperCase() && (
                    <p className="text-[11px] text-[#71717A] mt-0.5">
                      ≈ {formatMoney(tx.baseAmount, currency, locale)}
                    </p>
                  )}
                </div>
              </div>

              {/* Key-Value Details Rows */}
              <div className="space-y-3.5 text-xs sm:text-sm">
                {/* 1. Notes */}
                <div className="flex items-start justify-between gap-4">
                  <span className="text-[#71717A] shrink-0">
                    {lang === 'th' ? 'หมายเหตุ (Notes)' : 'Notes'}
                  </span>
                  <span className="text-[#18181B] text-right whitespace-pre-wrap break-words max-w-[68%] leading-relaxed">
                    {noteDisplay}
                  </span>
                </div>

                {/* 2. Ledger (Profile) */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A] shrink-0">
                    {lang === 'th' ? 'โปรไฟล์ (Ledger)' : 'Ledger'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#18181B] min-w-0">
                    <span className="h-5 w-5 rounded-full bg-[#F7F7F6] ring-1 ring-[#18181B]/10 text-[10px] flex items-center justify-center shrink-0">
                      {(activeProfile.name || 'S').charAt(0).toUpperCase()}
                    </span>
                    <span className="truncate">{activeProfile.name}</span>
                  </span>
                </div>

                {/* 3. Accounts */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A] shrink-0">
                    {lang === 'th' ? 'บัญชี / บัตร (Accounts)' : 'Accounts'}
                  </span>
                  <span className="text-[#18181B] text-right truncate max-w-[68%]">
                    {resolvedMeta.accountDisplay}
                  </span>
                </div>

                {/* 4. Foreign Exchange Rate (if applicable) */}
                {tx.currency.toUpperCase() !== currency.toUpperCase() &&
                  tx.exchangeRateToBase > 0 && (
                    <div className="flex items-center justify-between gap-4 tabular-nums">
                      <span className="text-[#71717A] shrink-0">
                        {lang === 'th' ? 'อัตราแลกเปลี่ยน' : 'Exchange Rate'}
                      </span>
                      <span className="text-[#52525B] text-right">
                        1 {tx.currency} ={' '}
                        {Number(tx.exchangeRateToBase.toFixed(4))} {currency}
                      </span>
                    </div>
                  )}

                {/* 5. Behavior Tags (if any) */}
                {resolvedMeta.attachedTags.length > 0 && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-[#71717A] shrink-0 pt-0.5">
                      {lang === 'th' ? 'แท็ก (Tags)' : 'Tags'}
                    </span>
                    <div className="flex flex-wrap justify-end gap-1.5 max-w-[70%]">
                      {resolvedMeta.attachedTags.map((tg) => (
                        <TagBadgePill
                          key={tg.id}
                          name={tg.name}
                          color={tg.color}
                          compact
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* 6. Included in budget (for expense / income) */}
                {tx.type !== 'transfer' && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[#71717A] shrink-0">
                      {lang === 'th'
                        ? 'รวมในงบประมาณ'
                        : 'Included in budget'}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isIncludedInBudget}
                      onClick={handleToggleIncludedInBudget}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                        isIncludedInBudget
                          ? 'bg-[#18181B]'
                          : 'bg-[#E4E4E7]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          isIncludedInBudget
                            ? 'translate-x-6'
                            : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* 7. Date & Time */}
                <div className="flex items-center justify-between gap-4 tabular-nums">
                  <span className="text-[#71717A] shrink-0">
                    {lang === 'th' ? 'วันที่และเวลา (Date)' : 'Date'}
                  </span>
                  <span className="text-[#18181B] text-right">
                    {formattedDateLine}
                  </span>
                </div>

                {/* 8. Attached Receipts / Slips (if any) */}
                {tx.receiptImages && tx.receiptImages.length > 0 && (
                  <div className="pt-2 border-t border-[#18181B]/8 space-y-2">
                    <span className="block text-xs text-[#71717A]">
                      {lang === 'th'
                        ? `รูปสลิป / ใบเสร็จ (${tx.receiptImages.length})`
                        : `Receipts (${tx.receiptImages.length})`}
                    </span>
                    <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                      {tx.receiptImages.map((imgUrl, idx) => (
                        <button
                          key={`${imgUrl.slice(0, 20)}-${idx}`}
                          type="button"
                          onClick={() => setInspectImageUrl(imgUrl)}
                          className="h-16 w-16 rounded-2xl overflow-hidden ring-1 ring-[#18181B]/12 bg-[#F7F7F6] shrink-0 cursor-pointer hover:opacity-90 transition"
                        >
                          <img
                            src={imgUrl}
                            alt={`Receipt ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Action Bar: Duplicate (Left) | Delete & Edit Icons (Right) */}
            {!confirmDelete ? (
              <div className="flex items-center justify-between px-1 pt-1">
                {/* Duplicate Icon Button */}
                <button
                  type="button"
                  onClick={handleDuplicateTransaction}
                  title={lang === 'th' ? 'คัดลอกรายการนี้' : 'Duplicate bill'}
                  aria-label={
                    lang === 'th' ? 'คัดลอกรายการนี้' : 'Duplicate bill'
                  }
                  className="h-10 w-10 rounded-full bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-center cursor-pointer transition"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                  >
                    <rect x="9" y="9" width="11" height="11" rx="2.5" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </button>

                {/* Right: Delete + Edit Icon Buttons */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    title={lang === 'th' ? 'ลบรายการ' : 'Delete bill'}
                    aria-label={lang === 'th' ? 'ลบรายการ' : 'Delete bill'}
                    className="h-10 w-10 rounded-full bg-white hover:bg-rose-50 text-[#E11D48] ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-center cursor-pointer transition"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4"
                    >
                      <path d="M3 6h18" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      <line x1="10" y1="11" x2="10" y2="17" />
                      <line x1="14" y1="11" x2="14" y2="17" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = tx;
                      onClose();
                      onEdit(target);
                    }}
                    title={lang === 'th' ? 'แก้ไขรายการ' : 'Edit bill'}
                    aria-label={lang === 'th' ? 'แก้ไขรายการ' : 'Edit bill'}
                    className="h-10 w-10 rounded-full bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-center cursor-pointer transition"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4"
                    >
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
                    </svg>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-white ring-1 ring-rose-500/25 p-4 space-y-3 shadow-xs">
                <p className="text-xs text-[#9F1239] text-center">
                  {lang === 'th'
                    ? 'ยืนยันลบรายการนี้ถาวรใช่ไหมครับ?'
                    : 'Delete this transaction permanently?'}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] py-2.5 text-xs text-[#52525B] cursor-pointer"
                  >
                    {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idToDelete = tx.id;
                      onClose();
                      onDelete(idToDelete);
                    }}
                    className="rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white py-2.5 text-xs cursor-pointer"
                  >
                    {lang === 'th' ? 'ยืนยันลบ' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-size Receipt Image Lightbox */}
      {inspectImageUrl && (
        <div
          onClick={() => setInspectImageUrl(null)}
          className="fixed inset-0 z-[190] flex items-center justify-center bg-black/80 p-4"
        >
          <img
            src={inspectImageUrl}
            alt="Receipt full view"
            className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      <style>{`
        @keyframes billDetailSlide {
          0% {
            opacity: 0;
            transform: translate3d(14px, 0, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
      `}</style>
    </>,
    document.body
  );
};