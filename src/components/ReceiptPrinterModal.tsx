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
import { downloadReceiptPng } from '../utils/receiptCanvas';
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

type PrinterPhase = 'idle' | 'printing' | 'ready_to_tear' | 'torn';

const TEAR_THRESHOLD_PX = 64;

const SerratedEdgeSvg: React.FC<{
  fill: string;
  position: 'top' | 'bottom';
}> = ({ fill, position }) => {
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
      className="block w-full h-[8px] shrink-0"
    >
      <polygon points={points.join(' ')} fill={fill} />
    </svg>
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
      <svg viewBox="0 0 280 40" className="w-full max-w-[235px] h-10">
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={0} width={b.w} height={40} fill={inkColor} />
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
}> = ({ receipt, mode, pageIndex = 0, showTopSerrated }) => {
  const isWarm = receipt.paperTone === 'warm_cream';
  const paperBg = isWarm ? '#FAF5EB' : '#FDFBF7';
  const paperShade = isWarm ? '#EFE6D5' : '#F3EFE6';
  const inkColor = isWarm ? '#1E1C1A' : '#1A1A1D';
  const mutedColor = isWarm ? '#6A6258' : '#66635D';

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
          backgroundImage: `linear-gradient(155deg, ${paperBg} 0%, ${paperShade} 45%, ${paperBg} 60%, ${paperShade} 100%)`,
          color: inkColor,
        }}
        className="relative px-5 py-6 space-y-3.5 font-mono text-[11px] leading-snug"
      >
        <div
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(circle at 22% 28%, rgba(255,255,255,0.52) 0%, transparent 62%)',
          }}
          className="pointer-events-none absolute inset-0"
        />

        <div className="relative z-10 space-y-3.5">
          {/* หัวบิล: สัญลักษณ์โลโก้ S + ชื่อเต็ม silkysolace. ตัวเอียง */}
          {isFirstHeader ? (
            <div className="flex flex-col items-center text-center space-y-1 pt-0.5">
              <SolaceLogo variant="monogram" size="md" className="text-[#1E1C1A]" />
              <div
                style={{
                  fontFamily:
                    '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
                  fontStyle: 'italic',
                  fontWeight: 400,
                }}
                className="text-[28px] leading-none tracking-[-0.02em]"
              >
                silkysolace.
              </div>
              <p
                style={{ color: mutedColor }}
                className="text-[9.5px] tracking-[0.12em] uppercase pt-1"
              >
                RECEIPT {receipt.receiptNo} · {receipt.modeLabel}
              </p>
            </div>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <span
                style={{
                  fontFamily:
                    '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
                  fontStyle: 'italic',
                }}
                className="text-lg leading-none"
              >
                silkysolace.
              </span>
              <span
                style={{ color: mutedColor }}
                className="text-[10px] tabular-nums"
              >
                PAGE {activePage.pageNumber}/{receipt.pages.length} ({receipt.receiptNo})
              </span>
            </div>
          )}

          {/* Metadata Box */}
          <div className="border-y-[1.5px] border-double border-black/25 py-2 space-y-1 text-[10.5px]">
            {isFirstHeader ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">DATE:</span>
                  <span className="text-right truncate">{receipt.dateRangeLabel}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">LEDGER:</span>
                  <span className="text-right truncate">{receipt.ledgerName}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">ACCOUNT:</span>
                  <span className="text-right truncate">{receipt.accountsLabel}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span style={{ color: mutedColor }} className="shrink-0">FILTER:</span>
                  <span className="text-right truncate">
                    {receipt.billTypeLabel} · {receipt.categoriesLabel}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span style={{ color: mutedColor }}>
                  CONTINUED FROM PAGE {activePage.pageNumber - 1}
                </span>
                <span>{receipt.dateRangeLabel}</span>
              </div>
            )}
          </div>

          {/* Table Header */}
          <div
            style={{ color: mutedColor }}
            className="flex items-center justify-between text-[10px] tracking-wider border-b border-dashed border-black/25 pb-1.5"
          >
            <span>NO · ITEM</span>
            <span>AMOUNT</span>
          </div>

          {/* Line Items */}
          {itemsToRender.length === 0 ? (
            <div style={{ color: mutedColor }} className="py-6 text-center text-[11px]">
              {receipt.lang === 'th'
                ? 'ไม่มีรายการที่ตรงตามเงื่อนไขที่เลือก'
                : 'NO MATCHING TRANSACTIONS'}
            </div>
          ) : (
            <div className="space-y-2.5 tabular-nums">
              {itemsToRender.map((item, idx) => {
                const showPerforationAbove =
                  mode === 'continuous' &&
                  idx > 0 &&
                  idx % RECEIPT_ITEMS_PER_PAGE === 0;

                return (
                  <React.Fragment key={item.id}>
                    {showPerforationAbove && (
                      <div className="py-2 flex items-center gap-2">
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
                        <span className="truncate font-sans text-[11.5px] font-medium">
                          {item.title}
                        </span>
                        <span
                          aria-hidden="true"
                          className="flex-1 border-b border-dotted border-black/25 min-w-[12px] translate-y-[-3px]"
                        />
                        <span className="shrink-0 font-semibold text-[11.5px]">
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

          {/* Totals & Barcode Footer */}
          <div className="pt-2.5 border-t-[1.5px] border-double border-black/25 space-y-1.5 tabular-nums">
            {isLastFooter ? (
              <>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span style={{ color: mutedColor }}>ITEM COUNT</span>
                  <span>{receipt.transactionCount}</span>
                </div>

                {showAllTotals && (
                  <>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span style={{ color: mutedColor }}>INCOME</span>
                      <span className="text-[#15803D]">{receipt.incomeText}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span style={{ color: mutedColor }}>EXPENSE</span>
                      <span className="text-[#BE123C]">{receipt.expenseText}</span>
                    </div>
                  </>
                )}

                <div className="flex items-baseline justify-between pt-1 text-sm font-bold tracking-tight">
                  <span>{receipt.primaryTotalLabel}</span>
                  <span>{receipt.primaryTotalText}</span>
                </div>

                <div className="pt-2.5 mt-2 border-t border-dashed border-black/25 space-y-2 text-center">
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
                    className="text-[13px]"
                  >
                    thank you · silkysolace.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span style={{ color: mutedColor }}>
                    PAGE {activePage.pageNumber} SUBTOTAL
                  </span>
                  <span className="font-semibold">{activePage.pageSubtotalText}</span>
                </div>
                <p
                  style={{ color: mutedColor }}
                  className="pt-1.5 border-t border-dashed border-black/25 text-center text-[9.5px] tracking-widest"
                >
                  ✂ CONTINUED ON PAGE {activePage.pageNumber + 1} /{' '}
                  {receipt.pages.length}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <SerratedEdgeSvg fill={paperShade} position="bottom" />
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
  const [paperTone, setPaperTone] = useState<ReceiptPaperTone>('warm_cream');
  const [mobilePanel, setMobilePanel] = useState<'setup' | 'printer'>('setup');

  const [printerPhase, setPrinterPhase] = useState<PrinterPhase>('idle');
  const [printRunId, setPrintRunId] = useState<number>(0);
  const [pullUpPx, setPullUpPx] = useState<number>(0);
  const [isPulling, setIsPulling] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string>('');
  const [activeTornPageIdx, setActiveTornPageIdx] = useState<number>(0);
  const [deckDragX, setDeckDragX] = useState<number>(0);

  const printTimerRef = useRef<number | null>(null);
  const tearDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const deckSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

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
    setPaperTone('warm_cream');
    setMobilePanel('setup');
    setPrinterPhase('idle');
    setPullUpPx(0);
    setIsPulling(false);
    setActiveTornPageIdx(0);
    setExportNotice('');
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
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
    };
  }, [open, onClose]);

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
    const count = builtReceipt.allItems.length;
    return Math.min(2600, Math.max(1100, 900 + count * 55));
  }, [builtReceipt.allItems.length]);

  if (!open || typeof document === 'undefined') return null;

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
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
    }
    setExportNotice('');
    setPullUpPx(0);
    setIsPulling(false);
    setActiveTornPageIdx(0);
    setMobilePanel('printer');
    setPrintRunId((n) => n + 1);
    setPrinterPhase('printing');

    printTimerRef.current = window.setTimeout(() => {
      setPrinterPhase('ready_to_tear');
    }, feedDurationMs);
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
            ? `✓ บันทึกแผ่นที่ ${pageOption + 1}/${builtReceipt.pages.length} (PNG พื้นหลังใส) แล้ว`
            : `✓ Saved page ${pageOption + 1}/${builtReceipt.pages.length} transparent PNG`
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

  const completeTearOff = () => {
    setIsPulling(false);
    setPullUpPx(0);
    setPrinterPhase('torn');
    setActiveTornPageIdx(0);
    const defaultExportPage: number | 'all' =
      builtReceipt.pages.length > 1 ? 0 : 'all';
    void handleSavePng(defaultExportPage);
  };

  // Tear-Off Gesture: กดค้างที่บิลแล้วลาก/ปัดขึ้นด้านบนเพื่อฉีกออกจากเครื่อง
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
      setPullUpPx(Math.min(115, Math.abs(dy) * 0.72));
    } else {
      setPullUpPx(0);
    }
  };

  const handleReceiptTearPointerUp = () => {
    if (!tearDragStartRef.current) return;
    tearDragStartRef.current = null;
    if (pullUpPx >= TEAR_THRESHOLD_PX) {
      completeTearOff();
    } else {
      setIsPulling(false);
      setPullUpPx(0);
    }
  };

  // Multi-Page Torn Stack Swipe (ปัดซ้าย-ขวาดูแผ่นถัดไป)
  const handleDeckSwipeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (builtReceipt.pages.length <= 1) return;
    deckSwipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleDeckSwipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!deckSwipeStartRef.current) return;
    const dx = e.clientX - deckSwipeStartRef.current.x;
    const dy = e.clientY - deckSwipeStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      setDeckDragX(Math.max(-120, Math.min(120, dx * 0.65)));
    }
  };

  const handleDeckSwipeUp = () => {
    if (!deckSwipeStartRef.current) return;
    deckSwipeStartRef.current = null;
    const total = builtReceipt.pages.length;
    if (deckDragX <= -38 && activeTornPageIdx < total - 1) {
      setActiveTornPageIdx((p) => p + 1);
    } else if (deckDragX >= 38 && activeTornPageIdx > 0) {
      setActiveTornPageIdx((p) => p - 1);
    }
    setDeckDragX(0);
  };

  const tearProgressPct = Math.min(
    100,
    Math.round((pullUpPx / TEAR_THRESHOLD_PX) * 100)
  );
  const totalPages = builtReceipt.pages.length;

  return createPortal(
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
        {/* Top Modal Header */}
        <div className="shrink-0 bg-white px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-medium text-[#18181B] truncate">
                {lang === 'th' ? 'ปริ้นท์ใบเสร็จ (Print Receipt)' : 'Print Receipt'}
              </h2>
              <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 tabular-nums whitespace-nowrap">
                {builtReceipt.transactionCount} {lang === 'th' ? 'รายการ' : 'items'}
              </span>
            </div>
            <p className="text-[11px] text-[#71717A] truncate mt-0.5">
              {lang === 'th'
                ? 'เลือกเงื่อนไข สั่งปริ้นท์ แล้วลากบิลขึ้นเพื่อฉีกเป็นรูป PNG พื้นหลังใส'
                : 'Filter summary, print from slot, then pull up to tear & save transparent PNG'}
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

        {/* Mobile Tab Switcher */}
        <div className="lg:hidden shrink-0 bg-white px-4 py-2 border-b border-[#18181B]/8">
          <div className="grid grid-cols-2 rounded-2xl bg-[#F3F3F1] p-1 text-xs">
            <button
              type="button"
              onClick={() => setMobilePanel('setup')}
              className={`rounded-xl py-1.5 transition cursor-pointer ${
                mobilePanel === 'setup'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#52525B]'
              }`}
            >
              {lang === 'th' ? '1. ตั้งค่าใบเสร็จ' : '1. Receipt Options'}
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('printer')}
              className={`rounded-xl py-1.5 transition cursor-pointer ${
                mobilePanel === 'printer'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#52525B]'
              }`}
            >
              {lang === 'th' ? '2. เครื่องปริ้นท์บิล' : '2. Receipt Printer'}
            </button>
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* ==================== LEFT: OPTIONS PANEL ==================== */}
          <div
            className={`${
              mobilePanel === 'setup' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-5 flex-col min-h-0 bg-white lg:border-r border-[#18181B]/8`}
          >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
              {/* 1. Bill Type */}
              <div className="space-y-1.5">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ประเภทธุรกรรม' : 'Bill Type'}
                </label>
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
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

              {/* 2. Display Mode */}
              <div className="space-y-1.5">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'รูปแบบรายละเอียดบนบิล' : 'Receipt Format'}
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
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
                <p className="text-[11px] text-[#71717A]">
                  {displayMode === 'category_summary'
                    ? lang === 'th'
                      ? 'แสดงเฉพาะยอดรวมของแต่ละหมวดหมู่โดยไม่ลงรายการย่อย'
                      : 'Shows total per category without individual line entries'
                    : lang === 'th'
                      ? 'แสดงชื่อรายการ/หมายเหตุ วันที่ และราคาทุกบรรทัด'
                      : 'Shows every transaction note, date, and amount'}
                </p>
              </div>

              {/* 3. Date Range */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'ช่วงวันที่' : 'Date Scope'}
                  </label>
                  <div className="inline-flex rounded-xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/8 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDateMode('month')}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        dateMode === 'month'
                          ? 'bg-white text-[#18181B] shadow-2xs'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {lang === 'th' ? 'ทั้งเดือน' : 'Monthly'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateMode('range')}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        dateMode === 'range'
                          ? 'bg-white text-[#18181B] shadow-2xs'
                          : 'text-[#71717A]'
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

              {/* 4. Accounts Multi-Select */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'บัญชี / บัตร (เลือกได้หลายใบ)' : 'Accounts'}
                  </label>
                  {selectedAccountIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedAccountIds([])}
                      className="text-[11px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                    >
                      {lang === 'th' ? 'เลือกทั้งหมด' : 'All'}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedAccountIds([])}
                    className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer ring-1 ${
                      selectedAccountIds.length === 0
                        ? 'bg-[#18181B] text-white ring-[#18181B]'
                        : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10 hover:text-[#18181B]'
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
                        className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer ring-1 max-w-[180px] truncate ${
                          checked
                            ? 'bg-[#18181B] text-white ring-[#18181B]'
                            : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10 hover:text-[#18181B]'
                        }`}
                      >
                        {acc.name}
                        {checked ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. Categories Multi-Select */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'หมวดหมู่ (เลือกได้หลายหมวด)' : 'Categories'}
                  </label>
                  {selectedCategoryIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryIds([])}
                      className="text-[11px] text-[#71717A] hover:text-[#18181B] cursor-pointer"
                    >
                      {lang === 'th' ? 'เลือกทั้งหมด' : 'All'}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryIds([])}
                    className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer ring-1 ${
                      selectedCategoryIds.length === 0
                        ? 'bg-[#18181B] text-white ring-[#18181B]'
                        : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10 hover:text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? 'ทุกหมวดหมู่' : 'All Categories'}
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
                        className={`rounded-full px-3 py-1.5 text-xs transition cursor-pointer ring-1 ${
                          checked
                            ? 'bg-[#18181B] text-white ring-[#18181B]'
                            : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10 hover:text-[#18181B]'
                        }`}
                      >
                        {catLabel}
                        {checked ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6. Paper Tone */}
              <div className="space-y-1.5">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'สีกระดาษใบเสร็จ' : 'Receipt Paper Tone'}
                </label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPaperTone('warm_cream')}
                    className={`rounded-2xl px-3 py-2 flex items-center gap-2 cursor-pointer transition ring-1 ${
                      paperTone === 'warm_cream'
                        ? 'bg-[#FAF5EB] text-[#18181B] ring-2 ring-[#18181B]'
                        : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10'
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-[#FAF5EB] ring-1 ring-black/20 shrink-0" />
                    <span>{lang === 'th' ? 'ครีมอุ่น (Cream)' : 'Warm Cream'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaperTone('soft_ivory')}
                    className={`rounded-2xl px-3 py-2 flex items-center gap-2 cursor-pointer transition ring-1 ${
                      paperTone === 'soft_ivory'
                        ? 'bg-[#FDFBF7] text-[#18181B] ring-2 ring-[#18181B]'
                        : 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/10'
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-[#FDFBF7] ring-1 ring-black/20 shrink-0" />
                    <span>{lang === 'th' ? 'ขาวนวล (Ivory)' : 'Soft Ivory'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Print Trigger Button */}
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

          {/* ==================== RIGHT: THERMAL PRINTER STAGE ==================== */}
          <div
            className={`${
              mobilePanel === 'printer' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-7 flex-col min-h-0 bg-[#ECEAE4] relative overflow-hidden`}
          >
            {/* Status & Gesture Guidance Banner */}
            <div className="shrink-0 px-4 sm:px-6 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#52525B]">
                {printerPhase === 'idle' && (
                  <span>
                    {lang === 'th'
                      ? 'กดปุ่ม "สั่งปริ้นท์ใบเสร็จ" เพื่อให้เครื่องพิมพ์ไหลบิลออกมา'
                      : 'Press "Print Receipt" to feed your receipt from the slot'}
                  </span>
                )}
                {printerPhase === 'printing' && (
                  <span className="inline-flex items-center gap-1.5 text-[#18181B] font-medium">
                    <span className="h-2 w-2 rounded-full bg-[#16A34A] animate-pulse" />
                    <span>
                      {lang === 'th' ? 'กำลังปริ้นท์ใบเสร็จ...' : 'Printing receipt...'}
                    </span>
                  </span>
                )}
                {printerPhase === 'ready_to_tear' && (
                  <span className="inline-flex items-center gap-1.5 text-[#18181B] font-medium">
                    <span>↑</span>
                    <span>
                      {lang === 'th'
                        ? 'กดค้างที่ตัวบิลแล้วลากปัดขึ้นเพื่อฉีกและบันทึก PNG พื้นหลังใส'
                        : 'Press & drag the receipt UP to tear off as transparent PNG'}
                    </span>
                  </span>
                )}
                {printerPhase === 'torn' && (
                  <span className="text-[#15803D] font-medium">
                    {exportNotice ||
                      (lang === 'th'
                        ? '✓ ฉีกใบเสร็จเรียบร้อยแล้ว'
                        : '✓ Receipt torn off')}
                  </span>
                )}
              </div>

              {printerPhase === 'ready_to_tear' && (
                <button
                  type="button"
                  onClick={completeTearOff}
                  disabled={isExporting}
                  className="rounded-full gf-tactile-dark px-3.5 py-1.5 text-[11px] text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  ✂ {lang === 'th' ? 'ฉีกและบันทึก PNG' : 'Tear & Save PNG'}
                </button>
              )}

              {printerPhase === 'torn' && (
                <button
                  type="button"
                  onClick={triggerThermalPrint}
                  className="rounded-full gf-tactile-light px-3.5 py-1.5 text-[11px] text-[#18181B] cursor-pointer whitespace-nowrap"
                >
                  ↻ {lang === 'th' ? 'ปริ้นท์ใหม่' : 'Print Again'}
                </button>
              )}
            </div>

            {/* Main Scrollable Printer / Torn Stack Stage */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pb-8 pt-2 flex flex-col items-center">
              {printerPhase !== 'torn' ? (
                /* ===== 1. เครื่องปริ้นท์เมทัลลิก + ใบเสร็จไหลลงจากช่อง ===== */
                <div className="w-full max-w-[390px] flex flex-col items-center">
                  {/* Metallic Printer Slot Housing (เหมือนภาพ Reference IMG_7376) */}
                  <div
                    style={{
                      background:
                        'linear-gradient(180deg, #F6F6F5 0%, #DFDFDC 46%, #C8C8C4 100%)',
                      boxShadow:
                        '0 10px 24px -8px rgba(24,24,27,0.28), inset 0 1.5px 1px rgba(255,255,255,0.95), inset 0 -2px 4px rgba(24,24,27,0.12)',
                    }}
                    className="relative z-20 w-full h-14 rounded-[18px] ring-1 ring-black/15 flex items-center justify-center px-5"
                  >
                    {/* ปุ่มไฟสถานะเล็กๆ ด้านขวา */}
                    <span
                      className={`absolute right-3.5 top-2.5 h-1.5 w-1.5 rounded-full transition-colors ${
                        printerPhase === 'printing'
                          ? 'bg-[#16A34A] shadow-[0_0_6px_#16A34A]'
                          : printerPhase === 'ready_to_tear'
                            ? 'bg-[#18181B]'
                            : 'bg-[#A1A1AA]'
                      }`}
                    />
                    {/* ช่องสล็อตกระดาษสีดำ */}
                    <div
                      style={{
                        boxShadow:
                          'inset 0 3px 6px rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.75)',
                      }}
                      className="w-full h-3.5 rounded-full bg-[#1C1C1E]"
                    />
                  </div>

                  {/* แถบ Progress ระหว่างกำลังดึงบิลขึ้นเพื่อฉีก */}
                  {printerPhase === 'ready_to_tear' && isPulling && (
                    <div className="z-30 -mt-2 mb-1 rounded-full bg-[#18181B] text-white px-3 py-1 text-[10px] tabular-nums shadow-md">
                      {tearProgressPct >= 100
                        ? lang === 'th'
                          ? 'ปล่อยเพื่อฉีกบิล! ✂'
                          : 'Release to tear! ✂'
                        : lang === 'th'
                          ? `ลากขึ้นเพื่อฉีก ${tearProgressPct}%`
                          : `Pull up to tear ${tearProgressPct}%`}
                    </div>
                  )}

                  {/* ช่องรับกระดาษใต้สล็อต (คลิปส่วนที่ยังซ่อนอยู่ในเครื่อง) */}
                  <div className="relative z-10 w-full -mt-5 pt-2 pb-6 overflow-hidden flex flex-col items-center">
                    {printerPhase === 'idle' ? (
                      <div className="mt-10 rounded-3xl bg-white/75 ring-1 ring-[#18181B]/8 px-6 py-8 text-center space-y-3 max-w-[300px]">
                        <SolaceLogo
                          variant="monogram"
                          size="md"
                          className="opacity-70"
                        />
                        <p className="text-xs text-[#52525B] leading-relaxed">
                          {lang === 'th'
                            ? 'ปรับฟิลเตอร์ทางซ้ายแล้วกด "สั่งปริ้นท์ใบเสร็จ" เพื่อพิมพ์บิลสีครีมของคุณ'
                            : 'Adjust filters and press "Print Receipt" to feed your custom receipt.'}
                        </p>
                        <button
                          type="button"
                          onClick={triggerThermalPrint}
                          className="rounded-full gf-tactile-dark px-5 py-2 text-xs text-white cursor-pointer"
                        >
                          🧾 {lang === 'th' ? 'ปริ้นท์เลย' : 'Print Now'}
                        </button>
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
                              ? `receiptThermalFeed ${feedDurationMs}ms cubic-bezier(0.16, 0.84, 0.34, 1) forwards`
                              : 'none',
                          transform:
                            printerPhase === 'ready_to_tear'
                              ? `translate3d(0, ${-pullUpPx}px, 0) rotate(${
                                  isPulling ? -(pullUpPx * 0.025) : 0
                                }deg)`
                              : undefined,
                          transition: isPulling
                            ? 'none'
                            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                          filter: 'drop-shadow(0 16px 26px rgba(24,24,27,0.18))',
                          touchAction:
                            printerPhase === 'ready_to_tear' ? 'none' : 'pan-y',
                        }}
                        className={`w-full ${
                          printerPhase === 'ready_to_tear'
                            ? 'cursor-grab active:cursor-grabbing'
                            : ''
                        }`}
                      >
                        <ReceiptPaperSheet
                          receipt={builtReceipt}
                          mode="continuous"
                          showTopSerrated={false}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* ===== 2. หลังฉีกบิลออกแล้ว: กองบิลซ้อนแบบปัดซ้าย-ขวา (Swipe) + ปุ่มบันทึก PNG ===== */
                <div className="w-full max-w-[380px] flex flex-col items-center space-y-4 pt-2">
                  {/* Stacked Torn Receipt Deck */}
                  <div
                    onPointerDown={handleDeckSwipeDown}
                    onPointerMove={handleDeckSwipeMove}
                    onPointerUp={handleDeckSwipeUp}
                    onPointerCancel={handleDeckSwipeUp}
                    className="relative w-full flex justify-center touch-pan-y"
                  >
                    {/* แผ่นบิลด้านหลังที่ซ้อนอยู่ (เมื่อมีมากกว่า 1 หน้า) */}
                    {totalPages > 1 && activeTornPageIdx < totalPages - 1 && (
                      <div
                        aria-hidden="true"
                        style={{
                          transform: 'translate3d(10px, 8px, 0) rotate(2.2deg) scale(0.97)',
                          opacity: 0.65,
                        }}
                        className="pointer-events-none absolute inset-x-0 top-0"
                      >
                        <ReceiptPaperSheet
                          receipt={builtReceipt}
                          mode="single_page"
                          pageIndex={activeTornPageIdx + 1}
                          showTopSerrated={true}
                        />
                      </div>
                    )}

                    {/* แผ่นบิลด้านหน้าปัจจุบัน */}
                    <div
                      style={{
                        animation:
                          'receiptTornPop 340ms cubic-bezier(0.22, 1, 0.36, 1) both',
                        transform: `translate3d(${deckDragX}px, 0, 0) rotate(${
                          deckDragX * 0.03
                        }deg)`,
                        transition:
                          deckDragX === 0
                            ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
                            : 'none',
                        filter: 'drop-shadow(0 18px 30px rgba(24,24,27,0.2))',
                      }}
                      className={`relative z-10 w-full ${
                        totalPages > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      <ReceiptPaperSheet
                        receipt={builtReceipt}
                        mode={totalPages > 1 ? 'single_page' : 'continuous'}
                        pageIndex={activeTornPageIdx}
                        showTopSerrated={true}
                      />
                    </div>
                  </div>

                  {/* Multi-Page Swipe Controls (เมื่อบิลยาวและถูกตัดแบ่งตามรอยปะ) */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={activeTornPageIdx <= 0}
                        onClick={() =>
                          setActiveTornPageIdx((p) => Math.max(0, p - 1))
                        }
                        aria-label="Previous receipt page"
                        className="h-9 w-9 rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        ←
                      </button>

                      <span className="rounded-full bg-white px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 tabular-nums">
                        {lang === 'th' ? 'แผ่นที่' : 'Page'}{' '}
                        {activeTornPageIdx + 1} / {totalPages}
                      </span>

                      <button
                        type="button"
                        disabled={activeTornPageIdx >= totalPages - 1}
                        onClick={() =>
                          setActiveTornPageIdx((p) =>
                            Math.min(totalPages - 1, p + 1)
                          )
                        }
                        aria-label="Next receipt page"
                        className="h-9 w-9 rounded-full bg-white hover:bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10 flex items-center justify-center text-sm cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        →
                      </button>
                    </div>
                  )}

                  {/* ปุ่มดาวน์โหลด PNG พื้นหลังใสซ้ำ หรือดาวน์โหลดฉบับยาวทั้งหมด */}
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1 pb-2">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() =>
                        void handleSavePng(
                          totalPages > 1 ? activeTornPageIdx : 'all'
                        )
                      }
                      className="rounded-full gf-tactile-dark px-4 py-2 text-xs text-white cursor-pointer disabled:opacity-60"
                    >
                      ⬇{' '}
                      {totalPages > 1
                        ? lang === 'th'
                          ? `บันทึกแผ่นที่ ${activeTornPageIdx + 1} (PNG ใส)`
                          : `Save Page ${activeTornPageIdx + 1} (PNG)`
                        : lang === 'th'
                          ? 'บันทึก PNG พื้นหลังใสอีกครั้ง'
                          : 'Save Transparent PNG'}
                    </button>

                    {totalPages > 1 && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleSavePng('all')}
                        className="rounded-full gf-tactile-light px-4 py-2 text-xs text-[#18181B] cursor-pointer disabled:opacity-60"
                      >
                        ⬇{' '}
                        {lang === 'th'
                          ? 'บันทึกใบเสร็จยาวแผ่นเดียว'
                          : 'Save Full Long PNG'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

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

        @keyframes receiptThermalFeed {
          0% {
            transform: translate3d(0, -100%, 0);
          }
          22% {
            transform: translate3d(0, -76%, 0);
          }
          48% {
            transform: translate3d(0, -48%, 0);
          }
          75% {
            transform: translate3d(0, -18%, 0);
          }
          100% {
            transform: translate3d(0, 0%, 0);
          }
        }

        @keyframes receiptTornPop {
          0% {
            opacity: 0.7;
            transform: translate3d(0, -24px, 0) scale(0.96);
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