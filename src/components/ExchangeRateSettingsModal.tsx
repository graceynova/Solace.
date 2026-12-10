import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LanguageCode } from '../types/finance';

export interface ExchangeRateSettingsModalProps {
  open: boolean;
  amount: number;
  currency: string;
  baseCurrency: string;
  currentRate: number;
  defaultRate: number;
  lang: LanguageCode;
  onApply: (
    nextRate: number,
    updateDefaultRate: boolean,
    exactBaseAmount?: number
  ) => void;
  onClose: () => void;
}

function formatRateInput(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '';
  return Number(rate.toFixed(6)).toString();
}

function formatAmountInput(val: number): string {
  if (!Number.isFinite(val) || val < 0) return '';
  return (Math.round(val * 100) / 100).toFixed(2);
}

export const ExchangeRateSettingsModal: React.FC<
  ExchangeRateSettingsModalProps
> = ({
  open,
  amount,
  currency,
  baseCurrency,
  currentRate,
  defaultRate,
  lang,
  onApply,
  onClose,
}) => {
  const [rateStr, setRateStr] = useState<string>('');
  const [baseAmountStr, setBaseAmountStr] = useState<string>('');
  const [lastEditedField, setLastEditedField] = useState<'rate' | 'base'>(
    'rate'
  );
  const [updateDefaultRate, setUpdateDefaultRate] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const hasAmount = Number.isFinite(amount) && amount > 0;
  const safeDefaultRate =
    Number.isFinite(defaultRate) && defaultRate > 0 ? defaultRate : 1;

  useEffect(() => {
    if (!open) return;
    const initRate =
      Number.isFinite(currentRate) && currentRate > 0
        ? currentRate
        : safeDefaultRate;

    setRateStr(formatRateInput(initRate));
    setBaseAmountStr(hasAmount ? formatAmountInput(amount * initRate) : '');
    setLastEditedField('rate');
    setUpdateDefaultRate(false);
    setErrorMsg('');
  }, [open, amount, currentRate, safeDefaultRate, hasAmount]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRateChange = (raw: string) => {
    setRateStr(raw);
    setLastEditedField('rate');
    if (errorMsg) setErrorMsg('');

    const parsedRate = Number(raw);
    if (hasAmount && Number.isFinite(parsedRate) && parsedRate > 0) {
      setBaseAmountStr(formatAmountInput(amount * parsedRate));
    } else if (!raw.trim()) {
      setBaseAmountStr('');
    }
  };

  const handleBaseAmountChange = (raw: string) => {
    setBaseAmountStr(raw);
    setLastEditedField('base');
    if (errorMsg) setErrorMsg('');

    const parsedBase = Number(raw);
    if (hasAmount && Number.isFinite(parsedBase) && parsedBase > 0) {
      const derivedRate = parsedBase / amount;
      setRateStr(formatRateInput(derivedRate));
    }
  };

  const handleResetToDefault = () => {
    setRateStr(formatRateInput(safeDefaultRate));
    setBaseAmountStr(
      hasAmount ? formatAmountInput(amount * safeDefaultRate) : ''
    );
    setLastEditedField('rate');
    setErrorMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (lastEditedField === 'base' && hasAmount) {
      const parsedBase = Number(baseAmountStr);
      if (!Number.isFinite(parsedBase) || parsedBase <= 0) {
        setErrorMsg(
          lang === 'th'
            ? `กรุณากรอกยอด ${baseCurrency} ที่ถูกตัดจริงให้มากกว่า 0`
            : `Please enter an actual ${baseCurrency} amount greater than 0`
        );
        return;
      }
      const exactRate = parsedBase / amount;
      onApply(exactRate, updateDefaultRate, parsedBase);
      onClose();
      return;
    }

    const parsedRate = Number(rateStr);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกอัตราแลกเปลี่ยนให้มากกว่า 0'
          : 'Please enter an exchange rate greater than 0'
      );
      return;
    }

    onApply(
      parsedRate,
      updateDefaultRate,
      hasAmount ? Math.round(amount * parsedRate * 100) / 100 : undefined
    );
    onClose();
  };

  const parsedCurrentRate = Number(rateStr);
  const isDifferentFromDefault =
    Number.isFinite(parsedCurrentRate) &&
    Math.abs(parsedCurrentRate - safeDefaultRate) > 0.00001;

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={
        lang === 'th' ? 'ตั้งค่าอัตราแลกเปลี่ยน' : 'Exchange Rate Settings'
      }
      className="fixed inset-0 z-[175] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={{
          animation:
            'fxModalSlideUp 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full md:max-w-md rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl overflow-hidden"
      >
        {/* Top Bar: Close (✕) | Title | Confirm (✓) */}
        <div className="px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer transition"
          >
            ✕
          </button>

          <h3 className="text-base text-[#18181B] tracking-tight">
            {lang === 'th'
              ? 'ตั้งค่าอัตราแลกเปลี่ยน'
              : 'Exchange Rate Settings'}
          </h3>

          <button
            type="submit"
            aria-label="Confirm"
            className="h-8 w-8 rounded-full bg-[#18181B] hover:opacity-90 text-white text-sm flex items-center justify-center cursor-pointer transition"
          >
            ✓
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Two-Sided Comparison Card: Foreign Amount (Fixed) -> Base Amount (Editable) */}
          <div className="rounded-2xl bg-[#F7F7F6] p-4 ring-1 ring-[#18181B]/8 space-y-3">
            <div className="grid grid-cols-11 items-center gap-2">
              {/* Left: Paid Foreign Currency (Locked / Unchanged) */}
              <div className="col-span-5 rounded-2xl bg-white/80 px-3 py-2.5 ring-1 ring-[#18181B]/8">
                <p className="text-[10px] text-[#71717A] uppercase tracking-wide">
                  {currency}
                </p>
                <p className="text-base text-[#18181B] tabular-nums truncate mt-0.5">
                  {hasAmount
                    ? amount.toLocaleString('en-US', {
                        maximumFractionDigits: 2,
                      })
                    : '0.00'}
                </p>
                <p className="text-[10px] text-[#A1A1AA] mt-0.5 truncate">
                  {lang === 'th' ? 'ยอดที่จ่าย (คงเดิม)' : 'Paid (fixed)'}
                </p>
              </div>

              {/* Arrow */}
              <div className="col-span-1 flex items-center justify-center text-sm text-[#71717A]">
                →
              </div>

              {/* Right: Actual Charged Amount in Base Currency (Editable!) */}
              <div className="col-span-5 rounded-2xl bg-white px-3 py-2 ring-1 ring-[#18181B]/15 focus-within:ring-2 focus-within:ring-[#18181B] transition">
                <label className="block text-[10px] text-[#71717A] uppercase tracking-wide">
                  {baseCurrency}{' '}
                  <span className="normal-case text-[#18181B]">
                    ({lang === 'th' ? 'แก้ได้' : 'editable'})
                  </span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={!hasAmount}
                  value={baseAmountStr}
                  onChange={(e) => handleBaseAmountChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-base text-[#18181B] tabular-nums focus:outline-none mt-0.5 disabled:opacity-45"
                />
                <p className="text-[10px] text-[#71717A] mt-0.5 truncate">
                  {lang === 'th' ? 'ยอดตัดบัญชีจริง' : 'Actual charged'}
                </p>
              </div>
            </div>

            {!hasAmount && (
              <p className="text-[11px] text-[#71717A] text-center">
                {lang === 'th'
                  ? 'กรอกยอดเงินในเครื่องคิดเลขก่อน หากต้องการพิมพ์แก้ยอดตัดบัญชีจริง'
                  : 'Enter an amount in the calculator first to edit the actual charged total.'}
              </p>
            )}
          </div>

          {/* Direct Exchange Rate Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? `อัตราแลกเปลี่ยน (1 ${currency} = ? ${baseCurrency})`
                  : `Exchange Rate (1 ${currency} = ? ${baseCurrency})`}
              </label>

              {isDifferentFromDefault && (
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="text-[11px] text-[#52525B] hover:text-[#18181B] underline underline-offset-2 cursor-pointer"
                >
                  {lang === 'th' ? 'ใช้เรทเริ่มต้น' : 'Reset default'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 rounded-2xl bg-[#F7F7F6] px-4 py-2.5 ring-1 ring-[#18181B]/10 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#18181B] transition tabular-nums">
              <span className="text-xs text-[#71717A] shrink-0">
                1 {currency} =
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={rateStr}
                onChange={(e) => handleRateChange(e.target.value)}
                placeholder={formatRateInput(safeDefaultRate)}
                className="flex-1 bg-transparent text-sm text-right text-[#18181B] focus:outline-none min-w-0"
              />
              <span className="text-xs text-[#18181B] shrink-0">
                {baseCurrency}
              </span>
            </div>

            <p className="text-[11px] text-[#71717A] tabular-nums">
              {lang === 'th' ? 'เรทเริ่มต้นในระบบ:' : 'System default:'} 1{' '}
              {currency} = {formatRateInput(safeDefaultRate)} {baseCurrency}
            </p>
          </div>

          {/* Optional: Also update default rate */}
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F7F6] px-4 py-3 cursor-pointer select-none">
            <div className="min-w-0">
              <p className="text-xs text-[#18181B]">
                {lang === 'th'
                  ? 'อัปเดตเป็นเรทเริ่มต้นของแอปด้วย'
                  : 'Update app default rate'}
              </p>
              <p className="text-[11px] text-[#71717A] mt-0.5">
                {lang === 'th'
                  ? 'หากไม่เปิด จะมีผลเฉพาะรายการนี้เท่านั้น'
                  : 'Leave off to apply only to this transaction'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={updateDefaultRate}
              onChange={(e) => setUpdateDefaultRate(e.target.checked)}
              className="h-4 w-4 accent-[#18181B] cursor-pointer shrink-0"
            />
          </label>

          {errorMsg && (
            <p className="text-xs text-[#E11D48] text-center">{errorMsg}</p>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] py-2.5 text-xs text-[#52525B] cursor-pointer transition"
            >
              {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="rounded-2xl bg-[#18181B] hover:opacity-90 text-white py-2.5 text-xs cursor-pointer transition"
            >
              {lang === 'th' ? 'ยืนยันยอดนี้' : 'Apply Rate'}
            </button>
          </div>
        </div>
      </form>

      <style>{`
        @keyframes fxModalSlideUp {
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