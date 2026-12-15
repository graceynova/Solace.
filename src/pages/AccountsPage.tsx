import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccountFormModal,
  AccountFormValues,
  CardFormKind,
  LinkableBankOption,
  supportsExpiry,
  supportsLast4,
} from '../components/AccountFormModal';
import { AccountRevenuePie3D } from '../components/AccountRevenuePie3D';
import { MiniCalculatorModal } from '../components/MiniCalculatorModal';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { migrateDataUrlToCloudStorage } from '../lib/cloudStorage';
import { useFinance } from '../store/financeStore';
import { AccountKind, FinanceAccount } from '../types/finance';
import {
  getCardBackgroundStyle,
  normalizeHexColor,
  resolveCardTextColors,
} from '../utils/cardStyle';
import {
  calculateAccountNetWorth,
  calculateLiquidBalanceTotal,
  formatMoney,
  getEffectiveAccountBalance,
  resolveLinkedParentAccount,
} from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

const DEFAULT_FALLBACK_COLORS = [
  '#22C55E',
  '#229A48',
  '#F2762A',
  '#F43F7A',
  '#6366F1',
  '#18181B',
];

const DECK_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function formatCurrencyDisplay(code: string): string {
  const upper = (code || 'THB').toUpperCase();
  if (upper === 'THB') return '฿';
  return upper;
}

function formatCurrencySymbol(code: string): string {
  const upper = (code || 'THB').toUpperCase();
  if (upper === 'THB') return '฿';
  if (upper === 'USD') return '$';
  if (upper === 'EUR') return '€';
  if (upper === 'GBP') return '£';
  return upper;
}

function splitMoneyParts(
  amount: number,
  currency: string,
  locale: string
): { whole: string; fraction: string } {
  const formatted = formatMoney(amount, currency, locale);
  const withoutSymbol = formatted.replace(/^[^\d-]+/, '').trim();
  const dotIdx = withoutSymbol.lastIndexOf('.');
  if (dotIdx !== -1) {
    return {
      whole: withoutSymbol.slice(0, dotIdx),
      fraction: withoutSymbol.slice(dotIdx),
    };
  }
  return {
    whole: withoutSymbol,
    fraction: '.00',
  };
}

function getKindLabel(kindValue: string, lang: 'th' | 'en'): string {
  if (kindValue === 'bank') return lang === 'th' ? 'บัญชีธนาคาร' : 'Bank Account';
  if (kindValue === 'debit_card') return lang === 'th' ? 'บัตรเดบิต' : 'Debit Card';
  if (kindValue === 'credit_card') return lang === 'th' ? 'บัตรเครดิต' : 'Credit Card';
  if (kindValue === 'cash') return lang === 'th' ? 'เงินสด' : 'Cash';
  return lang === 'th' ? 'E-Wallet' : 'E-Wallet';
}

function getSignedCircularOffset(
  index: number,
  activeIndex: number,
  total: number
): number {
  if (total <= 1) return 0;
  let diff = (index - activeIndex + total) % total;
  if (total === 2) {
    return diff === 0 ? 0 : 1;
  }
  if (diff > Math.floor(total / 2)) {
    diff -= total;
  }
  return diff;
}

export const AccountsPage: React.FC = () => {
  const {
    state,
    activeProfile,
    authUserId,
    addAccount,
    updateAccount,
    deleteAccount,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

  const currencies = useMemo(() => {
    const keys = Object.keys(state.exchangeRatesToTHB);
    return keys.includes(baseCurrency) ? keys : [baseCurrency, ...keys];
  }, [state.exchangeRatesToTHB, baseCurrency]);

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const [isSummaryFlipped, setIsSummaryFlipped] = useState<boolean>(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const activeCardId =
    selectedAccountId && profileAccounts.some((a) => a.id === selectedAccountId)
      ? selectedAccountId
      : profileAccounts[0]?.id || '';

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const frontCardHostRef = useRef<HTMLDivElement | null>(null);
  const frontCardTiltRef = useRef<HTMLDivElement | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const isSavingAccountRef = useRef<boolean>(false);

  const [deckMotion, setDeckMotion] = useState<{
    fromId: string;
    toId: string;
    direction: 1 | -1;
    phase: 'swingOut' | 'tuckBack';
  } | null>(null);
  const didSwipeRef = useRef<boolean>(false);
  const swingTimerRef = useRef<number | null>(null);
  const tuckTimerRef = useRef<number | null>(null);

  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);

  const [adjustDeltaStr, setAdjustDeltaStr] = useState<string>('');
  const [adjustCalcOpen, setAdjustCalcOpen] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (swingTimerRef.current !== null) {
        window.clearTimeout(swingTimerRef.current);
      }
      if (tuckTimerRef.current !== null) {
        window.clearTimeout(tuckTimerRef.current);
      }
      if (hoverRafRef.current !== null) {
        window.cancelAnimationFrame(hoverRafRef.current);
      }
    };
  }, []);

  const resetFrontHoverVars = () => {
    if (hoverRafRef.current !== null) {
      window.cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
    const host = frontCardHostRef.current;
    if (host) {
      host.style.setProperty('--rx', '0deg');
      host.style.setProperty('--ry', '0deg');
    }
    if (frontCardTiltRef.current) {
      frontCardTiltRef.current.style.transition =
        'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
  };

  const netWorth = useMemo(
    () =>
      calculateAccountNetWorth(
        state.accounts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB,
        state.debts,
        state.insurances
      ),
    [
      state.accounts,
      activeProfile.id,
      baseCurrency,
      state.exchangeRatesToTHB,
      state.debts,
      state.insurances,
    ]
  );

  const totalLiquidBalance = useMemo(
    () =>
      calculateLiquidBalanceTotal(
        state.accounts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB
      ),
    [state.accounts, activeProfile.id, baseCurrency, state.exchangeRatesToTHB]
  );

  const activeAccountIndex = useMemo(() => {
    if (profileAccounts.length === 0) return -1;
    const found = profileAccounts.findIndex((a) => a.id === activeCardId);
    return found >= 0 ? found : 0;
  }, [profileAccounts, activeCardId]);

  const activeAccount =
    activeAccountIndex >= 0 ? profileAccounts[activeAccountIndex] : undefined;

  const activeLinkedParent = useMemo(() => {
    if (!activeAccount) return undefined;
    return resolveLinkedParentAccount(activeAccount, profileAccounts);
  }, [activeAccount, profileAccounts]);

  const linkableBankAccounts = useMemo<LinkableBankOption[]>(() => {
    return profileAccounts
      .filter(
        (acc) =>
          acc.kind === 'bank' &&
          acc.cardSubKind !== 'debit_card' &&
          !acc.linkedAccountId &&
          acc.id !== editingAccountId
      )
      .map((acc) => ({
        id: acc.id,
        name: acc.name,
        currency: acc.currency,
        balance: acc.balance,
      }));
  }, [profileAccounts, editingAccountId]);

  const modalInitialValues = useMemo<AccountFormValues>(() => {
    if (modalMode === 'edit' && editingAccountId) {
      const target = profileAccounts.find((a) => a.id === editingAccountId);
      if (target) {
        const resolvedKind: CardFormKind = target.cardSubKind || target.kind;
        const effectiveBal = getEffectiveAccountBalance(
          target,
          profileAccounts
        );
        return {
          name: target.name,
          kind: resolvedKind,
          linkedAccountId: target.linkedAccountId || '',
          colorMode: 'solid',
          color: normalizeHexColor(target.accentColor, '#22C55E'),
          color2: normalizeHexColor(target.accentColor2, '#6366F1'),
          color3: normalizeHexColor(target.accentColor3, '#EC4899'),
          gradientAngle:
            typeof target.gradientAngle === 'number' &&
            Number.isFinite(target.gradientAngle)
              ? target.gradientAngle
              : 135,
          textColor: target.textColor || '',
          currency: target.currency,
          balanceStr: String(effectiveBal),
          creditLimitStr: target.creditLimit ? String(target.creditLimit) : '',
          last4: supportsLast4(resolvedKind) ? target.last4 || '' : '',
          expiry: supportsExpiry(resolvedKind) ? target.expiry || '' : '',
          artworkUrl:
            target.iconType === 'custom' && target.iconValue
              ? target.iconValue
              : '',
          bankLogoUrl: target.bankLogoUrl || '',
        };
      }
    }

    return {
      name: '',
      kind: 'bank',
      linkedAccountId: '',
      colorMode: 'solid',
      color: '#22C55E',
      color2: '#6366F1',
      color3: '#EC4899',
      gradientAngle: 135,
      textColor: '',
      currency: baseCurrency,
      balanceStr: '0',
      creditLimitStr: '',
      last4: '',
      expiry: '',
      artworkUrl: '',
      bankLogoUrl: '',
    };
  }, [modalMode, editingAccountId, profileAccounts, baseCurrency]);

  const triggerDeckSwitch = (targetId: string, explicitDirection?: 1 | -1) => {
    if (!activeAccount || profileAccounts.length <= 1) {
      setSelectedAccountId(targetId);
      return;
    }
    if (targetId === activeAccount.id) return;

    if (swingTimerRef.current !== null) {
      window.clearTimeout(swingTimerRef.current);
    }
    if (tuckTimerRef.current !== null) {
      window.clearTimeout(tuckTimerRef.current);
    }

    const targetIndex = profileAccounts.findIndex((a) => a.id === targetId);
    const rel =
      targetIndex >= 0
        ? getSignedCircularOffset(
            targetIndex,
            activeAccountIndex,
            profileAccounts.length
          )
        : 1;
    const direction: 1 | -1 = explicitDirection ?? (rel < 0 ? -1 : 1);
    const fromId = activeAccount.id;

    setDragOffset({ x: 0, y: 0 });
    resetFrontHoverVars();
    setDeckMotion({
      fromId,
      toId: targetId,
      direction,
      phase: 'swingOut',
    });

    swingTimerRef.current = window.setTimeout(() => {
      setSelectedAccountId(targetId);
      setDeckMotion({
        fromId,
        toId: targetId,
        direction,
        phase: 'tuckBack',
      });
    }, 280);

    tuckTimerRef.current = window.setTimeout(() => {
      setDeckMotion(null);
    }, 820);
  };

  const cycleDeck = (step: 1 | -1) => {
    if (profileAccounts.length <= 1 || activeAccountIndex < 0) return;
    const nextIndex =
      (activeAccountIndex + step + profileAccounts.length) %
      profileAccounts.length;
    triggerDeckSwitch(profileAccounts[nextIndex].id, step);
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (profileAccounts.length <= 1 || deckMotion !== null) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    didSwipeRef.current = false;
    resetFrontHoverVars();
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 8) {
        didSwipeRef.current = true;
      }
      setDragOffset({ x: dx * 0.75, y: dy * 0.15 });
      return;
    }

    if (
      e.pointerType !== 'mouse' ||
      (typeof window !== 'undefined' && window.innerWidth < 768)
    ) {
      return;
    }

    if (deckMotion !== null) return;
    const host = frontCardHostRef.current;
    if (!host) return;

    const clientX = e.clientX;
    const clientY = e.clientY;

    if (hoverRafRef.current !== null) {
      window.cancelAnimationFrame(hoverRafRef.current);
    }

    hoverRafRef.current = window.requestAnimationFrame(() => {
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - ny) * 10;
      const ry = (nx - 0.5) * 12;

      host.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      host.style.setProperty('--ry', `${ry.toFixed(2)}deg`);

      if (frontCardTiltRef.current) {
        frontCardTiltRef.current.style.transition =
          'transform 70ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
    });
  };

  const handleCardPointerLeave = () => {
    resetFrontHoverVars();
  };

  const handleCardPointerUp = () => {
    if (!dragStartRef.current) return;
    const currentX = dragOffset.x;
    dragStartRef.current = null;
    setDragOffset({ x: 0, y: 0 });

    if (Math.abs(currentX) >= 36) {
      cycleDeck(currentX < 0 ? 1 : -1);
    }

    window.setTimeout(() => {
      didSwipeRef.current = false;
    }, 0);
  };

  const handleOpenAddModal = () => {
    setEditingAccountId(null);
    setModalMode('add');
  };

  const handleOpenEditModal = (acc: FinanceAccount) => {
    setEditingAccountId(acc.id);
    setModalMode('edit');
  };

  const handleCloseModal = () => {
    setModalMode(null);
    setEditingAccountId(null);
  };

  // บีบอัดรูปพื้นหลังบัตร (720px) และโลโก้ธนาคาร (160px) อัตโนมัติแล้วอัปโหลดขึ้น Supabase Storage
  const handleModalSubmit = async (values: AccountFormValues) => {
    if (isSavingAccountRef.current) return;
    isSavingAccountRef.current = true;

    try {
      const storedKind: AccountKind =
        values.kind === 'debit_card' ? 'bank' : values.kind;
      const linkedId =
        values.kind === 'debit_card' && values.linkedAccountId
          ? values.linkedAccountId
          : undefined;
      const linkedBank = linkedId
        ? profileAccounts.find((a) => a.id === linkedId)
        : undefined;

      const parsedBalance = linkedBank
        ? linkedBank.balance
        : Number(values.balanceStr);
      const resolvedCurrency = linkedBank
        ? linkedBank.currency
        : values.currency;
      const parsedLimit = Number(values.creditLimitStr);
      const cleanLast4 = supportsLast4(values.kind)
        ? values.last4.replace(/\D/g, '').slice(0, 4) || undefined
        : undefined;
      const cleanExpiry = supportsExpiry(values.kind)
        ? values.expiry.trim() || undefined
        : undefined;

      let resolvedArtworkUrl = (values.artworkUrl || '').trim();
      if (resolvedArtworkUrl.startsWith('data:image/')) {
        resolvedArtworkUrl = await migrateDataUrlToCloudStorage({
          userId: authUserId,
          dataUrl: resolvedArtworkUrl,
          folder: 'cards',
          preset: 'card_artwork',
          fixedName: editingAccountId ? `card_${editingAccountId}` : undefined,
        });
      }

      let resolvedBankLogoUrl = (values.bankLogoUrl || '').trim();
      if (resolvedBankLogoUrl.startsWith('data:image/')) {
        resolvedBankLogoUrl = await migrateDataUrlToCloudStorage({
          userId: authUserId,
          dataUrl: resolvedBankLogoUrl,
          folder: 'icons',
          preset: 'icon',
          fixedName: editingAccountId
            ? `banklogo_${editingAccountId}`
            : undefined,
        });
      }

      const cleanBankLogo = resolvedBankLogoUrl || undefined;

      if (modalMode === 'edit' && editingAccountId) {
        updateAccount(editingAccountId, {
          name: values.name,
          kind: storedKind,
          cardSubKind: values.kind,
          linkedAccountId: linkedId,
          colorMode: 'solid',
          accentColor: values.color,
          accentColor2: values.color2,
          accentColor3: values.color3,
          gradientAngle: values.gradientAngle,
          textColor: values.textColor || undefined,
          last4: cleanLast4,
          expiry: cleanExpiry,
          currency: resolvedCurrency,
          bankLogoUrl: cleanBankLogo,
          ...(Number.isFinite(parsedBalance) ? { balance: parsedBalance } : {}),
          ...(values.kind === 'credit_card' &&
          Number.isFinite(parsedLimit) &&
          parsedLimit >= 0
            ? { creditLimit: parsedLimit }
            : values.kind !== 'credit_card'
              ? { creditLimit: undefined }
              : {}),
          iconType: resolvedArtworkUrl ? 'custom' : 'preset',
          iconValue: resolvedArtworkUrl || storedKind,
        });
      } else {
        const hasLimit =
          values.kind === 'credit_card' &&
          Number.isFinite(parsedLimit) &&
          parsedLimit > 0;

        const payload: Omit<FinanceAccount, 'id' | 'profileId'> = {
          name: values.name,
          kind: storedKind,
          cardSubKind: values.kind,
          linkedAccountId: linkedId,
          colorMode: 'solid',
          accentColor: values.color,
          accentColor2: values.color2,
          accentColor3: values.color3,
          gradientAngle: values.gradientAngle,
          textColor: values.textColor || undefined,
          last4: cleanLast4,
          expiry: cleanExpiry,
          currency: resolvedCurrency,
          balance: Number.isFinite(parsedBalance) ? parsedBalance : 0,
          archived: false,
          iconType: resolvedArtworkUrl ? 'custom' : 'preset',
          iconValue: resolvedArtworkUrl || storedKind,
          bankLogoUrl: cleanBankLogo,
          ...(hasLimit ? { creditLimit: parsedLimit } : {}),
        };

        addAccount(payload);
      }

      handleCloseModal();
    } finally {
      isSavingAccountRef.current = false;
    }
  };

  const handleApplyAdjust = (sign: 1 | -1) => {
    if (!activeAccount) return;
    const amt = Number(adjustDeltaStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setAdjustCalcOpen(true);
      return;
    }
    const currentEffectiveBal = getEffectiveAccountBalance(
      activeAccount,
      profileAccounts
    );
    updateAccount(activeAccount.id, {
      balance: currentEffectiveBal + sign * amt,
    });
    setAdjustDeltaStr('');
  };

  return (
    <div className="space-y-6 pb-28 lg:pb-8">
      {/* Header + 3D Flippable Summary Card */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {t(lang, 'accounts')}
            </h1>
            <p className="text-sm text-[#71717A] mt-0.5">
              {t(lang, 'accountsSubtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsSummaryFlipped((prev) => !prev)}
            aria-label={
              isSummaryFlipped
                ? lang === 'th'
                  ? 'กดเพื่อพลิกกลับไปดูยอดคงเหลือรวม'
                  : 'Flip to Total Balance'
                : lang === 'th'
                  ? 'กดเพื่อพลิกดูมูลค่าสุทธิรวม'
                  : 'Flip to Total Net Worth'
            }
            style={{ perspective: '1000px' }}
            className="inline-grid shrink-0 text-left cursor-pointer select-none focus:outline-none group tabular-nums"
          >
            <div
              style={{
                transformStyle: 'preserve-3d',
                transform: isSummaryFlipped
                  ? 'rotateY(180deg)'
                  : 'rotateY(0deg)',
                transition: `transform 520ms ${DECK_EASING}`,
              }}
              className="grid"
            >
              {/* ด้านหน้า (Front): Total Balance */}
              <div
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  pointerEvents: isSummaryFlipped ? 'none' : 'auto',
                }}
                className="col-start-1 row-start-1 rounded-2xl bg-[#F7F7F6] group-hover:bg-[#EFEFEE] ring-1 ring-[#18181B]/8 px-4 py-2.5 flex flex-col justify-center transition-colors"
              >
                <div className="flex items-center justify-between gap-3 text-xs text-[#71717A] whitespace-nowrap">
                  <span>
                    {lang === 'th' ? 'ยอดคงเหลือรวม' : 'Total Balance'}
                  </span>
                  <span className="text-[11px] opacity-70">⇄</span>
                </div>
                <div className="text-xl text-[#18181B] whitespace-nowrap">
                  {formatMoney(totalLiquidBalance.total, baseCurrency, locale)}
                </div>
              </div>

              {/* ด้านหลัง (Back): Total Net Worth */}
              <div
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                  pointerEvents: isSummaryFlipped ? 'auto' : 'none',
                }}
                className="col-start-1 row-start-1 rounded-2xl bg-[#18181B] text-white ring-1 ring-[#18181B] px-4 py-2.5 flex flex-col justify-center"
              >
                <div className="flex items-center justify-between gap-3 text-xs text-white/75 whitespace-nowrap">
                  <span>{t(lang, 'netWorthTitle')}</span>
                  <span className="text-[11px] opacity-80">⇄</span>
                </div>
                <div className="text-xl text-white whitespace-nowrap">
                  {formatMoney(netWorth, baseCurrency, locale)}
                </div>
              </div>
            </div>
          </button>
        </div>
      </SmoothReveal>

      {/* Section 1: การ์ดบัญชีและบัตรแบบรวมเป็นหนึ่งเดียว */}
      <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-5 overflow-x-clip">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#18181B]/6">
            <div>
              <h2 className="text-base sm:text-lg text-[#18181B]">
                {lang === 'th'
                  ? 'กระเป๋าเงินและบัตรของคุณ'
                  : 'My Cards & Accounts'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? `ทั้งหมด ${profileAccounts.length} บัญชี/บัตร · กดหรือปัดเพื่อสลับบัตร`
                  : `${profileAccounts.length} active accounts · Click or swipe to switch`}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="rounded-xl gf-tactile-dark px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>+</span>
              <span>{lang === 'th' ? 'เพิ่มบัตร / บัญชี' : 'Add new card'}</span>
            </button>
          </div>

          {activeAccount ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* ฝั่งซ้าย: ปึกบัตร 3D Deck + ลูกศรซ้าย/ขวา */}
              <div className="lg:col-span-6">
                <div className="relative flex items-center justify-center py-2">
                  {profileAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => cycleDeck(-1)}
                      aria-label={lang === 'th' ? 'บัตรก่อนหน้า' : 'Previous card'}
                      className="z-50 mr-2 sm:mr-3 h-8 w-8 rounded-full gf-tactile-light flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <span className="text-sm leading-none">&lsaquo;</span>
                    </button>
                  )}

                  <div className="relative w-full max-w-[380px] aspect-[1.586/1] overflow-visible">
                    {profileAccounts.map((acc, idx) => {
                      const rel = getSignedCircularOffset(
                        idx,
                        activeAccountIndex,
                        profileAccounts.length
                      );
                      const absRel = Math.abs(rel);
                      const isFront = acc.id === activeAccount.id;
                      const isSwingingOut =
                        deckMotion?.phase === 'swingOut' &&
                        deckMotion.fromId === acc.id;
                      const isIncomingNext =
                        deckMotion?.phase === 'swingOut' &&
                        deckMotion.toId === acc.id;
                      const isTuckingBack =
                        deckMotion?.phase === 'tuckBack' &&
                        deckMotion.fromId === acc.id;

                      const effectiveKind: CardFormKind =
                        acc.cardSubKind || acc.kind;
                      const showLast4OnCard =
                        supportsLast4(effectiveKind) && Boolean(acc.last4);
                      const showExpiryOnCard =
                        supportsExpiry(effectiveKind) && Boolean(acc.expiry);

                      const fallbackColor =
                        DEFAULT_FALLBACK_COLORS[
                          idx % DEFAULT_FALLBACK_COLORS.length
                        ];
                      const artUrl =
                        acc.iconType === 'custom' && acc.iconValue
                          ? acc.iconValue
                          : '';

                      const cardBgStyle = getCardBackgroundStyle(
                        {
                          colorMode: 'solid',
                          accentColor: acc.accentColor,
                          artworkUrl: artUrl,
                          fallbackColor,
                        },
                        [0, 0]
                      );

                      const textColors = resolveCardTextColors({
                        colorMode: 'solid',
                        accentColor: acc.accentColor,
                        textColor: acc.textColor,
                        artworkUrl: artUrl,
                        fallbackColor,
                      });

                      const effectiveBal = getEffectiveAccountBalance(
                        acc,
                        profileAccounts
                      );
                      const sym = formatCurrencySymbol(acc.currency);
                      const parts = splitMoneyParts(
                        effectiveBal,
                        acc.currency,
                        locale
                      );
                      const showChipAndNetwork = supportsExpiry(effectiveKind);

                      let tx = '0px';
                      let ty = 0;
                      let rotY = 0;
                      let rotZ = 0;
                      let scale = 1;
                      let zIndex = 30 - absRel * 5;
                      let opacity = absRel > 2 ? 0 : 1;

                      if (isSwingingOut && deckMotion) {
                        const d = deckMotion.direction;
                        tx = `${-64 * d}%`;
                        ty = -6;
                        rotY = 6 * d;
                        rotZ = -4 * d;
                        scale = 0.96;
                        zIndex = 45;
                        opacity = 1;
                      } else if (isIncomingNext && deckMotion) {
                        const d = deckMotion.direction;
                        tx = `${10 * d}%`;
                        ty = 0;
                        rotZ = 1.5 * d;
                        scale = 0.98;
                        zIndex = 38;
                        opacity = 1;
                      } else if (isFront) {
                        tx = `${dragOffset.x}px`;
                        ty = dragOffset.y;
                        rotZ = Math.max(-5, Math.min(5, dragOffset.x * 0.02));
                        scale = 1;
                        zIndex = 35;
                        opacity = 1;
                      } else {
                        const clampedDepth = Math.min(absRel, 2);
                        const sideSign = rel >= 0 ? 1 : -1;
                        tx = `${sideSign * (clampedDepth === 1 ? 14 : 26)}px`;
                        ty = clampedDepth * 2;
                        rotZ = sideSign * (clampedDepth === 1 ? 2.2 : 4.2);
                        scale = clampedDepth === 1 ? 0.94 : 0.88;
                        zIndex = isTuckingBack ? 24 : 28 - clampedDepth * 6;
                        opacity = absRel > 2 ? 0 : 1;
                      }

                      const durationMs = isSwingingOut ? 300 : 540;

                      return (
                        <div
                          key={acc.id}
                          ref={isFront ? frontCardHostRef : undefined}
                          role="button"
                          tabIndex={isFront ? 0 : -1}
                          aria-label={
                            isFront
                              ? lang === 'th'
                                ? `บัตร ${acc.name} กดหรือปัดเพื่อสลับบัตร`
                                : `${acc.name} card, click or swipe to switch`
                              : lang === 'th'
                                ? `เลือกบัตร ${acc.name}`
                                : `Select ${acc.name}`
                          }
                          onPointerDown={
                            isFront ? handleCardPointerDown : undefined
                          }
                          onPointerMove={
                            isFront ? handleCardPointerMove : undefined
                          }
                          onPointerLeave={
                            isFront ? handleCardPointerLeave : undefined
                          }
                          onPointerUp={
                            isFront ? handleCardPointerUp : undefined
                          }
                          onPointerCancel={
                            isFront ? handleCardPointerUp : undefined
                          }
                          onClick={() => {
                            if (isFront) {
                              if (didSwipeRef.current) return;
                              cycleDeck(1);
                            } else {
                              triggerDeckSwitch(acc.id, rel < 0 ? -1 : 1);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (!isFront) return;
                            if (
                              e.key === 'ArrowRight' ||
                              e.key === ' ' ||
                              e.key === 'Enter'
                            ) {
                              e.preventDefault();
                              cycleDeck(1);
                            } else if (e.key === 'ArrowLeft') {
                              e.preventDefault();
                              cycleDeck(-1);
                            }
                          }}
                          style={
                            {
                              zIndex,
                              opacity,
                              pointerEvents: absRel > 2 ? 'none' : 'auto',
                              perspective: '1100px',
                              transform: `translate3d(${tx}, ${ty}px, 0) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale})`,
                              transition:
                                isFront && dragStartRef.current
                                  ? 'none'
                                  : `transform ${durationMs}ms ${DECK_EASING}, opacity 320ms ${DECK_EASING}`,
                              '--rx': '0deg',
                              '--ry': '0deg',
                            } as React.CSSProperties
                          }
                          className="absolute inset-0 w-full h-full cursor-pointer select-none touch-pan-y will-change-transform"
                        >
                          <div
                            ref={isFront ? frontCardTiltRef : undefined}
                            style={{
                              ...cardBgStyle,
                              transform: isFront
                                ? 'rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))'
                                : 'none',
                              transition:
                                'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                            className={`relative w-full h-full rounded-[18px] p-4 sm:p-6 flex flex-col justify-between ring-1 ring-[#18181B]/10 ${
                              artUrl ? 'shadow-sm' : 'shadow-md'
                            } overflow-hidden`}
                          >
                            <div className="relative z-10 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p
                                  style={{ color: textColors.primary }}
                                  className="text-sm sm:text-xl tracking-tight truncate leading-snug"
                                >
                                  {acc.name}
                                </p>
                                <p
                                  style={{ color: textColors.secondary }}
                                  className="text-[11px] sm:text-sm mt-0.5 truncate"
                                >
                                  {getKindLabel(effectiveKind, lang)}
                                </p>
                              </div>

                              {showChipAndNetwork && (
                                <div className="h-6 w-8 sm:h-8 sm:w-11 rounded-[5px] sm:rounded-[6px] bg-gradient-to-br from-[#F3F4F6] via-[#D1D5DB] to-[#9CA3AF] ring-1 ring-black/20 p-0.5 sm:p-1 grid grid-cols-2 gap-0.5 shrink-0">
                                  <div className="rounded-[2px] border border-black/25" />
                                  <div className="rounded-[2px] border border-black/25" />
                                </div>
                              )}
                            </div>

                            <div className="relative z-10 my-auto">
                              <div
                                style={{ color: textColors.primary }}
                                className="text-[22px] sm:text-4xl tracking-tight tabular-nums leading-none truncate"
                              >
                                <span className="mr-1">{sym}</span>
                                <span>{parts.whole}</span>
                                <span
                                  style={{ color: textColors.muted }}
                                  className="text-sm sm:text-2xl"
                                >
                                  {parts.fraction}
                                </span>
                              </div>
                            </div>

                            <div
                              style={{ color: textColors.secondary }}
                              className="relative z-10 flex items-center justify-between text-[11px] sm:text-sm tabular-nums"
                            >
                              <div className="flex items-center gap-3">
                                {showLast4OnCard && <span>*{acc.last4}</span>}
                                {showExpiryOnCard && <span>{acc.expiry}</span>}
                              </div>
                              <span className="text-[11px] sm:text-sm tracking-wider uppercase">
                                {effectiveKind === 'credit_card'
                                  ? 'CREDIT'
                                  : effectiveKind === 'debit_card'
                                    ? 'DEBIT'
                                    : formatCurrencyDisplay(acc.currency)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {profileAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => cycleDeck(1)}
                      aria-label={lang === 'th' ? 'บัตรถัดไป' : 'Next card'}
                      className="z-50 ml-2 sm:ml-3 h-8 w-8 rounded-full gf-tactile-light flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <span className="text-sm leading-none">&rsaquo;</span>
                    </button>
                  )}
                </div>
              </div>

              {/* ฝั่งขวา: ข้อมูลสรุป + ปรับยอดด้วย Mini Calculator + ปุ่ม Edit/Delete */}
              <div className="lg:col-span-6 space-y-4">
                {profileAccounts.length > 1 && (
                  <div className="hidden md:flex flex-wrap items-center gap-2">
                    {profileAccounts.map((acc) => {
                      const isCurrent = activeAccount.id === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => triggerDeckSwitch(acc.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs cursor-pointer ${
                            isCurrent
                              ? 'gf-tactile-dark'
                              : 'gf-tactile-light text-[#71717A] hover:text-[#18181B]'
                          }`}
                        >
                          {acc.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/6 p-4 space-y-2.5 text-sm tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'ประเภท' : 'Type'}
                    </span>
                    <span className="text-[#18181B]">
                      {getKindLabel(
                        activeAccount.cardSubKind || activeAccount.kind,
                        lang
                      )}
                    </span>
                  </div>

                  {activeLinkedParent && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#71717A]">
                        {lang === 'th'
                          ? 'เชื่อมกับบัญชีธนาคาร'
                          : 'Linked Bank Account'}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs text-[#15803D] ring-1 ring-[#18181B]/8 truncate max-w-52">
                        ⇄ {activeLinkedParent.name}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-[#71717A]">
                      {lang === 'th' ? 'สกุลเงิน (Currency)' : 'Currency'}
                    </span>
                    <span className="text-[#18181B]">
                      {formatCurrencyDisplay(activeAccount.currency)}
                    </span>
                  </div>

                  {activeAccount.kind === 'credit_card' && (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-[#71717A]">
                          {lang === 'th'
                            ? 'วงเงินบัตร (Credit limit)'
                            : 'Credit limit'}
                        </span>
                        <span className="text-[#18181B]">
                          {formatMoney(
                            activeAccount.creditLimit || 0,
                            activeAccount.currency,
                            locale
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#71717A]">
                          {lang === 'th'
                            ? 'ใช้ไปแล้ว (Credit used)'
                            : 'Credit used'}
                        </span>
                        <span className="text-[#18181B]">
                          {formatMoney(
                            activeAccount.balance,
                            activeAccount.currency,
                            locale
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* ปรับยอดเงินด่วนด้วย Mini Calculator + ปุ่ม Edit / Delete */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAdjustCalcOpen(true)}
                      className="min-w-[116px] rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-left text-xs tabular-nums ring-1 ring-[#18181B]/10 transition cursor-pointer flex items-center justify-between gap-2"
                    >
                      <span
                        className={
                          adjustDeltaStr ? 'text-[#18181B]' : 'text-[#71717A]'
                        }
                      >
                        {adjustDeltaStr
                          ? Number(adjustDeltaStr).toLocaleString('en-US', {
                              maximumFractionDigits: 2,
                            })
                          : lang === 'th'
                            ? 'ยอดปรับ'
                            : 'Amount'}
                      </span>
                      <span className="text-[10px] text-[#71717A]">⌨</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleApplyAdjust(1)}
                      aria-label={lang === 'th' ? 'เพิ่มยอดเงิน' : 'Add amount'}
                      className="h-8 w-8 rounded-xl bg-transparent hover:bg-[#18181B]/8 text-[#18181B] ring-1 ring-[#18181B]/15 flex items-center justify-center text-sm transition cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyAdjust(-1)}
                      aria-label={
                        lang === 'th' ? 'หักยอดเงิน' : 'Subtract amount'
                      }
                      className="h-8 w-8 rounded-xl bg-transparent hover:bg-[#18181B]/8 text-[#18181B] ring-1 ring-[#18181B]/15 flex items-center justify-center text-sm transition cursor-pointer"
                    >
                      -
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(activeAccount)}
                      className="rounded-xl gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไขบัตร' : 'Edit Card'}
                    </button>
                    {profileAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteAccount(activeAccount.id)}
                        className="rounded-xl px-3 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] hover:bg-[#18181B]/5 transition cursor-pointer"
                      >
                        {t(lang, 'deleteBtn')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F7F7F6] p-8 text-center space-y-3">
              <p className="text-sm text-[#71717A]">
                {lang === 'th'
                  ? 'ยังไม่มีบัตรหรือบัญชีในโปรไฟล์นี้'
                  : 'No cards or accounts in this profile yet.'}
              </p>
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="rounded-xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
              >
                + {lang === 'th' ? 'เพิ่มบัตรใบแรก' : 'Add your first card'}
              </button>
            </div>
          )}
        </div>
      </SmoothReveal>

      {/* Section 2: 3D Pie / Donut Chart */}
      <SmoothReveal delayMs={getStaggerDelay(2)} immediate>
        <AccountRevenuePie3D
          selectedAccountId={activeAccount?.id || ''}
          selectedAccountName={activeAccount?.name || ''}
        />
      </SmoothReveal>

      {/* Pop-up Modal สำหรับเพิ่มและปรับแต่งบัตร */}
      <AccountFormModal
        isOpen={modalMode !== null}
        mode={modalMode || 'add'}
        lang={lang}
        currencies={currencies}
        bankAccounts={linkableBankAccounts}
        initialValues={modalInitialValues}
        onClose={handleCloseModal}
        onSubmit={(vals) => {
          void handleModalSubmit(vals);
        }}
      />

      {/* Mini Calculator สำหรับช่องปรับยอดเงินด่วน */}
      <MiniCalculatorModal
        open={adjustCalcOpen}
        title={lang === 'th' ? 'กรอกยอดที่ต้องการปรับ' : 'Adjust Balance Amount'}
        subtitle={activeAccount?.name}
        initialValue={adjustDeltaStr}
        currency={activeAccount?.currency || baseCurrency}
        lang={lang}
        onConfirm={(val) => setAdjustDeltaStr(String(val))}
        onClose={() => setAdjustCalcOpen(false)}
      />
    </div>
  );
};