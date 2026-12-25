import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getTodayDateString } from '../store/seedData';
import { LanguageCode } from '../types/finance';

interface AmountCalculatorProps {
  value: string;
  onChange: (nextNumericString: string) => void;
  currency: string;
  availableCurrencies: string[];
  onChangeCurrency: (nextCurrency: string) => void;
  note: string;
  onChangeNote: (nextNote: string) => void;
  date: string;
  onOpenDatePicker: () => void;
  receiptImages: string[];
  onAddReceiptFiles: (files: FileList | null) => void;
  onRemoveReceiptImage: (index: number) => void;
  onInspectReceiptImage: (url: string) => void;
  onSubmitConfirm: () => void;
  lang: LanguageCode;
}

function evaluateMathExpr(raw: string): number | null {
  const normalized = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!normalized) return null;
  if (!/^[0-9+\-*/.]+$/.test(normalized)) return null;
  if (/[+\-*/.]$/.test(normalized)) return null;

  try {
    const val = Function(`"use strict"; return (${normalized});`)();
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.round(val * 100) / 100;
    }
    return null;
  } catch {
    return null;
  }
}

function formatNumberTokenWithCommas(numToken: string): string {
  if (!numToken) return '';
  const hasDot = numToken.includes('.');
  const [intPartRaw, decPartRaw] = numToken.split('.');
  const formattedInt = intPartRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (hasDot) {
    return `${formattedInt}.${decPartRaw ?? ''}`;
  }
  return formattedInt;
}

function formatExpressionWithCommas(raw: string): string {
  if (!raw) return '0';
  const tokens = raw.split(/([+\-×÷*/])/g);
  return tokens
    .map((tok) => {
      if (!tok) return '';
      if (/^[+\-×÷*/]$/.test(tok)) return tok;
      return formatNumberTokenWithCommas(tok);
    })
    .join('');
}

function formatDateKeycapLabel(dateIso: string, todayIso: string): string {
  if (!dateIso || dateIso === todayIso) return 'Today';
  const parts = dateIso.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return dateIso;
}

// ไอคอนหน้ายิ้มตา X-Eyes สีเหลืองครีม (#FFF8CA) สำหรับปุ่มลบขวาสุด 1 ช่อง
const SmileyXEyesGlyph: React.FC = () => (
  <svg
    viewBox="0 0 64 56"
    fill="none"
    stroke="currentColor"
    strokeWidth="5.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="h-4 w-5 shrink-0"
  >
    <path d="M12 11L23 22M23 11L12 22" />
    <path d="M41 11L52 22M52 11L41 22" />
    <path d="M11 35C18 47 46 47 53 35" />
  </svg>
);

export const AmountCalculator: React.FC<AmountCalculatorProps> = ({
  value,
  onChange,
  currency,
  availableCurrencies,
  onChangeCurrency,
  note,
  onChangeNote,
  date,
  onOpenDatePicker,
  receiptImages,
  onAddReceiptFiles,
  onRemoveReceiptImage,
  onInspectReceiptImage,
  onSubmitConfirm,
  lang,
}) => {
  const [expr, setExpr] = useState<string>(value || '');
  const [bouncingKey, setBouncingKey] = useState<string | null>(null);
  const [currencyMenuOpen, setCurrencyMenuOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setExpr((prev) => {
      if (value === '' && prev !== '') return '';
      if (!/[+\-*/×÷]/.test(prev) && value !== prev) {
        return value || '';
      }
      return prev;
    });
  }, [value]);

  const currentExpr = expr;
  const hasOperator = /[+\-*/×÷]/.test(currentExpr);
  const formattedDisplayExpr = useMemo(
    () => formatExpressionWithCommas(currentExpr),
    [currentExpr]
  );

  const evaluatedValue = useMemo(() => {
    if (!hasOperator) return null;
    const res = evaluateMathExpr(currentExpr);
    if (res === null || res < 0) return null;
    return res;
  }, [currentExpr, hasOperator]);

  const triggerBounce = (keyId: string) => {
    setBouncingKey(null);
    window.requestAnimationFrame(() => {
      setBouncingKey(keyId);
      window.setTimeout(() => {
        setBouncingKey((prev) => (prev === keyId ? null : prev));
      }, 290);
    });
  };

  const commitExpr = (nextExpr: string) => {
    setExpr(nextExpr);

    if (nextExpr.trim() === '') {
      onChange('');
      return;
    }

    if (!/[+\-*/×÷]/.test(nextExpr)) {
      const directNum = Number(nextExpr);
      if (Number.isFinite(directNum) && directNum >= 0) {
        onChange(nextExpr);
      }
      return;
    }

    const calc = evaluateMathExpr(nextExpr);
    if (calc !== null && calc >= 0) {
      onChange(String(calc));
    }
  };

  const applyEvaluatedResult = () => {
    if (evaluatedValue !== null && evaluatedValue >= 0) {
      const finalStr = String(evaluatedValue);
      setExpr(finalStr);
      onChange(finalStr);
    }
  };

  const handleKeyPress = (token: string, keyId: string) => {
    triggerBounce(keyId);

    if (token === 'CLEAR') {
      commitExpr('');
      return;
    }

    if (token === 'BACKSPACE') {
      commitExpr(currentExpr.slice(0, -1));
      return;
    }

    if (token === 'EVALUATE') {
      applyEvaluatedResult();
      return;
    }

    const isOp = ['+', '-', '×', '÷'].includes(token);
    const lastChar = currentExpr.slice(-1);
    const lastIsOp = ['+', '-', '×', '÷', '*', '/'].includes(lastChar);

    if (isOp) {
      if (!currentExpr) return;
      if (lastIsOp) {
        commitExpr(`${currentExpr.slice(0, -1)}${token}`);
        return;
      }
    }

    if (token === '.') {
      const segments = currentExpr.split(/[+\-×÷*/]/);
      const activeSegment = segments[segments.length - 1] || '';
      if (activeSegment.includes('.')) return;
      if (!activeSegment) {
        commitExpr(`${currentExpr}0.`);
        return;
      }
    }

    if (/^[0-9]$/.test(token)) {
      const segments = currentExpr.split(/[+\-×÷*/]/);
      const activeSegment = segments[segments.length - 1] || '';
      if (activeSegment === '0') {
        if (token === '0') return;
        commitExpr(`${currentExpr.slice(0, -1)}${token}`);
        return;
      }
    }

    commitExpr(`${currentExpr}${token}`);
  };

  const todayIso = getTodayDateString();
  const dateKeyLabel = formatDateKeycapLabel(date, todayIso);

  const getKeycapStyle = (
    keyId: string,
    extra?: React.CSSProperties
  ): React.CSSProperties => ({
    ...extra,
    animation:
      bouncingKey === keyId
        ? 'mechKeyRebound 290ms cubic-bezier(0.34, 1.56, 0.64, 1)'
        : undefined,
  });

  return (
    <div className="rounded-t-[28px] bg-[#FAF9F6] border-t border-[#18181B]/10 p-3.5 sm:p-4 space-y-3 shadow-[0_-10px_28px_-14px_rgba(24,24,27,0.14)]">
      {/* รูปบิลขนาดเล็กที่แนบไว้ */}
      {receiptImages.length > 0 && (
        <div className="flex items-center gap-2 px-1">
          {receiptImages.map((imgUrl, idx) => (
            <div
              key={`${imgUrl.slice(0, 24)}-${idx}`}
              className="relative h-12 w-12 rounded-xl overflow-hidden bg-white ring-1 ring-[#18181B]/12 shadow-2xs group shrink-0"
            >
              <button
                type="button"
                onClick={() => onInspectReceiptImage(imgUrl)}
                className="h-full w-full block cursor-pointer"
                title={lang === 'th' ? 'แตะเพื่อดูรูปบิล' : 'Tap to preview'}
              >
                <img
                  src={imgUrl}
                  alt={`Receipt ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
              <button
                type="button"
                onClick={() => onRemoveReceiptImage(idx)}
                aria-label="Remove receipt"
                className="absolute top-0.5 right-0.5 h-4 w-4 rounded-full bg-black/70 text-white text-[9px] flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
          ))}
          <span className="text-[11px] text-[#71717A] tabular-nums">
            {receiptImages.length}/3{' '}
            {lang === 'th' ? 'รูปบิลที่แนบ' : 'receipts'}
          </span>
        </div>
      )}

      {/* แถบ Input & Display ด้านบนเครื่องคิดเลข */}
      <div className="relative rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            disabled={receiptImages.length >= 3}
            onClick={() => fileInputRef.current?.click()}
            title={
              receiptImages.length >= 3
                ? lang === 'th'
                  ? 'แนบได้สูงสุด 3 รูป'
                  : 'Maximum 3 receipts'
                : lang === 'th'
                  ? 'แนบรูปบิล / สลิป (สูงสุด 3 รูป)'
                  : 'Attach receipt images (up to 3)'
            }
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 transition ${
              receiptImages.length >= 3
                ? 'opacity-40 cursor-not-allowed bg-[#F7F7F6]'
                : 'hover:bg-[#F7F7F6] text-[#18181B] cursor-pointer'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-5 w-5"
            >
              <path
                d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12.5" r="3.2" />
            </svg>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              onAddReceiptFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <span className="h-5 w-[1px] bg-[#18181B]/12 shrink-0" />

          <input
            type="text"
            value={note}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder={lang === 'th' ? 'Add a note...' : 'Add a note'}
            className="w-full bg-transparent text-xs sm:text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none min-w-0"
          />
        </div>

        {/* ตัวเลขสมการ (ใส่ลูกน้ำคั่นหลักพันอัตโนมัติ) + ป้าย = ผลลัพธ์ */}
        <div className="text-right shrink-0 tabular-nums">
          <div className="text-xl sm:text-2xl text-[#18181B] leading-none max-w-[205px] truncate">
            {formattedDisplayExpr}
          </div>

          <div className="flex items-center justify-end gap-1.5 mt-1.5">
            {evaluatedValue !== null && (
              <button
                type="button"
                data-sound="keycap"
                onClick={() => handleKeyPress('EVALUATE', 'eval-pill')}
                style={{
                  animation:
                    'calcResultPillPop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
                }}
                className="rounded-full bg-[#18181B] hover:bg-[#27272A] active:scale-95 text-white px-2.5 py-0.5 text-[11px] transition cursor-pointer shadow-2xs"
              >
                ={' '}
                {evaluatedValue.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                })}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCurrencyMenuOpen((prev) => !prev)}
              className="text-[11px] text-[#71717A] hover:text-[#18181B] underline decoration-[#18181B]/30 underline-offset-2 cursor-pointer"
            >
              {currency}
            </button>
          </div>
        </div>

        {/* เมนูเลือกสกุลเงิน */}
        {currencyMenuOpen && (
          <div className="absolute right-3 bottom-full mb-1.5 z-30 rounded-2xl bg-white p-1.5 ring-1 ring-[#18181B]/12 shadow-lg flex flex-wrap gap-1 max-w-[230px]">
            {availableCurrencies.map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => {
                  onChangeCurrency(cur);
                  setCurrencyMenuOpen(false);
                }}
                className={`rounded-xl px-2.5 py-1 text-xs cursor-pointer transition ${
                  cur === currency
                    ? 'bg-[#18181B] text-white'
                    : 'bg-[#F7F7F6] text-[#18181B] hover:bg-[#EFEFEE]'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* แผงปุ่มกด High-Profile Mechanical Keycaps วางชิดกันแนบสนิท (5 Columns x 4 Rows) */}
      <div className="rounded-2xl bg-[#CFCBC2] p-1.5 ring-1 ring-[#18181B]/14 shadow-[inset_0_2px_6px_rgba(24,24,27,0.18)]">
        <div className="grid grid-cols-5 gap-x-[3px] gap-y-[4px] pb-0.5">
          {/* Row 1: 1 | 2 | 3 | AC (#6B0B0C + #FFF8CA) | Delete X-Eyes (#6B0B0C + #FFF8CA) */}
          {(['1', '2', '3'] as const).map((digit) => {
            const kId = `key-${digit}`;
            return (
              <button
                key={kId}
                type="button"
                style={getKeycapStyle(kId)}
                onClick={() => handleKeyPress(digit, kId)}
                className="gf-mech-key h-[54px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
              >
                <span>{digit}</span>
              </button>
            );
          })}

          <button
            type="button"
            style={getKeycapStyle('key-ac', { fontSize: '14px' })}
            onClick={() => handleKeyPress('CLEAR', 'key-ac')}
            aria-label="All Clear"
            className="gf-mech-key gf-mech-key-delete gf-mech-key-ac h-[54px] tracking-tight flex items-center justify-center cursor-pointer"
          >
            <span>AC</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-bs')}
            onClick={() => handleKeyPress('BACKSPACE', 'key-bs')}
            aria-label="Backspace"
            className="gf-mech-key gf-mech-key-delete h-[54px] flex items-center justify-center cursor-pointer"
          >
            <SmileyXEyesGlyph />
          </button>

          {/* Row 2: 4 | 5 | 6 | + (#CDE3E8) | × (#CDE3E8) */}
          {(['4', '5', '6'] as const).map((digit) => {
            const kId = `key-${digit}`;
            return (
              <button
                key={kId}
                type="button"
                style={getKeycapStyle(kId)}
                onClick={() => handleKeyPress(digit, kId)}
                className="gf-mech-key h-[54px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
              >
                <span>{digit}</span>
              </button>
            );
          })}

          <button
            type="button"
            style={getKeycapStyle('key-plus')}
            onClick={() => handleKeyPress('+', 'key-plus')}
            className="gf-mech-key gf-mech-key-op h-[54px] text-lg flex items-center justify-center cursor-pointer"
          >
            <span>+</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-mul')}
            onClick={() => handleKeyPress('×', 'key-mul')}
            className="gf-mech-key gf-mech-key-op h-[54px] text-lg flex items-center justify-center cursor-pointer"
          >
            <span>×</span>
          </button>

          {/* Row 3: 7 | 8 | 9 | - (#CDE3E8) | ÷ (#CDE3E8) */}
          {(['7', '8', '9'] as const).map((digit) => {
            const kId = `key-${digit}`;
            return (
              <button
                key={kId}
                type="button"
                style={getKeycapStyle(kId)}
                onClick={() => handleKeyPress(digit, kId)}
                className="gf-mech-key h-[54px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
              >
                <span>{digit}</span>
              </button>
            );
          })}

          <button
            type="button"
            style={getKeycapStyle('key-minus')}
            onClick={() => handleKeyPress('-', 'key-minus')}
            className="gf-mech-key gf-mech-key-op h-[54px] text-lg flex items-center justify-center cursor-pointer"
          >
            <span>-</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-div')}
            onClick={() => handleKeyPress('÷', 'key-div')}
            className="gf-mech-key gf-mech-key-op h-[54px] text-lg flex items-center justify-center cursor-pointer"
          >
            <span>÷</span>
          </button>

          {/* Row 4: . | 0 | วันที่ (#54392D) | บันทึก (#FFEDA8 + ✦✦✦ #6B0B0C, 2 cols) */}
          <button
            type="button"
            style={getKeycapStyle('key-dot')}
            onClick={() => handleKeyPress('.', 'key-dot')}
            className="gf-mech-key h-[54px] text-lg flex items-center justify-center cursor-pointer"
          >
            <span>.</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-0')}
            onClick={() => handleKeyPress('0', 'key-0')}
            className="gf-mech-key h-[54px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
          >
            <span>0</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-date', { fontSize: '14px' })}
            onClick={() => {
              triggerBounce('key-date');
              onOpenDatePicker();
            }}
            className="gf-mech-key gf-mech-key-date h-[54px] px-0.5 tabular-nums flex items-center justify-center cursor-pointer"
          >
            <span className="truncate">{dateKeyLabel}</span>
          </button>

          <button
            type="button"
            style={getKeycapStyle('key-confirm')}
            onClick={() => {
              triggerBounce('key-confirm');
              if (hasOperator) {
                if (evaluatedValue !== null) {
                  applyEvaluatedResult();
                } else {
                  const cleaned = currentExpr.replace(/[+\-×÷*/.]+$/, '');
                  setExpr(cleaned);
                  onChange(cleaned);
                }
                return;
              }
              onSubmitConfirm();
            }}
            aria-label={hasOperator ? 'Evaluate Equation' : 'Confirm Transaction'}
            className="col-span-2 gf-mech-key gf-mech-key-confirm h-[54px] text-base tracking-tighter flex items-center justify-center cursor-pointer"
          >
            <span className="leading-none">
              {hasOperator ? '=' : '✦✦✦'}
            </span>
          </button>
        </div>
      </div>

      <style>{`
        @keyframes mechKeyRebound {
          0% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          30% {
            transform: translate3d(0, 2px, 0) scale(0.95);
          }
          70% {
            transform: translate3d(0, -1px, 0) scale(1.015);
          }
          100% {
            transform: translate3d(0, 0, 0) scale(1);
          }
        }

        @keyframes calcResultPillPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 4px, 0) scale(0.92);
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