import React, { useCallback, useEffect, useState } from 'react';
import { MobileNav } from './components/MobileNav';
import { PageTransition } from './components/motion/PageTransition';
import { NavTab, Sidebar } from './components/Sidebar';
import { SolaceLogo } from './components/SolaceLogo';
import { StarCursorTrail } from './components/StarCursorTrail';
import { TransactionModal } from './components/TransactionModal';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { AccountsPage } from './pages/AccountsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuthPage, AuthSession } from './pages/AuthPage';
import { BudgetsPage } from './pages/BudgetsPage';
import { CalendarPage } from './pages/CalendarPage';
import { CommitmentsPage } from './pages/CommitmentsPage';
import { OverviewPage } from './pages/OverviewPage';
import {
  loadCutoutAvatars,
  loadProfileAvatars,
  ProfilePage,
} from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { FinanceProvider, useFinance } from './store/financeStore';
import { getTodayDateString } from './store/seedData';
import { FinanceTransaction } from './types/finance';

const AUTH_SESSION_STORAGE_KEY = 'grace_finance_auth_session_v1';

interface StoredAuthRecord extends AuthSession {
  userId: string;
}

function loadSavedAuthRecord(): StoredAuthRecord | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (!parsed || !parsed.email) return null;
    return {
      userId: parsed.userId || `local-${parsed.email.toLowerCase()}`,
      email: parsed.email,
      name: parsed.name || parsed.email.split('@')[0] || 'User',
      provider: parsed.provider === 'google' ? 'google' : 'email',
      signedInAt: parsed.signedInAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

interface AppWorkspaceProps {
  authRecord: StoredAuthRecord | null;
  cutoutAvatars: Record<string, string>;
  profileAvatars: Record<string, string>;
  isPasswordRecovery: boolean;
  onClearPasswordRecovery: () => void;
  onAvatarsChanged: (next: Record<string, string>) => void;
  onStartGoogleOAuth: () => Promise<void>;
  onSignIn: (nextSession: AuthSession) => void;
  onSignOut: () => Promise<void>;
}

const AppWorkspace: React.FC<AppWorkspaceProps> = ({
  authRecord,
  cutoutAvatars,
  profileAvatars,
  isPasswordRecovery,
  onClearPasswordRecovery,
  onAvatarsChanged,
  onStartGoogleOAuth,
  onSignIn,
  onSignOut,
}) => {
  const { activeProfile, isAuthenticated, setLanguage } = useFinance();
  const lang = activeProfile.language;

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [authViewOpen, setAuthViewOpen] = useState<boolean>(false);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string>(() =>
    getTodayDateString()
  );

  useEffect(() => {
    document.title = 'silkysolace.';
  }, []);

  useEffect(() => {
    if (isPasswordRecovery) {
      setAuthViewOpen(true);
    }
  }, [isPasswordRecovery]);

  const handleOpenAddModal = () => {
    setEditingTx(null);
    setModalDefaultDate(getTodayDateString());
    setModalOpen(true);
  };

  const handleOpenAddModalForDate = (dateStr?: string) => {
    setEditingTx(null);
    setModalDefaultDate(dateStr || getTodayDateString());
    setModalOpen(true);
  };

  const handleEditTransaction = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setModalDefaultDate(tx.date);
    setModalOpen(true);
  };

  const handleSelectTab = (tab: NavTab) => {
    setAuthViewOpen(false);
    setActiveTab(tab);
  };

  const sessionForAuthPage: AuthSession | null = authRecord
    ? {
        email: authRecord.email,
        name: authRecord.name,
        provider: authRecord.provider,
        signedInAt: authRecord.signedInAt,
      }
    : null;

  const topAccountLabel = authRecord
    ? authRecord.email || authRecord.name
    : lang === 'th'
      ? 'เข้าสู่ระบบ'
      : 'Sign in';

  const activeCutoutAvatar = isAuthenticated
    ? cutoutAvatars[activeProfile.id] || ''
    : '';

  const activeProfileAvatar = isAuthenticated
    ? profileAvatars[activeProfile.id] || ''
    : '';

  const profileInitial = isAuthenticated
    ? (activeProfile.name || 'S').trim().charAt(0).toUpperCase()
    : '?';

  const handleIpadAvatarClick = () => {
    if (!isAuthenticated) {
      setAuthViewOpen(true);
      return;
    }
    handleSelectTab('profile');
  };

  return (
    <div className="min-h-screen bg-[#F3F3F1] text-[#18181B] flex flex-col">
      {/* ดันเนื้อหาด้านบนลงมาเท่าความสูงของ Mobile Freeze Header เพื่อไม่ให้บังเนื้อหาช่วงบนของทุกหน้า */}
      <div className="h-[68px] shrink-0 md:hidden" aria-hidden="true" />

      {/* ==================== Top Bar สำหรับทั้งคอมพิวเตอร์และไอแพด ==================== */}
      <header className="hidden md:flex items-center justify-between px-6 xl:px-7 pt-5 pb-2 select-none">
        <button
          type="button"
          onClick={() => handleSelectTab('overview')}
          aria-label="silkysolace. Home"
          className="inline-flex items-center cursor-pointer hover:opacity-85 transition"
        >
          <SolaceLogo size="md" />
        </button>

        {/* มุมขวาบนสำหรับ iPad (768px - 1279px): ปุ่มสลับภาษา ไทย / EN + Profile Avatar ลอยได้ */}
        <div className="flex xl:hidden items-center gap-2.5">
          <div className="inline-flex items-center rounded-full bg-white p-0.5 ring-1 ring-[#18181B]/10 shadow-2xs">
            <button
              type="button"
              onClick={() => setLanguage('th')}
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
              onClick={() => setLanguage('en')}
              className={`rounded-full px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                lang === 'en'
                  ? 'bg-[#18181B] text-white'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={handleIpadAvatarClick}
            title={isAuthenticated ? activeProfile.name : topAccountLabel}
            aria-label={isAuthenticated ? activeProfile.name : topAccountLabel}
            className="h-12 w-12 flex items-center justify-center shrink-0 bg-transparent hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            {activeCutoutAvatar ? (
              <img
                src={activeCutoutAvatar}
                alt={activeProfile.name}
                style={{
                  animation: 'avatarFloatSmooth 3.8s ease-in-out infinite',
                  willChange: 'transform',
                }}
                className="h-12 w-12 object-contain bg-transparent pointer-events-none drop-shadow-[0_8px_14px_rgba(24,24,27,0.2)]"
              />
            ) : activeProfileAvatar ? (
              <img
                src={activeProfileAvatar}
                alt={activeProfile.name}
                style={{
                  animation: 'avatarFloatSmooth 3.8s ease-in-out infinite',
                  willChange: 'transform',
                }}
                className="h-10 w-10 rounded-full object-cover ring-2 ring-white shadow-[0_8px_18px_-4px_rgba(24,24,27,0.22)] pointer-events-none"
              />
            ) : (
              <span
                style={{
                  animation: 'avatarFloatSmooth 3.8s ease-in-out infinite',
                  willChange: 'transform',
                }}
                className="h-10 w-10 rounded-full bg-white text-[#18181B] ring-1 ring-[#18181B]/10 shadow-[0_8px_18px_-4px_rgba(24,24,27,0.16)] flex items-center justify-center text-xs pointer-events-none"
              >
                {profileInitial}
              </span>
            )}
          </button>
        </div>

        {/* มุมขวาบนสำหรับ Desktop (≥ 1280px): Cutout Avatar PNG + อีเมล */}
        <div className="hidden xl:flex items-center gap-1">
          {activeCutoutAvatar && (
            <button
              type="button"
              onClick={() => setAuthViewOpen((prev) => !prev)}
              aria-label={topAccountLabel}
              className="h-14 w-14 flex items-center justify-center shrink-0 bg-transparent hover:scale-105 transition cursor-pointer"
            >
              <img
                src={activeCutoutAvatar}
                alt={topAccountLabel}
                style={{
                  animation: 'avatarFloatSmooth 3.8s ease-in-out infinite',
                  willChange: 'transform',
                }}
                className="h-14 w-14 object-contain bg-transparent pointer-events-none drop-shadow-[0_8px_14px_rgba(24,24,27,0.2)]"
              />
            </button>
          )}

          <button
            type="button"
            onClick={() => setAuthViewOpen((prev) => !prev)}
            className="group inline-flex items-center gap-2.5 rounded-full bg-[#F5F6FA] hover:bg-white px-4 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 shadow-2xs transition cursor-pointer"
          >
            <span className="truncate max-w-52 text-[#18181B]">
              {topAccountLabel}
            </span>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              className={`h-3.5 w-3.5 text-[#18181B]/75 transition-transform duration-200 shrink-0 ${
                authViewOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              <path
                d="M5.5 7.75 10 12.25l4.5-4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </header>

      {/* ==================== Body Row: Halo Soft-Bevel Sidebar (ซ้าย) + Main Content (ขวา) ==================== */}
      <div className="flex-1 flex flex-col md:flex-row min-w-0">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenAddModal={handleOpenAddModal}
          onOpenAuthModal={() => setAuthViewOpen(true)}
          isSignedIn={Boolean(authRecord)}
          userEmail={authRecord?.email || null}
          cutoutAvatarUrl={activeCutoutAvatar}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          {/* แถบแจ้งเตือนชัดเจนเมื่อ Logout / ยังไม่ได้เข้าสู่ระบบ */}
          {!isAuthenticated && !authViewOpen && (
            <div className="px-4 sm:px-6 xl:px-8 pt-2 max-w-[1400px] w-full mx-auto">
              <div className="rounded-2xl bg-white ring-1 ring-[#18181B]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'ยังไม่ทราบผู้ใช้งาน · ยังไม่ได้บันทึกข้อมูล (กรุณาเข้าสู่ระบบด้วย Google หรืออีเมลที่ยืนยันแล้ว)'
                    : 'Unknown User · Data not saved yet (Please sign in with Google or verified email)'}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAuthViewOpen(true)}
                    className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-3.5 py-1.5 text-xs transition cursor-pointer"
                  >
                    {lang === 'th' ? 'อีเมล / สมัครสมาชิก' : 'Email / Sign up'}
                  </button>

                  <button
                    type="button"
                    onClick={onStartGoogleOAuth}
                    className="rounded-xl bg-[#18181B] hover:opacity-90 text-white px-3.5 py-1.5 text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <span>G</span>
                    <span>
                      {lang === 'th'
                        ? 'เข้าสู่ระบบด้วย Google'
                        : 'Sign in with Google'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <main className="flex-1 px-4 sm:px-6 xl:px-8 pt-2 md:pt-1 pb-2 md:pb-8 max-w-[1400px] w-full mx-auto">
            <PageTransition pageKey={authViewOpen ? 'auth' : activeTab}>
              {authViewOpen ? (
                <AuthPage
                  session={sessionForAuthPage}
                  onSignIn={onSignIn}
                  onSignOut={onSignOut}
                  onBackToApp={() => setAuthViewOpen(false)}
                  isPasswordRecovery={isPasswordRecovery}
                  onClearPasswordRecovery={onClearPasswordRecovery}
                />
              ) : (
                <>
                  {activeTab === 'overview' && (
                    <OverviewPage
                      onOpenAddModal={handleOpenAddModal}
                      onEditTransaction={handleEditTransaction}
                      onNavigate={handleSelectTab}
                    />
                  )}

                  {activeTab === 'transactions' && (
                    <TransactionsPage
                      onOpenAddModal={handleOpenAddModal}
                      onEditTransaction={handleEditTransaction}
                    />
                  )}

                  {activeTab === 'commitments' && <CommitmentsPage />}

                  {activeTab === 'budgets' && <BudgetsPage />}

                  {activeTab === 'analytics' && (
                    <AnalyticsPage onEditTransaction={handleEditTransaction} />
                  )}

                  {activeTab === 'calendar' && (
                    <CalendarPage
                      onOpenAddModal={handleOpenAddModalForDate}
                      onEditTransaction={handleEditTransaction}
                    />
                  )}

                  {activeTab === 'accounts' && <AccountsPage />}

                  {activeTab === 'settings' && <SettingsPage />}

                  {activeTab === 'profile' && (
                    <ProfilePage
                      onOpenAuthModal={() => setAuthViewOpen(true)}
                      onAvatarsChanged={onAvatarsChanged}
                    />
                  )}
                </>
              )}
            </PageTransition>

            {/* Compact Mobile Footer */}
            <footer className="md:hidden pt-3 pb-1 text-center text-[11px] text-[#71717A] tabular-nums select-none">
              <span>silkysolace. · © 2026</span>
            </footer>
          </main>
        </div>
      </div>

      {/* Mobile Freeze Header + Full-Screen Curved Menu */}
      <MobileNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenAddModal={handleOpenAddModal}
        cutoutAvatarUrl={activeCutoutAvatar}
      />

      {/* Add / Edit Transaction Screen (Fullscreen on Mobile, Modal on iPad & Desktop) */}
      <TransactionModal
        open={modalOpen}
        editingTx={editingTx}
        defaultDate={modalDefaultDate}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
      />

      <style>{`
        @keyframes avatarFloatSmooth {
          0%, 100% {
            transform: translate3d(0, 4px, 0);
          }
          50% {
            transform: translate3d(0, -14px, 0);
          }
        }
      `}</style>
    </div>
  );
};

export function App() {
  const [cutoutAvatars, setCutoutAvatars] = useState<Record<string, string>>(
    () => loadCutoutAvatars()
  );
  const [profileAvatars, setProfileAvatars] = useState<Record<string, string>>(
    () => loadProfileAvatars()
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  useEffect(() => {
    const syncAllAvatars = () => {
      setCutoutAvatars(loadCutoutAvatars());
      setProfileAvatars(loadProfileAvatars());
    };
    window.addEventListener('storage', syncAllAvatars);
    window.addEventListener('gf-cutout-avatars-updated', syncAllAvatars);
    window.addEventListener('gf-profile-avatars-updated', syncAllAvatars);
    return () => {
      window.removeEventListener('storage', syncAllAvatars);
      window.removeEventListener('gf-cutout-avatars-updated', syncAllAvatars);
      window.removeEventListener('gf-profile-avatars-updated', syncAllAvatars);
    };
  }, []);

  const handleAvatarsChanged = useCallback((_next: Record<string, string>) => {
    setCutoutAvatars(loadCutoutAvatars());
    setProfileAvatars(loadProfileAvatars());
  }, []);

  const [authRecord, setAuthRecord] = useState<StoredAuthRecord | null>(() =>
    isSupabaseConfigured ? null : loadSavedAuthRecord()
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;

    const mapSupabaseUser = (user: any): StoredAuthRecord => {
      const providerRaw = user?.app_metadata?.provider;
      const provider: 'google' | 'email' =
        providerRaw === 'google' ? 'google' : 'email';

      return {
        userId: user.id,
        email: user.email,
        name:
          (user.user_metadata?.full_name as string) ||
          (user.user_metadata?.name as string) ||
          user.email.split('@')[0] ||
          'User',
        provider,
        signedInAt: new Date().toISOString(),
      };
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user;
      if (user && user.email) {
        setAuthRecord(mapSupabaseUser(user));
      } else {
        setAuthRecord(null);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        }
        const user = nextSession?.user;
        if (user && user.email) {
          setAuthRecord(mapSupabaseUser(user));
        } else {
          setAuthRecord(null);
        }
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleStartGoogleOAuth = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      return;
    }

    const fallbackRecord: StoredAuthRecord = {
      userId: 'local-user@gmail.com',
      email: 'user@gmail.com',
      name: 'Google User (Local)',
      provider: 'google',
      signedInAt: new Date().toISOString(),
    };
    setAuthRecord(fallbackRecord);
    try {
      window.localStorage.setItem(
        AUTH_SESSION_STORAGE_KEY,
        JSON.stringify(fallbackRecord)
      );
    } catch {
      // ignore
    }
  }, []);

  const handleSignIn = useCallback(
    (nextSession: AuthSession) => {
      if (
        nextSession.provider === 'google' &&
        isSupabaseConfigured &&
        supabase
      ) {
        void handleStartGoogleOAuth();
        return;
      }

      if (isSupabaseConfigured && supabase) {
        supabase.auth.getSession().then(({ data }) => {
          const user = data.session?.user;
          if (user && user.email) {
            setAuthRecord({
              userId: user.id,
              email: user.email,
              name:
                nextSession.name ||
                (user.user_metadata?.full_name as string) ||
                user.email.split('@')[0] ||
                'User',
              provider: nextSession.provider,
              signedInAt: nextSession.signedInAt,
            });
          }
        });
        return;
      }

      const record: StoredAuthRecord = {
        ...nextSession,
        userId: `local-${nextSession.email.trim().toLowerCase()}`,
      };
      setAuthRecord(record);
      try {
        window.localStorage.setItem(
          AUTH_SESSION_STORAGE_KEY,
          JSON.stringify(record)
        );
      } catch {
        // ignore
      }
    },
    [handleStartGoogleOAuth]
  );

  const handleSignOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setAuthRecord(null);
    setIsPasswordRecovery(false);
    try {
      window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return (
    <FinanceProvider authUserId={authRecord?.userId ?? null}>
      <StarCursorTrail />
      <AppWorkspace
        authRecord={authRecord}
        cutoutAvatars={cutoutAvatars}
        profileAvatars={profileAvatars}
        isPasswordRecovery={isPasswordRecovery}
        onClearPasswordRecovery={() => setIsPasswordRecovery(false)}
        onAvatarsChanged={handleAvatarsChanged}
        onStartGoogleOAuth={handleStartGoogleOAuth}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />
    </FinanceProvider>
  );
}

export default App;