import React, { useEffect, useState } from 'react';
import { BigFloatingAvatarStage } from '../components/BigFloatingAvatarStage';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { ProfileActionModal } from '../components/ProfileActionModal';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useFinance } from '../store/financeStore';
import { LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

export const PROFILE_AVATARS_STORAGE_KEY = 'grace_finance_profile_avatars_v1';
export const CUTOUT_AVATARS_STORAGE_KEY = 'grace_finance_cutout_avatars_v1';
export const PROFILE_DESCRIPTIONS_STORAGE_KEY =
  'grace_finance_profile_descriptions_v1';
const AUTH_SESSION_STORAGE_KEY = 'grace_finance_auth_session_v1';
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export function loadProfileAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROFILE_AVATARS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveProfileAvatars(avatars: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PROFILE_AVATARS_STORAGE_KEY,
      JSON.stringify(avatars)
    );
    window.dispatchEvent(new Event('gf-profile-avatars-updated'));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCutoutAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUTOUT_AVATARS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveCutoutAvatars(avatars: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CUTOUT_AVATARS_STORAGE_KEY,
      JSON.stringify(avatars)
    );
    window.dispatchEvent(new Event('gf-cutout-avatars-updated'));
  } catch {
    // ignore storage quota errors
  }
}

export function loadProfileDescriptions(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROFILE_DESCRIPTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveProfileDescriptions(
  descriptions: Record<string, string>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PROFILE_DESCRIPTIONS_STORAGE_KEY,
      JSON.stringify(descriptions)
    );
  } catch {
    // ignore storage quota errors
  }
}

function formatLastSyncLabel(
  isoString: string | null,
  lang: LanguageCode
): string {
  if (!isoString) {
    return lang === 'th' ? 'ยังไม่เคยซิงก์' : 'Not synced yet';
  }
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface ProfilePageProps {
  onOpenAuthModal?: () => void;
  onAvatarsChanged?: (next: Record<string, string>) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  onOpenAuthModal,
  onAvatarsChanged,
}) => {
  const {
    state,
    activeProfile,
    isAuthenticated,
    cloudStatus,
    cloudError,
    lastSyncAt,
    syncNow,
    switchProfile,
    addProfile,
    updateProfile,
    deleteProfile,
  } = useFinance();

  const lang = activeProfile.language;

  const [avatars, setAvatars] = useState<Record<string, string>>(() =>
    loadProfileAvatars()
  );
  const [cutoutAvatars, setCutoutAvatars] = useState<Record<string, string>>(
    () => loadCutoutAvatars()
  );
  const [descriptions, setDescriptions] = useState<Record<string, string>>(
    () => loadProfileDescriptions()
  );

  const [editName, setEditName] = useState(activeProfile.name);
  const [editSubtitle, setEditSubtitle] = useState(
    descriptions[activeProfile.id] || activeProfile.subtitle || ''
  );
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileSubtitle, setNewProfileSubtitle] = useState('');
  const [modalMode, setModalMode] = useState<'edit' | 'create' | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'ok' | 'err'>('ok');

  // ซิงก์ state รูปและคำอธิบายเมื่อ state.profiles เปลี่ยน (เช่น ดึงมาจาก Supabase)
  useEffect(() => {
    const localAv = loadProfileAvatars();
    const localCu = loadCutoutAvatars();
    const localDe = loadProfileDescriptions();

    const mergedAv: Record<string, string> = { ...localAv };
    const mergedCu: Record<string, string> = { ...localCu };
    const mergedDe: Record<string, string> = { ...localDe };

    for (const prof of state.profiles) {
      if (prof.avatarUrl) mergedAv[prof.id] = prof.avatarUrl;
      if (prof.cutoutAvatarUrl) mergedCu[prof.id] = prof.cutoutAvatarUrl;
      if (prof.subtitle) mergedDe[prof.id] = prof.subtitle;
    }

    setAvatars(mergedAv);
    setCutoutAvatars(mergedCu);
    setDescriptions(mergedDe);
  }, [state.profiles]);

  useEffect(() => {
    const handleMediaEvent = () => {
      setAvatars(loadProfileAvatars());
      setCutoutAvatars(loadCutoutAvatars());
      setDescriptions(loadProfileDescriptions());
    };
    window.addEventListener('storage', handleMediaEvent);
    window.addEventListener('gf-profile-avatars-updated', handleMediaEvent);
    window.addEventListener('gf-cutout-avatars-updated', handleMediaEvent);
    return () => {
      window.removeEventListener('storage', handleMediaEvent);
      window.removeEventListener('gf-profile-avatars-updated', handleMediaEvent);
      window.removeEventListener('gf-cutout-avatars-updated', handleMediaEvent);
    };
  }, []);

  useEffect(() => {
    setEditName(activeProfile.name);
    setEditSubtitle(
      descriptions[activeProfile.id] ?? activeProfile.subtitle ?? ''
    );
  }, [activeProfile.id, activeProfile.name, activeProfile.subtitle, descriptions]);

  const currentAvatar = avatars[activeProfile.id] || '';
  const currentCutoutAvatar = cutoutAvatars[activeProfile.id] || '';
  const profileInitial = (editName || activeProfile.name || 'G')
    .trim()
    .charAt(0)
    .toUpperCase();

  const handleSelectProfile = (id: string) => {
    switchProfile(id);
    const target = state.profiles.find((p) => p.id === id);
    if (target) {
      setEditName(target.name);
      setEditSubtitle(descriptions[id] ?? target.subtitle ?? '');
    }
    setStatusMsg('');
  };

  // อัปโหลดรูป Profile ปกติ + บันทึกลง profile เพื่อซิงก์ข้ามอุปกรณ์
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setStatusKind('err');
      setStatusMsg(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพเท่านั้นครับ (ไม่เกิน 5 MB)'
          : 'Please select an image file (under 5 MB).'
      );
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setStatusKind('err');
      setStatusMsg(
        lang === 'th'
          ? 'ขนาดไฟล์เกิน 5 MB กรุณาเลือกรูปที่ขนาดไม่เกิน 5 MB ครับ'
          : 'File size exceeds 5 MB. Please choose an image under 5 MB.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const nextAvatars = {
        ...avatars,
        [activeProfile.id]: reader.result,
      };
      setAvatars(nextAvatars);
      saveProfileAvatars(nextAvatars);
      updateProfile(activeProfile.id, { avatarUrl: reader.result });
      onAvatarsChanged?.(nextAvatars);
      setStatusKind('ok');
      setStatusMsg(
        lang === 'th'
          ? 'อัปเดตรูปโปรไฟล์เรียบร้อยแล้วครับ'
          : 'Profile photo updated.'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    const nextAvatars = { ...avatars };
    delete nextAvatars[activeProfile.id];
    setAvatars(nextAvatars);
    saveProfileAvatars(nextAvatars);
    updateProfile(activeProfile.id, { avatarUrl: '' });
    onAvatarsChanged?.(nextAvatars);
    setStatusKind('ok');
    setStatusMsg(
      lang === 'th' ? 'ลบรูปโปรไฟล์แล้วครับ' : 'Profile photo removed.'
    );
  };

  // อัปโหลด Avatar PNG ไดคัท สำหรับวางข้างอีเมล + บันทึกลง profile เพื่อซิงก์ข้ามอุปกรณ์
  const handleCutoutAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPng =
      file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
    if (!isPng) {
      setStatusKind('err');
      setStatusMsg(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์ .png ที่ไดคัทพื้นหลังโปร่งใสแล้วครับ'
          : 'Please select a .png image file with a transparent background.'
      );
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setStatusKind('err');
      setStatusMsg(
        lang === 'th'
          ? 'ขนาดไฟล์เกิน 5 MB กรุณาเลือกไฟล์ PNG ที่ขนาดไม่เกิน 5 MB ครับ'
          : 'File size exceeds 5 MB. Please choose a PNG under 5 MB.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const nextCutouts = {
        ...cutoutAvatars,
        [activeProfile.id]: reader.result,
      };
      setCutoutAvatars(nextCutouts);
      saveCutoutAvatars(nextCutouts);
      updateProfile(activeProfile.id, { cutoutAvatarUrl: reader.result });
      setStatusKind('ok');
      setStatusMsg(
        lang === 'th'
          ? 'อัปเดต Avatar PNG ข้างอีเมลเรียบร้อยแล้วครับ'
          : 'Cutout PNG avatar next to email updated.'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCutoutAvatar = () => {
    const nextCutouts = { ...cutoutAvatars };
    delete nextCutouts[activeProfile.id];
    setCutoutAvatars(nextCutouts);
    saveCutoutAvatars(nextCutouts);
    updateProfile(activeProfile.id, { cutoutAvatarUrl: '' });
    setStatusKind('ok');
    setStatusMsg(
      lang === 'th'
        ? 'ลบ Avatar PNG ข้างอีเมลเรียบร้อยแล้วครับ'
        : 'Cutout PNG avatar removed.'
    );
  };

  const handleSaveCurrentProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return;
    const cleanDesc = editSubtitle.trim();

    updateProfile(activeProfile.id, {
      name: trimmed,
      subtitle: cleanDesc || undefined,
    });

    const nextDescriptions = {
      ...descriptions,
      [activeProfile.id]: cleanDesc,
    };
    setDescriptions(nextDescriptions);
    saveProfileDescriptions(nextDescriptions);

    setModalMode(null);
    setStatusKind('ok');
    setStatusMsg(
      lang === 'th'
        ? 'บันทึกชื่อและข้อมูลโปรไฟล์เรียบร้อยแล้วครับ'
        : 'Profile name and details saved.'
    );
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    addProfile(
      trimmed,
      activeProfile.baseCurrency,
      newProfileSubtitle.trim() || undefined
    );
    setNewProfileName('');
    setNewProfileSubtitle('');
    setModalMode(null);
    setStatusKind('ok');
    setStatusMsg(
      lang === 'th'
        ? 'สร้างโปรไฟล์ใหม่เรียบร้อยแล้วครับ'
        : 'Created new profile successfully.'
    );
  };

  const handleAuthButtonClick = async () => {
    if (!isAuthenticated) {
      onOpenAuthModal?.();
      return;
    }

    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
      try {
        window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
      setStatusKind('ok');
      setStatusMsg(
        lang === 'th' ? 'ออกจากระบบเรียบร้อยแล้วครับ' : 'Logged out.'
      );
      return;
    }

    onOpenAuthModal?.();
  };

  const handleManualSync = async () => {
    setStatusMsg('');
    const result = await syncNow('auto');
    if (result.ok) {
      setStatusKind('ok');
      if (result.action === 'pulled') {
        setStatusMsg(
          lang === 'th'
            ? '✓ ดึงข้อมูลและรูปโปรไฟล์ล่าสุดจากอุปกรณ์อื่นมาอัปเดตเรียบร้อยแล้วครับ'
            : '✓ Pulled latest data & profile photos from cloud.'
        );
      } else {
        setStatusMsg(
          lang === 'th'
            ? '✓ ส่งข้อมูลและรูปโปรไฟล์ล่าสุดขึ้นคลาวด์เรียบร้อยแล้วครับ'
            : '✓ Synced latest data & profile photos to cloud.'
        );
      }
    } else {
      setStatusKind('err');
      setStatusMsg(
        result.error ||
          (lang === 'th'
            ? 'ซิงก์ข้อมูลไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'
            : 'Sync failed. Please check your connection.')
      );
    }
  };

  const syncDotClass =
    cloudStatus === 'syncing'
      ? 'bg-amber-500 animate-pulse'
      : cloudStatus === 'synced'
        ? 'bg-[#16A34A]'
        : cloudStatus === 'error'
          ? 'bg-[#E11D48]'
          : 'bg-[#A1A1AA]';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {activeProfile.name}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {lang === 'th' ? 'โปรไฟล์' : 'Profile'}
            </h1>
            <p className="text-sm text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'ตั้งชื่อที่แสดงผล อัปโหลดรูปโปรไฟล์ และตั้งค่า Avatar PNG ไดคัทข้างอีเมล'
                : 'Set your display name, upload a profile photo, and configure your cutout PNG avatar next to email'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAuthenticated && (
              <button
                type="button"
                disabled={cloudStatus === 'syncing'}
                onClick={() => void handleManualSync()}
                title={
                  lastSyncAt
                    ? `${lang === 'th' ? 'ซิงก์ล่าสุด:' : 'Last synced:'} ${formatLastSyncLabel(lastSyncAt, lang)}`
                    : undefined
                }
                className="inline-flex items-center gap-2 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-3.5 py-2 text-xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <span className={`h-2 w-2 rounded-full ${syncDotClass}`} />
                <span>
                  {cloudStatus === 'syncing'
                    ? lang === 'th'
                      ? 'กำลังซิงก์...'
                      : 'Syncing...'
                    : '↻ Sync Now'}
                </span>
              </button>
            )}

            {(onOpenAuthModal || isAuthenticated) && (
              <button
                type="button"
                onClick={() => void handleAuthButtonClick()}
                className={`rounded-2xl px-4 py-2 text-xs transition cursor-pointer whitespace-nowrap ring-1 ${
                  isAuthenticated
                    ? 'bg-rose-50 hover:bg-rose-100 text-[#E11D48] ring-rose-500/20'
                    : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                }`}
              >
                {isAuthenticated ? 'Log out' : 'Log in / Sign up'}
              </button>
            )}

            <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 px-4 py-2 text-xs text-[#71717A] whitespace-nowrap">
              {lang === 'th' ? 'สกุลเงินหลัก:' : 'Base Currency:'}{' '}
              <strong className="text-[#18181B]">
                {activeProfile.baseCurrency === 'THB'
                  ? '฿ (THB)'
                  : activeProfile.baseCurrency}
              </strong>
            </div>
          </div>
        </div>
      </SmoothReveal>

      {(statusMsg || cloudError) && (
        <SmoothReveal delayMs={getStaggerDelay(1)}>
          <div
            className={`rounded-2xl bg-white ring-1 ring-[#18181B]/8 px-4 py-3 text-xs ${
              cloudError || statusKind === 'err'
                ? 'text-[#E11D48]'
                : 'text-[#15803D]'
            }`}
          >
            {statusMsg || cloudError}
          </div>
        </SmoothReveal>
      )}

      {/* ซ้าย (7 คอลัมน์): การ์ดข้อมูลโปรไฟล์ | ขวา (5 คอลัมน์): น้อง Big Floating Avatar */}
      <SmoothReveal delayMs={getStaggerDelay(2)}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 flex flex-col gap-5">
            <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg text-[#18181B]">
                  {lang === 'th' ? 'โปรไฟล์ทั้งหมด' : 'All Profiles'}
                </h2>
                {isAuthenticated && lastSyncAt && (
                  <span className="text-[11px] text-[#71717A] tabular-nums">
                    {lang === 'th' ? 'ซิงก์ล่าสุด:' : 'Synced:'}{' '}
                    {formatLastSyncLabel(lastSyncAt, lang)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {state.profiles.map((prof) => {
                  const isCurrent = prof.id === activeProfile.id;
                  const pAvatar = avatars[prof.id] || prof.avatarUrl || '';
                  const pDesc = descriptions[prof.id] ?? prof.subtitle;
                  const pInitial = (prof.name || 'G')
                    .trim()
                    .charAt(0)
                    .toUpperCase();

                  return (
                    <div
                      key={prof.id}
                      className={`rounded-3xl p-4 flex flex-col justify-between gap-3 transition ${
                        isCurrent
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/8'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {pAvatar ? (
                              <img
                                src={pAvatar}
                                alt={prof.name}
                                className="h-9 w-9 rounded-full object-cover shrink-0 ring-1 ring-white/40"
                              />
                            ) : (
                              <span
                                className={`h-9 w-9 rounded-full flex items-center justify-center text-xs shrink-0 ${
                                  isCurrent
                                    ? 'bg-white text-[#18181B]'
                                    : 'bg-[#18181B] text-white'
                                }`}
                              >
                                {pInitial}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] truncate ${
                                isCurrent
                                  ? 'bg-white/15 text-white'
                                  : 'bg-white text-[#71717A] ring-1 ring-[#18181B]/8'
                              }`}
                            >
                              {prof.baseCurrency === 'THB'
                                ? '฿ (THB)'
                                : prof.baseCurrency}{' '}
                              • {prof.language.toUpperCase()}
                            </span>
                          </div>

                          {isCurrent && (
                            <span className="text-xs text-[#BEF264] shrink-0">
                              {lang === 'th' ? 'ใช้งานอยู่' : 'Active'}
                            </span>
                          )}
                        </div>

                        <h3 className="text-base mt-1">{prof.name}</h3>
                        {pDesc && (
                          <p
                            className={`text-xs ${
                              isCurrent ? 'text-white/75' : 'text-[#71717A]'
                            }`}
                          >
                            {pDesc}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10">
                        {!isCurrent ? (
                          <button
                            type="button"
                            onClick={() => handleSelectProfile(prof.id)}
                            className="rounded-xl bg-white text-[#18181B] px-3 py-1.5 text-xs hover:bg-[#EFEFEE] transition cursor-pointer"
                          >
                            {lang === 'th' ? 'สลับไปใช้' : 'Switch'}
                          </button>
                        ) : (
                          <span className="text-xs text-white/70">
                            {lang === 'th'
                              ? 'โปรไฟล์ปัจจุบัน'
                              : 'Current profile'}
                          </span>
                        )}

                        {state.profiles.length > 1 && !isCurrent && (
                          <button
                            type="button"
                            onClick={() => deleteProfile(prof.id)}
                            className="text-xs text-[#E11D48] hover:underline cursor-pointer"
                          >
                            {t(lang, 'deleteBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex-1 flex flex-col justify-between space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg text-[#18181B]">
                    {lang === 'th'
                      ? 'รายละเอียดและจัดการโปรไฟล์'
                      : 'Profile Details & Profiles'}
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    {lang === 'th'
                      ? 'แก้ไขข้อมูลโปรไฟล์ปัจจุบันหรือสร้างโปรไฟล์ใหม่ในป๊อปอัป'
                      : 'Edit current profile details or create a new profile in a pop-up'}
                  </p>
                </div>

                <span className="rounded-full bg-[#F7F7F6] px-3 py-1 text-xs text-[#71717A] tabular-nums shrink-0">
                  {state.profiles.length}{' '}
                  {lang === 'th' ? 'โปรไฟล์' : 'profiles'}
                </span>
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl bg-[#F7F7F6] p-4 flex items-center gap-3.5">
                  <div className="h-12 w-12 rounded-full bg-[#18181B] text-white overflow-hidden flex items-center justify-center shrink-0">
                    {currentAvatar ? (
                      <img
                        src={currentAvatar}
                        alt={activeProfile.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-base">{profileInitial}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'รูปโปรไฟล์' : 'Profile Photo'}
                    </p>
                    <p className="text-sm text-[#18181B] truncate">
                      {editName || activeProfile.name}
                    </p>
                    {editSubtitle && (
                      <p className="text-xs text-[#71717A] truncate">
                        {editSubtitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F7F7F6] p-4 flex items-center gap-3.5">
                  <div className="h-12 w-12 flex items-center justify-center shrink-0">
                    {currentCutoutAvatar ? (
                      <img
                        src={currentCutoutAvatar}
                        alt="Cutout PNG Avatar"
                        className="max-h-12 max-w-12 object-contain drop-shadow-[0_6px_12px_rgba(24,24,27,0.18)]"
                      />
                    ) : (
                      <span className="text-xs text-[#71717A]">PNG</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'Avatar PNG ไดคัท (ข้างอีเมล)'
                        : 'Cutout PNG Avatar (Next to email)'}
                    </p>
                    <p className="text-xs text-[#18181B] truncate">
                      {currentCutoutAvatar
                        ? lang === 'th'
                          ? 'ใช้งาน Cutout PNG อยู่'
                          : 'Cutout PNG active'
                        : lang === 'th'
                          ? 'ยังไม่ได้เลือกรูป Cutout PNG'
                          : 'No cutout PNG selected'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setModalMode('create')}
                  className="rounded-2xl gf-tactile-light px-4 py-2.5 text-xs cursor-pointer"
                >
                  + {lang === 'th' ? 'สร้างโปรไฟล์ใหม่' : 'New Profile'}
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('edit')}
                  className="rounded-2xl gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer"
                >
                  {lang === 'th' ? 'แก้ไขโปรไฟล์' : 'Edit Profile'}
                </button>
              </div>
            </section>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center">
            <BigFloatingAvatarStage
              profileId={activeProfile.id}
              lang={lang}
              onStatusMessage={(kind, msg) => {
                setStatusKind(kind);
                setStatusMsg(msg);
              }}
            />
          </div>
        </div>
      </SmoothReveal>

      <ProfileActionModal
        mode={modalMode}
        lang={lang}
        onClose={() => setModalMode(null)}
        editName={editName}
        onChangeEditName={setEditName}
        editSubtitle={editSubtitle}
        onChangeEditSubtitle={setEditSubtitle}
        currentAvatar={currentAvatar}
        currentCutoutAvatar={currentCutoutAvatar}
        profileInitial={profileInitial}
        onAvatarUpload={handleAvatarUpload}
        onRemoveAvatar={handleRemoveAvatar}
        onCutoutAvatarUpload={handleCutoutAvatarUpload}
        onRemoveCutoutAvatar={handleRemoveCutoutAvatar}
        onSubmitEdit={handleSaveCurrentProfile}
        newProfileName={newProfileName}
        onChangeNewProfileName={setNewProfileName}
        newProfileSubtitle={newProfileSubtitle}
        onChangeNewProfileSubtitle={setNewProfileSubtitle}
        onSubmitCreate={handleCreateProfile}
      />
    </div>
  );
};