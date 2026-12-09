import React, { useMemo, useRef, useState } from 'react';
import { useFinance } from '../store/financeStore';
import { FinanceAccount } from '../types/finance';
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

const HANG_ANGLES = [-2.2, 1.8, -1.5, 2.1, -1.9, 1.4];

function isDarkHexColor(hexColor: string): boolean {
  const cleaned = (hexColor || '').replace('#', '').trim();
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.46;
}

function getKindLabel(kindValue: string, lang: 'th' | 'en'): string {
  if (kindValue === 'bank') return lang === 'th' ? 'บัญชีธนาคาร' : 'Bank Account';
  if (kindValue === 'debit_card') return lang === 'th' ? 'บัตรเดบิต' : 'Debit Card';
  if (kindValue === 'credit_card') return lang === 'th' ? 'บัตรเครดิต' : 'Credit Card';
  if (kindValue === 'cash') return lang === 'th' ? 'เงินสด' : 'Cash';
  return 'E-Wallet';
}

interface FlipCardShellProps {
  tiltDeg: number;
  isFlipped: boolean;
  onToggleFlip: () => void;
  ariaLabel: string;
  front: React.ReactNode;
  back: React.ReactNode;
}

const HangingFlipCardShell: React.FC<FlipCardShellProps> = ({
  tiltDeg,
  isFlipped,
  onToggleFlip,
  ariaLabel,
  front,
  back,
}) => {
  const [pointer, setPointer] = useState({ x: 50, y: 50, active: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setPointer({ x, y, active: true });
  };

  const handleMouseLeave = () => {
    setPointer((prev) => ({ ...prev, active: false }));
  };

  const hoverTiltX = pointer.active ? (50 - pointer.y) * 0.14 : 0;
  const hoverTiltY = pointer.active ? (pointer.x - 50) * 0.18 : 0;
  const baseSwingZ = pointer.active ? tiltDeg * 0.35 : tiltDeg;
  const holoAngle = Math.round(115 + (pointer.x - 50) * 1.1);

  return (
    <div className="relative flex flex-col items-center shrink-0 snap-start pt-5">
      {/* ตัวหนีบ + สายแขวนกับเส้นลวดด้านบน */}
      <div
        aria-hidden="true"
        className="relative z-20 flex flex-col items-center -mb-2.5 pointer-events-none"
      >
        <span className="h-3.5 w-3.5 rounded-full border-2 border-[#A1A1AA] bg-[#F3F3F1] shadow-2xs" />
        <span className="h-3 w-1 bg-gradient-to-b from-[#A1A1AA] to-[#52525B] rounded-full -mt-0.5" />
        <span className="h-3.5 w-8 rounded-md bg-gradient-to-b from-[#3F3F46] to-[#18181B] ring-1 ring-white/25 shadow-sm -mt-1 flex items-center justify-center">
          <span className="h-0.5 w-4 rounded-full bg-white/35" />
        </span>
      </div>

      {/* ตัวบัตรแนวนอนเพิ่มความสูงบนมือถือให้เห็นข้อมูลด้านหลังครบทุกบรรทัด */}
      <div
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={onToggleFlip}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleFlip();
          }
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          perspective: '1200px',
          transform: `rotate(${baseSwingZ}deg)`,
          transformOrigin: 'top center',
          transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="w-[300px] sm:w-[324px] h-[218px] sm:h-[224px] cursor-pointer select-none focus:outline-none"
      >
        <div
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateY(${isFlipped ? 180 : 0}deg) rotateX(${hoverTiltX}deg) rotateY(${hoverTiltY}deg)`,
            transition: pointer.active
              ? 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="relative w-full h-full will-change-transform"
        >
          {/* ด้านหน้าบัตร */}
          <div
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
            }}
            className="absolute inset-0 rounded-[22px] overflow-hidden shadow-[0_14px_28px_-12px_rgba(24,24,27,0.28)] ring-1 ring-[#18181B]/12"
          >
            {front}
            <div
              aria-hidden="true"
              style={{
                opacity: pointer.active && !isFlipped ? 0.45 : 0,
                background: `radial-gradient(circle 180px at ${pointer.x}% ${pointer.y}%, rgba(255,255,255,0.65) 0%, transparent 75%)`,
                transition: 'opacity 240ms ease',
              }}
              className="pointer-events-none absolute inset-0"
            />
          </div>

          {/* ด้านหลังบัตร (เคลือบฟิล์มเย็นสีรุ้ง Holographic Cold-Foil) */}
          <div
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              background: `
                radial-gradient(circle 220px at ${100 - pointer.x}% ${pointer.y}%, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.18) 46%, transparent 78%),
                linear-gradient(${holoAngle}deg, #F8FAFC 0%, #E0F2FE 18%, #FCE7F3 38%, #FEF9C3 56%, #DCFCE7 76%, #EDE9FE 92%, #F8FAFC 100%)
              `,
            }}
            className="absolute inset-0 rounded-[22px] overflow-hidden shadow-[0_16px_32px_-12px_rgba(24,24,27,0.25)] ring-1 ring-white/80"
          >
            <div
              aria-hidden="true"
              style={{
                opacity: pointer.active ? 0.72 : 0.42,
                background: `linear-gradient(${holoAngle + 35}deg, transparent 15%, rgba(125,211,252,0.45) 32%, rgba(244,114,182,0.42) 48%, rgba(250,204,21,0.38) 62%, rgba(110,231,183,0.45) 76%, transparent 90%)`,
                backgroundSize: '180% 180%',
                backgroundPosition: `${pointer.x}% ${pointer.y}%`,
                mixBlendMode: 'color-dodge',
                transition: 'opacity 260ms ease',
              }}
              className="pointer-events-none absolute inset-0"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[3px] rounded-[19px] border border-white/80"
            />
            <div className="relative z-10 h-full w-full">{back}</div>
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
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [insightIndex, setInsightIndex] = useState<number>(0);

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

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

    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      if (getMonthPrefix(tx.date) !== selectedYearMonth) continue;
      if (tx.type !== 'income' && tx.type !== 'expense') continue;

      const cur = map.get(tx.accountId) || { income: 0, expense: 0 };
      if (tx.type === 'income') cur.income += tx.amount;
      if (tx.type === 'expense') cur.expense += tx.amount;
      map.set(tx.accountId, cur);
    }

    return map;
  }, [state.transactions, activeProfile.id, selectedYearMonth]);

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
              ? 'แตะที่บัตรเพื่อพลิกดูยอดคงเหลือและสรุปอัจฉริยะด้านหลัง · เลื่อนซ้าย-ขวาได้'
              : 'Tap any hanging card to flip for balance & holographic insights · Scroll horizontally'}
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

      {/* รางเลื่อนแนวนอนต่อเนื่องพร้อมเส้นเชือกแขวนด้านบน */}
      <div
        ref={scrollerRef}
        className="relative -mx-2 px-2 pb-4 overflow-x-auto snap-x snap-mandatory scroll-smooth"
      >
        <div className="relative inline-flex items-start gap-6 min-w-max px-2 pt-2 pb-3">
          {/* เส้นเชือก/ลวดห้อยบัตรพาดยาวตลอดแนว */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 top-[26px] h-[2px] bg-gradient-to-r from-transparent via-[#A1A1AA]/85 to-transparent"
          />

          {/* ใบที่ 1: บัตรพิเศษสรุปยอดเงินรวมทั้งหมด (ไม่รวมบัตรเครดิต) + Smart Analyze */}
          <HangingFlipCardShell
            tiltDeg={HANG_ANGLES[0]}
            isFlipped={Boolean(flippedMap['__special_total__'])}
            onToggleFlip={() => toggleFlip('__special_total__')}
            ariaLabel={
              lang === 'th'
                ? 'บัตรสรุปยอดเงินรวมทั้งหมด กดเพื่อพลิกดูวิเคราะห์อัจฉริยะ'
                : 'Total available balance card, click to flip for smart insights'
            }
            front={
              <div
                style={{
                  background:
                    'radial-gradient(120% 110% at 88% 12%, rgba(254, 215, 170, 0.72) 0%, rgba(251, 207, 232, 0.45) 36%, rgba(24, 24, 27, 0.96) 78%), #18181B',
                }}
                className="h-full w-full p-5 flex flex-col justify-between text-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 backdrop-blur-xs px-2.5 py-0.5 text-[10px] tracking-wider uppercase text-white/95">
                      ✦ {lang === 'th' ? 'สรุปยอดพร้อมใช้' : 'TOTAL BALANCE'}
                    </span>
                    <p className="text-[11px] text-white/70 mt-1">
                      {lang === 'th'
                        ? `รวม ${liquidSummary.countedAccountsCount} บัญชี (ไม่รวมบัตรเครดิต)`
                        : `${liquidSummary.countedAccountsCount} accounts · Excl. credit`}
                    </p>
                  </div>
                  <span className="text-[11px] text-white/75">↻</span>
                </div>

                <div className="my-auto">
                  <div className="text-2xl sm:text-3xl tracking-tight tabular-nums leading-none">
                    {formatMoney(liquidSummary.total, baseCurrency, locale)}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-white/75">
                  <span>{activeProfile.name}</span>
                  <span>
                    {lang === 'th' ? 'แตะเพื่อดูสรุปอัจฉริยะ' : 'Tap for AI insight'}
                  </span>
                </div>
              </div>
            }
            back={
              <div className="h-full w-full p-4 flex flex-col justify-between text-[#18181B]">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] ring-1 ${
                      activeInsight.tone === 'praise'
                        ? 'bg-emerald-500/15 text-[#15803D] ring-emerald-600/20'
                        : activeInsight.tone === 'nudge'
                          ? 'bg-rose-500/15 text-[#BE123C] ring-rose-600/20'
                          : 'bg-white/75 text-[#18181B] ring-[#18181B]/12'
                    }`}
                  >
                    ✦ {activeInsight.badge}
                  </span>

                  {smartInsights.length > 1 && (
                    <button
                      type="button"
                      onClick={handleNextInsight}
                      title={lang === 'th' ? 'สุ่มวิเคราะห์ใหม่' : 'Shuffle insight'}
                      className="rounded-full bg-white/85 hover:bg-white px-2.5 py-0.5 text-[10px] text-[#18181B] ring-1 ring-[#18181B]/12 transition cursor-pointer shrink-0"
                    >
                      ↻ {lang === 'th' ? 'สุ่มใหม่' : 'Next'}
                    </button>
                  )}
                </div>

                <div className="space-y-1 my-auto py-1">
                  <p className="text-xs font-bold leading-snug text-[#18181B] line-clamp-2">
                    {activeInsight.headline}
                  </p>
                  <p className="text-[11px] leading-snug text-[#3F3F46] line-clamp-3">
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

          {/* ใบที่ 2 เป็นต้นไป: บัตรและบัญชีทั้งหมดจากหน้า Accounts */}
          {profileAccounts.map((acc: FinanceAccount, idx: number) => {
            const effectiveKind = acc.cardSubKind || acc.kind;
            const bgColor =
              acc.accentColor ||
              DEFAULT_CARD_COLORS[idx % DEFAULT_CARD_COLORS.length];
            const artUrl =
              acc.iconType === 'custom' && acc.iconValue ? acc.iconValue : '';
            const isDarkBg = Boolean(artUrl) || isDarkHexColor(bgColor);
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
              <HangingFlipCardShell
                key={acc.id}
                tiltDeg={HANG_ANGLES[(idx + 1) % HANG_ANGLES.length]}
                isFlipped={Boolean(flippedMap[acc.id])}
                onToggleFlip={() => toggleFlip(acc.id)}
                ariaLabel={
                  lang === 'th'
                    ? `บัตร ${acc.name} แตะเพื่อพลิกดูยอดเงิน`
                    : `${acc.name} card, click to flip for balance`
                }
                front={
                  <div
                    style={{
                      backgroundColor: bgColor,
                      backgroundImage: artUrl
                        ? `linear-gradient(135deg, rgba(24,24,27,0.16), rgba(24,24,27,0.42)), url(${artUrl})`
                        : undefined,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                    className="h-full w-full p-5 flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`text-base sm:text-lg tracking-tight truncate ${
                            isDarkBg ? 'text-white' : 'text-[#18181B]'
                          }`}
                        >
                          {acc.name}
                        </p>
                        <p
                          className={`text-[11px] truncate ${
                            isDarkBg ? 'text-white/80' : 'text-[#18181B]/70'
                          }`}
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
                      className={`flex items-center justify-between text-xs tabular-nums ${
                        isDarkBg ? 'text-white/90' : 'text-[#18181B]/85'
                      }`}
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
                  <div className="h-full w-full p-4 flex flex-col justify-between text-[#18181B] tabular-nums">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate leading-tight">
                          {acc.name}
                        </p>
                        <p className="text-[10px] text-[#52525B] truncate">
                          {getKindLabel(effectiveKind, lang)} ·{' '}
                          {acc.currency === 'THB' ? '฿ (THB)' : acc.currency}
                        </p>
                      </div>
                      {linkedParent && (
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-[#15803D] ring-1 ring-[#18181B]/10 truncate max-w-[115px] shrink-0">
                          ⇄ {linkedParent.name}
                        </span>
                      )}
                    </div>

                    <div className="my-auto py-1">
                      <p className="text-[10px] text-[#52525B] leading-tight">
                        {acc.kind === 'credit_card'
                          ? lang === 'th'
                            ? 'ยอดใช้ไป (Credit Used)'
                            : 'Credit Used'
                          : lang === 'th'
                            ? 'ยอดคงเหลือ (Balance)'
                            : 'Available Balance'}
                      </p>
                      <p className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181B] leading-tight truncate mt-0.5">
                        {formatMoney(effectiveBal, acc.currency, locale)}
                      </p>
                    </div>

                    {acc.kind === 'credit_card' && creditLimit > 0 ? (
                      <div className="space-y-1 pt-1.5 border-t border-[#18181B]/10">
                        <div className="flex items-center justify-between text-[10px] text-[#3F3F46] leading-tight">
                          <span className="truncate">
                            {lang === 'th' ? 'วงเงินคงเหลือ' : 'Available'}:{' '}
                            {formatMoney(creditRemaining, acc.currency, locale)}
                          </span>
                          <span className="shrink-0 ml-1">{creditUsedPct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/75 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#18181B]"
                            style={{ width: `${creditUsedPct}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-[#18181B]/10 leading-tight">
                        <span className="text-[#15803D]">
                          +{formatMoney(activity.income, acc.currency, locale)}
                        </span>
                        <span className="text-[#BE123C]">
                          -{formatMoney(activity.expense, acc.currency, locale)}
                        </span>
                      </div>
                    )}
                  </div>
                }
              />
            );
          })}
        </div>
      </div>
    </section>
  );
};