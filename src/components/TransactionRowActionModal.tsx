import React, { useEffect, useState } from 'react';
import { FinanceTransaction, LanguageCode } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { CategoryIconBadge } from './CategoryIconBadge';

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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  useEffect(() => {
    setConfirmDelete(false);
  }, [tx]);

  useEffect(() => {
    if (!tx) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tx, onClose]);

  if (!tx) return null;

  const titleText = tx.note?.trim() ? tx.note.trim() : categoryName;
  const subAccountText =
    accountName ||
    (lang === 'th' ? 'ไม่ผูกกับบัญชี/บัตรส่วนตัว' : 'Unbound personal account');

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/35 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation: 'txActionPop 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full max-w-sm rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
      >
        {/* Header สรุปรายการที่กดเลือก */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CategoryIconBadge
              iconValue={tx.type === 'transfer' ? '⇄' : categoryIcon}
              color={tx.type === 'transfer' ? '#18181B' : categoryColor}
              label={categoryName}
            />
            <div className="min-w-0">
              <p className="text-sm text-[#18181B] truncate">{titleText}</p>
              <p className="text-xs text-[#71717A] truncate mt-0.5">
                {subAccountText}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-7 w-7 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* รายละเอียดจำนวนเงิน + วันที่ + หมวดหมู่ */}
        <div className="rounded-2xl bg-[#F7F7F6] p-3.5 flex items-center justify-between gap-3 tabular-nums">
          <div>
            <p className="text-[11px] text-[#71717A]">{categoryName}</p>
            <p className="text-xs text-[#52525B] mt-0.5">{tx.date}</p>
          </div>
          <div className="text-right">
            <p
              className={`text-base ${
                tx.type === 'income'
                  ? 'text-[#16A34A]'
                  : tx.type === 'expense'
                    ? 'text-[#E11D48]'
                    : 'text-[#18181B]'
              }`}
            >
              {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
              {formatMoney(tx.amount, tx.currency, locale)}
            </p>
            {tx.currency.toUpperCase() !== currency.toUpperCase() && (
              <p className="text-[10px] text-[#71717A]">
                ≈ {formatMoney(tx.baseAmount, currency, locale)}
              </p>
            )}
          </div>
        </div>

        {/* ปุ่มเลือก Edit หรือ Delete */}
        {!confirmDelete ? (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                const target = tx;
                onClose();
                onEdit(target);
              }}
              className="rounded-2xl gf-tactile-dark py-2.5 text-xs cursor-pointer"
            >
              {lang === 'th' ? 'แก้ไขรายการ' : 'Edit'}
            </button>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rounded-2xl bg-rose-50 hover:bg-rose-100 text-[#E11D48] py-2.5 text-xs transition cursor-pointer"
            >
              {lang === 'th' ? 'ลบรายการ' : 'Delete'}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-rose-50/80 ring-1 ring-rose-500/20 p-3 space-y-2.5">
            <p className="text-xs text-[#9F1239] text-center">
              {lang === 'th'
                ? 'ยืนยันลบรายการนี้ถาวรใช่ไหมครับ?'
                : 'Delete this transaction permanently?'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl bg-white py-2 text-xs text-[#52525B] ring-1 ring-[#18181B]/10 cursor-pointer"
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
                className="rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white py-2 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'ยืนยันลบ' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes txActionPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 10px, 0) scale(0.96);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </div>
  );
};