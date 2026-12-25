import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  loadProfileAvatars,
  PROFILE_AVATARS_STORAGE_KEY,
} from '../pages/ProfilePage';
import { useFinance } from '../store/financeStore';
import { t } from '../utils/i18n';
import { isUiSoundEnabled, setUiSoundEnabled } from '../utils/uiSound';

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

interface NavGroupItem {
  id: NavTab;
  group: 'main' | 'planning' | 'system';
  labelTh: string;
  labelEn: string;
}

interface FloatingTooltipState {
  label: string;
  top: number;
  left: number;
}

const NAV_ITEMS: NavGroupItem[] = [
  { id: 'overview', group: 'main', labelTh: 'ภาพรวม', labelEn: 'Overview' },
  {
    id: 'transactions',
    group: 'main',
    labelTh: 'รายการธุรกรรม',
    labelEn: 'Transactions',
  },
  { id: 'calendar', group: 'main', labelTh: 'ปฏิทิน', labelEn: 'Calendar' },
  {
    id: 'accounts',
    group: 'main',
    labelTh: 'บัญชีและบัตร',
    labelEn: 'Accounts',
  },
  {
    id: 'commitments',
    group: 'planning',
    labelTh: 'หนี้สินและแผนรายจ่าย',
    labelEn: 'Plans & Bills',
  },
  {
    id: 'budgets',
    group: 'planning',
    labelTh: 'งบและเป้าหมาย',
    labelEn: 'Budgets',
  },
  {
    id: 'analytics',
    group: 'planning',
    labelTh: 'วิเคราะห์การเงิน',
    labelEn: 'Analytics',
  },
  { id: 'settings', group: 'system', labelTh: 'ตั้งค่า', labelEn: 'Settings' },
];

function getSidebarLabel(item: NavGroupItem, lang: 'th' | 'en'): string {
  if (item.id === 'commitments') {
    return lang === 'th' ? item.labelTh : item.labelEn;
  }
  return t(lang, item.id as any);
}

function renderNavIcon(id: NavTab, active: boolean) {
  const stroke = active ? '#18181B' : '#52525B';
  const strokeWidth = active ? '2.1' : '1.75';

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
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={strokeWidth} className="w-[18px] h-[18px] shrink-0">
          <circle cx="12" cy="8.25" r="3.5" />
          <path d="M4.75 19.75c1.6-3 4.2-4.25 7.25-4.25s5.65 1.25 7.25 4.25" strokeLinecap="round" />
        </svg>
      );
  }
}

function renderSidebarToggleIcon(collapsed: boolean) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <rect x="2.75" y="3.5" width="14.5" height="13" rx="2.5" />
      <path d="M7.5 3.75v12.5" />
      {collapsed ? (
        <path d="M11 8l2 2-2 2" />
      ) : (
        <path d="M13 8l-2 2 2 2" />
      )}
    </svg>
  );
}

function renderLoginIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-[18px] h-[18px] shrink-0"
      aria-hidden="true"
    >
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <path d="M10 17l5-5-5-5M15 12H3" />
    </svg>
  );
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenAddModal,
  onOpenAuthModal,
  isSignedIn = false,
}) => {
  const {
    state,
    activeProfile,
    switchProfile,
    isAuthenticated,
    setLanguage,
  } = useFinance();

  // iPad เริ่มต้นแบบย่อเป็นแท่งไอคอน (กดกางได้) / Desktop เริ่มต้นแบบกางเต็ม (กดย่อได้)
  const [ipadExpanded, setIpadExpanded] = useState<boolean>(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [hoveredTooltip, setHoveredTooltip] =
    useState<FloatingTooltipState | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    isUiSoundEnabled()
  );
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
    const syncSound = () => {
      setSoundEnabled(isUiSoundEnabled());
    };
    window.addEventListener('storage', syncAvatars);
    window.addEventListener('gf-profile-avatars-updated', syncAvatars);
    window.addEventListener('ss-ui-sound-updated', syncSound);
    return () => {
      window.removeEventListener('storage', syncAvatars);
      window.removeEventListener('gf-profile-avatars-updated', syncAvatars);
      window.removeEventListener('ss-ui-sound-updated', syncSound);
    };
  }, [activeProfile.id, PROFILE_AVATARS_STORAGE_KEY]);

  const groupedNav = useMemo(
    () => ({
      main: NAV_ITEMS.filter((i) => i.group === 'main'),
      planning: NAV_ITEMS.filter((i) => i.group === 'planning'),
      system: NAV_ITEMS.filter((i) => i.group === 'system'),
    }),
    []
  );

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setUiSoundEnabled(next);
    setSoundEnabled(next);
  };

  const showTooltip = (
    compact: boolean,
    label: string,
    target: HTMLElement
  ) => {
    if (!compact) return;
    const rect = target.getBoundingClientRect();
    setHoveredTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const hideTooltip = () => {
    setHoveredTooltip(null);
  };

  const renderSidebarShell = (
    mode: 'ipad' | 'desktop',
    compact: boolean,
    onToggleCompact: () => void
  ) => {
    const wrapperVisibility =
      mode === 'ipad' ? 'hidden md:flex xl:hidden' : 'hidden xl:flex';

    const renderGroup = (items: NavGroupItem[], title: string) => (
      <div className="space-y-1">
        {!compact && (
          <p className="px-3 pt-1 pb-0.5 text-[10px] uppercase tracking-[0.14em] text-[#A1A1AA] whitespace-nowrap">
            {title}
          </p>
        )}

        {items.map((item) => {
          const isActive = activeTab === item.id;
          const isSettings = item.id === 'settings';
          const label = getSidebarLabel(item, lang);

          return (
            <div key={item.id} className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  hideTooltip();
                  onSelectTab(item.id);
                }}
                onMouseEnter={(e) => showTooltip(compact, label, e.currentTarget)}
                onMouseLeave={hideTooltip}
                onFocus={(e) => showTooltip(compact, label, e.currentTarget)}
                onBlur={hideTooltip}
                aria-label={label}
                className={`w-full flex items-center gf-halo-nav-item cursor-pointer ${
                  compact
                    ? 'h-10 justify-center'
                    : 'justify-between px-3 py-2 text-xs'
                } ${isActive ? 'gf-halo-nav-item-active' : ''}`}
              >
                {/* ขีด Indicator แนวตั้งฝั่งซ้ายแบบ Halo */}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-r-full bg-[#18181B] transition-all duration-200 ${
                    isActive ? 'h-5 opacity-100' : 'h-0 opacity-0'
                  }`}
                />

                <span
                  className={`flex items-center ${
                    compact ? 'justify-center' : 'gap-2.5 min-w-0'
                  }`}
                >
                  {renderNavIcon(item.id, isActive)}
                  {!compact && (
                    <span className="truncate whitespace-nowrap">{label}</span>
                  )}
                </span>

                {!compact && isSettings && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={
                      lang === 'th' ? 'เปิดตั้งค่าด่วน' : 'Toggle quick settings'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setSettingsOpen((prev) => !prev);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        setSettingsOpen((prev) => !prev);
                      }
                    }}
                    className={`h-5 w-5 rounded-md hover:bg-[#18181B]/8 flex items-center justify-center text-[10px] text-[#71717A] transition-transform duration-200 ${
                      settingsOpen ? 'rotate-90' : 'rotate-0'
                    }`}
                  >
                    ▸
                  </span>
                )}
              </button>

              {/* Accordion เมนูย่อยด่วนของ Settings (ภาษา + เสียง UI) */}
              {!compact && isSettings && (
                <div
                  className={`gf-halo-accordion ${
                    settingsOpen ? 'gf-halo-accordion-open' : ''
                  }`}
                >
                  <div>
                    <div className="mx-1.5 mt-0.5 rounded-2xl bg-white/80 ring-1 ring-[#18181B]/6 p-2.5 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#71717A] whitespace-nowrap">
                          {lang === 'th' ? 'ภาษา' : 'Language'}
                        </span>
                        <div className="inline-flex rounded-full bg-[#F3F3F1] p-0.5 ring-1 ring-[#18181B]/6">
                          <button
                            type="button"
                            onClick={() => setLanguage('th')}
                            className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
                              lang === 'th'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#71717A] hover:text-[#18181B]'
                            }`}
                          >
                            ไทย
                          </button>
                          <button
                            type="button"
                            onClick={() => setLanguage('en')}
                            className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
                              lang === 'en'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#71717A] hover:text-[#18181B]'
                            }`}
                          >
                            EN
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#71717A] whitespace-nowrap">
                          {lang === 'th' ? 'เสียง UI' : 'UI Sound'}
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleSound}
                          className={`px-2.5 py-0.5 rounded-full cursor-pointer transition ${
                            soundEnabled
                              ? 'bg-[#18181B] text-white'
                              : 'bg-[#F3F3F1] text-[#71717A] ring-1 ring-[#18181B]/8'
                          }`}
                        >
                          {soundEnabled
                            ? lang === 'th'
                              ? 'เปิด'
                              : 'ON'
                            : lang === 'th'
                              ? 'ปิด'
                              : 'OFF'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );

    const toggleLabel = compact
      ? lang === 'th'
        ? 'กางแถบเมนู'
        : 'Expand sidebar'
      : lang === 'th'
        ? 'ย่อแถบเมนู'
        : 'Collapse sidebar';

    return (
      <aside
        aria-label={mode === 'ipad' ? 'iPad Navigation' : 'Desktop Navigation'}
        className={`${wrapperVisibility} flex-col shrink-0 self-start sticky top-4 mb-4 ml-4 rounded-[28px] gf-halo-sidebar select-none z-30 ${
          compact ? 'w-[68px] px-2 py-3 items-center' : 'w-[252px] p-3.5'
        }`}
      >
        {/* 1. Pinned Top Section: Collapse Toggle + Primary Add */}
        <div className="w-full shrink-0 space-y-2.5 pb-2.5 border-b border-[#18181B]/8">
          <div
            className={`w-full flex items-center ${
              compact ? 'justify-center' : 'justify-between px-1'
            }`}
          >
            {!compact && (
              <span className="text-[11px] uppercase tracking-[0.16em] text-[#71717A] whitespace-nowrap">
                {lang === 'th' ? 'เมนูนำทาง' : 'NAVIGATION'}
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                hideTooltip();
                onToggleCompact();
                setProfileMenuOpen(false);
              }}
              onMouseEnter={(e) =>
                showTooltip(compact, toggleLabel, e.currentTarget)
              }
              onMouseLeave={hideTooltip}
              onFocus={(e) =>
                showTooltip(compact, toggleLabel, e.currentTarget)
              }
              onBlur={hideTooltip}
              aria-label={toggleLabel}
              className="h-8 w-8 rounded-xl bg-white/80 hover:bg-white ring-1 ring-[#18181B]/8 flex items-center justify-center text-[#52525B] hover:text-[#18181B] transition cursor-pointer shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
            >
              {renderSidebarToggleIcon(compact)}
            </button>
          </div>

          {/* Primary Action: + Add Transaction (Tactile 3D Pill) */}
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              onOpenAddModal();
            }}
            onMouseEnter={(e) =>
              showTooltip(compact, t(lang, 'addTransaction'), e.currentTarget)
            }
            onMouseLeave={hideTooltip}
            onFocus={(e) =>
              showTooltip(compact, t(lang, 'addTransaction'), e.currentTarget)
            }
            onBlur={hideTooltip}
            aria-label={t(lang, 'addTransaction')}
            className={`w-full gf-tactile-dark rounded-2xl flex items-center justify-center gap-2 cursor-pointer ${
              compact ? 'h-10 text-base' : 'py-2 px-3.5 text-xs'
            }`}
          >
            <span className="leading-none">+</span>
            {!compact && (
              <span className="whitespace-nowrap">
                {t(lang, 'addTransaction')}
              </span>
            )}
          </button>
        </div>

        {/* 2. Independently Scrollable Middle Navigation (ไม่ต้องเลื่อนหน้าจอหลัก) */}
        <nav
          onScroll={hideTooltip}
          className="w-full flex-1 min-h-0 gf-halo-scroll py-2.5 space-y-2.5"
          aria-label="Main navigation"
        >
          {renderGroup(groupedNav.main, 'MAIN')}

          <div className="border-t border-[#18181B]/8 pt-2">
            {renderGroup(groupedNav.planning, 'PLANNING')}
          </div>

          <div className="border-t border-[#18181B]/8 pt-2 space-y-1">
            {renderGroup(groupedNav.system, 'SYSTEM')}

            {/* ปุ่ม Log in / Sign up แสดงเฉพาะตอนยังไม่ล็อกอิน */}
            {!loggedIn && onOpenAuthModal && (
              <button
                type="button"
                onClick={() => {
                  hideTooltip();
                  onOpenAuthModal();
                }}
                onMouseEnter={(e) =>
                  showTooltip(compact, 'Log in / Sign up', e.currentTarget)
                }
                onMouseLeave={hideTooltip}
                onFocus={(e) =>
                  showTooltip(compact, 'Log in / Sign up', e.currentTarget)
                }
                onBlur={hideTooltip}
                aria-label="Log in / Sign up"
                className={`w-full flex items-center gf-halo-nav-item cursor-pointer ${
                  compact
                    ? 'h-10 justify-center'
                    : 'justify-between px-3 py-2 text-xs'
                }`}
              >
                <span
                  className={`flex items-center ${
                    compact ? 'justify-center' : 'gap-2.5 min-w-0'
                  }`}
                >
                  {renderLoginIcon()}
                  {!compact && (
                    <span className="truncate whitespace-nowrap">
                      Log in / Sign up
                    </span>
                  )}
                </span>
                {!compact && (
                  <span className="text-[#71717A] shrink-0">↗</span>
                )}
              </button>
            )}
          </div>
        </nav>

        {/* 3. Pinned Footer Section: Clean Profile Switcher (เห็นตลอดเวลาไม่ต้อง scroll หน้าจอหลัก) */}
        <div className="w-full shrink-0 pt-2.5 border-t border-[#18181B]/8">
          {!compact && loggedIn && (
            <div
              className={`gf-halo-accordion ${
                profileMenuOpen ? 'gf-halo-accordion-open' : ''
              }`}
            >
              <div>
                <div className="mb-2 max-h-40 gf-halo-scroll rounded-2xl bg-white/90 ring-1 ring-[#18181B]/8 shadow-sm p-1.5 space-y-0.5">
                  {state.profiles.map((prof) => {
                    const isCurrent = prof.id === activeProfile.id;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => {
                          switchProfile(prof.id);
                          setProfileMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs cursor-pointer transition ${
                          isCurrent
                            ? 'bg-[#F3F3F1] text-[#18181B]'
                            : 'text-[#71717A] hover:bg-[#FAF9F6] hover:text-[#18181B]'
                        }`}
                      >
                        <span className="truncate">{prof.name}</span>
                        <span className="text-[10px] text-[#71717A] shrink-0">
                          {prof.baseCurrency}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSelectTab('profile');
                    }}
                    className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] text-[#52525B] hover:bg-[#FAF9F6] hover:text-[#18181B] border-t border-[#18181B]/6 mt-0.5 pt-1.5 cursor-pointer transition"
                  >
                    {lang === 'th' ? 'จัดการโปรไฟล์ →' : 'Manage profile →'}
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              hideTooltip();
              if (!loggedIn && onOpenAuthModal) {
                onOpenAuthModal();
                return;
              }
              if (compact) {
                onSelectTab('profile');
              } else {
                setProfileMenuOpen((prev) => !prev);
              }
            }}
            onMouseEnter={(e) =>
              showTooltip(compact, displayProfileName, e.currentTarget)
            }
            onMouseLeave={hideTooltip}
            onFocus={(e) =>
              showTooltip(compact, displayProfileName, e.currentTarget)
            }
            onBlur={hideTooltip}
            aria-label={displayProfileName}
            className={`w-full flex items-center cursor-pointer transition ${
              compact
                ? 'justify-center h-10 rounded-2xl hover:bg-white/75'
                : `gap-2.5 p-2 rounded-2xl bg-white/80 hover:bg-white ring-1 ring-[#18181B]/8 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] ${
                    activeTab === 'profile' ? 'ring-[#18181B]/25' : ''
                  }`
            }`}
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

            {!compact && (
              <>
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-xs text-[#18181B] truncate leading-tight">
                    {displayProfileName}
                  </p>
                  <p className="text-[10px] text-[#71717A] truncate mt-0.5">
                    {displayProfileSub}
                  </p>
                </div>
                <span className="text-[11px] text-[#71717A] shrink-0">↕</span>
              </>
            )}
          </button>
        </div>
      </aside>
    );
  };

  return (
    <>
      {renderSidebarShell('ipad', !ipadExpanded, () =>
        setIpadExpanded((prev) => !prev)
      )}
      {renderSidebarShell('desktop', desktopCollapsed, () =>
        setDesktopCollapsed((prev) => !prev)
      )}

      {hoveredTooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{
              top: hoveredTooltip.top,
              left: hoveredTooltip.left,
            }}
            className="gf-halo-tooltip-portal"
          >
            {hoveredTooltip.label}
          </span>,
          document.body
        )}
    </>
  );
};