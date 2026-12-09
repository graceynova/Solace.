import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '../store/financeStore';
import { FinanceAccount } from '../types/finance';
import {
  getCardBackgroundStyle,
  resolveCardTextColors,
} from '../utils/cardStyle';
import {
  calculateLiquidBalanceTotal,
  formatMoney,
  getEffectiveAccountBalance,
  getMonthPrefix,
  resolveLinkedParentAccount,
} from '../utils/financeCalc';
import { buildSmartFinanceInsights } from '../utils/smartFinanceInsights';

interface HangingCardsSectionProps {
  onNavigateAccounts?: () => void;
}

const DEFAULT_CARD_COLORS = [
  '#22C55E',
  '#229A48',
  '#F2762A',
  '#F43F7A',
  '#6366F1',
  '#18181B',
];

// องศาเอียงและระยะความยาวสายห้อยดิ่งสลับระดับกันในแต่ละใบให้ดูเหมือนแขวนจริง
const HANG_ANGLES = [-2.1, 1.7, -1.4, 2.0, -1.8, 1.3];
const DROP_HEIGHTS = [16, 36, 22, 42, 18, 32];

function getKindLabel(kindValue: string, lang: 'th' | 'en'): string {
  if (kindValue === 'bank') return lang === 'th' ? 'บัญชีธนาคาร' : 'Bank Account';
  if (kindValue === 'debit_card') return lang === 'th' ? 'บัตรเดบิต' : 'Debit Card';
  if (kindValue === 'credit_card') return lang === 'th' ? 'บัตรเครดิต' : 'Credit Card';
  if (kindValue === 'cash') return lang === 'th' ? 'เงินสด' : 'Cash';
  return 'E-Wallet';
}

/**
 * คำนวณพิกัด Y ของเส้นเชือกโค้งตกท้องช้างแบบต่อเนื่อง (Multi-span Catenary)
 */
function getWireYAtX(x: number): number {
  const spanWidth = 380;
  const localT = (x % spanWidth) / spanWidth;
  const sagDepth = 13;
  const baseAnchorY = 8;
  return baseAnchorY + 4 * sagDepth * localT * (1 - localT);
}

function buildMultiSpanWirePath(totalWidth: number): string {
  if (totalWidth <= 0) return '';
  const spanWidth = 380;
  const sagDepth = 13;
  const baseAnchorY = 8;
  const controlY = baseAnchorY + 2 * sagDepth;

  let d = `M 0 ${baseAnchorY}`;
  let cursorX = 0;

  while (cursorX < totalWidth) {
    const nextX = Math.min(totalWidth, cursorX + spanWidth);
    const segmentRatio = (nextX - cursorX) / spanWidth;
    const midX = (cursorX + nextX) * 0.5;
    const endY =
      nextX === totalWidth && segmentRatio < 1
        ? getWireYAtX(nextX)
        : baseAnchorY;
    const ctrlY =
      segmentRatio < 1
        ? baseAnchorY + 2 * sagDepth * segmentRatio
        : controlY;

    d += ` Q ${midX.toFixed(1)} ${ctrlY.toFixed(1)}, ${nextX.toFixed(1)} ${endY.toFixed(1)}`;
    cursorX = nextX;
  }

  return d;
}

interface FlipCardShellProps {
  tiltDeg: number;
  dropHeightPx: number;
  wireOffsetY: number;
  hasCustomArtwork?: boolean;
  isFlipped: boolean;
  shouldSuppressClick: () => boolean;
  onToggleFlip: () => void;
  ariaLabel: string;
  front: React.ReactNode;
  back: React.ReactNode;
}

const HangingFlipCardShell: React.FC<FlipCardShellProps> = ({
  tiltDeg,
  dropHeightPx,
  wireOffsetY,
  hasCustomArtwork = false,
  isFlipped,
  shouldSuppressClick,
  onToggleFlip,
  ariaLabel,
  front,
  back,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const tiltLayerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host) {
      host.style.setProperty('--swing', `${tiltDeg}deg`);
    }
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [tiltDeg]);

  // อัปเดตมุมเอียงและแสงฟุ้งด้านหลังบัตรผ่าน rAF + CSS Variables (ไม่แล็ก)
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.buttons === 1) return;
    const host = hostRef.current;
    if (!host) return;

    const clientX = e.clientX;
    const clientY = e.clientY;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = window.requestAnimationFrame(() => {
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - ny) * 11;
      const ry = (nx - 0.5) * 13;

      host.style.setProperty('--mx-n', nx.toFixed(4));
      host.style.setProperty('--my-n', ny.toFixed(4));
      host.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      host.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      host.style.setProperty('--swing', `${(tiltDeg * 0.3).toFixed(2)}deg`);
      host.style.setProperty('--hover', '1');

      if (tiltLayerRef.current) {
        tiltLayerRef.current.style.transition =
          'transform 70ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
    });
  };

  const handleMouseLeave = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const host = hostRef.current;
    if (!host) return;

    if (tiltLayerRef.current) {
      tiltLayerRef.current.style.transition =
        'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
    host.style.setProperty('--mx-n', '0.5');
    host.style.setProperty('--my-n', '0.5');
    host.style.setProperty('--rx', '0deg');
    host.style.setProperty('--ry', '0deg');
    host.style.setProperty('--swing', `${tiltDeg}deg`);
    host.style.setProperty('--hover', '0');
  };

  const handleCardClick = () => {
    if (shouldSuppressClick()) return;
    onToggleFlip();
  };

  return (
    <div
      style={{ paddingTop: `${wireOffsetY}px` }}
      className="relative flex flex-col items-center shrink-0 snap-start"
    >
      {/* ปมคล้องเส้นลวด + สายเชือกดิ่งความยาวสลับระดับ + ห่วงเมทัลลิก */}
      <div
        aria-hidden="true"
        className="relative z-20 flex flex-col items-center pointer-events-none"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-[#3F3F46] ring-2 ring-white shadow-2xs -mt-1" />
        <span
          style={{ height: `${dropHeightPx}px` }}
          className="w-[1.5px] bg-gradient-to-b from-[#71717A] via-[#A1A1AA] to-[#52525B]"
        />
        <span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-[#52525B] bg-white/90 -mt-0.5 shadow-2xs" />
      </div>

      {/* Host รับ Perspective และพิกัด CSS Vars */}
      <div
        ref={hostRef}
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleFlip();
          }
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          {
            perspective: '1200px',
            WebkitPerspective: '1200px',
            '--mx-n': '0.5',
            '--my-n': '0.5',
            '--rx': '0deg',
            '--ry': '0deg',
            '--swing': `${tiltDeg}deg`,
            '--hover': '0',
          } as React.CSSProperties
        }
        className="-mt-1.5 w-[280px] sm:w-[304px] aspect-[1.586/1] cursor-pointer select-none focus:outline-none"
      >
        {/* ชั้นที่ 1: Hang Swing + Hover Tilt */}
        <div
          ref={tiltLayerRef}
          style={{
            transformStyle: 'preserve-3d',
            WebkitTransformStyle: 'preserve-3d',
            transform:
              'rotateZ(var(--swing, 0deg)) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))',
            transformOrigin: 'top center',
            transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="relative w-full h-full"
        >
          {/* ชั้นที่ 2: 3D Flipper (พลิกหน้า-หลัง 0deg <-> 180deg) */}
          <div
            style={{
              transformStyle: 'preserve-3d',
              WebkitTransformStyle: 'preserve-3d',
              transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative w-full h-full"
          >
            {/* ด้านหน้าบัตร (คลีน โชว์สี/ลายบัตรชัดเจน เงานุ่มเบา) */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(0deg) translateZ(1px)',
                zIndex: isFlipped ? 1 : 2,
                pointerEvents: isFlipped ? 'none' : 'auto',
              }}
              className="absolute inset-0 rounded-[20px]"
            >
              <div
                className={`relative h-full w-full rounded-[20px] overflow-hidden ring-1 ring-[#18181B]/10 ${
                  hasCustomArtwork
                    ? 'shadow-[0_6px_16px_-8px_rgba(24,24,27,0.12)]'
                    : 'shadow-[0_10px_22px_-12px_rgba(24,24,27,0.18)]'
                }`}
              >
                {/* ช่องสล็อตเมทัลลิกเจาะขอบบนของบัตรสำหรับคล้องสายห้อย */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 h-1.5 w-7 rounded-full bg-[#18181B]/22 ring-1 ring-white/65 shadow-inner"
                />

                <div className="relative z-10 h-full w-full">{front}</div>
              </div>
            </div>

            {/* ด้านหลังบัตร (เคลือบฟิล์มเย็นสีรุ้ง Soft Holographic Cold-Foil) */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg) translateZ(1px)',
                zIndex: isFlipped ? 2 : 1,
                pointerEvents: isFlipped ? 'auto' : 'none',
              }}
              className="absolute inset-0 rounded-[20px]"
            >
              <div
                style={{
                  background: `
                    radial-gradient(125% 110% at 18% 15%, #E0F2FE 0%, transparent 56%),
                    radial-gradient(115% 110% at 85% 22%, #FCE7F3 0%, transparent 56%),
                    radial-gradient(120% 105% at 74% 88%, #DCFCE7 0%, transparent 58%),
                    radial-gradient(110% 100% at 22% 84%, #FEF9C3 0%, transparent 58%),
                    #F8FAFC
                  `,
                }}
                className="relative h-full w-full rounded-[20px] overflow-hidden shadow-[0_10px_24px_-12px_rgba(24,24,27,0.16)] ring-1 ring-white/85"
              >
                {/* ช่องสล็อตเมทัลลิกด้านหลังบัตร */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 h-1.5 w-7 rounded-full bg-[#18181B]/18 ring-1 ring-white/80 shadow-inner"
                />

                {/* ชั้นฟิล์มเย็นสีรุ้งแบบ Soft Radial */}
                <div
                  aria-hidden="true"
                  style={{
                    background: `
                      radial-gradient(circle at 46% 46%, rgba(125,211,252,0.5) 0%, transparent 45%),
                      radial-gradient(circle at 56% 52%, rgba(244,114,182,0.44) 0%, transparent 45%),
                      radial-gradient(circle at 48% 58%, rgba(253,224,71,0.36) 0%, transparent 42%),
                      radial-gradient(circle at 54% 42%, rgba(110,231,183,0.42) 0%, transparent 44%)
                    `,
                    transform:
                      'translate3d(calc((0.5 - var(--mx-n, 0.5)) * 46%), calc((var(--my-n, 0.5) - 0.5) * 46%), 0)',
                    opacity: 'calc(0.32 + var(--hover, 0) * 0.54)',
                    mixBlendMode: 'color-dodge',
                    transition: 'opacity 280ms ease',
                  }}
                  className="pointer-events-none absolute -left-1/2 -top-1/2 h-[200%] w-[200%]"
                />

                {/* แสงมุกนุ่มฟุ้ง */}
                <div
                  aria-hidden="true"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.22) 28%, transparent 56%)',
                    transform:
                      'translate3d(calc((0.5 - var(--mx-n, 0.5)) * 46%), calc((var(--my-n, 0.5) - 0.5) * 46%), 0)',
                    opacity: 'calc(0.24 + var(--hover, 0) * 0.48)',
                    mixBlendMode: 'soft-light',
                    transition: 'opacity 280ms ease',
                  }}
                  className="pointer-events-none absolute -left-1/2 -top-1/2 h-[200%] w-[200%]"
                />

                {/* ขอบสะท้อนมุกด้านใน */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[3px] rounded-[17px] border border-white/80"
                />

                <div className="relative z-10 h-full w-full">{back}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const HangingCardsSection: React.FC<HangingCardsSectionProps> = ({
  onNavigateAccounts,
}) => {
  const { state, activeProfile, selectedYearMonth } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [trackWidth, setTrackWidth] = useState<number>(960);
  const [cardCenters, setCardCenters] = useState<number[]>([]);

  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [insightIndex, setInsightIndex] = useState<number>(0);

  // สถานะ Drag-to-Scroll ด้วยเมาส์บนคอมพิวเตอร์
  const isMouseDownRef = useRef<boolean>(false);
  const startXRef = useRef<number>(0);
  const startScrollLeftRef = useRef<number>(0);
  const dragDistanceRef = useRef<number>(0);
  const suppressClickRef = useRef<boolean>(false);
  const [isGrabbing, setIsGrabbing] = useState<boolean>(false);

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  // วัดความกว้างรางและตำแหน่งกึ่งกลางแต่ละบัตรเพื่อให้ปมเชือกตรงกับเส้นลวดโค้งเป๊ะ
  const measureTrack = useCallback(() => {
    const trackEl = trackRef.current;
    if (!trackEl) return;
    const width = trackEl.scrollWidth;
    setTrackWidth(width);

    const slots = trackEl.querySelectorAll<HTMLElement>('[data-hanging-slot]');
    const centers: number[] = [];
    slots.forEach((slot) => {
      centers.push(slot.offsetLeft + slot.offsetWidth * 0.5);
    });
    setCardCenters(centers);
  }, []);

  useEffect(() => {
    measureTrack();
    const trackEl = trackRef.current;
    if (!trackEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measureTrack();
    });
    observer.observe(trackEl);
    return () => observer.disconnect();
  }, [measureTrack, profileAccounts.length]);

  const handleScrollerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const el = scrollerRef.current;
    if (!el) return;

    isMouseDownRef.current = true;
    startXRef.current = e.pageX - el.offsetLeft;
    startScrollLeftRef.current = el.scrollLeft;
    dragDistanceRef.current = 0;
    setIsGrabbing(true);
  };

  const handleScrollerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isMouseDownRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;

    const x = e.pageX - el.offsetLeft;
    const walk = x - startXRef.current;
    dragDistanceRef.current = Math.abs(walk);

    if (dragDistanceRef.current > 4) {
      e.preventDefault();
      el.scrollLeft = startScrollLeftRef.current - walk * 1.15;
    }
  };

  const finishScrollerDrag = () => {
    if (!isMouseDownRef.current) return;
    isMouseDownRef.current = false;
    setIsGrabbing(false);

    if (dragDistanceRef.current > 6) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
  };

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  // ยอด Balance รวมพร้อมใช้ทั้งหมด (ไม่รวมบัตรเครดิต และไม่นับซ้ำบัตรเดบิตที่เชื่อมบัญชี)
  const liquidSummary = useMemo(
    () =>
      calculateLiquidBalanceTotal(
        state.accounts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB
      ),
    [state.accounts, activeProfile.id, baseCurrency, state.exchangeRatesToTHB]
  );

  // ข้อความวิเคราะห์อัจฉริยะหลังบัตรพิเศษ
  const smartInsights = useMemo(
    () =>
      buildSmartFinanceInsights({
        transactions: state.transactions,
        categories: state.categories,
        budgets: state.budgets,
        profileId: activeProfile.id,
        yearMonth: selectedYearMonth,
        currency: baseCurrency,
        lang,
      }),
    [
      state.transactions,
      state.categories,
      state.budgets,
      activeProfile.id,
      selectedYearMonth,
      baseCurrency,
      lang,
    ]
  );

  const activeInsight =
    smartInsights[insightIndex % smartInsights.length] || smartInsights[0];

  // สรุปยอดรับ/จ่ายเดือนนี้แยกตามบัตร/บัญชี
  const monthlyActivityByAccount = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();

    const addToMap = (id: string, type: 'income' | 'expense', amt: number) => {
      const cur = map.get(id) || { income: 0, expense: 0 };
      if (type === 'income') cur.income += amt;
      else cur.expense += amt;
      map.set(id, cur);
    };

    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      if (getMonthPrefix(tx.date) !== selectedYearMonth) continue;
      if (tx.type !== 'income' && tx.type !== 'expense') continue;

      addToMap(tx.accountId, tx.type, tx.amount);

      const txAcc = profileAccounts.find((a) => a.id === tx.accountId);
      if (txAcc?.linkedAccountId) {
        addToMap(txAcc.linkedAccountId, tx.type, tx.amount);
      }
    }

    return map;
  }, [state.transactions, activeProfile.id, selectedYearMonth, profileAccounts]);

  const toggleFlip = (cardKey: string) => {
    setFlippedMap((prev) => ({ ...prev, [cardKey]: !prev[cardKey] }));
  };

  const handleNextInsight = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (smartInsights.length <= 1) return;
    setInsightIndex((prev) => (prev + 1) % smartInsights.length);
  };

  const scrollTrack = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * 330,
      behavior: 'smooth',
    });
  };

  const wirePathD = useMemo(
    () => buildMultiSpanWirePath(trackWidth),
    [trackWidth]
  );

  const getSlotWireY = (slotIndex: number) => {
    const centerX = cardCenters[slotIndex];
    if (typeof centerX === 'number' && centerX > 0) {
      return getWireYAtX(centerX);
    }
    return 14;
  };

  return (
    <section className="rounded-3xl bg-white border border-[#1C1C1E]/10 p-5 sm:p-6 space-y-3 overflow-hidden">
      {/* Header ของ Section */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#1C1C1E]">
            {lang === 'th' ? 'บัตรและกระเป๋าเงินของคุณ' : 'Your Cards & Wallets'}
          </h2>
          <p className="text-xs text-[#6E6E73]">
            {lang === 'th'
              ? 'คลิกที่บัตรเพื่อพลิกดูยอดเงินและสรุปอัจฉริยะ · กดค้างลากหรือเลื่อนซ้าย-ขวาได้'
              : 'Click any card to flip for balance & holographic insights · Drag or scroll horizontally'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollTrack(-1)}
            aria-label={lang === 'th' ? 'เลื่อนไปทางซ้าย' : 'Scroll left'}
            className="h-8 w-8 rounded-full gf-tactile-light flex items-center justify-center text-sm cursor-pointer"
          >
            &lsaquo;
          </button>
          <button
            type="button"
            onClick={() => scrollTrack(1)}
            aria-label={lang === 'th' ? 'เลื่อนไปทางขวา' : 'Scroll right'}
            className="h-8 w-8 rounded-full gf-tactile-light flex items-center justify-center text-sm cursor-pointer"
          >
            &rsaquo;
          </button>
          {onNavigateAccounts && (
            <button
              type="button"
              onClick={onNavigateAccounts}
              className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer ml-1"
            >
              {lang === 'th' ? 'จัดการบัตร' : 'Manage'} →
            </button>
          )}
        </div>
      </div>

      {/* รางเลื่อนแนวนอนต่อเนื่อง (รองรับกดเมาส์ค้างแล้วลากเพื่อ Scroll) */}
      <div
        ref={scrollerRef}
        onMouseDown={handleScrollerMouseDown}
        onMouseMove={handleScrollerMouseMove}
        onMouseUp={finishScrollerDrag}
        onMouseLeave={finishScrollerDrag}
        className={`relative -mx-2 px-2 pb-4 overflow-x-auto select-none ${
          isGrabbing
            ? 'cursor-grabbing'
            : 'cursor-grab snap-x snap-mandatory scroll-smooth'
        }`}
      >
        <div
          ref={trackRef}
          className="relative inline-flex items-start gap-7 min-w-max px-3 pb-4"
        >
          {/* เส้นเชือกโค้งตกท้องช้าง SVG พาดยาวตลอดแนว */}
          {wirePathD && (
            <svg
              aria-hidden="true"
              width={trackWidth}
              height={46}
              viewBox={`0 0 ${trackWidth} 46`}
              className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible"
            >
              <path
                d={wirePathD}
                fill="none"
                stroke="#A1A1AA"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          )}

          {/* ใบที่ 1: บัตรพิเศษสรุปยอดเงินรวมทั้งหมด (โทนมุก/กระจกฝ้า · ไม่รวมบัตรเครดิต) + Smart Analyze */}
          <div data-hanging-slot>
            <HangingFlipCardShell
              tiltDeg={HANG_ANGLES[0]}
              dropHeightPx={DROP_HEIGHTS[0]}
              wireOffsetY={getSlotWireY(0)}
              isFlipped={Boolean(flippedMap['__special_total__'])}
              shouldSuppressClick={shouldSuppressClick}
              onToggleFlip={() => toggleFlip('__special_total__')}
              ariaLabel={
                lang === 'th'
                  ? 'บัตรสรุปยอดเงินรวมทั้งหมด กดเพื่อพลิกดูวิเคราะห์อัจฉริยะ'
                  : 'Total available balance card, click to flip for smart insights'
              }
              front={
                <div
                  style={{
                    background: `
                      radial-gradient(125% 110% at 15% 12%, rgba(255,255,255,0.96) 0%, transparent 55%),
                      radial-gradient(120% 105% at 88% 18%, rgba(224,242,254,0.75) 0%, transparent 55%),
                      radial-gradient(120% 105% at 80% 88%, rgba(252,231,243,0.68) 0%, transparent 58%),
                      radial-gradient(110% 100% at 18% 85%, rgba(236,253,245,0.7) 0%, transparent 55%),
                      #F4F4F5
                    `,
                  }}
                  className="h-full w-full p-5 pt-6 flex flex-col justify-between text-[#18181B]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] tracking-wider uppercase text-[#18181B] ring-1 ring-[#18181B]/10">
                        ✦ {lang === 'th' ? 'สรุปยอดพร้อมใช้' : 'TOTAL BALANCE'}
                      </span>
                      <p className="text-[11px] text-[#52525B] mt-1">
                        {lang === 'th'
                          ? `รวม ${liquidSummary.countedAccountsCount} บัญชี (ไม่รวมบัตรเครดิต)`
                          : `${liquidSummary.countedAccountsCount} accounts · Excl. credit`}
                      </p>
                    </div>
                    <span className="text-xs text-[#52525B]">↻</span>
                  </div>

                  <div className="my-auto">
                    <div className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums leading-none text-[#18181B]">
                      {formatMoney(liquidSummary.total, baseCurrency, locale)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#52525B]">
                    <span className="truncate max-w-[120px]">
                      {activeProfile.name}
                    </span>
                    <span>
                      {lang === 'th'
                        ? 'แตะเพื่อพลิกดูสรุปอัจฉริยะ'
                        : 'Tap for smart insight'}
                    </span>
                  </div>
                </div>
              }
              back={
                <div className="h-full w-full p-4 sm:p-5 pt-6 flex flex-col justify-between text-[#18181B]">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${
                        activeInsight.tone === 'praise'
                          ? 'bg-emerald-500/15 text-[#15803D] ring-emerald-600/20'
                          : activeInsight.tone === 'nudge'
                            ? 'bg-rose-500/15 text-[#BE123C] ring-rose-600/20'
                            : 'bg-white/80 text-[#18181B] ring-[#18181B]/12'
                      }`}
                    >
                      ✦ {activeInsight.badge}
                    </span>

                    {smartInsights.length > 1 && (
                      <button
                        type="button"
                        onClick={handleNextInsight}
                        title={
                          lang === 'th' ? 'สุ่มวิเคราะห์ใหม่' : 'Shuffle insight'
                        }
                        className="rounded-full bg-white/85 hover:bg-white px-2.5 py-0.5 text-[10px] text-[#18181B] ring-1 ring-[#18181B]/12 transition cursor-pointer"
                      >
                        ↻ {lang === 'th' ? 'สุ่มวิเคราะห์ใหม่' : 'Shuffle'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 my-auto">
                    <p className="text-sm font-bold leading-snug text-[#18181B]">
                      {activeInsight.headline}
                    </p>
                    <p className="text-[11px] leading-relaxed text-[#3F3F46] line-clamp-3">
                      {activeInsight.detail}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#52525B] tabular-nums pt-1 border-t border-[#18181B]/10">
                    <span>{selectedYearMonth}</span>
                    <span>
                      {lang === 'th' ? 'แตะเพื่อพลิกกลับ' : 'Tap to flip back'}
                    </span>
                  </div>
                </div>
              }
            />
          </div>

          {/* ใบที่ 2 เป็นต้นไป: บัตรและบัญชีทั้งหมดจากหน้า Accounts */}
          {profileAccounts.map((acc: FinanceAccount, idx: number) => {
            const slotIdx = idx + 1;
            const effectiveKind = acc.cardSubKind || acc.kind;
            const fallbackColor =
              DEFAULT_CARD_COLORS[idx % DEFAULT_CARD_COLORS.length];
            const artUrl =
              acc.iconType === 'custom' && acc.iconValue ? acc.iconValue : '';

            // ลดเงาทับบนรูปลายบัตรให้อ่อนลงมากๆ เพื่อไม่ให้พื้นขาวของรูปกลายเป็นสีเทา
            const frontBgStyle = getCardBackgroundStyle(
              {
                colorMode: 'solid',
                accentColor: acc.accentColor,
                artworkUrl: artUrl,
                fallbackColor,
              },
              [0.02, 0.06]
            );

            const textColors = resolveCardTextColors({
              colorMode: 'solid',
              accentColor: acc.accentColor,
              textColor: acc.textColor,
              artworkUrl: artUrl,
              fallbackColor,
            });

            const showChip =
              effectiveKind === 'debit_card' || effectiveKind === 'credit_card';

            const linkedParent = resolveLinkedParentAccount(
              acc,
              profileAccounts
            );
            const effectiveBal = getEffectiveAccountBalance(
              acc,
              profileAccounts
            );
            const activity = monthlyActivityByAccount.get(acc.id) || {
              income: 0,
              expense: 0,
            };

            const creditLimit = acc.creditLimit || 0;
            const creditUsedPct =
              acc.kind === 'credit_card' && creditLimit > 0
                ? Math.min(100, Math.round((acc.balance / creditLimit) * 100))
                : 0;
            const creditRemaining = Math.max(0, creditLimit - acc.balance);

            return (
              <div key={acc.id} data-hanging-slot>
                <HangingFlipCardShell
                  tiltDeg={HANG_ANGLES[slotIdx % HANG_ANGLES.length]}
                  dropHeightPx={DROP_HEIGHTS[slotIdx % DROP_HEIGHTS.length]}
                  wireOffsetY={getSlotWireY(slotIdx)}
                  hasCustomArtwork={Boolean(artUrl)}
                  isFlipped={Boolean(flippedMap[acc.id])}
                  shouldSuppressClick={shouldSuppressClick}
                  onToggleFlip={() => toggleFlip(acc.id)}
                  ariaLabel={
                    lang === 'th'
                      ? `บัตร ${acc.name} แตะเพื่อพลิกดูยอดเงิน`
                      : `${acc.name} card, click to flip for balance`
                  }
                  front={
                    <div
                      style={frontBgStyle}
                      className="h-full w-full p-5 pt-6 flex flex-col justify-between"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            style={{ color: textColors.primary }}
                            className="text-base sm:text-lg tracking-tight truncate"
                          >
                            {acc.name}
                          </p>
                          <p
                            style={{ color: textColors.secondary }}
                            className="text-[11px] truncate"
                          >
                            {getKindLabel(effectiveKind, lang)}
                          </p>
                        </div>

                        {showChip && (
                          <div className="h-7 w-9 rounded-[5px] bg-gradient-to-br from-[#F3F4F6] via-[#D1D5DB] to-[#9CA3AF] ring-1 ring-black/20 p-1 grid grid-cols-2 gap-0.5 shrink-0">
                            <div className="rounded-[2px] border border-black/25" />
                            <div className="rounded-[2px] border border-black/25" />
                          </div>
                        )}
                      </div>

                      <div
                        style={{ color: textColors.secondary }}
                        className="flex items-center justify-between text-xs tabular-nums"
                      >
                        <div className="flex items-center gap-2.5">
                          {acc.last4 && <span>*{acc.last4}</span>}
                          {acc.expiry && <span>{acc.expiry}</span>}
                        </div>
                        <span className="text-[11px] tracking-wider uppercase">
                          {effectiveKind === 'credit_card'
                            ? 'CREDIT'
                            : effectiveKind === 'debit_card'
                              ? 'DEBIT'
                              : acc.currency === 'THB'
                                ? '฿'
                                : acc.currency}
                        </span>
                      </div>
                    </div>
                  }
                  back={
                    <div className="h-full w-full p-4 sm:p-5 pt-6 flex flex-col justify-between text-[#18181B] tabular-nums">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{acc.name}</p>
                          <p className="text-[10px] text-[#52525B] truncate">
                            {getKindLabel(effectiveKind, lang)} ·{' '}
                            {acc.currency === 'THB' ? '฿ (THB)' : acc.currency}
                          </p>
                        </div>
                        {linkedParent && (
                          <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10px] text-[#15803D] ring-1 ring-[#18181B]/10 truncate max-w-[140px] shrink-0">
                            {lang === 'th'
                              ? `เชื่อมกับบัญชี: ${linkedParent.name}`
                              : `Linked: ${linkedParent.name}`}
                          </span>
                        )}
                      </div>

                      <div className="my-auto">
                        <p className="text-[10px] text-[#52525B]">
                          {acc.kind === 'credit_card'
                            ? lang === 'th'
                              ? 'ยอดใช้ไป (Credit Used)'
                              : 'Credit Used'
                            : lang === 'th'
                              ? 'ยอดคงเหลือ (Balance)'
                              : 'Available Balance'}
                        </p>
                        <p className="text-2xl font-bold tracking-tight text-[#18181B] leading-tight truncate">
                          {formatMoney(effectiveBal, acc.currency, locale)}
                        </p>
                      </div>

                      {acc.kind === 'credit_card' && creditLimit > 0 ? (
                        <div className="space-y-1 pt-1.5 border-t border-[#18181B]/10">
                          <div className="flex items-center justify-between text-[10px] text-[#3F3F46] gap-2">
                            <span className="truncate">
                              {lang === 'th' ? 'วงเงิน' : 'Limit'}:{' '}
                              {formatMoney(creditLimit, acc.currency, locale)}
                            </span>
                            <span className="shrink-0">
                              {lang === 'th' ? 'เหลือ' : 'Left'}:{' '}
                              {formatMoney(creditRemaining, acc.currency, locale)}{' '}
                              ({creditUsedPct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/80 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#18181B]"
                              style={{ width: `${creditUsedPct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-[#18181B]/10">
                          <span className="text-[#15803D]">
                            {lang === 'th' ? 'รับเดือนนี้' : 'In'}: +
                            {formatMoney(activity.income, acc.currency, locale)}
                          </span>
                          <span className="text-[#BE123C]">
                            {lang === 'th' ? 'จ่ายเดือนนี้' : 'Out'}: -
                            {formatMoney(activity.expense, acc.currency, locale)}
                          </span>
                        </div>
                      )}
                    </div>
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};