import React, { useEffect, useState } from 'react';
import {
  loadProfileAvatars,
  PROFILE_AVATARS_STORAGE_KEY,
} from '../pages/ProfilePage';
import { useFinance } from '../store/financeStore';
import { t } from '../utils/i18n';
import { SolaceLogo } from './SolaceLogo';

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

// รายการเมนูสำหรับแถบ iPad Dark Capsule (ซ่อน Profile ออกจากลิสต์กลาง เพราะย้าย Avatar ไปไว้ด้านล่างแล้ว)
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
      className="w-4 h-4 shrink-0"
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
      className="w-4 h-4 shrink-0"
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

function renderNavIcon(id: NavTab, active: boolean, darkSurface = false) {
  const stroke = darkSurface
    ? active
      ? '#18181B'
      : '#A1A1AA'
    : active
      ? '#111113'
      : '#52525B';

  switch (id) {
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.75" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.75" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.75" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.75" />
        </svg>
      );
    case 'transactions':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <path d="M5 7.5h14M15.5 4.5L19 7.5l-3.5 3M19 16.5H5M8.5 13.5L5 16.5l3.5 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'commitments':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8.5 9.5h7M8.5 14.5h4.5" strokeLinecap="round" />
        </svg>
      );
    case 'budgets':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <circle cx="12" cy="12" r="8.25" />
          <path d="M12 7.5v4.75l3 1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'analytics':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <path d="M5.5 18.5V12M12 18.5V5.5M18.5 18.5V9.5" strokeLinecap="round" />
        </svg>
      );
    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <rect x="3.75" y="5" width="16.5" height="15.25" rx="2.25" />
          <path d="M3.75 9.75h16.5M8.25 3v3.5M15.75 3v3.5" strokeLinecap="round" />
        </svg>
      );
    case 'accounts':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
          <rect x="3" y="5.5" width="18" height="13" rx="2.25" />
          <path d="M3 10.25h18" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.85" className="w-4 h-4 shrink-0">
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
  userEmail,
}) => {
  const { activeProfile, isAuthenticated, setLanguage } = useFinance();
  const [collapsed, setCollapsed] = useState(false);
  const [avatars, setAvatars] = useState<Record<string, string>>(() =>
    loadProfileAvatars()
  );

  const lang = activeProfile.language;
  const loggedIn = isSignedIn && isAuthenticated;
  const activeAvatar = loggedIn ? avatars[activeProfile.id] || '' : '';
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
    const syncAvatars = () => {
      setAvatars(loadProfileAvatars());
    };
    window.addEventListener('storage', syncAvatars);
    window.addEventListener('gf-profile-avatars-updated', syncAvatars);
    return () => {
      window.removeEventListener('storage', syncAvatars);
      window.removeEventListener('gf-profile-avatars-updated', syncAvatars);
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
      {/* ==================== 1. iPad Navigation: Dark Capsule Rail (768px - 1279px) ==================== */}
      <aside
        aria-label="iPad Navigation"
        className="hidden md:flex xl:hidden flex-col items-center gap-3 shrink-0 self-start sticky top-4 my-4 ml-3.5 select-none z-30"
      >
        {/* โลโก้วงกลมสีเข้มลอยอยู่เหนือแถบ Capsule */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          title="Solace."
          className="h-12 w-12 rounded-full bg-[#18181B] text-white shadow-[0_10px_24px_-8px_rgba(24,24,27,0.35)] ring-1 ring-white/15 flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          <SolaceLogo variant="mark" />
        </button>

        {/* แท่ง Capsule สีเข้ม (รวมไอคอนเมนู + ปุ่ม + และด้านล่างเป็น Profile Avatar + Sign in) */}
        <div className="gf-ipad-capsule-rail w-[58px] rounded-[34px] py-3 px-1.5 flex flex-col items-center justify-between gap-4">
          {/* กลุ่มไอคอนเมนูหลัก (ซ่อนเมนู Profile ออกตามแบบ Reference) */}
          <nav className="flex flex-col items-center gap-1.5 w-full">
            {IPAD_RAIL_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={getSidebarLabel(item, lang)}
                  aria-label={getSidebarLabel(item, lang)}
                  className={`h-10 w-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    isActive
                      ? 'gf-ipad-rail-item-active scale-105'
                      : 'hover:bg-white/10 active:scale-90'
                  }`}
                >
                  {renderNavIcon(item.id, isActive, true)}
                </button>
              );
            })}

            {/* ปุ่ม + เพิ่มรายการ */}
            <button
              type="button"
              onClick={onOpenAddModal}
              title={t(lang, 'addTransaction')}
              aria-label={t(lang, 'addTransaction')}
              className="mt-1 h-10 w-10 rounded-full bg-white/14 hover:bg-white/24 text-white flex items-center justify-center text-base transition active:scale-90 cursor-pointer"
            >
              +
            </button>
          </nav>

          {/* ส่วนล่างสุดของ Capsule: รูป Profile Avatar + ปุ่ม Log in / Sign out */}
          <div className="flex flex-col items-center gap-2 pt-2 border-t border-white/12 w-full">
            <button
              type="button"
              onClick={handleProfileClick}
              title={displayProfileName}
              aria-label={displayProfileName}
              className={`h-10 w-10 rounded-full flex items-center justify-center overflow-hidden transition hover:scale-105 active:scale-90 cursor-pointer ${
                activeTab === 'profile'
                  ? 'ring-2 ring-white ring-offset-2 ring-offset-[#18181B]'
                  : 'ring-1 ring-white/25'
              }`}
            >
              {activeAvatar ? (
                <img
                  src={activeAvatar}
                  alt={displayProfileName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="h-full w-full bg-white/15 text-white text-xs flex items-center justify-center">
                  {profileInitial}
                </span>
              )}
            </button>

            {onOpenAuthModal && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                title={
                  loggedIn
                    ? userEmail || 'Signed in'
                    : lang === 'th'
                      ? 'เข้าสู่ระบบ'
                      : 'Sign in'
                }
                aria-label="Account session"
                className="h-9 w-9 rounded-full hover:bg-white/10 flex items-center justify-center transition active:scale-90 cursor-pointer"
              >
                {renderLoginIcon('#A1A1AA')}
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ==================== 2. Desktop Navigation: Full Sidebar (≥ 1280px) ==================== */}
      <aside
        className={`hidden xl:flex flex-col justify-between shrink-0 self-start sticky top-4 my-4 ml-4 rounded-3xl bg-[#F3F3F1] ring-1 ring-[#18181B]/8 shadow-xs transition-all duration-200 select-none ${
          collapsed ? 'w-18 px-2 py-4 items-center' : 'w-60 px-3.5 py-4'
        }`}
      >
        <div className="w-full space-y-4 flex flex-col items-center">
          {/* Top Row: โลโก้ Solace. มุมซ้ายบน + ปุ่มย่อ/กางแถบเมนู */}
          <div
            className={`w-full flex items-center ${
              collapsed ? 'flex-col gap-2' : 'justify-between px-1.5'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              aria-label="Solace Home"
              className="inline-flex items-center cursor-pointer hover:opacity-85 transition"
            >
              {collapsed ? (
                <SolaceLogo variant="mark" />
              ) : (
                <SolaceLogo size="sm" />
              )}
            </button>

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
              className="h-8 w-8 rounded-full bg-white hover:bg-[#EFEFEE] ring-1 ring-[#18181B]/10 flex items-center justify-center text-xs text-[#18181B] transition cursor-pointer shrink-0"
            >
              {collapsed ? '→' : '←'}
            </button>
          </div>

          {/* Profile Avatar Card */}
          {!collapsed ? (
            <button
              type="button"
              onClick={handleProfileClick}
              className="w-full flex items-center gap-3 rounded-full bg-white hover:bg-[#FAFAFA] ring-1 ring-[#18181B]/8 p-1.5 pr-3.5 text-left transition cursor-pointer"
            >
              {activeAvatar ? (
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
                <p className="text-xs text-[#71717A] truncate mt-0.5">
                  {displayProfileSub}
                </p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleProfileClick}
              title={displayProfileName}
              className="h-10 w-10 rounded-full flex items-center justify-center ring-1 ring-[#18181B]/12 hover:scale-105 transition cursor-pointer overflow-hidden shrink-0"
            >
              {activeAvatar ? (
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

          {/* Navigation Links + 3 ปุ่มใต้ Profile */}
          <nav
            className={`w-full flex flex-col ${
              collapsed ? 'items-center gap-1.5' : 'gap-1'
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
                        ? `h-10 w-10 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
                            isActive
                              ? 'bg-white text-[#111113] shadow-2xs ring-1 ring-[#18181B]/10'
                              : 'text-[#71717A] hover:bg-white/70 hover:text-[#111113]'
                          }`
                        : `w-full flex items-center justify-between px-3.5 py-2 rounded-full text-sm transition cursor-pointer ${
                            isActive
                              ? 'bg-white text-[#111113] shadow-2xs ring-1 ring-[#18181B]/8'
                              : 'text-[#71717A] hover:bg-white/60 hover:text-[#111113]'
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
                      {/* ปุ่ม 1: + Add Transaction */}
                      <button
                        type="button"
                        onClick={onOpenAddModal}
                        title={t(lang, 'addTransaction')}
                        className={
                          collapsed
                            ? 'h-10 w-10 rounded-full gf-tactile-dark flex items-center justify-center cursor-pointer shrink-0'
                            : 'w-full rounded-full gf-tactile-dark py-2 px-3.5 text-xs flex items-center justify-center gap-2 cursor-pointer'
                        }
                      >
                        <span className="text-sm leading-none">+</span>
                        {!collapsed && <span>{t(lang, 'addTransaction')}</span>}
                      </button>

                      {/* ปุ่ม 2: Log in / Sign up */}
                      {onOpenAuthModal && (
                        <button
                          type="button"
                          onClick={onOpenAuthModal}
                          title={
                            loggedIn
                              ? userEmail || 'Signed in'
                              : 'Log in / Sign up'
                          }
                          className={
                            collapsed
                              ? 'relative h-10 w-10 rounded-full bg-white hover:bg-[#FAFAFA] ring-1 ring-[#18181B]/10 flex items-center justify-center text-[#18181B] transition cursor-pointer shrink-0'
                              : 'w-full rounded-full bg-white hover:bg-[#FAFAFA] ring-1 ring-[#18181B]/10 py-2 px-3.5 text-xs text-[#18181B] flex items-center justify-between gap-2 transition cursor-pointer'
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
                              <span className="truncate">
                                {loggedIn
                                  ? userEmail ||
                                    (lang === 'th'
                                      ? 'เข้าสู่ระบบแล้ว'
                                      : 'Signed in')
                                  : 'Log in / Sign up'}
                              </span>
                            )}
                          </span>

                          {!collapsed && (
                            <span className="text-[#71717A] shrink-0">↗</span>
                          )}
                        </button>
                      )}

                      {/* ปุ่ม 3: ไทย / EN */}
                      {!collapsed ? (
                        <div className="flex items-center justify-between gap-1 rounded-full bg-white/80 ring-1 ring-[#18181B]/8 p-1">
                          <button
                            type="button"
                            onClick={() => setLanguage('th')}
                            className={`flex-1 rounded-full py-1 text-xs transition cursor-pointer ${
                              lang === 'th'
                                ? 'bg-[#F3F3F1] text-[#111113]'
                                : 'text-[#71717A] hover:text-[#111113]'
                            }`}
                          >
                            ไทย
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            className={`flex-1 rounded-full py-1 text-xs transition cursor-pointer ${
                              lang === 'en'
                                ? 'bg-[#F3F3F1] text-[#111113]'
                                : 'text-[#71717A] hover:text-[#111113]'
                            }`}
                          >
                            EN
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1 rounded-full bg-white/85 ring-1 ring-[#18181B]/8 p-1">
                          <button
                            type="button"
                            onClick={() => setLanguage('th')}
                            title="ภาษาไทย"
                            className={`h-7 w-7 rounded-full text-[11px] flex items-center justify-center transition cursor-pointer ${
                              lang === 'th'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#71717A] hover:text-[#111113]'
                            }`}
                          >
                            ไทย
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            title="English"
                            className={`h-7 w-7 rounded-full text-[11px] flex items-center justify-center transition cursor-pointer ${
                              lang === 'en'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#71717A] hover:text-[#111113]'
                            }`}
                          >
                            EN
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
    </>
  );
};