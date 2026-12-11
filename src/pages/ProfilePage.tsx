import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DropdownSelect } from '../components/DropdownSelect';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { SolaceLogo } from '../components/SolaceLogo';
import { useFinance } from '../store/financeStore';
import { LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';

export const PROFILE_AVATARS_STORAGE_KEY = 'grace_finance_profile_avatars_v1';
export const CUTOUT_AVATARS_STORAGE_KEY = 'grace_finance_cutout_avatars_v1';
export const PROFILE_DESCRIPTIONS_STORAGE_KEY =
  'grace_finance_profile_descriptions_v1';

const AVATAR_STORAGE_PREFIX = 'grace_finance_avatar_';
const CUTOUT_AVATAR_STORAGE_PREFIX = 'grace_finance_cutout_avatar_';
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export function loadProfileAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROFILE_AVATARS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return {};
}

export function saveProfileAvatars(avatars: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PROFILE_AVATARS_STORAGE_KEY,
      JSON.stringify(avatars)
    );
    window.dispatchEvent(new Event('gf-profile-avatars-updated'));
    window.dispatchEvent(new Event('gf-avatar-updated'));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCutoutAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUTOUT_AVATARS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return {};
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
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return {};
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

export function loadProfileAvatar(profileId: string): string | null {
  if (typeof window === 'undefined') return null;
  const map = loadProfileAvatars();
  if (map[profileId]) return map[profileId];
  try {
    return window.localStorage.getItem(`${AVATAR_STORAGE_PREFIX}${profileId}`);
  } catch {
    return null;
  }
}

export function saveProfileAvatar(profileId: string, dataUrl: string): void {
  const next = { ...loadProfileAvatars(), [profileId]: dataUrl };
  saveProfileAvatars(next);
  try {
    window.localStorage.setItem(`${AVATAR_STORAGE_PREFIX}${profileId}`, dataUrl);
  } catch {
    // ignore storage quota errors
  }
}

export function removeProfileAvatar(profileId: string): void {
  const next = { ...loadProfileAvatars() };
  delete next[profileId];
  saveProfileAvatars(next);
  try {
    window.localStorage.removeItem(`${AVATAR_STORAGE_PREFIX}${profileId}`);
  } catch {
    // ignore storage errors
  }
}

export function loadCutoutAvatar(profileId: string): string | null {
  if (typeof window === 'undefined') return null;
  const map = loadCutoutAvatars();
  if (map[profileId]) return map[profileId];
  try {
    return window.localStorage.getItem(
      `${CUTOUT_AVATAR_STORAGE_PREFIX}${profileId}`
    );
  } catch {
    return null;
  }
}

export function saveCutoutAvatar(profileId: string, dataUrl: string): void {
  const next = { ...loadCutoutAvatars(), [profileId]: dataUrl };
  saveCutoutAvatars(next);
  try {
    window.localStorage.setItem(
      `${CUTOUT_AVATAR_STORAGE_PREFIX}${profileId}`,
      dataUrl
    );
  } catch {
    // ignore storage quota errors
  }
}

export function removeCutoutAvatar(profileId: string): void {
  const next = { ...loadCutoutAvatars() };
  delete next[profileId];
  saveCutoutAvatars(next);
  try {
    window.localStorage.removeItem(
      `${CUTOUT_AVATAR_STORAGE_PREFIX}${profileId}`
    );
  } catch {
    // ignore storage errors
  }
}

function formatLastSyncLabel(
  isoString: string | null,
  lang: LanguageCode
): string {
  if (!isoString) {
    return lang === 'th' ? 'ยังไม่มีข้อมูลการซิงก์' : 'Not synced yet';
  }
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) {
    return isoString;
  }
  return dt.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ProfilePageProps {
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
    cloudStatus,
    lastSyncAt,
    syncNow,
    switchProfile,
    addProfile,
    updateProfile,
    deleteProfile,
  } = useFinance();

  const lang = activeProfile.language;
  const currencies = useMemo(() => {
    const keys = Object.keys(state.exchangeRatesToTHB);
    return keys.includes(activeProfile.baseCurrency)
      ? keys
      : [activeProfile.baseCurrency, ...keys];
  }, [state.exchangeRatesToTHB, activeProfile.baseCurrency]);

  const [avatars, setAvatars] = useState<Record<string, string>>(() =>
    loadProfileAvatars()
  );
  const [cutoutAvatars, setCutoutAvatars] = useState<Record<string, string>>(
    () => loadCutoutAvatars()
  );
  const [descriptions, setDescriptions] = useState<Record<string, string>>(
    () => loadProfileDescriptions()
  );
  const [avatarError, setAvatarError] = useState<string>('');
  const [cutoutError, setCutoutError] = useState<string>('');

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'edit' | 'create'>('edit');

  const [editName, setEditName] = useState<string>(activeProfile.name);
  const [editSubtitle, setEditSubtitle] = useState<string>(
    descriptions[activeProfile.id] || activeProfile.subtitle || ''
  );
  const [editCurrency, setEditCurrency] = useState<string>(
    activeProfile.baseCurrency
  );
  const [editLanguage, setEditLanguage] = useState<LanguageCode>(
    activeProfile.language
  );
  const [editCarryOver, setEditCarryOver] = useState<boolean>(
    activeProfile.carryOverEnabled
  );

  const [newName, setNewName] = useState<string>('');
  const [newSubtitle, setNewSubtitle] = useState<string>('');
  const [newCurrency, setNewCurrency] = useState<string>(
    activeProfile.baseCurrency
  );
  const [newLanguage, setNewLanguage] = useState<LanguageCode>(
    activeProfile.language
  );
  const [newCarryOver, setNewCarryOver] = useState<boolean>(true);
  const [createError, setCreateError] = useState<string>('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cutoutInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAvatars(loadProfileAvatars());
    setCutoutAvatars(loadCutoutAvatars());
    setDescriptions(loadProfileDescriptions());
    setEditName(activeProfile.name);
    setEditSubtitle(
      descriptions[activeProfile.id] ?? activeProfile.subtitle ?? ''
    );
    setEditCurrency(activeProfile.baseCurrency);
    setEditLanguage(activeProfile.language);
    setEditCarryOver(activeProfile.carryOverEnabled);
    setAvatarError('');
    setCutoutError('');
    setConfirmDeleteId(null);
  }, [activeProfile]);

  const avatarUrl =
    avatars[activeProfile.id] || loadProfileAvatar(activeProfile.id);
  const cutoutAvatarUrl =
    cutoutAvatars[activeProfile.id] || loadCutoutAvatar(activeProfile.id);

  const openEditModal = () => {
    setEditName(activeProfile.name);
    setEditSubtitle(
      descriptions[activeProfile.id] ?? activeProfile.subtitle ?? ''
    );
    setEditCurrency(activeProfile.baseCurrency);
    setEditLanguage(activeProfile.language);
    setEditCarryOver(activeProfile.carryOverEnabled);
    setAvatarError('');
    setModalMode('edit');
    setModalOpen(true);
  };

  const openCreateModal = () => {
    setNewName('');
    setNewSubtitle('');
    setNewCurrency(activeProfile.baseCurrency);
    setNewLanguage(activeProfile.language);
    setNewCarryOver(true);
    setCreateError('');
    setModalMode('create');
    setModalOpen(true);
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setAvatarError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพเท่านั้น (PNG, JPG หรือ WEBP)'
          : 'Please select an image file (PNG, JPG, or WEBP).'
      );
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(
        lang === 'th'
          ? 'ขนาดไฟล์รูปต้องไม่เกิน 2 MB'
          : 'Image file size must be 2 MB or smaller.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const nextMap = { ...avatars, [activeProfile.id]: reader.result };
        setAvatarError('');
        setAvatars(nextMap);
        saveProfileAvatar(activeProfile.id, reader.result);
        onAvatarsChanged?.(nextMap);
        setStatusMessage(
          lang === 'th'
            ? 'อัปเดตรูปโปรไฟล์เรียบร้อยแล้วครับ'
            : 'Profile photo updated.'
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    const nextMap = { ...avatars };
    delete nextMap[activeProfile.id];
    setAvatars(nextMap);
    removeProfileAvatar(activeProfile.id);
    onAvatarsChanged?.(nextMap);
    setAvatarError('');
    setStatusMessage(
      lang === 'th' ? 'ลบรูปโปรไฟล์แล้วครับ' : 'Profile photo removed.'
    );
  };

  const handleCutoutAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setCutoutError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพ PNG ไดคัท (พื้นหลังใส)'
          : 'Please select a cutout PNG image file.'
      );
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setCutoutError(
        lang === 'th'
          ? 'ขนาดไฟล์รูปต้องไม่เกิน 2 MB'
          : 'Cutout PNG size must be 2 MB or smaller.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const nextCutouts = {
          ...cutoutAvatars,
          [activeProfile.id]: reader.result,
        };
        setCutoutError('');
        setCutoutAvatars(nextCutouts);
        saveCutoutAvatar(activeProfile.id, reader.result);
        setStatusMessage(
          lang === 'th'
            ? 'อัปเดตรูป Cutout PNG ข้างอีเมลเรียบร้อยแล้วครับ'
            : 'Cutout PNG avatar updated.'
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCutoutAvatar = () => {
    const nextCutouts = { ...cutoutAvatars };
    delete nextCutouts[activeProfile.id];
    setCutoutAvatars(nextCutouts);
    removeCutoutAvatar(activeProfile.id);
    setCutoutError('');
    setStatusMessage(
      lang === 'th' ? 'ลบรูป Cutout PNG แล้วครับ' : 'Cutout PNG removed.'
    );
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return;

    const cleanSub = editSubtitle.trim();
    const nextDescs = { ...descriptions, [activeProfile.id]: cleanSub };
    setDescriptions(nextDescs);
    saveProfileDescriptions(nextDescs);

    updateProfile(activeProfile.id, {
      name: trimmed,
      subtitle: cleanSub || undefined,
      baseCurrency: editCurrency,
      language: editLanguage,
      carryOverEnabled: editCarryOver,
    });
    setModalOpen(false);
    setStatusMessage(
      lang === 'th'
        ? 'บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้วครับ'
        : 'Saved profile details.'
    );
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError(
        lang === 'th'
          ? 'กรุณากรอกชื่อโปรไฟล์ก่อนสร้าง'
          : 'Please enter a profile name.'
      );
      return;
    }

    addProfile(trimmed, newCurrency, newSubtitle.trim() || undefined);
    setModalOpen(false);
    setCreateError('');
    setStatusMessage(
      lang === 'th'
        ? `สร้างโปรไฟล์ "${trimmed}" เรียบร้อยแล้วครับ`
        : `Created profile "${trimmed}".`
    );
  };

  const handleDeleteProfile = (profileId: string) => {
    if (state.profiles.length <= 1) return;
    deleteProfile(profileId);
    setConfirmDeleteId(null);
    setStatusMessage(
      lang === 'th' ? 'ลบโปรไฟล์เรียบร้อยแล้วครับ' : 'Profile deleted.'
    );
  };

  const handleManualSync = async () => {
    setStatusMessage('');
    await syncNow();
    setStatusMessage(
      lang === 'th'
        ? 'อัปเดตสถานะการซิงก์ข้อมูลเรียบร้อยแล้วครับ'
        : 'Cloud sync updated.'
    );
  };

  const initialLetter = (activeProfile.name || 'G')
    .trim()
    .charAt(0)
    .toUpperCase();

  const syncBadgeMeta = useMemo(() => {
    if (cloudStatus === 'syncing') {
      return {
        label: lang === 'th' ? 'กำลังซิงก์...' : 'Syncing...',
        dotClass: 'bg-amber-500 animate-pulse',
        pillClass: 'bg-amber-50 text-amber-800 ring-amber-500/25',
      };
    }
    if (cloudStatus === 'synced') {
      return {
        label: 'Synced',
        dotClass: 'bg-[#16A34A]',
        pillClass: 'bg-emerald-50 text-[#15803D] ring-emerald-500/25',
      };
    }
    if (cloudStatus === 'error') {
      return {
        label: lang === 'th' ? 'ซิงก์ไม่สำเร็จ' : 'Sync Error',
        dotClass: 'bg-[#E11D48]',
        pillClass: 'bg-rose-50 text-[#BE123C] ring-rose-500/25',
      };
    }
    return {
      label: lang === 'th' ? 'ในเครื่อง (Local)' : 'Local Only',
      dotClass: 'bg-[#71717A]',
      pillClass: 'bg-[#F7F7F6] text-[#52525B] ring-[#18181B]/12',
    };
  }, [cloudStatus, lang]);

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#71717A]">
              {lang === 'th' ? 'โปรไฟล์และสมุดบัญชี' : 'PROFILES & LEDGERS'}
            </p>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
              {lang === 'th' ? 'โปรไฟล์' : 'Profile'}
            </h1>
            <p className="text-sm text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'จัดการโปรไฟล์การเงิน สลับบัญชี และสร้างโปรไฟล์ใหม่ผ่านป๊อปอัป'
                : 'Manage financial profiles, switch accounts, and create new profiles in a pop-up'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenAuthModal && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer"
              >
                {lang === 'th' ? 'บัญชี / ซิงก์' : 'Account'}
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-2xl gf-tactile-light px-4 py-2.5 text-xs cursor-pointer"
            >
              + {lang === 'th' ? 'สร้างโปรไฟล์ใหม่' : 'New Profile'}
            </button>
            <button
              type="button"
              onClick={openEditModal}
              className="rounded-2xl gf-tactile-dark px-4 py-2.5 text-xs cursor-pointer"
            >
              {lang === 'th' ? 'แก้ไขโปรไฟล์' : 'Edit Profile'}
            </button>
          </div>
        </div>
      </SmoothReveal>

      {statusMessage && (
        <SmoothReveal delayMs={getStaggerDelay(1)}>
          <div className="rounded-2xl bg-white ring-1 ring-[#18181B]/8 px-4 py-3 text-xs text-[#15803D]">
            {statusMessage}
          </div>
        </SmoothReveal>
      )}

      {/* Cloud Sync Status & Sync Now Card */}
      <SmoothReveal delayMs={getStaggerDelay(1)}>
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-medium text-[#18181B]">
                {lang === 'th' ? 'การซิงก์ข้อมูลคลาวด์' : 'Cloud Sync'}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] ring-1 ${syncBadgeMeta.pillClass}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${syncBadgeMeta.dotClass}`}
                />
                <span>{syncBadgeMeta.label}</span>
              </span>
            </div>
            <p className="text-xs text-[#71717A] tabular-nums">
              {lang === 'th' ? 'อัปเดตล่าสุด:' : 'Last synced:'}{' '}
              <span className="text-[#18181B]">
                {formatLastSyncLabel(lastSyncAt, lang)}
              </span>
            </p>
          </div>

          <button
            type="button"
            disabled={cloudStatus === 'syncing'}
            onClick={() => void handleManualSync()}
            className="rounded-2xl gf-tactile-dark px-4 py-2.5 text-xs text-white cursor-pointer shrink-0 disabled:opacity-60 whitespace-nowrap"
          >
            {cloudStatus === 'syncing'
              ? lang === 'th'
                ? 'กำลังซิงก์...'
                : 'Syncing...'
              : '↻ Sync Now'}
          </button>
        </section>
      </SmoothReveal>

      {/* Active Profile Card */}
      <SmoothReveal delayMs={getStaggerDelay(2)}>
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-16 w-16 rounded-full bg-[#18181B] text-white ring-1 ring-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={activeProfile.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-2xl">{initialLetter}</span>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#71717A] ring-1 ring-[#18181B]/8">
                    {lang === 'th' ? 'โปรไฟล์ที่ใช้งานอยู่' : 'ACTIVE PROFILE'}
                  </span>
                  <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/8 tabular-nums">
                    {activeProfile.baseCurrency} •{' '}
                    {activeProfile.language.toUpperCase()}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl text-[#18181B] truncate">
                  {activeProfile.name}
                </h2>

                {(descriptions[activeProfile.id] || activeProfile.subtitle) && (
                  <p className="text-xs sm:text-sm text-[#71717A] truncate">
                    {descriptions[activeProfile.id] || activeProfile.subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'อัปโหลดรูปโปรไฟล์' : 'Upload Photo'}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="rounded-xl bg-[#F7F7F6] hover:bg-rose-50 text-[#71717A] hover:text-[#E11D48] px-3 py-2 text-xs transition cursor-pointer"
                >
                  {lang === 'th' ? 'ลบรูป' : 'Remove'}
                </button>
              )}
            </div>
          </div>

          {avatarError && (
            <p className="text-xs text-[#E11D48]">{avatarError}</p>
          )}

          {/* อัปโหลดรูป Cutout PNG ข้างอีเมลบน Header */}
          <div className="rounded-2xl bg-[#F7F7F6] p-4 ring-1 ring-[#18181B]/6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-12 w-12 rounded-2xl bg-white ring-1 ring-[#18181B]/8 overflow-hidden flex items-center justify-center shrink-0">
                {cutoutAvatarUrl ? (
                  <img
                    src={cutoutAvatarUrl}
                    alt="Cutout avatar"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <SolaceLogo variant="mark" size="sm" />
                )}
              </div>

              <div className="min-w-0">
                <p className="text-xs sm:text-sm text-[#18181B] truncate">
                  {lang === 'th'
                    ? 'รูป Cutout PNG (แสดงข้างอีเมลบนแถบด้านบน)'
                    : 'Cutout PNG Avatar (Next to email)'}
                </p>
                <p className="text-[11px] text-[#71717A] truncate">
                  {cutoutAvatarUrl
                    ? lang === 'th'
                      ? 'กำลังใช้งานรูป Cutout PNG แบบลอยนุ่มๆ'
                      : 'Cutout PNG active with gentle floating motion'
                    : lang === 'th'
                      ? 'รองรับไฟล์ PNG พื้นหลังใส สูงสุด 2 MB'
                      : 'Transparent PNG supported, up to 2 MB'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={cutoutInputRef}
                type="file"
                accept="image/png,image/*"
                onChange={handleCutoutAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => cutoutInputRef.current?.click()}
                className="rounded-xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'อัปโหลด Cutout PNG' : 'Upload Cutout PNG'}
              </button>
              {cutoutAvatarUrl && (
                <button
                  type="button"
                  onClick={handleRemoveCutoutAvatar}
                  className="rounded-xl bg-white hover:bg-rose-50 text-[#71717A] hover:text-[#E11D48] px-3 py-2 text-xs ring-1 ring-[#18181B]/10 transition cursor-pointer"
                >
                  {lang === 'th' ? 'ลบรูป' : 'Remove'}
                </button>
              )}
            </div>
          </div>

          {cutoutError && (
            <p className="text-xs text-[#E11D48]">{cutoutError}</p>
          )}
        </section>
      </SmoothReveal>

      {/* All Profiles List */}
      <SmoothReveal delayMs={getStaggerDelay(3)}>
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg text-[#18181B]">
                {lang === 'th' ? 'โปรไฟล์ทั้งหมด' : 'All Profiles'}
              </h2>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'กด Switch เพื่อสลับโปรไฟล์ หรือกด + สร้างโปรไฟล์ใหม่'
                  : 'Switch between profiles or create a new one'}
              </p>
            </div>
            <span className="rounded-full bg-[#F7F7F6] px-3 py-1 text-xs text-[#71717A] tabular-nums">
              {state.profiles.length}{' '}
              {lang === 'th' ? 'โปรไฟล์' : 'profiles'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {state.profiles.map((prof) => {
              const isCurrent = prof.id === activeProfile.id;
              const profInitial = (prof.name || 'G')
                .trim()
                .charAt(0)
                .toUpperCase();
              const profAvatar = avatars[prof.id] || loadProfileAvatar(prof.id);
              const profSub = descriptions[prof.id] ?? prof.subtitle;
              const canDelete = state.profiles.length > 1;
              const isConfirmingThis = confirmDeleteId === prof.id;

              return (
                <div
                  key={prof.id}
                  className={`rounded-2xl p-4 ring-1 transition flex flex-col justify-between gap-3 ${
                    isCurrent
                      ? 'bg-[#F7F7F6] ring-[#18181B]/20'
                      : 'bg-white ring-[#18181B]/8 hover:bg-[#FAFAFA]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-full bg-[#18181B] text-white overflow-hidden flex items-center justify-center shrink-0">
                        {profAvatar ? (
                          <img
                            src={profAvatar}
                            alt={prof.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-sm">{profInitial}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-[#18181B] truncate">
                          {prof.name}
                        </p>
                        {profSub && (
                          <p className="text-xs text-[#71717A] truncate">
                            {profSub}
                          </p>
                        )}
                      </div>
                    </div>

                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-[#71717A] ring-1 ring-[#18181B]/8 tabular-nums shrink-0">
                      {prof.baseCurrency} • {prof.language.toUpperCase()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {isCurrent ? (
                      <span className="inline-flex items-center rounded-full bg-[#18181B] text-white px-3 py-1 text-[11px]">
                        {lang === 'th' ? 'กำลังใช้งาน' : 'Active'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          switchProfile(prof.id);
                          setStatusMessage(
                            lang === 'th'
                              ? `สลับไปยังโปรไฟล์ "${prof.name}" แล้วครับ`
                              : `Switched to "${prof.name}".`
                          );
                        }}
                        className="rounded-xl gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        {lang === 'th' ? 'สลับโปรไฟล์' : 'Switch'}
                      </button>
                    )}

                    {canDelete && (
                      <div>
                        {!isConfirmingThis ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(prof.id)}
                            className="rounded-xl px-3 py-1.5 text-xs text-[#71717A] hover:text-[#E11D48] hover:bg-rose-50 transition cursor-pointer"
                          >
                            {t(lang, 'deleteBtn')}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteProfile(prof.id)}
                              className="rounded-xl bg-[#E11D48] text-white px-3 py-1 text-[11px] cursor-pointer"
                            >
                              {lang === 'th' ? 'ยืนยันลบ' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-xl bg-[#F7F7F6] text-[#71717A] px-2.5 py-1 text-[11px] cursor-pointer"
                            >
                              {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </SmoothReveal>

      {/* Pop-up Modal สำหรับแก้ไขโปรไฟล์ปัจจุบัน หรือสร้างโปรไฟล์ใหม่ */}
      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setModalOpen(false)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/35 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                animation:
                  'profileModalPop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
              className="w-full max-w-lg rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    {modalMode === 'edit'
                      ? lang === 'th'
                        ? 'แก้ไขโปรไฟล์'
                        : 'EDIT PROFILE'
                      : lang === 'th'
                        ? 'สร้างโปรไฟล์ใหม่'
                        : 'CREATE PROFILE'}
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {modalMode === 'edit'
                      ? activeProfile.name
                      : lang === 'th'
                        ? 'เพิ่มโปรไฟล์การเงินใหม่'
                        : 'New Financial Profile'}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {modalMode === 'edit' ? (
                <form onSubmit={handleSaveEdit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ชื่อโปรไฟล์' : 'Profile Name'}
                      </label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'คำอธิบายย่อย (ไม่บังคับ)'
                          : 'Subtitle (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={editSubtitle}
                        onChange={(e) => setEditSubtitle(e.target.value)}
                        placeholder={
                          lang === 'th'
                            ? 'เช่น บัญชีหลัก, ฟรีแลนซ์...'
                            : 'e.g. Personal, Studio...'
                        }
                        className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {t(lang, 'baseCurrency')}
                      </label>
                      <DropdownSelect
                        value={editCurrency}
                        onChange={(val) => setEditCurrency(val)}
                        ariaLabel="Base Currency"
                        options={currencies.map((code) => ({
                          value: code,
                          label: code === 'THB' ? '฿ (THB)' : code,
                        }))}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ภาษาของโปรไฟล์' : 'Language'}
                      </label>
                      <DropdownSelect
                        value={editLanguage}
                        onChange={(val) => setEditLanguage(val as LanguageCode)}
                        ariaLabel="Language"
                        options={[
                          { value: 'th', label: 'ภาษาไทย (TH)' },
                          { value: 'en', label: 'English (EN)' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F7F7F6] px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#18181B]">
                        {t(lang, 'carryOver')}
                      </p>
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th'
                          ? 'ยกยอดคงเหลือเดือนก่อนหน้ามาคำนวณในเดือนถัดไป'
                          : 'Carry previous net balance forward to next month'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditCarryOver((prev) => !prev)}
                      className={`rounded-full px-3.5 py-1 text-xs cursor-pointer ${
                        editCarryOver
                          ? 'gf-tactile-dark'
                          : 'gf-tactile-light text-[#71717A]'
                      }`}
                    >
                      {editCarryOver ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 text-xs text-[#18181B] cursor-pointer"
                    >
                      {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="rounded-2xl gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer"
                    >
                      {t(lang, 'saveBtn')}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleCreateProfile} className="space-y-4">
                  {createError && (
                    <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48]">
                      {createError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ชื่อโปรไฟล์ใหม่' : 'New Profile Name'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => {
                          setNewName(e.target.value);
                          if (createError) setCreateError('');
                        }}
                        placeholder={
                          lang === 'th'
                            ? 'เช่น การเงินธุรกิจ, ทริปญี่ปุ่น...'
                            : 'e.g. Business, Japan Trip...'
                        }
                        className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'คำอธิบายย่อย (ไม่บังคับ)'
                          : 'Subtitle (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={newSubtitle}
                        onChange={(e) => setNewSubtitle(e.target.value)}
                        placeholder={
                          lang === 'th'
                            ? 'รายละเอียดสั้นๆ ของโปรไฟล์'
                            : 'Short profile note'
                        }
                        className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {t(lang, 'baseCurrency')}
                      </label>
                      <DropdownSelect
                        value={newCurrency}
                        onChange={(val) => setNewCurrency(val)}
                        ariaLabel="New Profile Currency"
                        options={currencies.map((code) => ({
                          value: code,
                          label: code === 'THB' ? '฿ (THB)' : code,
                        }))}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ภาษา' : 'Language'}
                      </label>
                      <DropdownSelect
                        value={newLanguage}
                        onChange={(val) => setNewLanguage(val as LanguageCode)}
                        ariaLabel="New Profile Language"
                        options={[
                          { value: 'th', label: 'ภาษาไทย (TH)' },
                          { value: 'en', label: 'English (EN)' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F7F7F6] px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#18181B]">
                        {t(lang, 'carryOver')}
                      </p>
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th'
                          ? 'เปิดใช้การยกยอดคงเหลืออัตโนมัติ'
                          : 'Enable automatic balance carry-over'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewCarryOver((prev) => !prev)}
                      className={`rounded-full px-3.5 py-1 text-xs cursor-pointer ${
                        newCarryOver
                          ? 'gf-tactile-dark'
                          : 'gf-tactile-light text-[#71717A]'
                      }`}
                    >
                      {newCarryOver ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 text-xs text-[#18181B] cursor-pointer"
                    >
                      {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="rounded-2xl gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer"
                    >
                      + {lang === 'th' ? 'สร้างโปรไฟล์' : 'Create Profile'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      <style>{`
        @keyframes profileModalPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 12px, 0) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </div>
  );
};