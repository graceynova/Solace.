import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '../store/financeStore';
import { convertCurrencyAmount, formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';

interface AccountCardStackProps {
  onSelectAccount?: (accountId: string) => void;
}

const FALLBACK_CARD_COLORS = [
  '#FFFFFF',
  '#F5F7F6',
  '#F7F4EE',
  '#F4F5F8',
];

const FALLBACK_AVATAR_COLORS = [
  '#18181B',
  '#229A48',
  '#F2762A',
  '#F43F7A',
];

const MAX_ARTWORK_BYTES = 5 * 1024 * 1024; // 5 MB

// ขนาดฐานของบัตรมาตรฐาน ISO/IEC 7810 ID-1 (สัดส่วน 1.586 : 1) เพื่อล็อกสเกลคงที่ทุกขนาดจอ
const BASE_CARD_WIDTH = 340;
const BASE_CARD_HEIGHT = Math.round(BASE_CARD_WIDTH / 1.586); // 214px

function formatCurrencyLabel(code: string): string {
  const upper = (code || 'THB').toUpperCase();
  if (upper === 'THB') return '฿';
  return upper;
}

function getReadableTextColor(hexColor: string): string {
  const cleaned = (hexColor || '').replace('#', '').trim();
  if (cleaned.length !== 6) return '#111113';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '#111113';
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.48 ? '#FFFFFF' : '#111113';
}

export const AccountCardStack: React.FC<AccountCardStackProps> = ({
  onSelectAccount,
}) => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const accounts = useMemo(
    () =>
      state.accounts.filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [cardScale, setCardScale] = useState<number>(1);
  const [activeId, setActiveId] = useState<string>('');
  const [customColors, setCustomColors] = useState<Record<string, string>>({});
  const [customArtworks, setCustomArtworks] = useState<Record<string, string>>({});
  const [showInfoTip, setShowInfoTip] = useState<boolean>(false);
  const [artworkError, setArtworkError] = useState<string>('');

  // ล็อกสเกลบัตรให้ย่อ-ขยายตามสัดส่วน 1.586:1 เป๊ะเสมอ ไม่ว่าจะยืดหรือหดหน้าจอ
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const updateScale = () => {
      const availableWidth = el.clientWidth;
      if (availableWidth <= 0) return;
      const clampedWidth = Math.min(availableWidth, 360);
      setCardScale(clampedWidth / BASE_CARD_WIDTH);
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeIndex = useMemo(() => {
    if (accounts.length === 0) return -1;
    const found = accounts.findIndex((a) => a.id === activeId);
    return found >= 0 ? found : 0;
  }, [accounts, activeId]);

  const activeAccount = activeIndex >= 0 ? accounts[activeIndex] : null;

  const orderedAccounts = useMemo(() => {
    if (accounts.length === 0 || activeIndex < 0) return [];
    const selected = accounts[activeIndex];
    const others = accounts.filter((_, idx) => idx !== activeIndex);
    const backCards = others.slice(0, Math.ceil(others.length / 2));
    const frontPeekCards = others.slice(Math.ceil(others.length / 2));

    return [
      ...backCards.map((acc, i) => ({
        acc,
        layer: 'back' as const,
        offsetIndex: backCards.length - i,
      })),
      ...(selected
        ? [{ acc: selected, layer: 'active' as const, offsetIndex: 0 }]
        : []),
      ...frontPeekCards.map((acc, i) => ({
        acc,
        layer: 'front' as const,
        offsetIndex: i + 1,
      })),
    ];
  }, [accounts, activeIndex]);

  if (accounts.length === 0 || !activeAccount) {
    return (
      <div
        ref={wrapperRef}
        className="w-full max-w-[360px] rounded-[14px] bg-white border border-[#111113]/10 p-5 text-sm text-[#8E8E93]"
      >
        {t(lang, 'noAccountsEmpty')}
      </div>
    );
  }

  const topPeekCount = orderedAccounts.filter((item) => item.layer === 'back').length;
  const bottomPeekCount = orderedAccounts.filter((item) => item.layer === 'front').length;
  const topPeekPx = topPeekCount * 13;
  const bottomPeekPx = bottomPeekCount * 9;

  const scaledStageWidth = Math.round(BASE_CARD_WIDTH * cardScale);
  const scaledStageHeight = Math.round(
    (BASE_CARD_HEIGHT + topPeekPx + bottomPeekPx) * cardScale
  );

  const currentActiveColor =
    customColors[activeAccount.id] ||
    activeAccount.accentColor ||
    FALLBACK_CARD_COLORS[activeIndex % FALLBACK_CARD_COLORS.length];

  const currentActiveArtwork = customArtworks[activeAccount.id] || '';

  const handleColorChange = (nextColor: string) => {
    setCustomColors((prev) => ({
      ...prev,
      [activeAccount.id]: nextColor,
    }));
  };

  const handleArtworkUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setArtworkError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพ (PNG, JPG หรือ WEBP)'
          : 'Please choose an image file (PNG, JPG, or WEBP).'
      );
      return;
    }

    if (file.size > MAX_ARTWORK_BYTES) {
      setArtworkError(
        lang === 'th'
          ? 'ขนาดไฟล์เกิน 5 MB กรุณาเลือกไฟล์ที่เล็กกว่า 5 MB'
          : 'File exceeds 5 MB. Please select a file under 5 MB.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setArtworkError('');
        setCustomArtworks((prev) => ({
          ...prev,
          [activeAccount.id]: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearArtwork = () => {
    setArtworkError('');
    setCustomArtworks((prev) => {
      const next = { ...prev };
      delete next[activeAccount.id];
      return next;
    });
  };

  return (
    <div ref={wrapperRef} className="w-full max-w-[360px] space-y-3">
      {/* กล่องล็อกสเกลบัตรจริง: ย่อ-ขยายตามอัตราส่วน 1.586:1 ตลอดเวลา */}
      <div
        className="relative overflow-visible"
        style={{
          width: `${scaledStageWidth}px`,
          height: `${scaledStageHeight}px`,
        }}
      >
        <div
          style={{
            width: `${BASE_CARD_WIDTH}px`,
            height: `${BASE_CARD_HEIGHT + topPeekPx + bottomPeekPx}px`,
            transform: `scale(${cardScale})`,
            transformOrigin: 'top left',
            paddingTop: `${topPeekPx}px`,
            paddingBottom: `${bottomPeekPx}px`,
          }}
          className="relative"
        >
          {orderedAccounts.map(({ acc, layer, offsetIndex }, renderIdx) => {
            const converted = convertCurrencyAmount(
              acc.balance,
              acc.currency,
              activeProfile.baseCurrency,
              state.exchangeRatesToTHB
            );
            const showConverted = acc.currency !== activeProfile.baseCurrency;

            const cardBgColor =
              customColors[acc.id] ||
              acc.accentColor ||
              FALLBACK_CARD_COLORS[renderIdx % FALLBACK_CARD_COLORS.length];
            const cardArtwork = customArtworks[acc.id] || '';
            const hasArtwork = Boolean(cardArtwork);
            const textColor = hasArtwork
              ? '#FFFFFF'
              : getReadableTextColor(cardBgColor);
            const isDarkText = textColor === '#111113';

            const avatarBg =
              acc.accentColor ||
              FALLBACK_AVATAR_COLORS[renderIdx % FALLBACK_AVATAR_COLORS.length];

            const isActive = layer === 'active';
            const translateY =
              layer === 'back'
                ? -(offsetIndex * 13)
                : layer === 'front'
                ? offsetIndex * 9
                : 0;

            const layerScale = isActive
              ? 1
              : layer === 'back'
              ? offsetIndex === 1
                ? 0.95
                : 0.9
              : 0.97;

            const zIndexClass = isActive
              ? 'z-30 shadow-md'
              : layer === 'back'
              ? offsetIndex === 1
                ? 'z-20 opacity-95'
                : 'z-10 opacity-85'
              : 'z-40 shadow-sm';

            return (
              <div
                key={acc.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setActiveId(acc.id);
                  setArtworkError('');
                  onSelectAccount?.(acc.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveId(acc.id);
                    setArtworkError('');
                    onSelectAccount?.(acc.id);
                  }
                }}
                style={{
                  width: `${BASE_CARD_WIDTH}px`,
                  height: `${BASE_CARD_HEIGHT}px`,
                  transform: `translateY(${translateY}px) scale(${layerScale})`,
                  backgroundColor: cardBgColor,
                  color: textColor,
                }}
                className={`${
                  isActive ? 'relative' : 'absolute left-0'
                } ${
                  layer === 'back' ? 'top-[13px]' : ''
                } ${
                  layer === 'front' ? 'bottom-0' : ''
                } overflow-hidden rounded-[13px] border border-[#111113]/14 ${zIndexClass} p-4 transition-all duration-300 ease-out cursor-pointer select-none flex flex-col justify-between`}
              >
                {hasArtwork && (
                  <>
                    <img
                      src={cardArtwork}
                      alt={`${acc.name} artwork`}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/20 to-black/25" />
                  </>
                )}

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {acc.iconType === 'custom' && acc.iconValue ? (
                      <img
                        src={acc.iconValue}
                        alt={acc.name}
                        className="h-9 w-9 rounded-[8px] object-cover border border-black/10 shrink-0"
                      />
                    ) : (
                      <div
                        className="h-9 w-9 rounded-[8px] flex items-center justify-center font-extrabold text-xs text-white shrink-0 border border-white/25"
                        style={{ backgroundColor: avatarBg }}
                      >
                        {acc.kind === 'credit_card'
                          ? 'CC'
                          : formatCurrencyLabel(acc.currency)}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">
                        {acc.name}
                      </div>
                      <div
                        className={`text-[11px] capitalize tabular-nums ${
                          isDarkText ? 'text-[#111113]/65' : 'text-white/80'
                        }`}
                      >
                        {acc.kind.replace('_', ' ')} •{' '}
                        {formatCurrencyLabel(acc.currency)}
                      </div>
                    </div>
                  </div>

                  {/* ชิปบัตรเครดิตจำลอง / ป้ายสกุลเงินให้ดูเหมือนบัตรจริง */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {acc.kind === 'credit_card' && (
                      <span
                        aria-hidden="true"
                        className="h-5 w-7 rounded-[4px] border border-black/15 bg-gradient-to-br from-[#E7E5E0] via-[#CFCBC2] to-[#B5B0A6]"
                      />
                    )}
                    <span
                      className={`rounded-[6px] px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        isDarkText
                          ? 'bg-[#111113]/8 text-[#111113]'
                          : 'bg-black/35 text-white'
                      }`}
                    >
                      {formatCurrencyLabel(acc.currency)}
                    </span>
                  </div>
                </div>

                <div className="relative z-10 space-y-0.5">
                  <div className="text-xl font-extrabold tabular-nums tracking-tight">
                    {formatMoney(acc.balance, acc.currency, locale)}
                  </div>

                  {showConverted && (
                    <div
                      className={`text-[11px] tabular-nums ${
                        isDarkText ? 'text-[#111113]/65' : 'text-white/80'
                      }`}
                    >
                      ≈ {formatMoney(converted, activeProfile.baseCurrency, locale)}
                    </div>
                  )}

                  {acc.kind === 'credit_card' &&
                    typeof acc.creditLimit === 'number' &&
                    acc.creditLimit > 0 && (
                      <div
                        className={`text-[11px] font-semibold tabular-nums ${
                          isDarkText ? 'text-[#111113]/85' : 'text-white/90'
                        }`}
                      >
                        {t(lang, 'creditLimitLabel')}{' '}
                        {formatMoney(acc.creditLimit, acc.currency, locale)}
                      </div>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* แถบปรับสีบัตรและเพิ่มลายบัตรเฉพาะบัตรที่เลือก */}
      <div className="rounded-[14px] bg-white/90 border border-[#111113]/10 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <label className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#111113]/5 px-2.5 py-1 text-xs font-semibold text-[#111113] cursor-pointer hover:bg-[#111113]/10 transition">
              <span>{lang === 'th' ? 'สีบัตร' : 'Color'}</span>
              <input
                type="color"
                value={
                  currentActiveColor.startsWith('#') &&
                  currentActiveColor.length === 7
                    ? currentActiveColor
                    : '#FFFFFF'
                }
                onChange={(e) => handleColorChange(e.target.value)}
                aria-label={lang === 'th' ? 'เลือกสีบัตร' : 'Pick card color'}
                className="h-5 w-5 rounded-[4px] border-0 bg-transparent cursor-pointer p-0"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#111113] px-3 py-1 text-xs font-semibold text-white cursor-pointer hover:opacity-90 transition">
              <span>
                {lang === 'th' ? '+ เพิ่มลายบัตร' : '+ Card artwork'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleArtworkUpload}
                className="hidden"
              />
            </label>

            {currentActiveArtwork && (
              <button
                type="button"
                onClick={handleClearArtwork}
                className="rounded-[8px] px-2.5 py-1 text-[11px] font-medium text-[#71717A] hover:text-[#111113] hover:bg-[#111113]/5 transition cursor-pointer"
              >
                {lang === 'th' ? 'ลบลาย' : 'Remove'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowInfoTip((prev) => !prev)}
            aria-label={
              lang === 'th'
                ? 'ข้อมูลขนาดไฟล์ลายบัตร'
                : 'Card artwork dimensions info'
            }
            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#111113]/15 text-[11px] font-bold text-[#111113] hover:bg-[#111113]/5 transition cursor-pointer shrink-0"
          >
            i
          </button>
        </div>

        <p className="text-[11px] text-[#71717A] leading-snug">
          {lang === 'th'
            ? 'แนะนำลายบัตร 1011 × 638 px (หรือ 1600 × 1000 px) แนวนอน 1.586:1 / 16:10 ขนาดไม่เกิน 5 MB'
            : 'Recommended artwork: 1011 × 638 px (or 1600 × 1000 px), landscape 1.586:1 / 16:10, max 5 MB.'}
        </p>

        {showInfoTip && (
          <div className="rounded-[10px] bg-[#F7F7F6] border border-[#111113]/8 px-3 py-2 text-[11px] text-[#111113]/85 space-y-0.5">
            <div className="font-semibold">
              {lang === 'th'
                ? 'ขนาดและสัดส่วนไฟล์ภาพลายบัตรที่แนะนำ'
                : 'Recommended Card Artwork Dimensions'}
            </div>
            <div>
              {lang === 'th'
                ? '• ขนาดพิกเซล: 1011 × 638 px หรือ 1600 × 1000 px (ความละเอียดคมชัดระดับ Retina)'
                : '• Pixel size: 1011 × 638 px or 1600 × 1000 px for crisp Retina display'}
            </div>
            <div>
              {lang === 'th'
                ? '• สัดส่วนภาพ: แนวนอนประมาณ 1.586:1 (16:10) เพื่อไม่ให้ลายถูกตัดหรือยืดบิด'
                : '• Aspect ratio: Landscape ~1.586:1 (16:10) to avoid cropping or distortion'}
            </div>
            <div>
              {lang === 'th'
                ? '• ขนาดไฟล์สูงสุด: ไม่เกิน 5 MB (รองรับ PNG, JPG, WEBP)'
                : '• Max file size: Up to 5 MB (PNG, JPG, WEBP)'}
            </div>
          </div>
        )}

        {artworkError && (
          <div className="text-[11px] font-medium text-[#E11D48]">
            {artworkError}
          </div>
        )}
      </div>
    </div>
  );
};