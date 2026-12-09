import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { t } from '../utils/i18n';
import { NavTab } from './Sidebar';
import { SolaceLogo } from './SolaceLogo';

interface MobileNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddModal: () => void;
  avatarUrl?: string;
}

interface ArcMenuItem {
  id: NavTab;
  labelTh: string;
  labelEn: string;
  descTh: string;
  descEn: string;
}

const ARC_MENU_ITEMS: ArcMenuItem[] = [
  {
    id: 'budgets',
    labelTh: 'งบและเป้าหมาย',
    labelEn: 'Budgets & Targets',
    descTh: 'คุมงบรายเดือนและเป้าหมายการออม',
    descEn: 'Monthly caps & savings targets',
  },
  {
    id: 'analytics',
    labelTh: 'วิเคราะห์การเงิน',
    labelEn: 'Analytics',
    descTh: 'กราฟแนวโน้มและสัดส่วนเชิงลึก',
    descEn: 'Trends & spending breakdown',
  },
  {
    id: 'calendar',
    labelTh: 'ปฏิทินรายรับ-จ่าย',
    labelEn: 'Calendar',
    descTh: 'ดูรายการรายวันและวันที่ไม่มียอดจ่าย',
    descEn: 'Daily log & no-spend streaks',
  },
  {
    id: 'accounts',
    labelTh: 'บัญชีและบัตร',
    labelEn: 'Accounts & Cards',
    descTh: 'จัดการยอดเงินและบัตรเครดิต/เดบิต',
    descEn: 'Wallets, bank accounts & cards',
  },
  {
    id: 'settings',
    labelTh: 'ตั้งค่าระบบ',
    labelEn: 'Settings',
    descTh: 'หมวดหมู่ แท็ก สกุลเงิน และสำรองข้อมูล',
    descEn: 'Categories, tags, rates & backup',
  },
  {
    id: 'profile',
    labelTh: 'โปรไฟล์',
    labelEn: 'Profile',
    descTh: 'สลับโปรไฟล์และอัปโหลดรูป Avatar',
    descEn: 'Switch workspace & avatar',
  },
];

function renderPrimaryIcon(
  id: 'overview' | 'transactions' | 'commitments',
  active: boolean
) {
  const stroke = active ? '#18181B' : '#52525B';
  const strokeWidth = active ? '2' : '1.75';

  if (id === 'overview') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-[21px] h-[21px]"
      >
        <path d="M3.5 10.5L12 3.5l8.5 7" />
        <path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10A1.5 1.5 0 0 0 18.5 19V9.5" />
      </svg>
    );
  }

  if (id === 'transactions') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-[21px] h-[21px]"
      >
        <path d="M4.5 7.5h15M15.5 4.5L18.5 7.5l-3 3" />
        <path d="M19.5 16.5h-15M8.5 13.5l-3 3 3 3" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-[21px] h-[21px]"
    >
      <rect x="4" y="4.5" width="16" height="15" rx="3" />
      <path d="M8.5 9.5h7M8.5 14h4.5" />
    </svg>
  );
}

function renderArcIcon(id: NavTab, active: boolean) {
  const stroke = active ? '#FFFFFF' : '#18181B';
  const sw = '1.85';

  switch (id) {
    case 'budgets':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} className="w-5 h-5">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
      );
    case 'analytics':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" className="w-5 h-5">
          <path d="M5 18v-6M10 18V7M15 18v-9M19 18v-4" />
        </svg>
      );
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" className="w-5 h-5">
          <rect x="3.5" y="5" width="17" height="15" rx="3" />
          <path d="M3.5 9.5h17M8 3v3.5M16 3v3.5" />
        </svg>
      );
    case 'accounts':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" className="w-5 h-5">
          <rect x="3" y="5.5" width="18" height="13" rx="3" />
          <path d="M3 10h18" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" className="w-5 h-5">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.5 1.5M16.5 16.5L18 18M18 6l-1.5 1.5M7.5 16.5L6 18" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" className="w-5 h-5">
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 19.5c1.5-3 4-4.2 7-4.2s5.5 1.2 7 4.2" />
        </svg>
      );
  }
}

export const MobileNav: React.FC<MobileNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenAddModal,
  avatarUrl,
}) => {
  const { activeProfile, setLanguage } = useFinance();
  const lang = activeProfile.language;

  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const [arcMenuOpen, setArcMenuOpen] = useState<boolean>(false);

  // ตำแหน่งล้อหมุนโค้งแนวตั้ง (Floating index 0 .. ARC_MENU_ITEMS.length - 1)
  const [wheelPos, setWheelPos] = useState<number>(0);
  const wheelDragStartYRef = useRef<number | null>(null);
  const wheelDragStartPosRef = useRef<number>(0);
  const wheelDidDragRef = useRef<boolean>(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!arcMenuOpen) return;
    const foundIdx = ARC_MENU_ITEMS.findIndex((item) => item.id === activeTab);
    setWheelPos(foundIdx >= 0 ? foundIdx : 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArcMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [arcMenuOpen, activeTab]);

  const handleTapPrimary = (tab: NavTab) => {
    setArcMenuOpen(false);
    onSelectTab(tab);
  };

  const handleTapAdd = () => {
    setArcMenuOpen(false);
    onOpenAddModal();
  };

  const handleToggleMore = () => {
    setArcMenuOpen((prev) => !prev);
  };

  const clampWheel = (val: number) =>
    Math.max(0, Math.min(ARC_MENU_ITEMS.length - 1, val));

  const handleArcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    wheelDragStartYRef.current = e.clientY;
    wheelDragStartPosRef.current = wheelPos;
    wheelDidDragRef.current = false;
  };

  const handleArcPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelDragStartYRef.current === null) return;
    const dy = e.clientY - wheelDragStartYRef.current;
    if (Math.abs(dy) > 6) {
      wheelDidDragRef.current = true;
    }
    const nextPos = clampWheel(wheelDragStartPosRef.current - dy / 64);
    setWheelPos(nextPos);
  };

  const handleArcPointerUp = () => {
    if (wheelDragStartYRef.current === null) return;
    wheelDragStartYRef.current = null;
    setWheelPos((prev) => Math.round(prev));
    window.setTimeout(() => {
      wheelDidDragRef.current = false;
    }, 0);
  };

  const handleArcWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    setWheelPos((prev) => clampWheel(prev + e.deltaY * 0.006));
  };

  const profileInitial = (activeProfile.name || 'S')
    .trim()
    .charAt(0)
    .toUpperCase();

  const isExtraRouteActive = ARC_MENU_ITEMS.some(
    (item) => item.id === activeTab
  );

  const focusedArcIndex = Math.max(
    0,
    Math.min(ARC_MENU_ITEMS.length - 1, Math.round(wheelPos))
  );
  const focusedArcItem = ARC_MENU_ITEMS[focusedArcIndex];

  return (
    <>
      {/* 1. Mobile Freeze Header (แสดงทุกหน้า: โลโก้ silkysolace. ซ้ายบน + Profile Avatar ลอยขวาบน) */}
      <header
        className={`fixed top-0 inset-x-0 z-40 flex md:hidden items-center justify-between px-4 h-[68px] ${
          isScrolled ? 'gf-mobile-header-scrolled' : 'gf-mobile-header-top'
        }`}
      >
        <button
          type="button"
          onClick={() => handleTapPrimary('overview')}
          aria-label="silkysolace. Home"
          className="inline-flex items-center cursor-pointer active:scale-95 transition"
        >
          <SolaceLogo size="sm" />
        </button>

        <button
          type="button"
          onClick={() => handleTapPrimary('profile')}
          aria-label={lang === 'th' ? 'โปรไฟล์' : 'Profile'}
          className={`h-10 w-10 rounded-full bg-white ring-1 ring-[#18181B]/10 shadow-[0_6px_18px_-4px_rgba(24,24,27,0.18)] flex items-center justify-center overflow-hidden cursor-pointer transition active:scale-90 ${
            activeTab === 'profile' ? 'ring-2 ring-[#18181B]' : ''
          }`}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={activeProfile.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-sm text-[#18181B]">{profileInitial}</span>
          )}
        </button>
      </header>

      {/* 2. Mobile 3D Soft Matte Clay Bevel Bottom Navigation (ลอยชิดขอบล่างหน้าจอ) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-[max(6px,env(safe-area-inset-bottom))] inset-x-0 z-40 flex md:hidden justify-center px-3 pointer-events-none"
      >
        <div className="pointer-events-auto w-full max-w-[384px] h-[62px] rounded-full gf-soft-nav-pill px-2 flex items-center justify-between gap-2">
          {/* ปุ่มที่ 1: Overview */}
          <button
            type="button"
            onClick={() => handleTapPrimary('overview')}
            aria-label={t(lang, 'overview')}
            className={`flex-1 h-[46px] flex items-center justify-center cursor-pointer gf-soft-nav-btn ${
              activeTab === 'overview' && !arcMenuOpen
                ? 'gf-soft-nav-btn-active'
                : ''
            }`}
          >
            {renderPrimaryIcon(
              'overview',
              activeTab === 'overview' && !arcMenuOpen
            )}
          </button>

          {/* ปุ่มที่ 2: Transactions */}
          <button
            type="button"
            onClick={() => handleTapPrimary('transactions')}
            aria-label={t(lang, 'transactions')}
            className={`flex-1 h-[46px] flex items-center justify-center cursor-pointer gf-soft-nav-btn ${
              activeTab === 'transactions' && !arcMenuOpen
                ? 'gf-soft-nav-btn-active'
                : ''
            }`}
          >
            {renderPrimaryIcon(
              'transactions',
              activeTab === 'transactions' && !arcMenuOpen
            )}
          </button>

          {/* ปุ่มที่ 3 (ตรงกลาง): + Add Transaction */}
          <button
            type="button"
            onClick={handleTapAdd}
            aria-label={t(lang, 'addTransaction')}
            className="flex-1 h-[46px] flex items-center justify-center cursor-pointer gf-soft-nav-btn text-[#18181B]"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="w-[22px] h-[22px]"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>

          {/* ปุ่มที่ 4: Plans & Bills (Commitments) */}
          <button
            type="button"
            onClick={() => handleTapPrimary('commitments')}
            aria-label={lang === 'th' ? 'หนี้สินและแผนรายจ่าย' : 'Plans & Bills'}
            className={`flex-1 h-[46px] flex items-center justify-center cursor-pointer gf-soft-nav-btn ${
              activeTab === 'commitments' && !arcMenuOpen
                ? 'gf-soft-nav-btn-active'
                : ''
            }`}
          >
            {renderPrimaryIcon(
              'commitments',
              activeTab === 'commitments' && !arcMenuOpen
            )}
          </button>

          {/* ปุ่มที่ 5 (ขวาสุด): ขีด 3 ขีด (≡) เปิดเมนูเพิ่มเติมแบบ Curved Wheel */}
          <button
            type="button"
            onClick={handleToggleMore}
            aria-label={lang === 'th' ? 'เมนูเพิ่มเติม' : 'More Menu'}
            className={`flex-1 h-[46px] flex items-center justify-center cursor-pointer gf-soft-nav-btn ${
              arcMenuOpen || isExtraRouteActive ? 'gf-soft-nav-btn-active' : ''
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke={arcMenuOpen || isExtraRouteActive ? '#18181B' : '#52525B'}
              strokeWidth={arcMenuOpen || isExtraRouteActive ? '2.1' : '1.85'}
              strokeLinecap="round"
              className="w-[21px] h-[21px]"
            >
              <path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15" />
            </svg>
          </button>
        </div>
      </nav>

      {/* 3. Curved Arc Wheel More Menu (เมนูเพิ่มเติม + คำอธิบาย + ปุ่มภาษา ชิดมุมขวาบน) */}
      {arcMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'th' ? 'เมนูเพิ่มเติม' : 'More Menu'}
            onPointerDown={handleArcPointerDown}
            onPointerMove={handleArcPointerMove}
            onPointerUp={handleArcPointerUp}
            onPointerCancel={handleArcPointerUp}
            onWheel={handleArcWheel}
            style={{
              animation:
                'gfArcOverlayFade 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
            }}
            className="fixed inset-0 z-[130] md:hidden bg-[#F3F3F1] text-[#18181B] flex flex-col justify-between overflow-hidden select-none touch-none"
          >
            {/* เส้นโค้งแนวตั้งฝั่งขวา */}
            <svg
              viewBox="0 0 390 844"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <path
                d="M 358 210 Q 252 475 358 750"
                fill="none"
                stroke="#18181B"
                strokeOpacity="0.16"
                strokeWidth="1.4"
              />
            </svg>

            {/* Top Area: ซ้ายเป็นโลโก้ | มุมขวาบนเป็นปุ่มปิด + เมนูเพิ่มเติม + คำอธิบาย + ปุ่มภาษาชิดมุมขวาบน */}
            <div className="relative z-20 flex items-start justify-between gap-3 px-5 pt-[max(1.15rem,env(safe-area-inset-top))]">
              <SolaceLogo size="sm" />

              {/* กลุ่มข้อมูลชิดมุมขวาบน */}
              <div className="flex flex-col items-end text-right space-y-2 max-w-[225px]">
                <button
                  type="button"
                  onClick={() => setArcMenuOpen(false)}
                  aria-label="Close menu"
                  className="h-9 w-9 rounded-full bg-white ring-1 ring-[#18181B]/10 text-xs text-[#18181B] flex items-center justify-center cursor-pointer shadow-2xs shrink-0"
                >
                  ✕
                </button>

                <div className="space-y-0.5 pt-0.5">
                  <h2 className="text-xl text-[#18181B] leading-tight">
                    {lang === 'th' ? 'เมนูเพิ่มเติม' : 'More Menu'}
                  </h2>
                  <p className="text-[11px] text-[#71717A] leading-snug">
                    {lang === 'th'
                      ? 'เลื่อนขึ้น–ลงตามเส้นโค้งเพื่อเลือกหน้า'
                      : 'Swipe along the curve to switch views'}
                  </p>
                </div>

                {/* ปุ่มเปลี่ยนภาษาขนาดเล็ก ไทย / EN ชิดขวาบน */}
                <div className="inline-flex items-center rounded-full bg-white p-0.5 ring-1 ring-[#18181B]/10 shadow-2xs">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLanguage('th');
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                      lang === 'th'
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    ไทย
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLanguage('en');
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                      lang === 'en'
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    EN
                  </button>
                </div>
              </div>
            </div>

            {/* Middle Area: ล้อหมุนโค้งแนวตั้งฝั่งขวา (จัดตำแหน่งใต้ส่วนหัวมุมขวาบนพอดี ไม่ชนกัน) */}
            <div className="relative z-10 flex-1 flex items-center justify-end px-5">
              <div className="relative h-[340px] w-full flex items-center justify-end">
                {ARC_MENU_ITEMS.map((item, idx) => {
                  const offset = idx - wheelPos;
                  const absOff = Math.abs(offset);
                  if (absOff > 2.8) return null;

                  const yPx = offset * 64;
                  const curveBendX = Math.pow(offset, 2) * 10;
                  const isFocused = absOff < 0.45;
                  const scale = isFocused
                    ? 1.05
                    : Math.max(0.84, 1 - absOff * 0.06);
                  const opacity = Math.max(0.28, 1 - absOff * 0.25);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (wheelDidDragRef.current) return;
                        if (isFocused) {
                          onSelectTab(item.id);
                          setArcMenuOpen(false);
                        } else {
                          setWheelPos(idx);
                        }
                      }}
                      style={{
                        transform: `translate3d(${curveBendX.toFixed(
                          1
                        )}px, ${yPx.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`,
                        opacity,
                        transition:
                          wheelDragStartYRef.current !== null
                            ? 'none'
                            : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
                      }}
                      className="absolute right-1 flex items-center gap-3 cursor-pointer text-right"
                    >
                      <span
                        className={`text-xs sm:text-sm whitespace-nowrap transition-colors ${
                          isFocused ? 'text-[#18181B]' : 'text-[#71717A]'
                        }`}
                      >
                        {lang === 'th' ? item.labelTh : item.labelEn}
                      </span>

                      <span
                        className={`flex items-center justify-center rounded-2xl transition-all ${
                          isFocused
                            ? 'h-11 w-13 bg-[#18181B] text-white shadow-[0_10px_22px_-6px_rgba(24,24,27,0.35)]'
                            : 'h-10 w-10 bg-white text-[#18181B] ring-1 ring-[#18181B]/10'
                        }`}
                      >
                        {renderArcIcon(item.id, isFocused)}
                      </span>

                      {/* ขีดบอกตำแหน่งบนเส้นโค้งเมื่อรายการนั้นอยู่ตรงกลาง */}
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-3.5 rounded-full transition-opacity ${
                          isFocused
                            ? 'bg-[#18181B] opacity-100'
                            : 'opacity-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Action Pill: เปิดหน้าที่เลือกอยู่บนล้อโค้ง */}
            <div className="relative z-20 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
              <button
                type="button"
                onClick={() => {
                  if (focusedArcItem) {
                    onSelectTab(focusedArcItem.id);
                  }
                  setArcMenuOpen(false);
                }}
                className="w-full h-12 rounded-full gf-tactile-dark text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {lang === 'th'
                    ? `เปิดหน้า ${focusedArcItem?.labelTh || ''}`
                    : `Open ${focusedArcItem?.labelEn || ''}`}
                </span>
              </button>
            </div>
          </div>,
          document.body
        )}

      <style>{`
        @keyframes gfArcOverlayFade {
          0% {
            opacity: 0;
            transform: translate3d(0, 12px, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
      `}</style>
    </>
  );
};