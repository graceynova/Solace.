import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  buildReceiptData,
  BuiltReceiptData,
  RECEIPT_ITEMS_PER_PAGE,
  ReceiptBillType,
  ReceiptDateMode,
  ReceiptDisplayMode,
  ReceiptFilterOptions,
  ReceiptLineItem,
  ReceiptPaperTone,
} from '../utils/receiptBuilder';
import {
  downloadAllReceiptPagesPng,
  downloadReceiptPng,
} from '../utils/receiptCanvas';
import { MinimalDatePicker } from './MinimalDatePicker';
import { SolaceLogo } from './SolaceLogo';

export interface ReceiptPrinterModalProps {
  open: boolean;
  initialBillType?: ReceiptBillType;
  initialAccountId?: string;
  initialCategoryId?: string;
  initialYearMonth?: string;
  onClose: () => void;
}

type PrinterPhase = 'idle' | 'printing' | 'ready_to_tear' | 'tearing' | 'torn';

interface DeckTransitionState {
  fromIdx: number;
  toIdx: number;
  direction: 1 | -1; // 1 = ปัดซ้ายไปหน้าถัดไป, -1 = ปัดขวากลับหน้าก่อนหน้า
  startX: number;
  running: boolean;
}

const TEAR_THRESHOLD_PX = 76;
const SWIPE_TRANSITION_MS = 560;
const SWIPE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function getPaperColors(tone: ReceiptPaperTone) {
  if (tone === 'pure_white') {
    return {
      paperBg: '#FFFFFF',
      paperShade: '#F9F9FA',
      inkColor: '#141416',
      mutedColor: '#66666D',
      isPureWhite: true,
    };
  }
  if (tone === 'soft_ivory') {
    return {
      paperBg: '#FDFBF7',
      paperShade: '#F3EFE6',
      inkColor: '#1A1A1D',
      mutedColor: '#66635D',
      isPureWhite: false,
    };
  }
  return {
    paperBg: '#FAF5EB',
    paperShade: '#EFE6D5',
    inkColor: '#1E1C1A',
    mutedColor: '#6A6258',
    isPureWhite: false,
  };
}

const SerratedEdgeSvg: React.FC<{
  fill: string;
  position: 'top' | 'bottom';
  className?: string;
}> = ({ fill, position, className = '' }) => {
  const teethCount = 28;
  const width = 336;
  const height = 8;
  const step = width / teethCount;

  const points: string[] = [];
  if (position === 'top') {
    points.push(`0,${height}`);
    for (let i = 0; i < teethCount; i += 1) {
      points.push(`${(i * step + step / 2).toFixed(1)},0`);
      points.push(`${((i + 1) * step).toFixed(1)},${height}`);
    }
    points.push(`${width},${height}`);
  } else {
    points.push(`0,0`);
    for (let i = 0; i < teethCount; i += 1) {
      points.push(`${(i * step + step / 2).toFixed(1)},${height}`);
      points.push(`${((i + 1) * step).toFixed(1)},0`);
    }
    points.push(`${width},0`);
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block w-full h-[8px] shrink-0 ${className}`.trim()}
    >
      <polygon points={points.join(' ')} fill={fill} />
    </svg>
  );
};

const ProgressiveTearSeam: React.FC<{
  paperFill: string;
  progress: number;
}> = ({ paperFill, progress }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const rippedPct = clamped * 100;
  const gapPx = Math.round(clamped * 14);

  return (
    <div className="relative w-full max-w-[336px] mx-auto select-none">
      <div
        style={{ height: `${Math.max(8, 8 + gapPx)}px` }}
        className="relative w-full overflow-hidden transition-[height] duration-75"
      >
        <div
          style={{
            width: `${rippedPct}%`,
            transform: `translate3d(0, ${gapPx}px, 0)`,
          }}
          className="absolute left-0 top-0 bottom-0 overflow-hidden"
        >
          <div className="w-[336px]">
            <SerratedEdgeSvg fill={paperFill} position="top" />
            <div style={{ backgroundColor: paperFill }} className="h-4 w-full" />
          </div>
        </div>

        <div
          style={{
            left: `${rippedPct}%`,
            width: `${100 - rippedPct}%`,
            backgroundColor: paperFill,
          }}
          className="absolute top-0 bottom-0"
        >
          <div className="w-full h-full border-t border-dashed border-black/30" />
        </div>

        {clamped > 0.02 && clamped < 0.99 && (
          <div
            style={{
              left: `calc(${rippedPct}% - 10px)`,
              top: `${Math.max(0, gapPx * 0.45)}px`,
            }}
            className="pointer-events-none absolute z-20 h-5 w-5 rounded-full bg-[#18181B] text-white text-[10px] flex items-center justify-center shadow-md"
          >
            ✂
          </div>
        )}
      </div>
    </div>
  );
};

const BarcodeStripSvg: React.FC<{ digits: string; inkColor: string }> = ({
  digits,
  inkColor,
}) => {
  const bars = useMemo(() => {
    const pattern: number[] = [2, 1, 1, 2, 1];
    for (let i = 0; i < digits.length; i += 1) {
      const c = digits.charCodeAt(i);
      pattern.push((c % 3) + 1, ((c >> 1) % 2) + 1, ((c >> 2) % 3) + 1, 1);
    }
    pattern.push(2, 1, 2);

    const totalUnits = pattern.reduce((s, u) => s + u, 0);
    const unitW = 280 / Math.max(1, totalUnits);
    const rects: Array<{ x: number; w: number }> = [];
    let cursor = 0;
    for (let i = 0; i < pattern.length; i += 1) {
      const w = pattern[i] * unitW;
      if (i % 2 === 0) rects.push({ x: cursor, w: Math.max(1, w - 0.15) });
      cursor += w;
    }
    return rects;
  }, [digits]);

  return (
    <div className="flex flex-col items-center gap-1 pt-1">
      <svg viewBox="0 0 280 38" className="w-full max-w-[230px] h-9">
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={38} fill={inkColor} />
        ))}
      </svg>
      <span
        style={{ color: inkColor }}
        className="font-mono text-[10px] tracking-[0.14em] opacity-80 tabular-nums"
      >
        {digits}
      </span>
    </div>
  );
};

const ReceiptPaperSheet: React.FC<{
  receipt: BuiltReceiptData;
  mode: 'continuous' | 'single_page';
  pageIndex?: number;
  showTopSerrated: boolean;
  showBottomSerrated?: boolean;
}> = ({
  receipt,
  mode,
  pageIndex = 0,
  showTopSerrated,
  showBottomSerrated = true,
}) => {
  const { paperBg, paperShade, inkColor, mutedColor, isPureWhite } =
    getPaperColors(receipt.paperTone);

  const safeIdx = Math.max(0, Math.min(receipt.pages.length - 1, pageIndex));
  const activePage = receipt.pages[safeIdx] || receipt.pages[0];
  const itemsToRender: ReceiptLineItem[] =
    mode === 'continuous' ? receipt.allItems : activePage?.items || [];

  const isFirstHeader =
    mode === 'continuous' ? true : Boolean(activePage?.isFirstPage);
  const isLastFooter =
    mode === 'continuous' ? true : Boolean(activePage?.isLastPage);
  const showAllTotals =
    receipt.billTypeLabel.includes('&') || receipt.billTypeLabel.includes('ALL');

  return (
    <div className="w-full max-w-[336px] mx-auto select-none">
      {showTopSerrated && <SerratedEdgeSvg fill={paperBg} position="top" />}

      <div
        style={{
          backgroundColor: paperBg,
          backgroundImage: isPureWhite
            ? 'none'
            : `linear-gradient(155deg, ${paperBg} 0%, ${paperShade} 45%, ${paperBg} 60%, ${paperShade} 100%)`,
          color: inkColor,
          boxShadow: '0 14px 32px -12px rgba(24, 24, 27, 0.16)',
        }}
        className="relative px-5 py-5 space-y-3 font-mono text-[11px] leading-snug"
      >
        {!isPureWhite && (
          <div
            aria-hidden="true"
            style={{
              background:
                'radial-gradient(circle at 22% 28%, rgba(255,255,255,0.52) 0%, transparent 62%)',
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        <div className="relative z-10 space-y-3">
          {isFirstHeader ? (
            <div className="flex flex-col items-center text-center space-y-1">
              <SolaceLogo
                variant="monogram"
                size="md"
                className="text-[#18181B]"
              />
              <div
                style={{
                  fontFamily:
                    '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
                  fontStyle: 'italic',
                  fontWeight: 400,
                }}
                className="text-[26px] leading-none tracking-[-0.02em]"
              >
                silkysolace.
              </div>
              <p
                style={{ color: mutedColor }}
                className="text-[9.5px] tracking-[0.12em] uppercase pt-0.5"
              >
                RECEIPT {receipt.receiptNo} · {receipt.modeLabel}
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span
                style={{
                  fontFamily:
                    '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
                  fontStyle: 'italic',
                }}
                className="text-lg leading-none shrink-0"
              >
                silkysolace.
              </span>
              <span
                style={{ color: mutedColor }}
                className="text-[10px] tabular-nums whitespace-nowrap shrink-0"
              >
                PAGE {activePage.pageNumber}/{receipt.pages.length} (
                {receipt.receiptNo})
              </span>
            </div>
          )}

          <div className="border-y-[1.5px] border-double border-black/22 py-1.5 space-y-1 text-[10px]">
            {isFirstHeader ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">
                    DATE:
                  </span>
                  <span className="text-right truncate whitespace-nowrap">
                    {receipt.dateRangeLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">
                    LEDGER:
                  </span>
                  <span className="text-right truncate whitespace-nowrap">
                    {receipt.ledgerName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">
                    ACCOUNT:
                  </span>
                  <span className="text-right truncate whitespace-nowrap">
                    {receipt.accountsLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">
                    FILTER:
                  </span>
                  <span className="text-right truncate whitespace-nowrap">
                    {receipt.billTypeLabel} · {receipt.categoriesLabel}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[9.5px]">
                <span
                  style={{ color: mutedColor }}
                  className="shrink-0 whitespace-nowrap"
                >
                  CONT. P.{activePage.pageNumber - 1}
                </span>
                <span className="text-right truncate whitespace-nowrap">
                  {receipt.dateRangeLabel}
                </span>
              </div>
            )}
          </div>

          <div
            style={{ color: mutedColor }}
            className="flex items-center justify-between text-[10px] tracking-wider border-b border-dashed border-black/22 pb-1"
          >
            <span>NO · ITEM</span>
            <span>AMOUNT</span>
          </div>

          {itemsToRender.length === 0 ? (
            <div
              style={{ color: mutedColor }}
              className="py-5 text-center text-[11px]"
            >
              {receipt.lang === 'th'
                ? 'ไม่มีรายการที่ตรงตามเงื่อนไขที่เลือก'
                : 'NO MATCHING TRANSACTIONS'}
            </div>
          ) : (
            <div className="space-y-2 tabular-nums">
              {itemsToRender.map((item, idx) => {
                const showPerforationAbove =
                  mode === 'continuous' &&
                  idx > 0 &&
                  idx % RECEIPT_ITEMS_PER_PAGE === 0;

                return (
                  <React.Fragment key={item.id}>
                    {showPerforationAbove && (
                      <div className="py-1.5 flex items-center gap-2">
                        <span className="flex-1 border-t border-dashed border-black/35" />
                        <span
                          style={{ color: mutedColor }}
                          className="text-[9.5px] tracking-widest whitespace-nowrap"
                        >
                          ✂ PAGE {Math.floor(idx / RECEIPT_ITEMS_PER_PAGE) + 1}/
                          {receipt.pages.length}
                        </span>
                        <span className="flex-1 border-t border-dashed border-black/35" />
                      </div>
                    )}

                    <div className="space-y-0.5">
                      <div className="flex items-baseline gap-1.5">
                        <span
                          style={{ color: mutedColor }}
                          className="text-[10px] shrink-0"
                        >
                          {item.indexLabel}
                        </span>
                        <span className="truncate font-sans text-[11px] font-medium">
                          {item.title}
                        </span>
                        <span
                          aria-hidden="true"
                          className="flex-1 border-b border-dotted border-black/25 min-w-[10px] translate-y-[-3px]"
                        />
                        <span className="shrink-0 font-semibold text-[11px] whitespace-nowrap">
                          {item.signedAmountText}
                        </span>
                      </div>

                      {item.subLabel && (
                        <p
                          style={{ color: mutedColor }}
                          className="pl-5 text-[9.5px] font-sans truncate opacity-85"
                        >
                          {item.subLabel}
                        </p>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t-[1.5px] border-double border-black/22 space-y-1 tabular-nums">
            {isLastFooter ? (
              <>
                <div className="flex items-center justify-between text-[10px]">
                  <span style={{ color: mutedColor }}>ITEM COUNT</span>
                  <span>{receipt.transactionCount}</span>
                </div>

                {showAllTotals && (
                  <>
                    <div className="flex items-center justify-between text-[10px]">
                      <span style={{ color: mutedColor }}>INCOME</span>
                      <span className="text-[#15803D]">
                        {receipt.incomeText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span style={{ color: mutedColor }}>EXPENSE</span>
                      <span className="text-[#BE123C]">
                        {receipt.expenseText}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex items-baseline justify-between pt-0.5 text-sm font-bold tracking-tight">
                  <span>{receipt.primaryTotalLabel}</span>
                  <span>{receipt.primaryTotalText}</span>
                </div>

                <div className="pt-2 mt-1.5 border-t border-dashed border-black/22 space-y-1.5 text-center">
                  <BarcodeStripSvg
                    digits={receipt.barcodeDigits}
                    inkColor={inkColor}
                  />
                  <p
                    style={{ color: mutedColor }}
                    className="text-[9px] tracking-[0.12em] uppercase"
                  >
                    PRINTED {receipt.printedAtText} · KEEP GOING
                  </p>
                  <p
                    style={{
                      fontFamily:
                        '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
                      fontStyle: 'italic',
                    }}
                    className="text-[12.5px]"
                  >
                    thank you · silkysolace.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between text-[10px]">
                  <span style={{ color: mutedColor }}>
                    PAGE {activePage.pageNumber} SUBTOTAL
                  </span>
                  <span className="font-semibold">
                    {activePage.pageSubtotalText}
                  </span>
                </div>
                <p
                  style={{ color: mutedColor }}
                  className="pt-1 border-t border-dashed border-black/25 text-center text-[9.5px] tracking-widest"
                >
                  ✂ PAGE {activePage.pageNumber} / {receipt.pages.length} · ←
                  NEXT | BACK →
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {showBottomSerrated && (
        <SerratedEdgeSvg
          fill={isPureWhite ? '#FFFFFF' : paperShade}
          position="bottom"
        />
      )}
    </div>
  );
};

export const ReceiptPrinterModal: React.FC<ReceiptPrinterModalProps> = ({
  open,
  initialBillType = 'all',
  initialAccountId = '',
  initialCategoryId = '',
  initialYearMonth,
  onClose,
}) => {
  const { state, activeProfile, selectedYearMonth } = useFinance();
  const lang = activeProfile.language;
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  const profileAccounts = useMemo(
    () =>
      (state.accounts || []).filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const profileCategories = useMemo(
    () =>
      (state.categories || [])
        .filter(
          (cat) =>
            (!cat.profileId || cat.profileId === activeProfile.id) &&
            cat.inUse !== false
        )
        .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)),
    [state.categories, activeProfile.id]
  );

  const [billType, setBillType] = useState<ReceiptBillType>(initialBillType);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [dateMode, setDateMode] = useState<ReceiptDateMode>('month');
  const [yearMonth, setYearMonth] = useState<string>(
    initialYearMonth || selectedYearMonth || todayStr.slice(0, 7)
  );
  const [startDate, setStartDate] = useState<string>(
    `${initialYearMonth || selectedYearMonth || todayStr.slice(0, 7)}-01`
  );
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [displayMode, setDisplayMode] =
    useState<ReceiptDisplayMode>('itemized');
  const [paperTone, setPaperTone] = useState<ReceiptPaperTone>('pure_white');
  const [mobilePanel, setMobilePanel] = useState<'setup' | 'printer'>('setup');

  const [printerPhase, setPrinterPhase] = useState<PrinterPhase>('idle');
  const [printRunId, setPrintRunId] = useState<number>(0);
  const [pullUpPx, setPullUpPx] = useState<number>(0);
  const [autoTearProgress, setAutoTearProgress] = useState<number>(0);
  const [isPulling, setIsPulling] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string>('');

  // Full View Overlay States (สำหรับดูใบเสร็จเต็มหน้าจอ)
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [fullViewZoom, setFullViewZoom] = useState<number>(1);
  const [fullViewRollMode, setFullViewRollMode] = useState<
    'single_page' | 'continuous'
  >('continuous');

  const [activeTornPageIdx, setActiveTornPageIdx] = useState<number>(0);
  const [deckDragX, setDeckDragX] = useState<number>(0);
  const [isDeckDragging, setIsDeckDragging] = useState<boolean>(false);
  const [deckTransition, setDeckTransition] =
    useState<DeckTransitionState | null>(null);
  const [deckTilt, setDeckTilt] = useState<{
    rx: number;
    ry: number;
    active: boolean;
  }>({ rx: 0, ry: 0, active: false });

  const printTimerRef = useRef<number | null>(null);
  const tearRafRef = useRef<number | null>(null);
  const deckRafRef = useRef<number | null>(null);
  const deckEndTimerRef = useRef<number | null>(null);
  const tearDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const deckSwipeStartRef = useRef<{
    x: number;
    y: number;
    lockedAxis: 'none' | 'x' | 'y';
  } | null>(null);
  const deckCardRef = useRef<HTMLDivElement | null>(null);

  const clearDeckTimers = () => {
    if (deckRafRef.current !== null) {
      window.cancelAnimationFrame(deckRafRef.current);
      deckRafRef.current = null;
    }
    if (deckEndTimerRef.current !== null) {
      window.clearTimeout(deckEndTimerRef.current);
      deckEndTimerRef.current = null;
    }
  };

  const resetToIdleState = useRef<() => void>(() => {});
  resetToIdleState.current = () => {
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }
    if (tearRafRef.current !== null) {
      window.cancelAnimationFrame(tearRafRef.current);
      tearRafRef.current = null;
    }
    clearDeckTimers();
    setPrinterPhase('idle');
    setPullUpPx(0);
    setAutoTearProgress(0);
    setIsPulling(false);
    setExportNotice('');
    setActiveTornPageIdx(0);
    setDeckDragX(0);
    setIsDeckDragging(false);
    setDeckTransition(null);
    setFullViewOpen(false);
    setFullViewZoom(1);
  };

  useEffect(() => {
    if (!open) return;
    const baseYM = initialYearMonth || selectedYearMonth || todayStr.slice(0, 7);
    setBillType(initialBillType);
    setSelectedAccountIds(initialAccountId ? [initialAccountId] : []);
    setSelectedCategoryIds(initialCategoryId ? [initialCategoryId] : []);
    setDateMode('month');
    setYearMonth(baseYM);
    setStartDate(`${baseYM}-01`);
    setEndDate(todayStr);
    setDisplayMode('itemized');
    setPaperTone('pure_white');
    setMobilePanel('setup');
    resetToIdleState.current();
  }, [
    open,
    initialBillType,
    initialAccountId,
    initialCategoryId,
    initialYearMonth,
    selectedYearMonth,
    todayStr,
  ]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (fullViewOpen) {
        setFullViewOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
      if (tearRafRef.current !== null) {
        window.cancelAnimationFrame(tearRafRef.current);
      }
      clearDeckTimers();
    };
  }, [open, onClose, fullViewOpen]);

  const filteredCategoryOptions = useMemo(() => {
    if (billType === 'all') return profileCategories;
    return profileCategories.filter(
      (c) => !c.type || c.type === billType || c.type === 'both'
    );
  }, [profileCategories, billType]);

  const receiptOptions = useMemo<ReceiptFilterOptions>(
    () => ({
      billType,
      accountIds: selectedAccountIds,
      categoryIds: selectedCategoryIds,
      dateMode,
      yearMonth,
      startDate,
      endDate,
      displayMode,
      paperTone,
    }),
    [
      billType,
      selectedAccountIds,
      selectedCategoryIds,
      dateMode,
      yearMonth,
      startDate,
      endDate,
      displayMode,
      paperTone,
    ]
  );

  const builtReceipt = useMemo(
    () =>
      buildReceiptData({
        transactions: state.transactions || [],
        accounts: profileAccounts,
        categories: profileCategories,
        profileId: activeProfile.id,
        profileName: activeProfile.name,
        currency,
        lang,
        options: receiptOptions,
      }),
    [
      state.transactions,
      profileAccounts,
      profileCategories,
      activeProfile.id,
      activeProfile.name,
      currency,
      lang,
      receiptOptions,
    ]
  );

  const feedDurationMs = useMemo(() => {
    const count = Math.min(28, builtReceipt.allItems.length);
    return Math.min(2400, Math.max(1250, 1100 + count * 42));
  }, [builtReceipt.allItems.length]);

  if (!open || typeof document === 'undefined') return null;

  const totalPages = builtReceipt.pages.length;
  const { paperBg } = getPaperColors(paperTone);

  const toggleAccount = (accId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accId) ? prev.filter((id) => id !== accId) : [...prev, accId]
    );
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const triggerThermalPrint = () => {
    resetToIdleState.current();
    setMobilePanel('printer');
    setPrintRunId((n) => n + 1);
    setPrinterPhase('printing');

    printTimerRef.current = window.setTimeout(() => {
      setPrinterPhase('ready_to_tear');
    }, feedDurationMs);
  };

  const handleOpenFullView = () => {
    setFullViewZoom(1);
    setFullViewRollMode(totalPages > 1 ? 'continuous' : 'continuous');
    setFullViewOpen(true);
  };

  const handleSavePng = async (pageOption: number | 'all') => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await downloadReceiptPng(builtReceipt, { pageIndex: pageOption });
      setExportNotice(
        pageOption === 'all'
          ? lang === 'th'
            ? '✓ บันทึกใบเสร็จ PNG พื้นหลังใส (ฉบับเต็ม) แล้ว'
            : '✓ Saved full transparent PNG receipt'
          : lang === 'th'
            ? `✓ บันทึกแผ่นที่ ${pageOption + 1}/${totalPages} (PNG พื้นหลังใส) แล้ว`
            : `✓ Saved page ${pageOption + 1}/${totalPages} transparent PNG`
      );
    } catch {
      setExportNotice(
        lang === 'th'
          ? 'ไม่สามารถสร้างไฟล์ PNG ได้ กรุณาลองอีกครั้ง'
          : 'Could not export PNG. Please try again.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveAllPagesPng = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const count = await downloadAllReceiptPagesPng(builtReceipt);
      setExportNotice(
        lang === 'th'
          ? `✓ ดาวน์โหลดครบทั้ง ${count} แผ่น (PNG พื้นหลังใส) แล้วครับ`
          : `✓ Downloaded all ${count} transparent PNG pages`
      );
    } catch {
      setExportNotice(
        lang === 'th'
          ? 'ไม่สามารถดาวน์โหลดไฟล์ทั้งหมดได้ กรุณาลองอีกครั้ง'
          : 'Could not download all PNGs. Please try again.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const animateAndFinishTearOff = (startProgress = 0) => {
    if (printerPhase === 'tearing' || printerPhase === 'torn') return;
    if (tearRafRef.current !== null) {
      window.cancelAnimationFrame(tearRafRef.current);
    }
    setIsPulling(false);
    setPrinterPhase('tearing');

    const startVal = Math.max(0, Math.min(0.95, startProgress));
    const duration = Math.max(240, Math.round((1 - startVal) * 520));
    const startedAt = performance.now();

    const step = (now: number) => {
      const elapsed = now - startedAt;
      const tNorm = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - tNorm, 2);
      const current = startVal + (1 - startVal) * eased;
      setAutoTearProgress(current);

      if (tNorm < 1) {
        tearRafRef.current = window.requestAnimationFrame(step);
      } else {
        tearRafRef.current = null;
        setAutoTearProgress(0);
        setPullUpPx(0);
        setPrinterPhase('torn');
        setActiveTornPageIdx(0);
        const defaultExportPage: number | 'all' = totalPages > 1 ? 0 : 'all';
        void handleSavePng(defaultExportPage);
      }
    };

    tearRafRef.current = window.requestAnimationFrame(step);
  };

  const handleReceiptTearPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (printerPhase !== 'ready_to_tear') return;
    tearDragStartRef.current = { x: e.clientX, y: e.clientY };
    setIsPulling(true);
    setPullUpPx(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture error
    }
  };

  const handleReceiptTearPointerMove = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!tearDragStartRef.current || printerPhase !== 'ready_to_tear') return;
    const dy = e.clientY - tearDragStartRef.current.y;
    if (dy < 0) {
      const nextPull = Math.min(TEAR_THRESHOLD_PX + 28, Math.abs(dy) * 0.78);
      setPullUpPx(nextPull);
      if (nextPull >= TEAR_THRESHOLD_PX) {
        tearDragStartRef.current = null;
        animateAndFinishTearOff(0.72);
      }
    } else {
      setPullUpPx(0);
    }
  };

  const handleReceiptTearPointerUp = () => {
    if (!tearDragStartRef.current) return;
    tearDragStartRef.current = null;
    const progress = Math.min(1, pullUpPx / TEAR_THRESHOLD_PX);
    if (progress >= 0.65) {
      animateAndFinishTearOff(progress);
    } else {
      setIsPulling(false);
      setPullUpPx(0);
    }
  };

  const triggerDeckPageSwitch = (
    nextIdx: number,
    explicitDirection?: 1 | -1,
    releaseStartX = 0
  ) => {
    if (totalPages <= 1 || deckTransition !== null) return;
    const clampedNext = Math.max(0, Math.min(totalPages - 1, nextIdx));
    if (clampedNext === activeTornPageIdx) return;

    const direction: 1 | -1 =
      explicitDirection ?? (clampedNext > activeTornPageIdx ? 1 : -1);
    const fromIdx = activeTornPageIdx;

    clearDeckTimers();
    setIsDeckDragging(false);
    setDeckDragX(0);
    setDeckTilt({ rx: 0, ry: 0, active: false });

    setDeckTransition({
      fromIdx,
      toIdx: clampedNext,
      direction,
      startX: releaseStartX,
      running: false,
    });

    deckRafRef.current = window.requestAnimationFrame(() => {
      deckRafRef.current = window.requestAnimationFrame(() => {
        setDeckTransition((prev) =>
          prev ? { ...prev, running: true } : null
        );
      });
    });

    deckEndTimerRef.current = window.setTimeout(() => {
      setActiveTornPageIdx(clampedNext);
      setDeckTransition(null);
      deckEndTimerRef.current = null;
    }, SWIPE_TRANSITION_MS + 30);
  };

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (totalPages <= 1 || deckTransition !== null) return;
    deckSwipeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      lockedAxis: 'none',
    };
    setDeckTilt({ rx: 0, ry: 0, active: false });
  };

  const handleDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (deckSwipeStartRef.current && deckTransition === null) {
      const dx = e.clientX - deckSwipeStartRef.current.x;
      const dy = e.clientY - deckSwipeStartRef.current.y;

      if (deckSwipeStartRef.current.lockedAxis === 'none') {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) + 3) {
          deckSwipeStartRef.current.lockedAxis = 'x';
          setIsDeckDragging(true);
        } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          deckSwipeStartRef.current.lockedAxis = 'y';
          return;
        } else {
          return;
        }
      }

      if (deckSwipeStartRef.current.lockedAxis === 'x') {
        const atStart = activeTornPageIdx <= 0 && dx > 0;
        const atEnd = activeTornPageIdx >= totalPages - 1 && dx < 0;
        const damp = atStart || atEnd ? 0.22 : 0.82;
        setDeckDragX(Math.max(-220, Math.min(220, dx * damp)));
      }
      return;
    }

    if (
      e.pointerType !== 'mouse' ||
      deckTransition !== null ||
      !deckCardRef.current
    ) {
      return;
    }
    const rect = deckCardRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDeckTilt({
      rx: Number(((0.5 - ny) * 5).toFixed(2)),
      ry: Number(((nx - 0.5) * 6).toFixed(2)),
      active: true,
    });
  };

  const handleDeckPointerLeave = () => {
    if (isDeckDragging) {
      handleDeckPointerUp();
      return;
    }
    setDeckTilt({ rx: 0, ry: 0, active: false });
  };

  const handleDeckPointerUp = () => {
    const swipeState = deckSwipeStartRef.current;
    deckSwipeStartRef.current = null;

    if (!swipeState || swipeState.lockedAxis !== 'x') {
      setIsDeckDragging(false);
      setDeckDragX(0);
      return;
    }

    const currentX = deckDragX;
    setIsDeckDragging(false);

    if (currentX <= -44 && activeTornPageIdx < totalPages - 1) {
      triggerDeckPageSwitch(activeTornPageIdx + 1, 1, currentX);
    } else if (currentX >= 44 && activeTornPageIdx > 0) {
      triggerDeckPageSwitch(activeTornPageIdx - 1, -1, currentX);
    } else {
      setDeckDragX(0);
    }
  };

  const liveTearProgress =
    printerPhase === 'tearing'
      ? autoTearProgress
      : printerPhase === 'ready_to_tear'
        ? Math.min(0.95, pullUpPx / TEAR_THRESHOLD_PX)
        : 0;
  const tearProgressPct = Math.round(liveTearProgress * 100);

  const idleFrontTransform = (() => {
    if (isDeckDragging && deckDragX !== 0) {
      const rot = (deckDragX * 0.032).toFixed(2);
      const liftY = Math.min(6, Math.abs(deckDragX) * 0.025).toFixed(1);
      return `translate3d(${deckDragX.toFixed(1)}px, ${liftY}px, 0) rotateZ(${rot}deg)`;
    }
    if (deckTilt.active) {
      return `perspective(900px) translate3d(0px, -3px, 0) rotateX(${deckTilt.rx}deg) rotateY(${deckTilt.ry}deg)`;
    }
    return 'translate3d(0px, 0px, 0) rotateZ(0deg)';
  })();

  const displayedPageNumber = deckTransition
    ? deckTransition.toIdx + 1
    : activeTornPageIdx + 1;

  const dragPreviewPageIdx = (() => {
    if (deckTransition) return null;
    if (deckDragX < -4 && activeTornPageIdx < totalPages - 1) {
      return activeTornPageIdx + 1;
    }
    if (deckDragX > 4 && activeTornPageIdx > 0) {
      return activeTornPageIdx - 1;
    }
    if (activeTornPageIdx < totalPages - 1) {
      return activeTornPageIdx + 1;
    }
    return null;
  })();

  const dragProgressNorm = Math.min(1, Math.abs(deckDragX) / 140);

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Print Receipt"
        className="fixed inset-0 z-[165] flex items-center justify-center bg-black/45 backdrop-blur-xs p-0 md:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            animation: 'receiptModalPop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          className="w-full h-[100dvh] md:h-[90dvh] md:max-w-5xl rounded-none md:rounded-[32px] bg-[#F3F3F1] md:ring-1 md:ring-[#18181B]/12 md:shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="shrink-0 bg-white px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-medium text-[#18181B] truncate">
                  {lang === 'th' ? 'ปริ้นท์ใบเสร็จ (Print Receipt)' : 'Print Receipt'}
                </h2>
                <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 tabular-nums whitespace-nowrap">
                  {builtReceipt.transactionCount}{' '}
                  {lang === 'th' ? 'รายการ' : 'items'}
                </span>
              </div>
              <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                {lang === 'th'
                  ? 'เลือกเงื่อนไข สั่งปริ้นท์ แล้วลากบิลขึ้นเพื่อฉีกเป็นรูป PNG พื้นหลังใส'
                  : 'Filter summary, print smoothly, then pull up to rip & save transparent PNG'}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0 transition"
            >
              ✕
            </button>
          </div>

          {/* Mobile 2-Tab Switcher: Tactile Style */}
          <div className="lg:hidden shrink-0 bg-white px-4 py-2.5 border-b border-[#18181B]/8">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setMobilePanel('setup')}
                className={`rounded-2xl py-2 px-3 cursor-pointer transition ${
                  mobilePanel === 'setup'
                    ? 'gf-tactile-dark text-white'
                    : 'gf-tactile-light text-[#52525B]'
                }`}
              >
                {lang === 'th' ? '1. ตั้งค่าใบเสร็จ' : '1. Receipt Options'}
              </button>
              <button
                type="button"
                onClick={() => setMobilePanel('printer')}
                className={`rounded-2xl py-2 px-3 cursor-pointer transition ${
                  mobilePanel === 'printer'
                    ? 'gf-tactile-dark text-white'
                    : 'gf-tactile-light text-[#52525B]'
                }`}
              >
                {lang === 'th' ? '2. เครื่องปริ้นท์บิล' : '2. Receipt Printer'}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            <div
              className={`${
                mobilePanel === 'setup' ? 'flex' : 'hidden'
              } lg:flex lg:col-span-5 flex-col min-h-0 bg-white lg:border-r border-[#18181B]/8`}
            >
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
                {/* Bill Type */}
                <div className="space-y-1.5">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ประเภทธุรกรรม' : 'Bill Type'}
                  </label>
                  <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
                    {(
                      [
                        { id: 'all', th: 'ทั้งหมด', en: 'All' },
                        { id: 'expense', th: 'รายจ่าย', en: 'Expense' },
                        { id: 'income', th: 'รายรับ', en: 'Income' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setBillType(opt.id);
                          setSelectedCategoryIds([]);
                        }}
                        className={`rounded-xl py-2 transition cursor-pointer ${
                          billType === opt.id
                            ? 'bg-[#18181B] text-white shadow-2xs'
                            : 'text-[#52525B] hover:text-[#18181B]'
                        }`}
                      >
                        {lang === 'th' ? opt.th : opt.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Receipt Format */}
                <div className="space-y-1.5">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'รูปแบบรายละเอียดบนบิล' : 'Receipt Format'}
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
                    <button
                      type="button"
                      onClick={() => setDisplayMode('itemized')}
                      className={`rounded-xl py-2 px-2 transition cursor-pointer ${
                        displayMode === 'itemized'
                          ? 'bg-[#18181B] text-white shadow-2xs'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {lang === 'th' ? 'แสดงทุกรายการ' : 'Itemized List'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisplayMode('category_summary')}
                      className={`rounded-xl py-2 px-2 transition cursor-pointer ${
                        displayMode === 'category_summary'
                          ? 'bg-[#18181B] text-white shadow-2xs'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {lang === 'th' ? 'สรุปยอดตามหมวดหมู่' : 'Category Totals'}
                    </button>
                  </div>
                </div>

                {/* Date Scope */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'ช่วงวันที่' : 'Date Scope'}
                    </label>
                    <div className="inline-flex gap-1 rounded-xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDateMode('month')}
                        className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                          dateMode === 'month'
                            ? 'bg-[#18181B] text-white shadow-2xs'
                            : 'text-[#71717A] hover:text-[#18181B]'
                        }`}
                      >
                        {lang === 'th' ? 'ทั้งเดือน' : 'Monthly'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateMode('range')}
                        className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                          dateMode === 'range'
                            ? 'bg-[#18181B] text-white shadow-2xs'
                            : 'text-[#71717A] hover:text-[#18181B]'
                        }`}
                      >
                        {lang === 'th' ? 'ระบุช่วงวัน' : 'Date Range'}
                      </button>
                    </div>
                  </div>

                  {dateMode === 'month' ? (
                    <MinimalDatePicker
                      mode="month"
                      value={yearMonth}
                      onChange={(ym) => {
                        if (ym) setYearMonth(ym);
                      }}
                      lang={lang}
                      buttonClassName="bg-[#F7F7F6]"
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-[10px] text-[#71717A]">
                          {lang === 'th' ? 'จากวันที่' : 'Start Date'}
                        </span>
                        <MinimalDatePicker
                          mode="date"
                          value={startDate}
                          onChange={(d) => setStartDate(d)}
                          allowClear
                          lang={lang}
                          buttonClassName="bg-[#F7F7F6]"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] text-[#71717A]">
                          {lang === 'th' ? 'ถึงวันที่' : 'End Date'}
                        </span>
                        <MinimalDatePicker
                          mode="date"
                          value={endDate}
                          onChange={(d) => setEndDate(d)}
                          allowClear
                          align="right"
                          lang={lang}
                          buttonClassName="bg-[#F7F7F6]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'บัญชี / บัตร' : 'Accounts'}
                    </label>
                    {selectedAccountIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedAccountIds([])}
                        className="text-[11px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                      >
                        {lang === 'th' ? 'เลือกทั้งหมด' : 'Select All'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 py-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectedAccountIds([])}
                      className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer ${
                        selectedAccountIds.length === 0
                          ? 'bg-white text-[#18181B] ring-2 ring-inset ring-[#18181B] font-medium shadow-2xs'
                          : 'bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                      }`}
                    >
                      {lang === 'th' ? 'ทุกบัญชี' : 'All Accounts'}
                    </button>

                    {profileAccounts.map((acc) => {
                      const checked = selectedAccountIds.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => toggleAccount(acc.id)}
                          className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer max-w-[180px] truncate ${
                            checked
                              ? 'bg-white text-[#18181B] ring-2 ring-inset ring-[#18181B] font-medium shadow-2xs'
                              : 'bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                          }`}
                        >
                          {acc.name}
                          {checked ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'หมวดหมู่ (เลื่อนขึ้น-ลงเพื่อเลือก)'
                        : 'Categories (Scroll vertically)'}
                    </label>
                    <span className="text-[11px] text-[#71717A] tabular-nums">
                      {selectedCategoryIds.length === 0
                        ? lang === 'th'
                          ? 'ทุกหมวด'
                          : 'All'
                        : `${selectedCategoryIds.length} ${
                            lang === 'th' ? 'หมวด' : 'selected'
                          }`}
                    </span>
                  </div>

                  <div className="max-h-36 overflow-y-auto overscroll-contain rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 divide-y divide-[#18181B]/6">
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryIds([])}
                      className={`w-full px-3.5 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                        selectedCategoryIds.length === 0
                          ? 'bg-white text-[#18181B] font-medium ring-1 ring-inset ring-[#18181B]'
                          : 'text-[#18181B] hover:bg-[#EFEFEE]'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {lang === 'th' ? 'ทุกหมวดหมู่' : 'All Categories'}
                      </span>
                      <span className="text-[11px] shrink-0">
                        {selectedCategoryIds.length === 0 ? '✓' : ''}
                      </span>
                    </button>

                    {filteredCategoryOptions.map((cat) => {
                      const checked = selectedCategoryIds.includes(cat.id);
                      const catLabel =
                        (lang === 'en' && cat.nameEn ? cat.nameEn : cat.name) ||
                        cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleCategory(cat.id)}
                          className={`w-full px-3.5 py-2 text-xs flex items-center justify-between gap-2.5 transition cursor-pointer ${
                            checked
                              ? 'bg-white text-[#18181B] font-medium'
                              : 'text-[#52525B] hover:bg-[#EFEFEE] hover:text-[#18181B]'
                          }`}
                        >
                          <span className="truncate">{catLabel}</span>
                          <span
                            className={`h-4 w-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#18181B] text-white'
                                : 'ring-1 ring-[#18181B]/20 bg-white'
                            }`}
                          >
                            {checked ? '✓' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'สีกระดาษใบเสร็จ' : 'Receipt Paper Tone'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    {(
                      [
                        {
                          id: 'pure_white',
                          swatch: '#FFFFFF',
                          th: 'ขาวล้วน',
                          en: 'White',
                        },
                        {
                          id: 'warm_cream',
                          swatch: '#FAF5EB',
                          th: 'ครีมอุ่น',
                          en: 'Cream',
                        },
                        {
                          id: 'soft_ivory',
                          swatch: '#FDFBF7',
                          th: 'ขาวนวล',
                          en: 'Ivory',
                        },
                      ] as const
                    ).map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => setPaperTone(tone.id)}
                        className={`rounded-2xl px-2.5 py-2 flex items-center justify-center gap-1.5 cursor-pointer transition ${
                          paperTone === tone.id
                            ? 'bg-white text-[#18181B] ring-2 ring-inset ring-[#18181B] font-medium shadow-2xs'
                            : 'bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B]'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: tone.swatch }}
                          className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20 shrink-0"
                        />
                        <span className="truncate">
                          {lang === 'th' ? tone.th : tone.en}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="shrink-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#18181B]/8 bg-white space-y-2">
                <div className="flex items-center justify-between text-xs text-[#71717A] tabular-nums px-0.5">
                  <span>
                    {lang === 'th' ? 'พร้อมพิมพ์' : 'Ready'}:{' '}
                    <strong className="text-[#18181B]">
                      {builtReceipt.allItems.length}
                    </strong>{' '}
                    {lang === 'th' ? 'บรรทัด' : 'lines'} ({totalPages}{' '}
                    {lang === 'th' ? 'แผ่น' : 'pages'})
                  </span>
                  <span className="text-[#18181B] font-medium">
                    {builtReceipt.primaryTotalText}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={triggerThermalPrint}
                  className="w-full rounded-2xl gf-tactile-dark py-3 text-xs sm:text-sm text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>🧾</span>
                  <span>
                    {printerPhase === 'idle'
                      ? lang === 'th'
                        ? 'สั่งปริ้นท์ใบเสร็จ (Print Receipt)'
                        : 'Print Receipt'
                      : lang === 'th'
                        ? 'ปริ้นท์ใบเสร็จใหม่อีกครั้ง'
                        : 'Reprint Receipt'}
                  </span>
                </button>
              </div>
            </div>

            <div
              className={`${
                mobilePanel === 'printer' ? 'flex' : 'hidden'
              } lg:flex lg:col-span-7 flex-col min-h-0 bg-[#ECEAE4] relative overflow-hidden`}
            >
              {/* Printer Top Status Bar + Full View Button */}
              <div className="shrink-0 px-4 sm:px-6 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#52525B] min-w-0 flex-1">
                  {printerPhase === 'idle' && (
                    <span>
                      {lang === 'th'
                        ? 'กดปุ่ม "สั่งปริ้นท์ใบเสร็จ" เพื่อให้กระดาษค่อยๆ ไหลออกมา'
                        : 'Press "Print Receipt" to feed your receipt smoothly'}
                    </span>
                  )}
                  {printerPhase === 'printing' && (
                    <span className="inline-flex items-center gap-1.5 text-[#18181B] font-medium">
                      <span className="h-2 w-2 rounded-full bg-[#16A34A] animate-pulse" />
                      <span>
                        {lang === 'th'
                          ? 'กำลังปริ้นท์ใบเสร็จ...'
                          : 'Printing receipt...'}
                      </span>
                    </span>
                  )}
                  {(printerPhase === 'ready_to_tear' ||
                    printerPhase === 'tearing') && (
                    <span className="inline-flex items-center gap-1.5 text-[#18181B] font-medium">
                      <span>↑</span>
                      <span>
                        {printerPhase === 'tearing'
                          ? lang === 'th'
                            ? 'กำลังฉีกใบเสร็จออกจากเครื่อง...'
                            : 'Tearing receipt along cutter...'
                          : lang === 'th'
                            ? 'กดค้างที่บิลแล้วลากขึ้น เพื่อค่อยๆ ฉีกเป็น PNG พื้นหลังใส'
                            : 'Hold & pull UP to tear along perforation as transparent PNG'}
                      </span>
                    </span>
                  )}
                  {printerPhase === 'torn' && (
                    <span className="text-[#15803D] font-medium truncate block">
                      {exportNotice ||
                        (lang === 'th'
                          ? '✓ ฉีกใบเสร็จเรียบร้อยแล้ว'
                          : '✓ Receipt torn off')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* ปุ่ม Full View ดูใบเสร็จเต็มหน้าจอ */}
                  <button
                    type="button"
                    onClick={handleOpenFullView}
                    className="rounded-full gf-tactile-light px-3 py-1.5 text-[11px] text-[#18181B] cursor-pointer whitespace-nowrap"
                  >
                    ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
                  </button>

                  {printerPhase === 'ready_to_tear' && (
                    <button
                      type="button"
                      onClick={() => animateAndFinishTearOff(0)}
                      disabled={isExporting}
                      className="rounded-full gf-tactile-dark px-3.5 py-1.5 text-[11px] text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      ✂ {lang === 'th' ? 'ฉีกและบันทึก PNG' : 'Tear & Save PNG'}
                    </button>
                  )}

                  {printerPhase === 'torn' && (
                    <button
                      type="button"
                      onClick={() => resetToIdleState.current()}
                      className="rounded-full gf-tactile-dark px-4 py-1.5 text-[11px] text-white cursor-pointer whitespace-nowrap"
                    >
                      ✓ {lang === 'th' ? 'เสร็จสิ้น (Done)' : 'Done'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6 pb-8 pt-1 flex flex-col items-center">
                {printerPhase !== 'torn' ? (
                  <div className="w-full max-w-[390px] flex flex-col items-center">
                    <div
                      style={{
                        background:
                          'linear-gradient(180deg, #F6F6F5 0%, #DFDFDC 46%, #C8C8C4 100%)',
                        boxShadow:
                          '0 10px 24px -8px rgba(24,24,27,0.28), inset 0 1.5px 1px rgba(255,255,255,0.95), inset 0 -2px 4px rgba(24,24,27,0.12)',
                      }}
                      className="relative z-20 w-full h-14 rounded-[18px] ring-1 ring-black/15 flex items-center justify-center px-5"
                    >
                      <span
                        className={`absolute right-3.5 top-2.5 h-1.5 w-1.5 rounded-full transition-colors ${
                          printerPhase === 'printing'
                            ? 'bg-[#16A34A] shadow-[0_0_6px_#16A34A]'
                            : printerPhase === 'ready_to_tear' ||
                                printerPhase === 'tearing'
                              ? 'bg-[#18181B]'
                              : 'bg-[#A1A1AA]'
                        }`}
                      />
                      <div
                        style={{
                          boxShadow:
                            'inset 0 3px 6px rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.75)',
                        }}
                        className="w-full h-3.5 rounded-full bg-[#1C1C1E]"
                      />
                    </div>

                    {(isPulling || printerPhase === 'tearing') && (
                      <div className="z-30 -mt-2 mb-1 rounded-full bg-[#18181B] text-white px-3 py-1 text-[10px] tabular-nums shadow-md">
                        {tearProgressPct >= 95
                          ? lang === 'th'
                            ? 'ฉีกขาดแล้ว! ✂'
                            : 'Ripped! ✂'
                          : lang === 'th'
                            ? `กำลังฉีกตามรอยปะ ${tearProgressPct}%`
                            : `Tearing ${tearProgressPct}%`}
                      </div>
                    )}

                    <div className="relative z-10 w-full -mt-5 pt-2 pb-6 overflow-hidden flex flex-col items-center">
                      {printerPhase === 'idle' ? (
                        <div className="mt-10 rounded-3xl bg-white/80 ring-1 ring-[#18181B]/8 px-6 py-8 text-center space-y-3 max-w-[300px]">
                          <SolaceLogo
                            variant="monogram"
                            size="md"
                            className="opacity-70"
                          />
                          <p className="text-xs text-[#52525B] leading-relaxed">
                            {lang === 'th'
                              ? 'เลือกเงื่อนไขและสีกระดาษทางซ้าย แล้วกด "สั่งปริ้นท์ใบเสร็จ"'
                              : 'Choose filters & paper tone, then press "Print Receipt".'}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={triggerThermalPrint}
                              className="rounded-full gf-tactile-dark px-5 py-2 text-xs text-white cursor-pointer"
                            >
                              🧾 {lang === 'th' ? 'ปริ้นท์เลย' : 'Print Now'}
                            </button>
                            <button
                              type="button"
                              onClick={handleOpenFullView}
                              className="rounded-full gf-tactile-light px-4 py-2 text-xs text-[#18181B] cursor-pointer"
                            >
                              ⛶ {lang === 'th' ? 'ดูเต็มจอ' : 'Full View'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={printRunId}
                          onPointerDown={handleReceiptTearPointerDown}
                          onPointerMove={handleReceiptTearPointerMove}
                          onPointerUp={handleReceiptTearPointerUp}
                          onPointerCancel={handleReceiptTearPointerUp}
                          style={{
                            animation:
                              printerPhase === 'printing'
                                ? `receiptThermalFeedSmooth ${feedDurationMs}ms linear forwards`
                                : 'none',
                            transform:
                              printerPhase === 'ready_to_tear' ||
                              printerPhase === 'tearing'
                                ? `translate3d(${-(liveTearProgress * 8).toFixed(1)}px, ${-(
                                    liveTearProgress * 32
                                  ).toFixed(1)}px, 0) rotate(${-(
                                    liveTearProgress * 4.8
                                  ).toFixed(2)}deg)`
                                : undefined,
                            transformOrigin: 'right top',
                            transition:
                              isPulling || printerPhase === 'tearing'
                                ? 'none'
                                : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                            touchAction:
                              printerPhase === 'ready_to_tear' ? 'none' : 'pan-y',
                          }}
                          className={`w-full ${
                            printerPhase === 'ready_to_tear'
                              ? 'cursor-grab active:cursor-grabbing'
                              : ''
                          }`}
                        >
                          {liveTearProgress > 0.01 && (
                            <ProgressiveTearSeam
                              paperFill={paperBg}
                              progress={liveTearProgress}
                            />
                          )}

                          <ReceiptPaperSheet
                            receipt={builtReceipt}
                            mode={totalPages > 1 ? 'single_page' : 'continuous'}
                            pageIndex={0}
                            showTopSerrated={false}
                            showBottomSerrated={true}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      animation: `receiptTornPop 420ms ${SWIPE_EASING} both`,
                    }}
                    className="w-full max-w-[380px] flex flex-col items-center space-y-4 pt-2"
                  >
                    <div
                      ref={deckCardRef}
                      onPointerDown={handleDeckPointerDown}
                      onPointerMove={handleDeckPointerMove}
                      onPointerLeave={handleDeckPointerLeave}
                      onPointerUp={handleDeckPointerUp}
                      onPointerCancel={handleDeckPointerUp}
                      style={{
                        touchAction: 'pan-y',
                      }}
                      className={`relative w-full flex justify-center ${
                        totalPages > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      {deckTransition ? (
                        <>
                          <div
                            style={{
                              transform: deckTransition.running
                                ? 'translate3d(0px, 0px, 0) scale(1) rotateZ(0deg)'
                                : `translate3d(${
                                    deckTransition.direction * 26
                                  }px, 10px, 0) scale(0.955) rotateZ(${
                                    deckTransition.direction * 1.4
                                  }deg)`,
                              opacity: deckTransition.running ? 1 : 0.72,
                              transition: deckTransition.running
                                ? `transform ${SWIPE_TRANSITION_MS}ms ${SWIPE_EASING}, opacity ${SWIPE_TRANSITION_MS}ms ease`
                                : 'none',
                              backfaceVisibility: 'hidden',
                              willChange: 'transform, opacity',
                            }}
                            className="relative z-10 w-full"
                          >
                            <ReceiptPaperSheet
                              receipt={builtReceipt}
                              mode="single_page"
                              pageIndex={deckTransition.toIdx}
                              showTopSerrated={true}
                            />
                          </div>

                          <div
                            aria-hidden="true"
                            style={{
                              transform: deckTransition.running
                                ? `translate3d(${
                                    -deckTransition.direction * 340
                                  }px, -8px, 0) scale(0.94) rotateZ(${
                                    -deckTransition.direction * 6.5
                                  }deg)`
                                : `translate3d(${deckTransition.startX.toFixed(
                                    1
                                  )}px, 0px, 0) scale(1) rotateZ(${(
                                    deckTransition.startX * 0.032
                                  ).toFixed(2)}deg)`,
                              opacity: deckTransition.running ? 0 : 1,
                              transition: deckTransition.running
                                ? `transform ${SWIPE_TRANSITION_MS}ms ${SWIPE_EASING}, opacity ${Math.round(
                                    SWIPE_TRANSITION_MS * 0.85
                                  )}ms ease`
                                : 'none',
                              backfaceVisibility: 'hidden',
                              willChange: 'transform, opacity',
                            }}
                            className="pointer-events-none absolute inset-x-0 top-0 z-20 max-h-full overflow-hidden"
                          >
                            <ReceiptPaperSheet
                              receipt={builtReceipt}
                              mode="single_page"
                              pageIndex={deckTransition.fromIdx}
                              showTopSerrated={true}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          {totalPages > 1 && dragPreviewPageIdx !== null && (
                            <div
                              aria-hidden="true"
                              style={{
                                transform: `translate3d(${(
                                  10 *
                                  (1 - dragProgressNorm)
                                ).toFixed(1)}px, ${(
                                  8 *
                                  (1 - dragProgressNorm)
                                ).toFixed(1)}px, 0) scale(${(
                                  0.96 +
                                  0.04 * dragProgressNorm
                                ).toFixed(3)}) rotateZ(${(
                                  1.8 *
                                  (1 - dragProgressNorm)
                                ).toFixed(2)}deg)`,
                                opacity: Number(
                                  (0.58 + 0.4 * dragProgressNorm).toFixed(2)
                                ),
                                transition: isDeckDragging
                                  ? 'none'
                                  : `transform 460ms ${SWIPE_EASING}, opacity 420ms ease`,
                                backfaceVisibility: 'hidden',
                                willChange: 'transform, opacity',
                              }}
                              className="pointer-events-none absolute inset-x-0 top-0 bottom-0 overflow-hidden z-0"
                            >
                              <ReceiptPaperSheet
                                receipt={builtReceipt}
                                mode="single_page"
                                pageIndex={dragPreviewPageIdx}
                                showTopSerrated={true}
                              />
                            </div>
                          )}

                          <div
                            style={{
                              transform: idleFrontTransform,
                              transition: isDeckDragging
                                ? 'none'
                                : `transform 460ms ${SWIPE_EASING}`,
                              backfaceVisibility: 'hidden',
                              willChange: 'transform',
                            }}
                            className="relative z-10 w-full"
                          >
                            <ReceiptPaperSheet
                              receipt={builtReceipt}
                              mode={totalPages > 1 ? 'single_page' : 'continuous'}
                              pageIndex={activeTornPageIdx}
                              showTopSerrated={true}
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {totalPages > 1 && (
                      <div className="relative z-20 flex items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          disabled={
                            activeTornPageIdx <= 0 || deckTransition !== null
                          }
                          onClick={() =>
                            triggerDeckPageSwitch(activeTornPageIdx - 1, -1, 0)
                          }
                          aria-label="Swipe Back (Previous receipt page)"
                          title={
                            lang === 'th'
                              ? 'ย้อนกลับ (ปัดขวา)'
                              : 'Swipe Back (Right)'
                          }
                          className="h-9 w-9 rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          ←
                        </button>

                        <span className="rounded-full bg-white px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 tabular-nums">
                          {lang === 'th' ? 'แผ่นที่' : 'Page'}{' '}
                          {displayedPageNumber} / {totalPages}
                        </span>

                        <button
                          type="button"
                          disabled={
                            activeTornPageIdx >= totalPages - 1 ||
                            deckTransition !== null
                          }
                          onClick={() =>
                            triggerDeckPageSwitch(activeTornPageIdx + 1, 1, 0)
                          }
                          aria-label="Swipe Next (Next receipt page)"
                          title={
                            lang === 'th'
                              ? 'หน้าถัดไป (ปัดซ้าย)'
                              : 'Swipe Next (Left)'
                          }
                          className="h-9 w-9 rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          →
                        </button>
                      </div>
                    )}

                    <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 pt-1 pb-2">
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() =>
                          void handleSavePng(
                            totalPages > 1
                              ? (deckTransition?.toIdx ?? activeTornPageIdx)
                              : 'all'
                          )
                        }
                        className="rounded-full gf-tactile-dark px-4 py-2 text-xs text-white cursor-pointer disabled:opacity-60"
                      >
                        ⬇{' '}
                        {totalPages > 1
                          ? lang === 'th'
                            ? `บันทึกแผ่นที่ ${displayedPageNumber} (PNG ใส)`
                            : `Save Page ${displayedPageNumber} (PNG)`
                          : lang === 'th'
                            ? 'บันทึก PNG พื้นหลังใสอีกครั้ง'
                            : 'Save Transparent PNG'}
                      </button>

                      {totalPages > 1 && (
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={() => void handleSaveAllPagesPng()}
                          className="rounded-full gf-tactile-light px-4 py-2 text-xs text-[#18181B] cursor-pointer disabled:opacity-60"
                        >
                          ⬇{' '}
                          {lang === 'th'
                            ? `ดาวน์โหลด All PNG (${totalPages} ใบ)`
                            : `Download All PNGs (${totalPages})`}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== RECEIPT FULL VIEW OVERLAY ==================== */}
      {fullViewOpen && (
        <div
          onClick={() => setFullViewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Receipt Full View"
          className="fixed inset-0 z-[195] bg-[#18181B]/80 backdrop-blur-sm flex flex-col overflow-hidden"
        >
          {/* Full View Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 bg-white px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/10 flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-medium text-[#18181B] truncate">
                {lang === 'th' ? 'ดูใบเสร็จเต็มหน้าจอ' : 'Receipt Full View'} ·{' '}
                {builtReceipt.receiptNo}
              </h3>
              <p className="text-[11px] text-[#71717A] truncate">
                {builtReceipt.dateRangeLabel} · {builtReceipt.transactionCount}{' '}
                {lang === 'th' ? 'รายการ' : 'items'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* สลับโหมด บิลยาวเต็มม้วน / ทีละแผ่น (เมื่อมีหลายหน้า) */}
              {totalPages > 1 && (
                <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFullViewRollMode('continuous')}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      fullViewRollMode === 'continuous'
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? 'เต็มม้วน' : 'Full Roll'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullViewRollMode('single_page')}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      fullViewRollMode === 'single_page'
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? 'ทีละแผ่น' : 'By Page'}
                  </button>
                </div>
              )}

              {/* Zoom Controls */}
              <div className="inline-flex items-center rounded-full bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 tabular-nums">
                <button
                  type="button"
                  onClick={() =>
                    setFullViewZoom((z) =>
                      Math.max(0.75, Number((z - 0.15).toFixed(2)))
                    )
                  }
                  aria-label="Zoom out"
                  className="h-7 w-7 rounded-full hover:bg-white text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  −
                </button>
                <span className="px-2 text-[11px] text-[#18181B] whitespace-nowrap">
                  {Math.round(fullViewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFullViewZoom((z) =>
                      Math.min(1.6, Number((z + 0.15).toFixed(2)))
                    )
                  }
                  aria-label="Zoom in"
                  className="h-7 w-7 rounded-full hover:bg-white text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  void handleSavePng(
                    fullViewRollMode === 'continuous'
                      ? 'all'
                      : activeTornPageIdx
                  )
                }
                className="rounded-full gf-tactile-dark px-3.5 py-1.5 text-xs text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                ⬇ PNG
              </button>

              <button
                type="button"
                onClick={() => setFullViewOpen(false)}
                aria-label="Close full view"
                className="h-8 w-8 rounded-full bg-[#18181B] text-white text-xs flex items-center justify-center cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Full View Scrollable Receipt Stage */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 overflow-auto overscroll-contain px-4 py-6 sm:py-8 flex flex-col items-center"
          >
            <div
              style={{
                transform: `scale(${fullViewZoom})`,
                transformOrigin: 'top center',
                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="w-full max-w-[360px]"
            >
              <ReceiptPaperSheet
                receipt={builtReceipt}
                mode={
                  totalPages > 1 && fullViewRollMode === 'single_page'
                    ? 'single_page'
                    : 'continuous'
                }
                pageIndex={activeTornPageIdx}
                showTopSerrated={true}
                showBottomSerrated={true}
              />
            </div>

            {totalPages > 1 && fullViewRollMode === 'single_page' && (
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={activeTornPageIdx <= 0}
                  onClick={() =>
                    setActiveTornPageIdx((i) => Math.max(0, i - 1))
                  }
                  className="h-9 w-9 rounded-full bg-white text-[#18181B] flex items-center justify-center text-sm cursor-pointer disabled:opacity-35"
                >
                  ←
                </button>
                <span className="rounded-full bg-white px-4 py-1.5 text-xs text-[#18181B] tabular-nums">
                  {lang === 'th' ? 'แผ่นที่' : 'Page'} {activeTornPageIdx + 1} /{' '}
                  {totalPages}
                </span>
                <button
                  type="button"
                  disabled={activeTornPageIdx >= totalPages - 1}
                  onClick={() =>
                    setActiveTornPageIdx((i) => Math.min(totalPages - 1, i + 1))
                  }
                  className="h-9 w-9 rounded-full bg-white text-[#18181B] flex items-center justify-center text-sm cursor-pointer disabled:opacity-35"
                >
                  →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes receiptModalPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 14px, 0) scale(0.98);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }

        @keyframes receiptThermalFeedSmooth {
          0% {
            transform: translate3d(0, -100%, 0);
          }
          100% {
            transform: translate3d(0, 0%, 0);
          }
        }

        @keyframes receiptTornPop {
          0% {
            opacity: 0.72;
            transform: translate3d(0, -18px, 0) rotate(-2deg) scale(0.975);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) rotate(0deg) scale(1);
          }
        }
      `}</style>
    </>,
    document.body
  );
};