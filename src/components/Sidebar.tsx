import React, { useEffect, useState } from 'react';
import {
  loadCutoutAvatars,
  loadProfileAvatars,
  PROFILE_AVATARS_STORAGE_KEY,
} from '../pages/ProfilePage';
import { useFinance } from '../store/financeStore';
import { t } from '../utils/i18n';

export type NavTab =
  | 'overview'
  | 'transactions'
  | 'commitments'
  | 'budgets'
  | 'analytics'
  | 'calendar'
  | 'accounts'
  | 'settings'
  | 'profile';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddModal: () => void;
  onOpenAuthModal?: () => void;
  isSignedIn?: boolean;
  userEmail?: string | null;
  cutoutAvatarUrl?: string;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  labelTh: string;
  labelEn: string;
}> = [
  { id: 'overview', labelTh: 'ภาพรวม', labelEn: 'Overview' },
  { id: 'transactions', labelTh: 'รายการธุรกรรม', labelEn: 'Transactions' },
  {
    id: 'commitments',
    labelTh: 'หนี้สินและแผนรายจ่าย',
    labelEn: 'Plans & Bills',
  },
  { id: 'budgets', labelTh: 'งบและเป้าหมาย', labelEn: 'Budgets' },
  { id: 'analytics', labelTh: 'วิเคราะห์การเงิน', labelEn: 'Analytics' },
  { id: 'calendar', labelTh: 'ปฏิทิน', labelEn: 'Calendar' },
  { id: 'accounts', labelTh: 'บัญชีและบัตร', labelEn: 'Accounts' },
  { id: 'settings', labelTh: 'ตั้งค่า', labelEn: 'Settings' },
  { id: 'profile', labelTh: 'โปรไฟล์', labelEn: 'Profile' },
];

// รายการเมนูสำหรับแถบ iPad (แสดงเฉพาะไอคอน และซ่อนเมนู Profile ออกเพราะมี Avatar ลอยอยู่ด้านบนแล้ว)
const IPAD_RAIL_ITEMS = NAV_ITEMS.filter((item) => item.id !== 'profile');

function getSidebarLabel(
  item: { id: NavTab; labelTh: string; labelEn: string },
  lang: 'th' | 'en'
): string {
  if (item.id === 'commitments') {
    return lang === 'th' ? item.labelTh : item.labelEn;
  }
  if (item.id === 'profile') {
    return lang === 'th' ? 'โปรไฟล์' : 'Profile';
  }
  return t(lang, item.id as any);
}

function renderProfileIcon(stroke: string) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth="1.8"
      className="w-[18px] h-[18px] shrink-0"
      aria-hidden="true"
    >
      <circle cx="12" cy="8.25" r="3.5" />
      <path
        d="M4.75 19.75c1.6-3 4.2-4.25 7.25-4.25s5.65 1.25 7.25 4.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

function renderLoginIcon(stroke: string) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth="1.8"
      className="w-[18px] h-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 17l5-5-5-5M15 12H3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function renderNavIcon(id: NavTab, active: boolean) {
  const stroke = active ? '#18181B' : '#52525B';
  const strokeWidth = active ? '2' : '1.8';

  switch (id) {
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.75" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.75" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.75" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.75" />
        </svg>
      );
    case 'transactions':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <path d="M5 7.5h14M15.5 4.5L19 7.5l-3.5 3M19 16.5H5M8.5 13.5L5 16.5l3.5 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'commitments':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8.5 9.5h7M8.5 14.5h4.5" strokeLinecap="round" />
        </svg>
      );
    case 'budgets':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <circle cx="12" cy="12" r="8.25" />
          <path d="M12 7.5v4.75l3 1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'analytics':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <path d="M5.5 18.5V12M12 18.5V5.5M18.5 18.5V9.5" strokeLinecap="round" />
        </svg>
      );
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <rect x="3.75" y="5" width="16.5" height="15.25" rx="2.25" />
          <path d="M3.75 9.75h16.5M8.25 3v3.5M15.75 3v3.5" strokeLinecap="round" />
        </svg>
      );
    case 'accounts':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <rect x="3" y="5.5" width="18" height="13" rx="2.25" />
          <path d="M3 10.25h18" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v2.25M12 18.75V21M3 12h2.25M18.75 12H21M5.64 5.64l1.6 1.6M16.76 16.76l1.6 1.6M18.36 5.64l-1.6 1.6M7.24 16.76l-1.6 1.6" strokeLinecap="round" />
        </svg>
      );
    case 'profile':
      return renderProfileIcon(stroke);
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenAddModal,
  onOpenAuthModal,
  isSignedIn = false,
  cutoutAvatarUrl,
}) => {
  const { activeProfile, isAuthenticated, setLanguage } = useFinance();
  const [collapsed, setCollapsed] = useState(false);
  const [avatars, setAvatars] = useState<Record<string, string>>(() =>
    loadProfileAvatars()
  );
  const [cutoutAvatars, setCutoutAvatars] = useState<Record<string, string>>(
    () => loadCutoutAvatars()
  );

  const lang = activeProfile.language;
  const loggedIn = isSignedIn && isAuthenticated;
  const activeAvatar = loggedIn
    ? avatars[activeProfile.id] || activeProfile.avatarUrl || ''
    : '';
  const resolvedCutoutAvatar = loggedIn
    ? cutoutAvatarUrl ||
      activeProfile.cutoutAvatarUrl ||
      cutoutAvatars[activeProfile.id] ||
      ''
    : '';

  const profileInitial = loggedIn
    ? (activeProfile.name || 'S').trim().charAt(0).toUpperCase()
    : '?';

  const displayProfileName = loggedIn
    ? activeProfile.name
    : lang === 'th'
      ? 'ยังไม่ทราบผู้ใช้งาน'
      : 'Unknown User';

  const displayProfileSub = loggedIn
    ? activeProfile.baseCurrency === 'THB'
      ? '฿ (THB)'
      : activeProfile.baseCurrency
    : lang === 'th'
      ? 'ยังไม่ได้เข้าสู่ระบบ'
      : 'Not signed in';

  useEffect(() => {
    const syncAllAvatars = () => {
      setAvatars(loadProfileAvatars());
      setCutoutAvatars(loadCutoutAvatars());
    };
    window.addEventListener('storage', syncAllAvatars);
    window.addEventListener('gf-profile-avatars-updated', syncAllAvatars);
    window.addEventListener('gf-cutout-avatars-updated', syncAllAvatars);
    return () => {
      window.removeEventListener('storage', syncAllAvatars);
      window.removeEventListener('gf-profile-avatars-updated', syncAllAvatars);
      window.removeEventListener('gf-cutout-avatars-updated', syncAllAvatars);
    };
  }, [activeProfile.id, PROFILE_AVATARS_STORAGE_KEY]);

  const handleProfileClick = () => {
    if (!loggedIn && onOpenAuthModal) {
      onOpenAuthModal();
      return;
    }
    onSelectTab('profile');
  };

  return (
    <>
      {/* ==================== 1. iPad Navigation: Floating Cutout PNG Avatar + Soft Surface Round Card (768px - 1279px) ==================== */}
      <aside
        aria-label="iPad Navigation"
        className="hidden md:flex xl:hidden flex-col items-center gap-3 shrink-0 self-start sticky top-4 mb-4 ml-4 select-none z-30"
      >
        {/* Cutout PNG Avatar ลอยได้ด้านบน */}
        <button
          type="button"
          onClick={handleProfileClick}
          title={displayProfileName}
          aria-label={displayProfileName}
          className="h-14 w-14 flex items-center justify-center bg-transparent hover:scale-105 active:scale-95 transition cursor-pointer shrink-0"
        >
          {resolvedCutoutAvatar ? (
            <img
              src={resolvedCutoutAvatar}
              alt={displayProfileName}
              style={{
                animation: 'sidebarCutoutFloat 3.8s ease-in-out infinite',
                willChange: 'transform',
              }}
              className="h-14 w-14 object-contain bg-transparent pointer-events-none drop-shadow-[0_10px_14px_rgba(24,24,27,0.22)]"
            />
          ) : activeAvatar ? (
            <img
              src={activeAvatar}
              alt={displayProfileName}
              style={{
                animation: 'sidebarCutoutFloat 3.8s ease-in-out infinite',
                willChange: 'transform',
              }}
              className="h-12 w-12 rounded-full object-cover ring-2 ring-white shadow-[0_8px_18px_-4px_rgba(24,24,27,0.22)]"
            />
          ) : (
            <span
              style={{
                animation: 'sidebarCutoutFloat 3.8s ease-in-out infinite',
                willChange: 'transform',
              }}
              className="h-12 w-12 rounded-full bg-white text-[#18181B] ring-1 ring-[#18181B]/10 shadow-[0_8px_18px_-4px_rgba(24,24,27,0.16)] flex items-center justify-center text-sm"
            >
              {profileInitial}
            </span>
          )}
        </button>

        {/* Round Card Soft Surface แสดงเฉพาะไอคอน */}
        <div className="gf-soft-sidebar w-[68px] rounded-[34px] py-3.5 px-2 flex flex-col items-center gap-2.5">
          <nav className="flex flex-col items-center gap-2 w-full">
            {IPAD_RAIL_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={getSidebarLabel(item, lang)}
                  aria-label={getSidebarLabel(item, lang)}
                  className={`h-11 w-11 rounded-full flex items-center justify-center cursor-pointer gf-soft-menu-btn ${
                    isActive ? 'gf-soft-menu-btn-active' : ''
                  }`}
                >
                  {renderNavIcon(item.id, isActive)}
                </button>
              );
            })}
          </nav>

          {/* ปุ่ม + Add Transaction คงสไตล์ Tactile */}
          <div className="pt-2 w-full flex flex-col items-center gap-2.5 border-t border-[#18181B]/8">
            <button
              type="button"
              onClick={onOpenAddModal}
              title={t(lang, 'addTransaction')}
              aria-label={t(lang, 'addTransaction')}
              className="h-11 w-11 rounded-full gf-tactile-dark flex items-center justify-center text-base cursor-pointer shrink-0"
            >
              +
            </button>

            {!loggedIn && onOpenAuthModal && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                title={lang === 'th' ? 'เข้าสู่ระบบ' : 'Log in / Sign up'}
                aria-label="Log in"
                className="h-10 w-10 rounded-full flex items-center justify-center cursor-pointer gf-soft-menu-btn"
              >
                {renderLoginIcon('#52525B')}
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ==================== 2. Desktop Navigation: Soft Surface Round Card (≥ 1280px) ==================== */}
      <aside
        className={`hidden xl:flex flex-col justify-between shrink-0 self-start sticky top-4 mb-4 ml-4 rounded-[32px] gf-soft-sidebar transition-all duration-200 select-none ${
          collapsed ? 'w-[76px] px-2.5 py-4 items-center' : 'w-64 px-3.5 py-4'
        }`}
      >
        <div className="w-full space-y-3.5 flex flex-col items-center">
          {/* Top Row: Floating Cutout PNG Avatar + ปุ่มย่อ/กางแถบเมนู */}
          <div
            className={`w-full flex items-center gap-2 ${
              collapsed ? 'flex-col' : 'justify-between'
            }`}
          >
            {!collapsed ? (
              <button
                type="button"
                onClick={handleProfileClick}
                className={`flex-1 min-w-0 flex items-center gap-2.5 rounded-full p-1.5 pr-3 text-left cursor-pointer gf-soft-menu-btn ${
                  activeTab === 'profile' ? 'gf-soft-menu-btn-active' : ''
                }`}
              >
                {resolvedCutoutAvatar ? (
                  <img
                    src={resolvedCutoutAvatar}
                    alt={displayProfileName}
                    style={{
                      animation: 'sidebarCutoutFloat 3.8s ease-in-out infinite',
                      willChange: 'transform',
                    }}
                    className="h-10 w-10 object-contain bg-transparent pointer-events-none drop-shadow-[0_6px_10px_rgba(24,24,27,0.2)] shrink-0"
                  />
                ) : activeAvatar ? (
                  <img
                    src={activeAvatar}
                    alt={displayProfileName}
                    className="h-9 w-9 rounded-full object-cover ring-1 ring-[#18181B]/10 shrink-0"
                  />
                ) : (
                  <span
                    className={`h-9 w-9 rounded-full flex items-center justify-center text-xs shrink-0 ${
                      loggedIn
                        ? 'bg-[#18181B] text-white'
                        : 'bg-[#E4E4E7] text-[#52525B]'
                    }`}
                  >
                    {profileInitial}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#18181B] truncate leading-tight">
                    {displayProfileName}
                  </p>
                  <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                    {displayProfileSub}
                  </p>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleProfileClick}
                title={displayProfileName}
                className={`h-11 w-11 flex items-center justify-center hover:scale-105 transition cursor-pointer shrink-0 ${
                  resolvedCutoutAvatar
                    ? 'bg-transparent'
                    : 'rounded-full ring-1 ring-[#18181B]/10 overflow-hidden'
                }`}
              >
                {resolvedCutoutAvatar ? (
                  <img
                    src={resolvedCutoutAvatar}
                    alt={displayProfileName}
                    style={{
                      animation: 'sidebarCutoutFloat 3.8s ease-in-out infinite',
                      willChange: 'transform',
                    }}
                    className="h-11 w-11 object-contain bg-transparent pointer-events-none drop-shadow-[0_8px_12px_rgba(24,24,27,0.22)]"
                  />
                ) : activeAvatar ? (
                  <img
                    src={activeAvatar}
                    alt={displayProfileName}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  <span
                    className={`h-full w-full rounded-full flex items-center justify-center text-xs ${
                      loggedIn
                        ? 'bg-[#18181B] text-white'
                        : 'bg-[#E4E4E7] text-[#52525B]'
                    }`}
                  >
                    {profileInitial}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={
                collapsed
                  ? lang === 'th'
                    ? 'กางแถบเมนู'
                    : 'Expand menu'
                  : lang === 'th'
                    ? 'ย่อแถบเมนู'
                    : 'Collapse menu'
              }
              className="h-9 w-9 rounded-full flex items-center justify-center text-xs cursor-pointer shrink-0 gf-soft-menu-btn"
            >
              <span>{collapsed ? '→' : '←'}</span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav
            className={`w-full flex flex-col ${
              collapsed ? 'items-center gap-2' : 'gap-2'
            }`}
            aria-label="Main navigation"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    title={collapsed ? getSidebarLabel(item, lang) : undefined}
                    className={
                      collapsed
                        ? `h-11 w-11 rounded-full flex items-center justify-center cursor-pointer shrink-0 gf-soft-menu-btn ${
                            isActive ? 'gf-soft-menu-btn-active' : ''
                          }`
                        : `w-full flex items-center justify-between px-4 py-2.5 rounded-full text-sm cursor-pointer gf-soft-menu-btn ${
                            isActive ? 'gf-soft-menu-btn-active' : ''
                          }`
                    }
                  >
                    <span
                      className={
                        collapsed
                          ? 'flex items-center justify-center'
                          : 'flex items-center gap-2.5 min-w-0'
                      }
                    >
                      {renderNavIcon(item.id, isActive)}
                      {!collapsed && (
                        <span className="truncate">
                          {getSidebarLabel(item, lang)}
                        </span>
                      )}
                    </span>
                  </button>

                  {item.id === 'profile' && (
                    <div
                      className={`w-full flex flex-col ${
                        collapsed ? 'items-center gap-2.5 pt-2' : 'gap-2.5 pt-2'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={onOpenAddModal}
                        title={t(lang, 'addTransaction')}
                        className={
                          collapsed
                            ? 'h-11 w-11 rounded-full gf-tactile-dark flex items-center justify-center cursor-pointer shrink-0'
                            : 'w-full rounded-full gf-tactile-dark py-2.5 px-4 text-xs flex items-center justify-center gap-2 cursor-pointer'
                        }
                      >
                        <span className="text-sm leading-none">+</span>
                        {!collapsed && <span>{t(lang, 'addTransaction')}</span>}
                      </button>

                      {!loggedIn && onOpenAuthModal && (
                        <button
                          type="button"
                          onClick={onOpenAuthModal}
                          title="Log in / Sign up"
                          className={
                            collapsed
                              ? 'h-10 w-10 rounded-full flex items-center justify-center cursor-pointer shrink-0 gf-soft-menu-btn'
                              : 'w-full rounded-full py-2 px-4 text-xs flex items-center justify-between gap-2 cursor-pointer gf-soft-menu-btn'
                          }
                        >
                          <span
                            className={
                              collapsed
                                ? 'flex items-center justify-center'
                                : 'flex items-center gap-2 min-w-0'
                            }
                          >
                            {renderLoginIcon('#52525B')}
                            {!collapsed && (
                              <span className="truncate">Log in / Sign up</span>
                            )}
                          </span>

                          {!collapsed && (
                            <span className="text-[#71717A] shrink-0">↗</span>
                          )}
                        </button>
                      )}

                      {!collapsed ? (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setLanguage('th')}
                            className={`rounded-full py-1.5 text-xs cursor-pointer gf-soft-menu-btn ${
                              lang === 'th' ? 'gf-soft-menu-btn-active' : ''
                            }`}
                          >
                            <span>ไทย</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            className={`rounded-full py-1.5 text-xs cursor-pointer gf-soft-menu-btn ${
                              lang === 'en' ? 'gf-soft-menu-btn-active' : ''
                            }`}
                          >
                            <span>EN</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setLanguage('th')}
                            title="ภาษาไทย"
                            className={`h-8 w-8 rounded-full text-[11px] flex items-center justify-center cursor-pointer gf-soft-menu-btn ${
                              lang === 'th' ? 'gf-soft-menu-btn-active' : ''
                            }`}
                          >
                            <span>ไทย</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            title="English"
                            className={`h-8 w-8 rounded-full text-[11px] flex items-center justify-center cursor-pointer gf-soft-menu-btn ${
                              lang === 'en' ? 'gf-soft-menu-btn-active' : ''
                            }`}
                          >
                            <span>EN</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>
      </aside>

      <style>{`
        @keyframes sidebarCutoutFloat {
          0%, 100% {
            transform: translate3d(0, 2px, 0);
          }
          50% {
            transform: translate3d(0, -6px, 0);
          }
        }
      `}</style>
    </>
  );
};