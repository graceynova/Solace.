import React, { useEffect, useState } from 'react';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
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
  onSignOut: () => void | Promise<void>;
  onBackToApp: () => void;
  isPasswordRecovery?: boolean;
  onClearPasswordRecovery?: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  session,
  onSignIn,
  onSignOut,
  onBackToApp,
  isPasswordRecovery = false,
  onClearPasswordRecovery,
}) => {
  const { activeProfile } = useFinance();
  const lang = activeProfile.language;

  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [resending, setResending] = useState<boolean>(false);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    setErrorMessage('');
  }, [mode]);

  const handleResendConfirmation = async (targetEmail: string) => {
    const clean = targetEmail.trim();
    if (!clean) return;
    setErrorMessage('');
    setStatusMessage('');

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        lang === 'th'
          ? 'ยังไม่ได้เชื่อมต่อ Supabase ในไฟล์ .env'
          : 'Supabase is not configured in .env'
      );
      return;
    }

    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: clean,
        options: {
          emailRedirectTo:
            typeof window !== 'undefined' ? window.location.origin : undefined,
        },
      });

      if (error) {
        setErrorMessage(error.message);
      } else {
        setStatusMessage(
          lang === 'th'
            ? `ส่งอีเมลยืนยันตัวตนไปที่ ${clean} อีกครั้งแล้ว กรุณาตรวจกล่องจดหมายหรือโฟลเดอร์ Spam`
            : `Confirmation email resent to ${clean}. Please check your inbox or spam folder.`
        );
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to resend confirmation email'
      );
    } finally {
      setResending(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setStatusMessage('');

    const cleanEmail = email.trim();
    if (!cleanEmail) return;

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        lang === 'th'
          ? 'ยังไม่ได้เชื่อมต่อ Supabase กรุณาตั้งค่า VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY'
          : 'Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    // โหมดลืมรหัสผ่าน -> ส่งอีเมลรีเซ็ตรหัสผ่านจริง
    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo:
              typeof window !== 'undefined' ? window.location.origin : undefined,
          }
        );

        if (error) {
          setErrorMessage(error.message);
        } else {
          setStatusMessage(
            lang === 'th'
              ? `ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ ${cleanEmail} เรียบร้อยแล้ว กรุณาเปิดอีเมลเพื่อดำเนินการต่อ`
              : `Password reset link sent to ${cleanEmail}. Please check your inbox.`
          );
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to send reset email'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password.trim()) return;

    // โหมดสมัครสมาชิกใหม่ -> สร้างบัญชีบน Supabase และส่งอีเมลยืนยันตัวตนจริง
    if (mode === 'signup') {
      if (password.length < 6) {
        setErrorMessage(
          lang === 'th'
            ? 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร'
            : 'Password must be at least 6 characters long.'
        );
        return;
      }

      if (password !== confirmPassword) {
        setErrorMessage(
          lang === 'th'
            ? 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'
            : 'Passwords do not match.'
        );
        return;
      }

      const derivedName =
        name.trim() || cleanEmail.split('@')[0] || 'Finance User';

      setSubmitting(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo:
              typeof window !== 'undefined' ? window.location.origin : undefined,
            data: {
              full_name: derivedName,
              name: derivedName,
            },
          },
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        // กรณี Supabase ส่งข้อมูล identities ว่างแปลว่าอีเมลนี้เคยสมัครไว้แล้ว
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setErrorMessage(
            lang === 'th'
              ? 'อีเมลนี้มีบัญชีอยู่ในระบบแล้ว กรุณาสลับไปหน้า Log in หรือกดลืมรหัสผ่าน'
              : 'An account with this email already exists. Please log in or reset your password.'
          );
          return;
        }

        if (data.session && data.user?.email) {
          onSignIn({
            email: data.user.email,
            name: derivedName,
            provider: 'email',
            signedInAt: new Date().toISOString(),
          });
          setStatusMessage(
            lang === 'th'
              ? 'สร้างบัญชีและเข้าสู่ระบบเรียบร้อยแล้ว'
              : 'Account created and signed in.'
          );
        } else {
          // สถานะปกติเมื่อเปิด Confirm email: ส่งอีเมลยืนยันไปแล้ว รอผู้ใช้กดลิงก์ในอีเมล
          setPendingVerifyEmail(cleanEmail);
          setPassword('');
          setConfirmPassword('');
          setStatusMessage(
            lang === 'th'
              ? `ส่งอีเมลยืนยันตัวตนไปที่ ${cleanEmail} เรียบร้อยแล้ว! กรุณาเปิดกล่องจดหมาย (หรือโฟลเดอร์ Spam) แล้วคลิกลิงก์ยืนยันก่อนเข้าสู่ระบบ`
              : `Verification email sent to ${cleanEmail}! Please open your inbox (or spam folder) and click the confirmation link before logging in.`
          );
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to create account'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // โหมดเข้าสู่ระบบด้วยอีเมลและรหัสผ่านจริง
    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const lowerMsg = error.message.toLowerCase();
        if (
          lowerMsg.includes('email not confirmed') ||
          lowerMsg.includes('not confirmed')
        ) {
          setPendingVerifyEmail(cleanEmail);
          setErrorMessage(
            lang === 'th'
              ? 'บัญชีนี้ยังไม่ได้กดยืนยันอีเมล กรุณาตรวจสอบกล่องจดหมายของคุณ หรือกดปุ่มส่งอีเมลยืนยันอีกครั้งด้านล่าง'
              : 'Your email is not confirmed yet. Please check your inbox or resend the verification email below.'
          );
        } else if (lowerMsg.includes('invalid login credentials')) {
          setErrorMessage(
            lang === 'th'
              ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
              : 'Invalid email or password.'
          );
        } else {
          setErrorMessage(error.message);
        }
        return;
      }

      if (data.user && data.user.email) {
        const resolvedName =
          (data.user.user_metadata?.full_name as string) ||
          (data.user.user_metadata?.name as string) ||
          data.user.email.split('@')[0] ||
          'Finance User';

        setPendingVerifyEmail('');
        onSignIn({
          email: data.user.email,
          name: resolvedName,
          provider: 'email',
          signedInAt: new Date().toISOString(),
        });
        setStatusMessage(
          lang === 'th' ? 'เข้าสู่ระบบเรียบร้อยแล้ว' : 'Signed in successfully.'
        );
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sign in'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setStatusMessage('');

    if (!isSupabaseConfigured || !supabase) return;
    if (newPassword.length < 6) {
      setErrorMessage(
        lang === 'th'
          ? 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร'
          : 'New password must be at least 6 characters long.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setErrorMessage(error.message);
      } else {
        setNewPassword('');
        onClearPasswordRecovery?.();
        setStatusMessage(
          lang === 'th'
            ? 'เปลี่ยนรหัสผ่านใหม่เรียบร้อยแล้ว สามารถใช้งานต่อได้ทันที'
            : 'Password updated successfully.'
        );
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update password'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage('');
    setStatusMessage('');

    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage(
        lang === 'th'
          ? 'ยังไม่ได้เชื่อมต่อ Supabase ในไฟล์ .env'
          : 'Supabase is not configured in .env'
      );
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo:
            typeof window !== 'undefined' ? window.location.origin : undefined,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        setErrorMessage(error.message);
        setSubmitting(false);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Google sign-in failed'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-6 md:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {isPasswordRecovery
                ? lang === 'th'
                  ? 'ตั้งรหัสผ่านใหม่'
                  : 'Set New Password'
                : mode === 'signup'
                  ? lang === 'th'
                    ? 'สมัครใช้งานและยืนยันอีเมล'
                    : 'Sign up & Verify Email'
                  : mode === 'forgot'
                    ? lang === 'th'
                      ? 'กู้คืนรหัสผ่าน'
                      : 'Reset Password'
                    : lang === 'th'
                      ? 'เข้าสู่ระบบ (Log in)'
                      : 'Log in'}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'เชื่อมต่อบัญชี Google หรือสมัครด้วยอีเมลพร้อมระบบยืนยันตัวตนทางอีเมลจริง'
                : 'Sign in with Google or register with real email verification to sync across devices'}
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToApp}
            className="rounded-2xl gf-tactile-light px-4 py-2 text-xs transition cursor-pointer shrink-0 self-start sm:self-auto"
          >
            ← {lang === 'th' ? 'กลับไปหน้าภาพรวม' : 'Back to Overview'}
          </button>
        </div>
      </SmoothReveal>

      {/* Error Alert */}
      {errorMessage && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-2xl bg-rose-50 ring-1 ring-rose-500/20 px-4 py-3 text-xs text-[#BE123C]">
            {errorMessage}
          </div>
        </SmoothReveal>
      )}

      {/* Status Alert */}
      {statusMessage && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-2xl bg-emerald-50/90 ring-1 ring-emerald-600/20 px-4 py-3 text-xs text-[#15803D]">
            {statusMessage}
          </div>
        </SmoothReveal>
      )}

      {/* แถบแจ้งเตือนรอยืนยันอีเมล + ปุ่มส่งอีเมลยืนยันซ้ำ */}
      {pendingVerifyEmail && !session && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/10 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[10px] text-amber-900">
                ✉️{' '}
                {lang === 'th'
                  ? 'รอการยืนยันอีเมล (Pending Verification)'
                  : 'Pending Email Confirmation'}
              </span>
              <h2 className="text-base text-[#18181B] pt-0.5">
                {pendingVerifyEmail}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'ระบบได้ส่งลิงก์ยืนยันไปที่อีเมลนี้แล้ว กรุณากดยืนยันในอีเมลก่อน แล้วจึงกลับมาเข้าสู่ระบบ'
                  : 'Click the verification link sent to this email address, then log in.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={resending}
                onClick={() => handleResendConfirmation(pendingVerifyEmail)}
                className="rounded-2xl gf-tactile-light px-4 py-2 text-xs disabled:opacity-50 cursor-pointer"
              >
                {resending
                  ? lang === 'th'
                    ? 'กำลังส่ง...'
                    : 'Sending...'
                  : lang === 'th'
                    ? 'ส่งอีเมลยืนยันอีกครั้ง'
                    : 'Resend Email'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setEmail(pendingVerifyEmail);
                  setMode('login');
                }}
                className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'ไปหน้าเข้าสู่ระบบ' : 'Go to Log in'}
              </button>
            </div>
          </div>
        </SmoothReveal>
      )}

      {/* Active Session Banner if Signed In */}
      {session && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[10px] text-[#15803D]">
                ✓{' '}
                {session.provider === 'google'
                  ? 'Google Verified'
                  : 'Email Verified'}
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
                className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'ไปที่แอป' : 'Continue to App'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  setStatusMessage(
                    lang === 'th' ? 'ออกจากระบบเรียบร้อยแล้ว' : 'Signed out.'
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

      {/* Form ตั้งรหัสผ่านใหม่เมื่อคลิกลิงก์ Reset Password จากอีเมล */}
      {isPasswordRecovery && (
        <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
          <form
            onSubmit={handleUpdateNewPassword}
            className="max-w-lg rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4"
          >
            <h2 className="text-lg text-[#18181B]">
              {lang === 'th'
                ? 'กำหนดรหัสผ่านใหม่ของคุณ'
                : 'Enter your new password'}
            </h2>
            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)'
                  : 'New Password (min 6 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl gf-tactile-dark py-3 px-5 text-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? lang === 'th'
                  ? 'กำลังบันทึก...'
                  : 'Saving...'
                : lang === 'th'
                  ? 'บันทึกรหัสผ่านใหม่'
                  : 'Save New Password'}
            </button>
          </form>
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg text-[#18181B]">
                {mode === 'login'
                  ? lang === 'th'
                    ? 'เข้าสู่ระบบด้วยอีเมล'
                    : 'Sign in with Email'
                  : mode === 'signup'
                    ? lang === 'th'
                      ? 'สมัครสมาชิกด้วยอีเมล'
                      : 'Create an Account'
                    : lang === 'th'
                      ? 'ส่งลิงก์รีเซ็ตรหัสผ่าน'
                      : 'Reset Password'}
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

            {mode !== 'forgot' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#71717A]">
                    {mode === 'signup'
                      ? lang === 'th'
                        ? 'รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)'
                        : 'Password (min 6 characters)'
                      : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-[11px] text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
                    >
                      {lang === 'th' ? 'ลืมรหัสผ่าน?' : 'Forgot password?'}
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {mode === 'signup' && (
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ยืนยันรหัสผ่านอีกครั้ง' : 'Confirm Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl gf-tactile-dark py-3 px-5 text-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? lang === 'th'
                  ? 'กำลังดำเนินการ...'
                  : 'Processing...'
                : mode === 'login'
                  ? lang === 'th'
                    ? 'เข้าสู่ระบบ'
                    : 'Log in'
                  : mode === 'signup'
                    ? lang === 'th'
                      ? 'สมัครใช้งานและส่งอีเมลยืนยัน'
                      : 'Sign up & Send Verification Email'
                    : lang === 'th'
                      ? 'ส่งลิงก์รีเซ็ตรหัสผ่านไปที่อีเมล'
                      : 'Send Reset Link'}
            </button>

            {mode === 'forgot' && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                >
                  ← {lang === 'th' ? 'กลับไปหน้าเข้าสู่ระบบ' : 'Back to Log in'}
                </button>
              </div>
            )}
          </form>

          {/* Google Sign-In Card */}
          <div className="lg:col-span-5 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[10px] text-[#71717A] ring-1 ring-[#18181B]/8">
                Google OAuth
              </span>
              <h2 className="text-lg text-[#18181B] pt-1">
                {lang === 'th'
                  ? 'เข้าสู่ระบบด้วย Google'
                  : 'Continue with Google'}
              </h2>
              <p className="text-xs text-[#71717A] leading-relaxed">
                {lang === 'th'
                  ? 'เลือกบัญชี Google ของคุณเพื่อเข้าสู่ระบบทันทีและซิงก์ข้อมูลการเงินขึ้น Cloud อัตโนมัติ'
                  : 'Sign in with your Google account to sync your finance workspace across all devices'}
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleLogin}
              className="w-full rounded-2xl gf-tactile-light py-3 px-4 text-xs flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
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