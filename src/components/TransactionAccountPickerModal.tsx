import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FinanceAccount, LanguageCode } from '../types/finance';
import { BankLogoBadge } from '../utils/bankLogos';
import { formatMoney } from '../utils/financeCalc';

export const EXTERNAL_ACCOUNT_ID = '__external__';

export interface TransactionAccountPickerModalProps {
  open: boolean;
  accounts: FinanceAccount[];
  selectedAccountId: string;
  disabledAccountId?: string;
  allowUnbound?: boolean;
  allowExternalAccount?: boolean;
  showBankLogo?: boolean;
  title?: string;
  lang: LanguageCode;
  onSelect: (accountId: string) => void;
  onClose: () => void;
}

function getPresetAccountGlyph(acc: FinanceAccount): string {
  if (acc.cardSubKind === 'debit_card' || acc.kind === 'credit_card') return '💳';
  if (acc.kind === 'cash') return '💵';
  if (acc.kind === 'ewallet') return '📱';
  return '🏦';
}

function getAccountKindLabel(acc: FinanceAccount, lang: LanguageCode): string {
  if (acc.cardSubKind === 'debit_card') {
    return lang === 'th' ? 'บัตรเดบิต' : 'Debit Card';
  }
  switch (acc.kind) {
    case 'credit_card':
      return lang === 'th' ? 'บัตรเครดิต' : 'Credit Card';
    case 'cash':
      return lang === 'th' ? 'เงินสด' : 'Cash';
    case 'ewallet':
      return lang === 'th' ? 'อีวอลเล็ต' : 'E-Wallet';
    case 'bank':
    default:
      return lang === 'th' ? 'บัญชีธนาคาร' : 'Bank Account';
  }
}

export const TransactionAccountPickerModal: React.FC<
  TransactionAccountPickerModalProps
> = ({
  open,
  accounts,
  selectedAccountId,
  disabledAccountId,
  allowUnbound = true,
  allowExternalAccount = false,
  showBankLogo = false,
  title,
  lang,
  onSelect,
  onClose,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const modalTitle =
    title || (lang === 'th' ? 'เลือกบัญชี / บัตร' : 'Select Account');

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      className="fixed inset-0 z-[170] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation:
            'accPickerSlideUp 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full max-h-[85dvh] md:max-w-md rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base text-[#18181B] tracking-tight truncate">
              {modalTitle}
            </h3>
            <p className="text-[11px] text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'เลือกบัญชีหรือบัตรที่ต้องการบันทึกรายการ'
                : 'Choose an account or card for this transaction'}
            </p>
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

        {/* Account List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
          {accounts.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F7F6] py-8 px-4 text-center text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ยังไม่มีบัญชีหรือบัตรในโปรไฟล์นี้'
                : 'No accounts or cards in this profile yet'}
            </div>
          ) : (
            accounts.map((acc) => {
              const isSelected = selectedAccountId === acc.id;
              const isDisabled = Boolean(
                disabledAccountId && disabledAccountId === acc.id
              );
              const kindLabel = getAccountKindLabel(acc, lang);

              return (
                <button
                  key={acc.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    onSelect(acc.id);
                    onClose();
                  }}
                  className={`w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 text-left transition ${
                    isDisabled
                      ? 'bg-[#F7F7F6] opacity-45 cursor-not-allowed'
                      : isSelected
                        ? 'bg-white border-2 border-[#18181B] shadow-2xs cursor-pointer'
                        : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] border border-[#18181B]/8 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {showBankLogo ? (
                      <BankLogoBadge account={acc} size="md" />
                    ) : (
                      <div
                        style={{
                          backgroundColor: acc.accentColor
                            ? `${acc.accentColor}1A`
                            : '#FFFFFF',
                        }}
                        className="h-10 w-10 rounded-xl border border-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0"
                      >
                        <span className="text-base leading-none">
                          {getPresetAccountGlyph(acc)}
                        </span>
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm text-[#18181B] truncate">
                          {acc.name}
                        </p>
                        {acc.last4 && (
                          <span className="text-[10px] text-[#71717A] tabular-nums shrink-0">
                            ••{acc.last4}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                        {kindLabel} · {acc.currency}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    {showBankLogo && (
                      <p className="text-[10px] text-[#71717A]">
                        {lang === 'th' ? 'ยอดคงเหลือ' : 'Balance'}
                      </p>
                    )}
                    <p
                      className={`text-sm ${
                        acc.kind === 'credit_card'
                          ? 'text-[#E11D48]'
                          : 'text-[#18181B]'
                      }`}
                    >
                      {formatMoney(acc.balance, acc.currency, locale)}
                    </p>
                    {isSelected && (
                      <span className="inline-block text-[10px] text-[#18181B] mt-0.5">
                        ✓ {lang === 'th' ? 'เลือกอยู่' : 'Selected'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer: External account (Transfer) OR Unbound account (Expense/Income) */}
        {(allowExternalAccount || allowUnbound) && (
          <div className="shrink-0 px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#18181B]/8 bg-white space-y-2">
            {allowExternalAccount && (
              <button
                type="button"
                onClick={() => {
                  onSelect(EXTERNAL_ACCOUNT_ID);
                  onClose();
                }}
                className={`w-full rounded-2xl py-2.5 px-4 text-xs transition cursor-pointer flex items-center justify-center gap-2 ${
                  selectedAccountId === EXTERNAL_ACCOUNT_ID
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                }`}
              >
                <span>🏦</span>
                <span>
                  {lang === 'th' ? 'บัญชีภายนอก' : 'External account'}
                </span>
                {selectedAccountId === EXTERNAL_ACCOUNT_ID && <span>✓</span>}
              </button>
            )}

            {allowUnbound && (
              <button
                type="button"
                onClick={() => {
                  onSelect('');
                  onClose();
                }}
                className={`w-full rounded-2xl py-2.5 px-4 text-xs transition cursor-pointer flex items-center justify-center gap-2 ${
                  selectedAccountId === ''
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/10'
                }`}
              >
                <span>
                  {lang === 'th'
                    ? 'ไม่ผูกกับบัญชีส่วนตัว'
                    : 'Do not link to personal account'}
                </span>
                {selectedAccountId === '' && <span>✓</span>}
              </button>
            )}
          </div>
        )}
      </div>

      <style>{`
        @keyframes accPickerSlideUp {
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
    </div>,
    document.body
  );
};

export default TransactionAccountPickerModal;