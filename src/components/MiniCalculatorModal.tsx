import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { LanguageCode } from '../types/finance';
import {
  playBubbleSound,
  playKeycapSound,
  playSaveConfirmSound,
} from '../utils/uiSound';

export interface MiniCalculatorModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  initialValue?: number | string;
  currency?: string;
  allowZero?: boolean;
  lang?: LanguageCode;
  onConfirm: (numericValue: number) => void;
  onClose: () => void;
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

export const MiniCalculatorModal: React.FC<MiniCalculatorModalProps> = ({
  open,
  title,
  subtitle,
  initialValue,
  currency = 'THB',
  allowZero = false,
  lang = 'th',
  onConfirm,
  onClose,
}) => {
  const [expr, setExpr] = useState<string>('');
  const [bouncingKey, setBouncingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (
      initialValue === undefined ||
      initialValue === null ||
      initialValue === ''
    ) {
      setExpr('');
      return;
    }
    const num = Number(initialValue);
    if (Number.isFinite(num) && num > 0) {
      setExpr(String(num));
    } else {
      setExpr('');
    }
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playBubbleSound();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const hasOperator = /[+\-*/×÷]/.test(expr);
  const formattedDisplayExpr = useMemo(
    () => formatExpressionWithCommas(expr),
    [expr]
  );

  const evaluatedValue = useMemo(() => {
    if (!expr.trim()) return 0;
    if (!hasOperator) {
      const direct = Number(expr);
      return Number.isFinite(direct) && direct >= 0
        ? Math.round(direct * 100) / 100
        : null;
    }
    const res = evaluateMathExpr(expr);
    if (res === null || res < 0) return null;
    return res;
  }, [expr, hasOperator]);

  if (!open) return null;

  const triggerBounce = (keyId: string) => {
    setBouncingKey(null);
    window.requestAnimationFrame(() => {
      setBouncingKey(keyId);
      window.setTimeout(() => {
        setBouncingKey((prev) => (prev === keyId ? null : prev));
      }, 290);
    });
  };

  const applyEvaluatedResult = () => {
    if (evaluatedValue !== null && evaluatedValue >= 0) {
      setExpr(evaluatedValue === 0 ? '' : String(evaluatedValue));
    }
  };

  const handleKeyPress = (token: string, keyId: string) => {
    triggerBounce(keyId);
    if (errorMsg) setErrorMsg('');

    if (token === 'CLEAR') {
      setExpr('');
      return;
    }

    if (token === 'BACKSPACE') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }

    if (token === 'EVALUATE') {
      applyEvaluatedResult();
      return;
    }

    if (token === '00') {
      const segments = expr.split(/[+\-×÷*/]/);
      const activeSegment = segments[segments.length - 1] || '';
      if (!activeSegment || activeSegment === '0') return;
      setExpr(`${expr}00`);
      return;
    }

    const isOp = ['+', '-', '×', '÷'].includes(token);
    const lastChar = expr.slice(-1);
    const lastIsOp = ['+', '-', '×', '÷', '*', '/'].includes(lastChar);

    if (isOp) {
      if (!expr) return;
      if (lastIsOp) {
        setExpr(`${expr.slice(0, -1)}${token}`);
        return;
      }
    }

    if (token === '.') {
      const segments = expr.split(/[+\-×÷*/]/);
      const activeSegment = segments[segments.length - 1] || '';
      if (activeSegment.includes('.')) return;
      if (!activeSegment) {
        setExpr(`${expr}0.`);
        return;
      }
    }

    if (/^[0-9]$/.test(token)) {
      const segments = expr.split(/[+\-×÷*/]/);
      const activeSegment = segments[segments.length - 1] || '';
      if (activeSegment === '0') {
        if (token === '0') return;
        setExpr(`${expr.slice(0, -1)}${token}`);
        return;
      }
    }

    setExpr(`${expr}${token}`);
  };

  const handleConfirm = () => {
    triggerBounce('key-confirm');

    if (hasOperator) {
      playKeycapSound('op');
      if (evaluatedValue !== null && evaluatedValue >= 0) {
        setExpr(evaluatedValue === 0 ? '' : String(evaluatedValue));
      } else {
        const cleaned = expr.replace(/[+\-×÷*/.]+$/, '');
        setExpr(cleaned);
      }
      return;
    }

    const finalNum = evaluatedValue ?? 0;
    if (!allowZero && finalNum <= 0) {
      playBubbleSound();
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกจำนวนเงินให้มากกว่า 0'
          : 'Please enter an amount greater than 0'
      );
      return;
    }

    playSaveConfirmSound();
    onConfirm(finalNum);
    onClose();
  };

  const getKeycapStyle = (
    keyId: string,
    extra?: React.CSSProperties
  ): React.CSSProperties => ({
    ...extra,
    animation:
      bouncingKey === keyId
        ? 'miniCalcKeyRebound 290ms cubic-bezier(0.34, 1.56, 0.64, 1)'
        : undefined,
  });

  return createPortal(
    <div
      onClick={() => {
        playBubbleSound();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title || (lang === 'th' ? 'เครื่องคิดเลข' : 'Mini Calculator')}
      className="fixed inset-0 z-[200] flex items-end md:items-center justify-center bg-black/40 backdrop-blur-xs p-0 md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation:
            'miniCalcSlideUp 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="fixed inset-x-0 bottom-0 md:static w-full md:max-w-sm rounded-t-[28px] md:rounded-[30px] bg-[#FAF9F6] ring-1 ring-[#18181B]/12 shadow-2xl overflow-hidden"
      >
        {/* Top Header */}
        <div className="px-4 pt-3.5 pb-2.5 bg-white border-b border-[#18181B]/8 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm text-[#18181B] truncate">
              {title || (lang === 'th' ? 'กรอกจำนวนเงิน' : 'Enter Amount')}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                {subtitle}
              </p>
            )}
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

        {/* Display + Mechanical Keypad */}
        <div className="p-3 sm:p-4 space-y-2.5">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] text-[#E11D48] ring-1 ring-rose-500/20">
              {errorMsg}
            </div>
          )}

          {/* Display Card */}
          <div className="rounded-2xl bg-white px-4 py-2.5 sm:py-3 ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-between gap-3">
            <span className="rounded-full bg-[#F7F7F6] px-2.5 py-1 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 shrink-0">
              {currency}
            </span>

            <div className="text-right min-w-0 flex-1 tabular-nums">
              <div className="text-2xl text-[#18181B] leading-none truncate">
                {formattedDisplayExpr}
              </div>

              {hasOperator && evaluatedValue !== null && (
                <div className="flex justify-end mt-1.5">
                  <button
                    type="button"
                    data-sound="keycap"
                    onClick={() => handleKeyPress('EVALUATE', 'eval-pill')}
                    className="rounded-full bg-[#18181B] hover:bg-[#27272A] text-white px-2.5 py-0.5 text-[11px] transition cursor-pointer"
                  >
                    ={' '}
                    {evaluatedValue.toLocaleString('en-US', {
                      maximumFractionDigits: 2,
                    })}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 5x4 Mechanical Keycap Grid */}
          <div className="rounded-2xl bg-[#CFCBC2] p-1.5 ring-1 ring-[#18181B]/14 shadow-[inset_0_2px_6px_rgba(24,24,27,0.18)]">
            <div className="grid grid-cols-5 gap-x-[3px] gap-y-[4px] pb-0.5">
              {/* Row 1: 1 | 2 | 3 | AC (Red + Yellow) | Delete X-Eyes (Red + Yellow) */}
              {(['1', '2', '3'] as const).map((digit) => {
                const kId = `key-${digit}`;
                return (
                  <button
                    key={kId}
                    type="button"
                    style={getKeycapStyle(kId)}
                    onClick={() => handleKeyPress(digit, kId)}
                    className="gf-mech-key h-[52px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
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
                className="gf-mech-key gf-mech-key-delete gf-mech-key-ac h-[52px] tracking-tight flex items-center justify-center cursor-pointer"
              >
                <span>AC</span>
              </button>

              <button
                type="button"
                style={getKeycapStyle('key-bs')}
                onClick={() => handleKeyPress('BACKSPACE', 'key-bs')}
                aria-label="Backspace"
                className="gf-mech-key gf-mech-key-delete h-[52px] flex items-center justify-center cursor-pointer"
              >
                <SmileyXEyesGlyph />
              </button>

              {/* Row 2: 4 | 5 | 6 | + | × */}
              {(['4', '5', '6'] as const).map((digit) => {
                const kId = `key-${digit}`;
                return (
                  <button
                    key={kId}
                    type="button"
                    style={getKeycapStyle(kId)}
                    onClick={() => handleKeyPress(digit, kId)}
                    className="gf-mech-key h-[52px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
                  >
                    <span>{digit}</span>
                  </button>
                );
              })}

              <button
                type="button"
                style={getKeycapStyle('key-plus')}
                onClick={() => handleKeyPress('+', 'key-plus')}
                className="gf-mech-key gf-mech-key-op h-[52px] text-lg flex items-center justify-center cursor-pointer"
              >
                <span>+</span>
              </button>

              <button
                type="button"
                style={getKeycapStyle('key-mul')}
                onClick={() => handleKeyPress('×', 'key-mul')}
                className="gf-mech-key gf-mech-key-op h-[52px] text-lg flex items-center justify-center cursor-pointer"
              >
                <span>×</span>
              </button>

              {/* Row 3: 7 | 8 | 9 | - | ÷ */}
              {(['7', '8', '9'] as const).map((digit) => {
                const kId = `key-${digit}`;
                return (
                  <button
                    key={kId}
                    type="button"
                    style={getKeycapStyle(kId)}
                    onClick={() => handleKeyPress(digit, kId)}
                    className="gf-mech-key h-[52px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
                  >
                    <span>{digit}</span>
                  </button>
                );
              })}

              <button
                type="button"
                style={getKeycapStyle('key-minus')}
                onClick={() => handleKeyPress('-', 'key-minus')}
                className="gf-mech-key gf-mech-key-op h-[52px] text-lg flex items-center justify-center cursor-pointer"
              >
                <span>-</span>
              </button>

              <button
                type="button"
                style={getKeycapStyle('key-div')}
                onClick={() => handleKeyPress('÷', 'key-div')}
                className="gf-mech-key gf-mech-key-op h-[52px] text-lg flex items-center justify-center cursor-pointer"
              >
                <span>÷</span>
              </button>

              {/* Row 4: . | 0 | 00 (Brown) | Confirm (✦✦✦ / =, 2 cols) */}
              <button
                type="button"
                style={getKeycapStyle('key-dot')}
                onClick={() => handleKeyPress('.', 'key-dot')}
                className="gf-mech-key h-[52px] text-lg flex items-center justify-center cursor-pointer"
              >
                <span>.</span>
              </button>

              <button
                type="button"
                style={getKeycapStyle('key-0')}
                onClick={() => handleKeyPress('0', 'key-0')}
                className="gf-mech-key h-[52px] text-lg tabular-nums flex items-center justify-center cursor-pointer"
              >
                <span>0</span>
              </button>

              <button
                type="button"
                style={getKeycapStyle('key-00', { fontSize: '15px' })}
                onClick={() => handleKeyPress('00', 'key-00')}
                aria-label="Double Zero"
                className="gf-mech-key gf-mech-key-date h-[52px] tabular-nums flex items-center justify-center cursor-pointer"
              >
                <span>00</span>
              </button>

              <button
                type="button"
                data-sound="none"
                style={getKeycapStyle('key-confirm')}
                onClick={handleConfirm}
                aria-label={hasOperator ? 'Evaluate Equation' : 'Confirm Amount'}
                className="col-span-2 gf-mech-key gf-mech-key-confirm h-[52px] text-base tracking-tighter flex items-center justify-center cursor-pointer"
              >
                <span className="leading-none">
                  {hasOperator ? '=' : '✦✦✦'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes miniCalcKeyRebound {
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

        @keyframes miniCalcSlideUp {
          0% {
            opacity: 0;
            transform: translate3d(0, 18px, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
      `}</style>
    </div>,
    document.body
  );
};