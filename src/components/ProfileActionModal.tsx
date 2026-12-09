import React, { useEffect } from 'react';
import { LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';

interface ProfileActionModalProps {
  mode: 'edit' | 'create' | null;
  lang: LanguageCode;
  onClose: () => void;
  // Edit fields
  editName: string;
  onChangeEditName: (val: string) => void;
  editSubtitle: string;
  onChangeEditSubtitle: (val: string) => void;
  currentAvatar: string;
  currentCutoutAvatar: string;
  profileInitial: string;
  onAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAvatar: () => void;
  onCutoutAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveCutoutAvatar: () => void;
  onSubmitEdit: (e: React.FormEvent) => void;
  // Create fields
  newProfileName: string;
  onChangeNewProfileName: (val: string) => void;
  newProfileSubtitle: string;
  onChangeNewProfileSubtitle: (val: string) => void;
  onSubmitCreate: (e: React.FormEvent) => void;
}

export const ProfileActionModal: React.FC<ProfileActionModalProps> = ({
  mode,
  lang,
  onClose,
  editName,
  onChangeEditName,
  editSubtitle,
  onChangeEditSubtitle,
  currentAvatar,
  currentCutoutAvatar,
  profileInitial,
  onAvatarUpload,
  onRemoveAvatar,
  onCutoutAvatarUpload,
  onRemoveCutoutAvatar,
  onSubmitEdit,
  newProfileName,
  onChangeNewProfileName,
  newProfileSubtitle,
  onChangeNewProfileSubtitle,
  onSubmitCreate,
}) => {
  useEffect(() => {
    if (!mode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, onClose]);

  if (!mode) return null;

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/35 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation:
            'profileModalPop 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full max-w-lg rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4 my-auto max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3.5">
          <h2 className="text-lg sm:text-xl text-[#18181B]">
            {mode === 'edit'
              ? lang === 'th'
                ? 'แก้ไขโปรไฟล์และ Avatar PNG'
                : 'Profile Details & Cutout PNG Avatar'
              : lang === 'th'
                ? '+ สร้างโปรไฟล์ใหม่'
                : '+ Create New Profile'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        {mode === 'edit' ? (
          <form onSubmit={onSubmitEdit} className="space-y-4">
            {/* 1. รูป Profile ปกติ */}
            <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/6">
              {currentAvatar ? (
                <img
                  src={currentAvatar}
                  alt={editName}
                  className="h-14 w-14 rounded-full object-cover ring-1 ring-[#18181B]/10 shrink-0"
                />
              ) : (
                <div className="h-14 w-14 rounded-full bg-[#18181B] text-white flex items-center justify-center text-lg shrink-0">
                  {profileInitial}
                </div>
              )}

              <div className="space-y-1.5 min-w-0 flex-1">
                <p className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'รูป Profile ปกติ (ไม่เกิน 5 MB)'
                    : 'Profile Photo (Max 5 MB)'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer">
                    {lang === 'th' ? 'อัปโหลดรูป Profile' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={onAvatarUpload}
                      className="hidden"
                    />
                  </label>
                  {currentAvatar && (
                    <button
                      type="button"
                      onClick={onRemoveAvatar}
                      className="rounded-xl bg-white text-[#E11D48] ring-1 ring-[#18181B]/10 px-3 py-1.5 text-xs hover:bg-rose-50 transition cursor-pointer"
                    >
                      {lang === 'th' ? 'ลบรูป' : 'Remove'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Avatar PNG ไดคัท สำหรับวางข้างจุดที่โชว์อีเมล */}
            <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/6">
              <div className="h-14 w-14 flex items-center justify-center shrink-0">
                {currentCutoutAvatar ? (
                  <img
                    src={currentCutoutAvatar}
                    alt="Cutout PNG Avatar"
                    className="max-h-14 max-w-14 object-contain drop-shadow-[0_6px_12px_rgba(24,24,27,0.18)]"
                  />
                ) : (
                  <span className="text-[11px] text-[#71717A] text-center leading-tight whitespace-pre-line">
                    {lang === 'th' ? 'ไม่มี\nPNG' : 'No\nPNG'}
                  </span>
                )}
              </div>

              <div className="space-y-1.5 min-w-0 flex-1">
                <p className="text-xs text-[#18181B]">
                  {lang === 'th'
                    ? 'Avatar PNG ไดคัท (วางข้างอีเมล · ไม่เกิน 5 MB)'
                    : 'Cutout PNG Avatar (Next to email · Max 5 MB)'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center rounded-xl gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer">
                    {lang === 'th' ? 'อัปโหลดไฟล์ .PNG' : 'Upload .PNG'}
                    <input
                      type="file"
                      accept="image/png,.png"
                      onChange={onCutoutAvatarUpload}
                      className="hidden"
                    />
                  </label>
                  {currentCutoutAvatar && (
                    <button
                      type="button"
                      onClick={onRemoveCutoutAvatar}
                      className="rounded-xl bg-white text-[#E11D48] ring-1 ring-[#18181B]/10 px-3 py-1.5 text-xs hover:bg-rose-50 transition cursor-pointer"
                    >
                      {lang === 'th' ? 'ลบ PNG' : 'Remove PNG'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">
                {lang === 'th' ? 'ชื่อโปรไฟล์' : 'Profile Name'}
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => onChangeEditName(e.target.value)}
                className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">
                {lang === 'th' ? 'คำอธิบายโปรไฟล์' : 'Description / Note'}
              </label>
              <input
                type="text"
                value={editSubtitle}
                onChange={(e) => onChangeEditSubtitle(e.target.value)}
                placeholder={
                  lang === 'th'
                    ? 'เช่น การเงินส่วนตัว หรือ บัญชีร้านค้า'
                    : 'e.g. Personal finance or Business account'
                }
                className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] px-4 py-2.5 text-xs cursor-pointer"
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
          <form onSubmit={onSubmitCreate} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs text-[#71717A]">
                {lang === 'th' ? 'ชื่อโปรไฟล์ใหม่' : 'New Profile Name'}
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newProfileName}
                onChange={(e) => onChangeNewProfileName(e.target.value)}
                placeholder={
                  lang === 'th'
                    ? 'เช่น ธุรกิจออนไลน์ / เที่ยวต่างประเทศ'
                    : 'e.g. Business / Travel Fund'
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
                value={newProfileSubtitle}
                onChange={(e) => onChangeNewProfileSubtitle(e.target.value)}
                placeholder={
                  lang === 'th'
                    ? 'รายละเอียดเพิ่มเติมของโปรไฟล์นี้'
                    : 'Optional description'
                }
                className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] px-4 py-2.5 text-xs cursor-pointer"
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

      <style>{`
        @keyframes profileModalPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 14px, 0) scale(0.97);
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