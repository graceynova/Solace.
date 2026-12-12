import React, { useEffect, useRef, useState } from 'react';
import { LanguageCode } from '../types/finance';

export const BIG_FLOATING_AVATARS_STORAGE_KEY =
  'grace_finance_big_floating_avatars_v1';
const MAX_BIG_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export function loadBigFloatingAvatars(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BIG_FLOATING_AVATARS_STORAGE_KEY);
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

export function saveBigFloatingAvatars(avatars: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BIG_FLOATING_AVATARS_STORAGE_KEY,
      JSON.stringify(avatars)
    );
    window.dispatchEvent(new Event('gf-big-avatars-updated'));
  } catch {
    // ignore storage quota errors
  }
}

interface BigFloatingAvatarStageProps {
  profileId: string;
  lang: LanguageCode;
  onStatusMessage?: (kind: 'ok' | 'err', message: string) => void;
}

export const BigFloatingAvatarStage: React.FC<BigFloatingAvatarStageProps> = ({
  profileId,
  lang,
}) => {
  const [bigAvatars, setBigAvatars] = useState<Record<string, string>>(() =>
    loadBigFloatingAvatars()
  );
  const [actionMenuOpen, setActionMenuOpen] = useState<boolean>(false);

  const currentBigAvatar = bigAvatars[profileId] || '';

  // Refs สำหรับแรงจิ้มตามมุม (Smooth Directional Poke) + กดค้างเพื่อเปิดเมนูเปลี่ยน/ลบ
  const avatarButtonRef = useRef<HTMLButtonElement | null>(null);
  const pokeLayerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recoverTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef<boolean>(false);
  const [isPoked, setIsPoked] = useState<boolean>(false);

  useEffect(() => {
    setActionMenuOpen(false);
  }, [profileId]);

  useEffect(() => {
    const syncBigAvatarsFromStorage = () => {
      setBigAvatars(loadBigFloatingAvatars());
    };
    window.addEventListener('storage', syncBigAvatarsFromStorage);
    window.addEventListener('gf-big-avatars-updated', syncBigAvatarsFromStorage);
    return () => {
      window.removeEventListener('storage', syncBigAvatarsFromStorage);
      window.removeEventListener(
        'gf-big-avatars-updated',
        syncBigAvatarsFromStorage
      );
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recoverTimerRef.current !== null) {
        window.clearTimeout(recoverTimerRef.current);
      }
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const triggerDirectionalPoke = (clientX: number, clientY: number) => {
    const host = avatarButtonRef.current;
    const pokeEl = pokeLayerRef.current;
    if (!host || !pokeEl) return;

    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(
      -1,
      Math.min(1, ((clientX - rect.left) / rect.width - 0.5) * 2)
    );
    const ny = Math.max(
      -1,
      Math.min(1, ((clientY - rect.top) / rect.height - 0.5) * 2)
    );

    const shiftX = (nx * 10).toFixed(1);
    const shiftY = (ny * 10).toFixed(1);
    const rotZ = (nx * 7.5).toFixed(2);
    const rotX = (-ny * 11).toFixed(2);
    const rotY = (nx * 11).toFixed(2);

    if (recoverTimerRef.current !== null) {
      window.clearTimeout(recoverTimerRef.current);
    }

    setIsPoked(true);
    pokeEl.style.transition =
      'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
    pokeEl.style.transform = `perspective(700px) translate3d(${shiftX}px, ${shiftY}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(0.94)`;
  };

  const releaseDirectionalPoke = () => {
    clearLongPressTimer();
    pointerOriginRef.current = null;

    const pokeEl = pokeLayerRef.current;
    if (!pokeEl) return;

    if (recoverTimerRef.current !== null) {
      window.clearTimeout(recoverTimerRef.current);
    }

    pokeEl.style.transition =
      'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)';
    pokeEl.style.transform =
      'perspective(700px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1)';

    recoverTimerRef.current = window.setTimeout(() => {
      setIsPoked(false);
    }, 320);
  };

  const handleAvatarPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    pointerOriginRef.current = { x: e.clientX, y: e.clientY };
    didLongPressRef.current = false;
    triggerDirectionalPoke(e.clientX, e.clientY);

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true;
      setActionMenuOpen(true);
    }, 450);
  };

  const handleAvatarPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pointerOriginRef.current) return;
    const moved = Math.hypot(
      e.clientX - pointerOriginRef.current.x,
      e.clientY - pointerOriginRef.current.y
    );
    if (moved > 10) {
      clearLongPressTimer();
    }
  };

  const handleAvatarContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    clearLongPressTimer();
    didLongPressRef.current = true;
    setActionMenuOpen(true);
  };

  const handleUploadBigAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    if (file.size > MAX_BIG_AVATAR_BYTES) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const next = {
        ...bigAvatars,
        [profileId]: reader.result,
      };
      setBigAvatars(next);
      saveBigFloatingAvatars(next);
      setActionMenuOpen(false);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveBigAvatar = () => {
    const next = { ...bigAvatars };
    delete next[profileId];
    setBigAvatars(next);
    saveBigFloatingAvatars(next);
    setActionMenuOpen(false);
  };

  return (
    <div className="h-full min-h-[320px] sm:min-h-[400px] flex flex-col items-center justify-center py-4 px-2 relative">
      {/* Input ซ่อนสำหรับเลือก/เปลี่ยนรูป */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadBigAvatar}
        className="hidden"
      />

      {currentBigAvatar ? (
        <div className="relative flex flex-col items-center justify-center">
          <button
            ref={avatarButtonRef}
            type="button"
            onPointerDown={handleAvatarPointerDown}
            onPointerMove={handleAvatarPointerMove}
            onPointerUp={releaseDirectionalPoke}
            onPointerLeave={releaseDirectionalPoke}
            onPointerCancel={releaseDirectionalPoke}
            onContextMenu={handleAvatarContextMenu}
            aria-label={
              lang === 'th'
                ? 'Big Floating Avatar แตะเพื่อเล่นหรือกดค้างเพื่อเปลี่ยน/ลบ'
                : 'Big Floating Avatar, tap to poke or long-press to change/remove'
            }
            className="relative flex items-center justify-center bg-transparent focus:outline-none cursor-pointer select-none touch-manipulation"
          >
            {/* ชั้นนอก: คุมจังหวะการลอย 4.2s */}
            <div
              style={{
                animation: 'bigAvatarFloatSlow 4.2s ease-in-out infinite',
                animationPlayState: isPoked ? 'paused' : 'running',
                willChange: 'transform',
              }}
              className="flex items-center justify-center"
            >
              {/* ชั้นใน: รับแรงเอียง/ยุบตัวตามมุมที่จิ้ม */}
              <div
                ref={pokeLayerRef}
                style={{ willChange: 'transform' }}
                className="flex items-center justify-center"
              >
                <img
                  src={currentBigAvatar}
                  alt="Big Floating Avatar"
                  draggable={false}
                  className="max-h-72 sm:max-h-96 md:max-h-[420px] w-auto max-w-[300px] sm:max-w-[380px] md:max-w-[420px] object-contain pointer-events-none drop-shadow-[0_20px_34px_rgba(24,24,27,0.18)]"
                />
              </div>
            </div>
          </button>

          {/* เมนูตัวเลือกที่จะเด้งขึ้นมาเมื่อกดค้างที่ตัว Big Avatar */}
          {actionMenuOpen && (
            <div
              role="menu"
              style={{
                animation:
                  'avatarMenuPop 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
              className="mt-3 inline-flex items-center gap-2 rounded-2xl bg-white/95 backdrop-blur-md p-1.5 ring-1 ring-[#18181B]/12 shadow-lg z-30"
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
              >
                {lang === 'th' ? 'เปลี่ยนรูป' : 'Change'}
              </button>

              <button
                type="button"
                onClick={handleRemoveBigAvatar}
                className="rounded-xl bg-[#F7F7F6] hover:bg-rose-50 text-[#E11D48] px-3.5 py-1.5 text-xs transition cursor-pointer"
              >
                {lang === 'th' ? 'ลบ' : 'Remove'}
              </button>

              <button
                type="button"
                onClick={() => setActionMenuOpen(false)}
                aria-label="Close menu"
                className="h-7 w-7 rounded-xl text-xs text-[#71717A] hover:text-[#18181B] hover:bg-[#F7F7F6] flex items-center justify-center transition cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-2xl gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer"
        >
          <span>+</span>
          <span>Add Big Avatar</span>
        </button>
      )}

      <style>{`
        @keyframes bigAvatarFloatSlow {
          0%, 100% {
            transform: translate3d(0, 4px, 0);
          }
          50% {
            transform: translate3d(0, -14px, 0);
          }
        }
        @keyframes avatarMenuPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 8px, 0) scale(0.95);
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