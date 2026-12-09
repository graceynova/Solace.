import React, { useState } from 'react';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { useFinance } from '../store/financeStore';
import { getStaggerDelay } from '../utils/motion';

export interface AuthSession {
  email: string;
  name: string;
  provider: 'google' | 'email';
  signedInAt: string;
}

interface AuthPageProps {
  session: AuthSession | null;
  onSignIn: (nextSession: AuthSession) => void;
  onSignOut: () => void;
  onBackToApp: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  session,
  onSignIn,
  onSignOut,
  onBackToApp,
}) => {
  const { activeProfile } = useFinance();
  const lang = activeProfile.language;

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [googleEmail, setGoogleEmail] = useState<string>('user@gmail.com');
  const [statusMessage, setStatusMessage] = useState<string>('');

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password.trim()) return;

    const derivedName =
      name.trim() || cleanEmail.split('@')[0] || 'Finance User';

    onSignIn({
      email: cleanEmail,
      name: derivedName,
      provider: 'email',
      signedInAt: new Date().toISOString(),
    });

    setStatusMessage(
      mode === 'login'
        ? lang === 'th'
          ? 'เข้าสู่ระบบเรียบร้อยแล้ว'
          : 'Signed in successfully.'
        : lang === 'th'
        ? 'สร้างบัญชีและเข้าสู่ระบบเรียบร้อยแล้ว'
        : 'Account created and signed in.'
    );
  };

  const handleGoogleLogin = () => {
    const cleanGoogleEmail = googleEmail.trim() || 'user@gmail.com';
    const baseName = cleanGoogleEmail.split('@')[0] || 'Google Account';

    onSignIn({
      email: cleanGoogleEmail,
      name: baseName,
      provider: 'google',
      signedInAt: new Date().toISOString(),
    });

    setStatusMessage(
      lang === 'th'
        ? `เข้าสู่ระบบผ่าน Google (${cleanGoogleEmail}) เรียบร้อยแล้ว`
        : `Signed in with Google (${cleanGoogleEmail}).`
    );
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {mode === 'login'
                ? lang === 'th'
                  ? 'เข้าสู่ระบบ (Log in)'
                  : 'Log in'
                : lang === 'th'
                ? 'สมัครใช้งาน (Sign up)'
                : 'Sign up'}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'เชื่อมต่อบัญชี Google หรืออีเมลสำหรับใช้งานบนคอมพิวเตอร์ iPad และมือถือ'
                : 'Sign in with Google or email to sync across desktop, iPad, and mobile'}
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToApp}
            className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-4 py-2 text-xs transition cursor-pointer shrink-0"
          >
            ← {lang === 'th' ? 'กลับไปหน้าภาพรวม' : 'Back to Overview'}
          </button>
        </div>
      </SmoothReveal>

      {statusMessage && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-2xl bg-white ring-1 ring-[#18181B]/8 px-4 py-3 text-xs text-[#15803D]">
            {statusMessage}
          </div>
        </SmoothReveal>
      )}

      {/* Active Session Banner if Signed In */}
      {session && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="inline-block rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[10px] text-[#15803D]">
                {session.provider === 'google' ? 'Google Account' : 'Email'}
              </span>
              <h2 className="text-base text-[#18181B] pt-0.5">
                {session.name}
              </h2>
              <p className="text-xs text-[#71717A]">{session.email}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBackToApp}
                className="rounded-2xl bg-[#18181B] text-white px-4 py-2 text-xs hover:opacity-90 transition cursor-pointer"
              >
                {lang === 'th' ? 'ไปที่แอป' : 'Continue to App'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  setStatusMessage(
                    lang === 'th' ? 'ออกจากระบบแล้ว' : 'Signed out.'
                  );
                }}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-rose-50 text-[#E11D48] ring-1 ring-[#18181B]/10 px-4 py-2 text-xs transition cursor-pointer"
              >
                {lang === 'th' ? 'ออกจากระบบ' : 'Sign out'}
              </button>
            </div>
          </div>
        </SmoothReveal>
      )}

      {/* Main Auth Grid: Email Form + Google Sign-In Card */}
      <SmoothReveal delayMs={getStaggerDelay(2)}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Email / Password Form */}
          <form
            onSubmit={handleEmailSubmit}
            className="lg:col-span-7 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg text-[#18181B]">
                {mode === 'login'
                  ? lang === 'th'
                    ? 'เข้าสู่ระบบด้วยอีเมล'
                    : 'Sign in with Email'
                  : lang === 'th'
                  ? 'สร้างบัญชีผู้ใช้ใหม่'
                  : 'Create an Account'}
              </h2>

              <div className="inline-flex rounded-full bg-[#F7F7F6] p-0.5 text-[11px] ring-1 ring-[#18181B]/8">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  Sign up
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ชื่อที่แสดง' : 'Display Name'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    lang === 'th' ? 'เช่น พิมพ์ชนก / สตูดิโอ' : 'Your name'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-[#18181B] text-white py-3 px-5 text-xs hover:opacity-90 transition cursor-pointer"
            >
              {mode === 'login'
                ? lang === 'th'
                  ? 'เข้าสู่ระบบ'
                  : 'Log in'
                : lang === 'th'
                ? 'สมัครใช้งาน'
                : 'Sign up'}
            </button>
          </form>

          {/* Google Sign-In Card */}
          <div className="lg:col-span-5 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[10px] text-[#71717A] ring-1 ring-[#18181B]/8">
                Google OAuth / Account
              </span>
              <h2 className="text-lg text-[#18181B] pt-1">
                {lang === 'th'
                  ? 'เข้าสู่ระบบด้วย Google'
                  : 'Continue with Google'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'เลือกหรือกรอกอีเมล Google เพื่อเชื่อมต่อเซสชันการใช้งานของคุณ'
                  : 'Enter or select your Google email to connect your session'}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">Google Email</label>
              <input
                type="email"
                value={googleEmail}
                onChange={(e) => setGoogleEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/12 py-3 px-4 text-xs flex items-center justify-center gap-2.5 transition cursor-pointer"
            >
              <span className="font-bold">G</span>
              <span>
                {lang === 'th'
                  ? 'ดำเนินการต่อด้วย Google'
                  : 'Continue with Google'}
              </span>
            </button>
          </div>
        </div>
      </SmoothReveal>
    </div>
  );
};