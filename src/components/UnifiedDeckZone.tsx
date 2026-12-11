import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';
import { CategoryManagerModal } from './CategoryManagerModal';
import { MiniCalculatorModal } from './MiniCalculatorModal';
import { TagBadgePill } from './TagBadgePill';

type DeckKey = 'categories' | 'tags' | 'exchange';

const DECK_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const CURRENCY_FLAGS: Record<string, string> = {
  THB: '🇹🇭',
  USD: '🇺🇸',
  EUR: '🇪🇺',
  GBP: '🇬🇧',
  JPY: '🇯🇵',
  CNY: '🇨🇳',
  KRW: '🇰🇷',
  SGD: '🇸🇬',
  AUD: '🇦🇺',
  CAD: '🇨🇦',
  CHF: '🇨🇭',
  HKD: '🇭🇰',
  TWD: '🇹🇼',
  MYR: '🇲🇾',
  VND: '🇻🇳',
  IDR: '🇮🇩',
  PHP: '🇵🇭',
  INR: '🇮🇳',
  NZD: '🇳🇿',
  SEK: '🇸🇪',
  NOK: '🇳🇴',
  DKK: '🇩🇰',
  AED: '🇦🇪',
  SAR: '🇸🇦',
  TRY: '🇹🇷',
  BRL: '🇧🇷',
  MXN: '🇲🇽',
  ZAR: '🇿🇦',
  PLN: '🇵🇱',
};

function getCurrencyFlag(code: string): string {
  const upper = (code || '').trim().toUpperCase();
  return CURRENCY_FLAGS[upper] || '🌐';
}

function getRelativeDeckSlot(
  idx: number,
  activeIdx: number,
  total: number
): -1 | 0 | 1 {
  const diff = (idx - activeIdx + total) % total;
  if (diff === 0) return 0;
  if (diff === 1) return 1;
  return -1;
}

export const UnifiedDeckZone: React.FC = () => {
  const financeContext = useFinance() as any;
  const { state, activeProfile, addTag, deleteTag } = financeContext;

  const updateExchangeRateFn:
    | ((code: string, rate: number) => void)
    | undefined =
    financeContext.updateExchangeRate || financeContext.setExchangeRate;

  const lang: LanguageCode = activeProfile.language;
  const deckOrder: DeckKey[] = ['categories', 'tags', 'exchange'];

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [liftPopupOpen, setLiftPopupOpen] = useState<boolean>(false);
  const [categoryManagerOpen, setCategoryManagerOpen] =
    useState<boolean>(false);

  const dragStartXRef = useRef<number | null>(null);
  const [dragDeltaX, setDragDeltaX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const didSwipeRef = useRef<boolean>(false);

  const [hoverTilt, setHoverTilt] = useState<{
    rx: number;
    ry: number;
    px: number;
    py: number;
    active: boolean;
  }>({ rx: 0, ry: 0, px: 50, py: 50, active: false });

  const [deckMotion, setDeckMotion] = useState<{
    fromIdx: number;
    toIdx: number;
    direction: 1 | -1;
    phase: 'swingOut' | 'tuckBack';
  } | null>(null);

  const swingTimerRef = useRef<number | null>(null);
  const tuckTimerRef = useRef<number | null>(null);

  // Behavior Tags state
  const [newTagName, setNewTagName] = useState<string>('');
  const [tagError, setTagError] = useState<string>('');

  // Exchange Rates state + Mini Calculator target
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [newCurrencyCode, setNewCurrencyCode] = useState<string>('');
  const [newCurrencyRate, setNewCurrencyRate] = useState<string>('');
  const [rateSavedNotice, setRateSavedNotice] = useState<string>('');
  const [rateCalcTarget, setRateCalcTarget] = useState<
    | { kind: 'existing'; code: string; currentValue: string }
    | { kind: 'new' }
    | null
  >(null);

  useEffect(() => {
    return () => {
      if (swingTimerRef.current !== null) {
        window.clearTimeout(swingTimerRef.current);
      }
      if (tuckTimerRef.current !== null) {
        window.clearTimeout(tuckTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!liftPopupOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && rateCalcTarget === null) {
        setLiftPopupOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [liftPopupOpen, rateCalcTarget]);

  const activeProfileCategories = useMemo(() => {
    return (state.categories || []).filter(
      (c: any) =>
        (c.profileId === activeProfile.id || !c.profileId) &&
        c.inUse !== false
    );
  }, [state.categories, activeProfile.id]);

  const activeProfileSubCategories = useMemo(() => {
    return (state.subCategories || []).filter(
      (s: any) => s.profileId === activeProfile.id || !s.profileId
    );
  }, [state.subCategories, activeProfile.id]);

  const profileTags = useMemo(() => {
    return (state.tags || []).filter(
      (tg: any) => tg.profileId === activeProfile.id || !tg.profileId
    );
  }, [state.tags, activeProfile.id]);

  const currencies = useMemo(() => {
    return Object.entries(state.exchangeRatesToTHB || { THB: 1 }) as Array<
      [string, number]
    >;
  }, [state.exchangeRatesToTHB]);

  const activeDeckKey = deckOrder[activeIndex];

  const goToDeck = (nextIdx: number, explicitDirection?: 1 | -1) => {
    const total = deckOrder.length;
    const normalized = ((nextIdx % total) + total) % total;
    if (normalized === activeIndex) return;

    if (liftPopupOpen) {
      setActiveIndex(normalized);
      return;
    }

    if (swingTimerRef.current !== null) {
      window.clearTimeout(swingTimerRef.current);
    }
    if (tuckTimerRef.current !== null) {
      window.clearTimeout(tuckTimerRef.current);
    }

    const rel = getRelativeDeckSlot(normalized, activeIndex, total);
    const direction: 1 | -1 = explicitDirection ?? (rel === -1 ? -1 : 1);
    const fromIdx = activeIndex;

    setDragDeltaX(0);
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
    setDeckMotion({
      fromIdx,
      toIdx: normalized,
      direction,
      phase: 'swingOut',
    });

    swingTimerRef.current = window.setTimeout(() => {
      setActiveIndex(normalized);
      setDeckMotion({
        fromIdx,
        toIdx: normalized,
        direction,
        phase: 'tuckBack',
      });
    }, 260);

    tuckTimerRef.current = window.setTimeout(() => {
      setDeckMotion(null);
    }, 780);
  };

  const openLiftForDeck = (idx: number) => {
    const total = deckOrder.length;
    const normalized = ((idx % total) + total) % total;
    setActiveIndex(normalized);
    setTagError('');
    setRateSavedNotice('');

    if (deckOrder[normalized] === 'categories') {
      setCategoryManagerOpen(true);
      return;
    }

    setLiftPopupOpen(true);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (deckMotion !== null) return;
    dragStartXRef.current = e.clientX;
    didSwipeRef.current = false;
    setIsDragging(true);
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartXRef.current === null) return;
    const delta = e.clientX - dragStartXRef.current;
    if (Math.abs(delta) > 8) {
      didSwipeRef.current = true;
    }
    setDragDeltaX(Math.max(-190, Math.min(190, delta)));
  };

  const handleStagePointerEnd = () => {
    if (!isDragging) return;
    const threshold = 44;
    const currentDelta = dragDeltaX;
    setIsDragging(false);
    setDragDeltaX(0);
    dragStartXRef.current = null;

    if (currentDelta <= -threshold) {
      goToDeck(activeIndex + 1, 1);
    } else if (currentDelta >= threshold) {
      goToDeck(activeIndex - 1, -1);
    }

    window.setTimeout(() => {
      didSwipeRef.current = false;
    }, 0);
  };

  // Hover Tilt เฉพาะเมาส์บนคอมพิวเตอร์เท่านั้น (ปิดบนมือถือ/ทัชสกรีน)
  const handleFrontCardPointerMove = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (
      e.pointerType !== 'mouse' ||
      (typeof window !== 'undefined' && window.innerWidth < 768)
    ) {
      return;
    }
    if (isDragging || deckMotion !== null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ratioX = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / rect.width)
    );
    const ratioY = Math.max(
      0,
      Math.min(1, (e.clientY - rect.top) / rect.height)
    );
    setHoverTilt({
      rx: Number((-(ratioY - 0.5) * 9).toFixed(2)),
      ry: Number(((ratioX - 0.5) * 11).toFixed(2)),
      px: Math.round(ratioX * 100),
      py: Math.round(ratioY * 100),
      active: true,
    });
  };

  const handleFrontCardPointerLeave = () => {
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const handleAddTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean) {
      setTagError(
        lang === 'th' ? 'กรุณากรอกชื่อแท็กก่อนบันทึก' : 'Please enter a tag name'
      );
      return;
    }
    addTag(clean);
    setNewTagName('');
    setTagError('');
  };

  const handleSaveCurrencyRate = (code: string, currentRate: number) => {
    if (!updateExchangeRateFn) return;
    const rawStr = rateDrafts[code];
    const parsed = rawStr !== undefined ? Number(rawStr) : currentRate;
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    updateExchangeRateFn(code, parsed);
    setRateSavedNotice(
      lang === 'th'
        ? `บันทึกเรท ${getCurrencyFlag(code)} ${code} แล้ว`
        : `Saved ${getCurrencyFlag(code)} ${code} rate`
    );
    window.setTimeout(() => setRateSavedNotice(''), 1800);
  };

  const handleAddCurrencySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateExchangeRateFn) return;
    const code = newCurrencyCode.trim().toUpperCase();
    const rate = Number(newCurrencyRate);
    if (!code || code.length < 3 || !Number.isFinite(rate) || rate <= 0) {
      return;
    }
    updateExchangeRateFn(code, rate);
    setNewCurrencyCode('');
    setNewCurrencyRate('');
    setRateSavedNotice(
      lang === 'th'
        ? `เพิ่มสกุลเงิน ${getCurrencyFlag(code)} ${code} แล้ว`
        : `Added ${getCurrencyFlag(code)} ${code}`
    );
    window.setTimeout(() => setRateSavedNotice(''), 1800);
  };

  const previewFlagsText = useMemo(() => {
    return currencies
      .slice(0, 5)
      .map(([c]) => getCurrencyFlag(c))
      .join(' ');
  }, [currencies]);

  const deckMeta: Record<
    DeckKey,
    {
      badge: string;
      title: string;
      subtitle: string;
      summary: string;
      extraPreview?: string;
      acrylicBg: string;
      edgeTint: string;
      frontShadow: string;
      sideShadow: string;
    }
  > = {
    categories: {
      badge: 'CATEGORIES',
      title: lang === 'th' ? 'หมวดหมู่ & หมวดย่อย' : 'Categories & Subcategories',
      subtitle:
        lang === 'th'
          ? 'จัดลำดับ แก้ไขชื่อ-ไอคอน และเพิ่มหมวดย่อย'
          : 'Reorder, edit icons & manage subcategories',
      summary: `${activeProfileCategories.length} ${
        lang === 'th' ? 'หมวด' : 'main'
      } · ${activeProfileSubCategories.length} ${
        lang === 'th' ? 'ย่อย' : 'sub'
      }`,
      acrylicBg:
        'radial-gradient(125% 115% at 86% 84%, rgba(167, 224, 214, 0.56) 0%, rgba(215, 241, 236, 0.42) 42%, rgba(255, 255, 255, 0.80) 100%)',
      edgeTint: 'rgba(154, 215, 205, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.78), 0 5px 0 0 rgba(125, 184, 176, 0.22), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(96, 158, 150, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.96), inset 1.5px 0 1px rgba(255, 255, 255, 0.78), inset 0 -4px 8px rgba(125, 184, 176, 0.16)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.68), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.92), inset 0 -3px 6px rgba(125, 184, 176, 0.12)',
    },
    tags: {
      badge: 'TAGS',
      title: lang === 'th' ? 'แท็กพฤติกรรม' : 'Behavior Tags',
      subtitle:
        lang === 'th'
          ? 'ติดแท็กบริบทการใช้จ่าย เช่น Impulse หรือจำเป็น'
          : 'Tag spending habits like Impulse or Essential',
      summary: `${profileTags.length} ${lang === 'th' ? 'แท็ก' : 'tags'}`,
      acrylicBg:
        'radial-gradient(125% 115% at 84% 78%, rgba(246, 198, 204, 0.56) 0%, rgba(251, 226, 229, 0.44) 44%, rgba(255, 255, 255, 0.80) 100%)',
      edgeTint: 'rgba(235, 178, 186, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.78), 0 5px 0 0 rgba(214, 152, 162, 0.24), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(196, 128, 138, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.96), inset 1.5px 0 1px rgba(255, 255, 255, 0.78), inset 0 -4px 8px rgba(214, 152, 162, 0.16)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.68), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.92), inset 0 -3px 6px rgba(214, 152, 162, 0.12)',
    },
    exchange: {
      badge: 'RATES',
      title: lang === 'th' ? 'อัตราแลกเปลี่ยน' : 'Exchange Rates',
      subtitle:
        lang === 'th'
          ? 'ตั้งเรทแปลงสกุลเงินต่างประเทศเทียบกับบาท'
          : 'Foreign currency rates relative to THB',
      summary: `${currencies.length} ${
        lang === 'th' ? 'สกุลเงิน' : 'currencies'
      }`,
      extraPreview: previewFlagsText,
      acrylicBg:
        'radial-gradient(125% 115% at 85% 22%, rgba(208, 224, 240, 0.52) 0%, rgba(236, 242, 248, 0.46) 44%, rgba(255, 255, 255, 0.84) 100%)',
      edgeTint: 'rgba(182, 202, 222, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.80), 0 5px 0 0 rgba(148, 168, 192, 0.22), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(120, 144, 172, 0.15), inset 0 1.5px 1px rgba(255, 255, 255, 0.98), inset 1.5px 0 1px rgba(255, 255, 255, 0.82), inset 0 -4px 8px rgba(148, 168, 192, 0.15)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.70), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.94), inset 0 -3px 6px rgba(148, 168, 192, 0.12)',
    },
  };

  return (
    <>
      <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#111113]/8 space-y-5">
        {/* Top Bar: จัดการเว้นคำไม่ให้หล่นบรรทัดโดดๆ */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base sm:text-lg text-[#111113] leading-snug text-balance">
              {lang === 'th'
                ? 'หมวดหมู่ แท็กพฤติกรรม และอัตราแลกเปลี่ยน'
                : 'Categories, Behavior\u00A0Tags & Exchange\u00A0Rates'}
            </h2>
            <p className="text-xs text-[#71717A] leading-relaxed text-balance">
              {lang === 'th'
                ? 'ปัดซ้าย-ขวาหรือเลือกการ์ด แล้วแตะหรือกด + เพื่อเปิดจัดการ'
                : 'Swipe or pick a card, then tap to\u00A0manage'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-full bg-[#F3F3F1] p-1 ring-1 ring-[#111113]/8 shrink-0">
            {deckOrder.map((key, idx) => {
              const active = idx === activeIndex;
              const pillLabel =
                key === 'categories'
                  ? 'Categories'
                  : key === 'tags'
                    ? 'Tags'
                    : 'Rates';
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => goToDeck(idx)}
                  className={`rounded-full px-3 py-1 text-xs transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111113] text-white'
                      : 'text-[#71717A] hover:text-[#111113]'
                  }`}
                >
                  {pillLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive 3-Card Deck Stage */}
        <div
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          style={{ perspective: '1400px' }}
          className="relative h-64 sm:h-72 w-full flex items-center justify-center overflow-hidden select-none touch-pan-y"
        >
          {deckOrder.map((key, idx) => {
            const slot = getRelativeDeckSlot(idx, activeIndex, deckOrder.length);
            const isFront = slot === 0;
            const meta = deckMeta[key];

            let translateX = slot * 116;
            let translateY = isFront ? 0 : 12;
            let scale = isFront ? 1 : 0.91;
            let rotateZ = slot * 5.5;
            let rotateX = 0;
            let rotateY = 0;
            let zIndex = isFront ? 30 : slot === 1 ? 20 : 15;
            let opacity = isFront ? 1 : 0.88;

            if (isDragging && isFront) {
              translateX += dragDeltaX * 0.65;
              rotateZ += dragDeltaX * 0.04;
            }

            if (deckMotion) {
              if (
                deckMotion.phase === 'swingOut' &&
                idx === deckMotion.fromIdx
              ) {
                translateX = -deckMotion.direction * 225;
                translateY = -8;
                rotateZ = -deckMotion.direction * 11;
                scale = 0.96;
                zIndex = 35;
              } else if (
                deckMotion.phase === 'tuckBack' &&
                idx === deckMotion.fromIdx
              ) {
                zIndex = 12;
                opacity = 0.84;
              } else if (
                deckMotion.phase === 'tuckBack' &&
                idx === deckMotion.toIdx
              ) {
                zIndex = 32;
              }
            }

            if (isFront && hoverTilt.active && !isDragging && !deckMotion) {
              rotateX = hoverTilt.rx;
              rotateY = hoverTilt.ry;
              translateY = -3;
            }

            return (
              <div
                key={key}
                onPointerMove={
                  isFront ? handleFrontCardPointerMove : undefined
                }
                onPointerLeave={
                  isFront ? handleFrontCardPointerLeave : undefined
                }
                onClick={() => {
                  if (didSwipeRef.current) return;
                  if (isFront) {
                    openLiftForDeck(idx);
                  } else {
                    goToDeck(idx, slot === 1 ? 1 : -1);
                  }
                }}
                style={{
                  background: meta.acrylicBg,
                  backdropFilter: 'blur(16px) saturate(140%)',
                  WebkitBackdropFilter: 'blur(16px) saturate(140%)',
                  boxShadow: isFront ? meta.frontShadow : meta.sideShadow,
                  borderColor: meta.edgeTint,
                  transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotateZ(${rotateZ}deg) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
                  transition: isDragging
                    ? 'none'
                    : `transform 460ms ${DECK_EASING}, opacity 320ms ease, box-shadow 320ms ease`,
                  zIndex,
                  opacity,
                }}
                className="absolute w-[264px] sm:w-[305px] h-54 sm:h-58 rounded-[28px] border p-5 flex flex-col justify-between cursor-pointer overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-[#52525B] ring-1 ring-[#18181B]/8 whitespace-nowrap">
                    {meta.badge}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openLiftForDeck(idx);
                    }}
                    aria-label={`Open ${meta.title}`}
                    className="h-8 w-8 rounded-full gf-tactile-dark text-white flex items-center justify-center text-sm leading-none cursor-pointer shrink-0"
                  >
                    +
                  </button>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-[15px] sm:text-lg text-[#18181B] leading-snug tracking-tight text-balance">
                    {meta.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#52525B] leading-relaxed line-clamp-2">
                    {meta.subtitle}
                  </p>
                  {meta.extraPreview && (
                    <p className="text-xs tracking-wider pt-0.5 truncate">
                      {meta.extraPreview}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="rounded-full bg-white/85 px-3 py-1 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/8 tabular-nums whitespace-nowrap shrink-0">
                    {meta.summary}
                  </span>

                  <span className="text-[11px] text-[#52525B] whitespace-nowrap shrink-0">
                    {lang === 'th' ? 'แตะเพื่อเปิด →' : 'Tap to open →'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== MODAL 1: CATEGORY MANAGER ==================== */}
      <CategoryManagerModal
        open={categoryManagerOpen}
        initialSide="expense"
        onClose={() => setCategoryManagerOpen(false)}
      />

      {/* ==================== MODAL 2: LIFT-UP POPUP FOR TAGS & EXCHANGE RATES ==================== */}
      {liftPopupOpen &&
        activeDeckKey !== 'categories' &&
        createPortal(
          <div
            onClick={() => setLiftPopupOpen(false)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[165] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full h-[100dvh] md:h-auto md:max-h-[86vh] md:max-w-lg rounded-none md:rounded-[30px] bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] text-[#71717A]">
                    {activeProfile.name}
                  </p>
                  <h3 className="text-lg text-[#18181B]">
                    {deckMeta[activeDeckKey].title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setLiftPopupOpen(false)}
                  aria-label="Close"
                  className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
                {activeDeckKey === 'tags' && (
                  <>
                    <form onSubmit={handleAddTagSubmit} className="space-y-2">
                      <label className="text-xs text-[#71717A]">
                        {t(lang, 'manageTagsTitle')}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newTagName}
                          onChange={(e) => {
                            setNewTagName(e.target.value);
                            if (tagError) setTagError('');
                          }}
                          placeholder={t(lang, 'newTagPlaceholder')}
                          className="flex-1 rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-2xl gf-tactile-dark text-white px-4 py-2.5 text-xs cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {t(lang, 'addTagBtn')}
                        </button>
                      </div>
                      {tagError && (
                        <p className="text-xs text-[#E11D48]">{tagError}</p>
                      )}
                    </form>

                    <div className="space-y-2">
                      <p className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'แท็กทั้งหมด' : 'All Behavior Tags'} (
                        {profileTags.length})
                      </p>
                      {profileTags.length === 0 ? (
                        <div className="rounded-2xl bg-[#F7F7F6] py-6 text-center text-xs text-[#71717A]">
                          {lang === 'th' ? 'ยังไม่มีแท็ก' : 'No tags yet'}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {profileTags.map((tg: any) => (
                            <TagBadgePill
                              key={tg.id}
                              name={tg.name}
                              color={tg.color}
                              onRemove={() => deleteTag(tg.id)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {activeDeckKey === 'exchange' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'แตะตัวเลขเรทเพื่อแก้ไขผ่านเครื่องคิดเลข (1 หน่วย = X THB)'
                          : 'Tap rate to edit via calculator (1 unit = X THB)'}
                      </p>
                      {rateSavedNotice && (
                        <span className="rounded-full bg-emerald-50 text-[#15803D] px-2.5 py-0.5 text-[11px] whitespace-nowrap">
                          {rateSavedNotice}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {currencies.map(([code, rate]) => {
                        const isTHB = code.toUpperCase() === 'THB';
                        const flag = getCurrencyFlag(code);
                        const draftVal =
                          rateDrafts[code] !== undefined
                            ? rateDrafts[code]
                            : String(rate);

                        return (
                          <div
                            key={code}
                            className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                aria-hidden="true"
                                className="h-9 w-9 rounded-full bg-white ring-1 ring-[#18181B]/8 flex items-center justify-center text-lg shrink-0"
                              >
                                {flag}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm text-[#18181B] leading-tight">
                                  {code}
                                </p>
                                <p className="text-[11px] text-[#71717A] tabular-nums truncate">
                                  1 {code} = {rate} THB
                                </p>
                              </div>
                            </div>

                            {isTHB ? (
                              <span className="rounded-full bg-white px-3 py-1 text-xs text-[#71717A] ring-1 ring-[#18181B]/8 tabular-nums whitespace-nowrap shrink-0">
                                Base (1.00)
                              </span>
                            ) : (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRateCalcTarget({
                                      kind: 'existing',
                                      code,
                                      currentValue: draftVal,
                                    })
                                  }
                                  className="min-w-[80px] sm:min-w-[92px] rounded-xl bg-white hover:bg-[#FAF9F6] px-3 py-1.5 text-right text-xs text-[#18181B] ring-1 ring-[#18181B]/12 tabular-nums cursor-pointer transition flex items-center justify-between gap-1.5"
                                >
                                  <span className="text-[10px] text-[#71717A]">
                                    ⌨
                                  </span>
                                  <span>{draftVal}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSaveCurrencyRate(code, rate)
                                  }
                                  className="rounded-xl gf-tactile-dark text-white px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
                                >
                                  {t(lang, 'saveRateBtn')}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={handleAddCurrencySubmit}
                      className="pt-3 border-t border-[#18181B]/8 space-y-2"
                    >
                      <p className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'เพิ่มสกุลเงินใหม่'
                          : 'Add New Currency'}
                      </p>
                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-5 relative flex items-center">
                          <span className="absolute left-3 text-sm pointer-events-none">
                            {newCurrencyCode.length >= 2
                              ? getCurrencyFlag(newCurrencyCode)
                              : '🌐'}
                          </span>
                          <input
                            type="text"
                            maxLength={5}
                            value={newCurrencyCode}
                            onChange={(e) =>
                              setNewCurrencyCode(e.target.value.toUpperCase())
                            }
                            placeholder="KRW"
                            className="w-full rounded-2xl bg-[#F7F7F6] pl-9 pr-3 py-2 text-xs text-[#18181B] uppercase ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setRateCalcTarget({ kind: 'new' })}
                          className="col-span-4 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-2 text-left text-xs tabular-nums ring-1 ring-[#18181B]/10 cursor-pointer transition flex items-center justify-between gap-1"
                        >
                          <span
                            className={
                              newCurrencyRate
                                ? 'text-[#18181B] truncate'
                                : 'text-[#71717A] truncate'
                            }
                          >
                            {newCurrencyRate || 'Rate'}
                          </span>
                          <span className="text-[10px] text-[#71717A] shrink-0">
                            ⌨
                          </span>
                        </button>
                        <button
                          type="submit"
                          className="col-span-3 rounded-2xl gf-tactile-dark text-white px-3 py-2 text-xs cursor-pointer whitespace-nowrap"
                        >
                          + {lang === 'th' ? 'เพิ่ม' : 'Add'}
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Mini Calculator สำหรับแก้ไขและเพิ่มอัตราแลกเปลี่ยน */}
      <MiniCalculatorModal
        open={rateCalcTarget !== null}
        title={
          rateCalcTarget?.kind === 'existing'
            ? `${getCurrencyFlag(rateCalcTarget.code)} 1 ${rateCalcTarget.code} → THB`
            : lang === 'th'
              ? 'กรอกอัตราแลกเปลี่ยน (เทียบ THB)'
              : 'Enter Exchange Rate (to THB)'
        }
        initialValue={
          rateCalcTarget?.kind === 'existing'
            ? rateCalcTarget.currentValue
            : newCurrencyRate
        }
        currency="THB"
        lang={lang}
        onConfirm={(val) => {
          if (rateCalcTarget?.kind === 'existing') {
            setRateDrafts((prev) => ({
              ...prev,
              [rateCalcTarget.code]: String(val),
            }));
          } else {
            setNewCurrencyRate(String(val));
          }
        }}
        onClose={() => setRateCalcTarget(null)}
      />
    </>
  );
};