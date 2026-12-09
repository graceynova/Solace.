import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  loadProfileAvatars,
  PROFILE_AVATARS_STORAGE_KEY,
} from '../pages/ProfilePage';
import { useFinance } from '../store/financeStore';
import {
  calculateAccountNetWorth,
  calculateDebtSummary,
  calculateLiquidBalanceTotal,
  formatMoney,
} from '../utils/financeCalc';
import { DotMatrixMoney } from './DotMatrixMoney';
import { MinimalDatePicker } from './MinimalDatePicker';

interface BioCardData {
  displayName: string;
  birthDate: string; // YYYY-MM-DD
  bio: string;
  customPhoto?: string;
  hasIdbPhoto?: boolean;
}

const BIO_CARD_STORAGE_PREFIX = 'grace_finance_bio_id_card_v1_';
const LEGACY_SHORT_META_KEY = 'grace_finance_overview_bio_meta_v1';
const BIO_PHOTO_IDB_NAME = 'grace_finance_bio_media_v1';
const BIO_PHOTO_IDB_STORE = 'bio_photos';
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // จำกัดขนาดไฟล์รูปไม่เกิน 3 MB
const CARD_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function openBioPhotoDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(BIO_PHOTO_IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(BIO_PHOTO_IDB_STORE)) {
          db.createObjectStore(BIO_PHOTO_IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveBioPhotoToIdb(
  profileId: string,
  dataUrl: string | undefined
): Promise<boolean> {
  const db = await openBioPhotoDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BIO_PHOTO_IDB_STORE, 'readwrite');
      const store = tx.objectStore(BIO_PHOTO_IDB_STORE);
      if (dataUrl) {
        store.put(dataUrl, profileId);
      } else {
        store.delete(profileId);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function loadBioPhotoFromIdb(profileId: string): Promise<string | null> {
  const db = await openBioPhotoDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BIO_PHOTO_IDB_STORE, 'readonly');
      const store = tx.objectStore(BIO_PHOTO_IDB_STORE);
      const req = store.get(profileId);
      req.onsuccess = () => {
        const res = typeof req.result === 'string' ? req.result : null;
        db.close();
        resolve(res);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

function compressImageToSquareDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        const minSide = Math.min(naturalW, naturalH);
        const sx = Math.max(0, (naturalW - minSide) / 2);
        const sy = Math.max(0, (naturalH - minSide) / 2);

        const renderSquare = (
          size: number,
          mime: string,
          quality: number
        ): string => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';

          if (mime === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, size, size);
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          return canvas.toDataURL(mime, quality);
        };

        const targetSize = Math.min(512, Math.max(256, minSide));
        let output = renderSquare(targetSize, 'image/webp', 0.84);

        if (!output.startsWith('data:image/webp')) {
          output = renderSquare(targetSize, 'image/jpeg', 0.84);
        }

        if (output.length > 240_000) {
          output = renderSquare(400, 'image/jpeg', 0.78);
        }

        URL.revokeObjectURL(objectUrl);
        if (output) {
          resolve(output);
        } else {
          reject(new Error('Canvas encode failed'));
        }
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image load failed'));
    };

    img.src = objectUrl;
  });
}

function loadBioCardData(profileId: string, fallbackName: string): BioCardData {
  if (typeof window === 'undefined') {
    return {
      displayName: fallbackName,
      birthDate: '',
      bio: '',
    };
  }
  try {
    const raw = window.localStorage.getItem(
      `${BIO_CARD_STORAGE_PREFIX}${profileId}`
    );
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BioCardData>;
      return {
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName
            : fallbackName,
        birthDate: typeof parsed.birthDate === 'string' ? parsed.birthDate : '',
        bio: typeof parsed.bio === 'string' ? parsed.bio : '',
        customPhoto:
          typeof parsed.customPhoto === 'string' && parsed.customPhoto
            ? parsed.customPhoto
            : undefined,
        hasIdbPhoto: Boolean(parsed.hasIdbPhoto),
      };
    }

    // Fallback กรณีเคยบันทึกไว้ในคีย์ชั่วคราวก่อนกู้คืน
    const shortRaw = window.localStorage.getItem(LEGACY_SHORT_META_KEY);
    if (shortRaw) {
      const shortMap = JSON.parse(shortRaw) as Record<
        string,
        { dob?: string; bio?: string; cardPhoto?: string }
      >;
      const entry = shortMap?.[profileId];
      if (entry) {
        return {
          displayName: fallbackName,
          birthDate: typeof entry.dob === 'string' ? entry.dob : '',
          bio: typeof entry.bio === 'string' ? entry.bio : '',
          customPhoto:
            typeof entry.cardPhoto === 'string' && entry.cardPhoto
              ? entry.cardPhoto
              : undefined,
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    displayName: fallbackName,
    birthDate: '',
    bio: '',
  };
}

async function saveBioCardDataPersistent(
  profileId: string,
  data: BioCardData
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const storageKey = `${BIO_CARD_STORAGE_PREFIX}${profileId}`;

  const idbSaved = await saveBioPhotoToIdb(profileId, data.customPhoto);

  try {
    const fullPayload: BioCardData = {
      displayName: data.displayName,
      birthDate: data.birthDate,
      bio: data.bio,
      customPhoto: data.customPhoto,
      hasIdbPhoto: Boolean(data.customPhoto && idbSaved),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(fullPayload));
    return true;
  } catch {
    try {
      const litePayload: BioCardData = {
        displayName: data.displayName,
        birthDate: data.birthDate,
        bio: data.bio,
        customPhoto: undefined,
        hasIdbPhoto: Boolean(data.customPhoto && idbSaved),
      };
      window.localStorage.setItem(storageKey, JSON.stringify(litePayload));
      return Boolean(!data.customPhoto || idbSaved);
    } catch {
      return idbSaved;
    }
  }
}

function formatBirthDateDisplay(
  isoDate: string,
  lang: 'th' | 'en'
): string {
  if (!isoDate) {
    return lang === 'th' ? 'ยังไม่ระบุวันเกิด' : 'Add date of birth';
  }
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return isoDate;
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const OverviewBioIdCard: React.FC = () => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

  const [bioData, setBioData] = useState<BioCardData>(() =>
    loadBioCardData(activeProfile.id, activeProfile.name)
  );
  const [profileAvatar, setProfileAvatar] = useState<string>(
    () => loadProfileAvatars()[activeProfile.id] || ''
  );

  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);

  // Draft fields inside Edit Modal
  const [draftName, setDraftName] = useState<string>('');
  const [draftBirthDate, setDraftBirthDate] = useState<string>('');
  const [draftBio, setDraftBio] = useState<string>('');
  const [draftPhoto, setDraftPhoto] = useState<string>('');
  const [isProcessingPhoto, setIsProcessingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string>('');

  // GPU-only Hover Tilt & Holographic Glare refs
  const cardHostRef = useRef<HTMLDivElement | null>(null);
  const tiltLayerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const loaded = loadBioCardData(activeProfile.id, activeProfile.name);
    setBioData(loaded);
    setProfileAvatar(loadProfileAvatars()[activeProfile.id] || '');
    setIsFlipped(false);

    if (!loaded.customPhoto) {
      loadBioPhotoFromIdb(activeProfile.id).then((idbPhoto) => {
        if (!active || !idbPhoto) return;
        setBioData((prev) =>
          prev.customPhoto ? prev : { ...prev, customPhoto: idbPhoto }
        );
      });
    }

    return () => {
      active = false;
    };
  }, [activeProfile.id, activeProfile.name]);

  useEffect(() => {
    const syncAvatar = () => {
      setProfileAvatar(loadProfileAvatars()[activeProfile.id] || '');
    };
    window.addEventListener('storage', syncAvatar);
    window.addEventListener('gf-profile-avatars-updated', syncAvatar);
    return () => {
      window.removeEventListener('storage', syncAvatar);
      window.removeEventListener('gf-profile-avatars-updated', syncAvatar);
    };
  }, [activeProfile.id, PROFILE_AVATARS_STORAGE_KEY]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!editModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editModalOpen]);

  const profileIndexBadge = useMemo(() => {
    const idx = state.profiles.findIndex((p) => p.id === activeProfile.id);
    const num = idx >= 0 ? idx + 1 : 1;
    return `#${String(num).padStart(2, '0')}`;
  }, [state.profiles, activeProfile.id]);

  // คำนวณ Total Balance, หนี้คงเหลือ และ Total Net Worth (หักหนี้ + บวกมูลค่าสะสมประกัน)
  const totalBalanceInfo = useMemo(
    () =>
      calculateLiquidBalanceTotal(
        state.accounts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB
      ),
    [state.accounts, activeProfile.id, baseCurrency, state.exchangeRatesToTHB]
  );

  const debtSummary = useMemo(
    () =>
      calculateDebtSummary(
        state.debts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB
      ),
    [state.debts, activeProfile.id, baseCurrency, state.exchangeRatesToTHB]
  );

  const totalNetWorth = useMemo(
    () =>
      calculateAccountNetWorth(
        state.accounts,
        activeProfile.id,
        baseCurrency,
        state.exchangeRatesToTHB,
        state.debts,
        state.insurances
      ),
    [
      state.accounts,
      activeProfile.id,
      baseCurrency,
      state.exchangeRatesToTHB,
      state.debts,
      state.insurances,
    ]
  );

  const resolvedPhoto = bioData.customPhoto || profileAvatar || '';
  const resolvedName = bioData.displayName.trim() || activeProfile.name;
  const resolvedInitial = resolvedName.charAt(0).toUpperCase() || 'G';

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const host = cardHostRef.current;
    if (!host) return;
    const clientX = e.clientX;
    const clientY = e.clientY;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = window.requestAnimationFrame(() => {
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - ny) * 12;
      const ry = (nx - 0.5) * 14;

      host.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      host.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      host.style.setProperty('--mx', `${(nx * 100).toFixed(1)}%`);
      host.style.setProperty('--my', `${(ny * 100).toFixed(1)}%`);
      host.style.setProperty(
        '--holo-angle',
        `${Math.round(115 + (nx - 0.5) * 90)}deg`
      );
      host.style.setProperty('--holo-shift', `${Math.round((nx + ny) * 50)}%`);
      host.style.setProperty('--holo-opacity', '1');

      if (tiltLayerRef.current) {
        tiltLayerRef.current.style.transition =
          'transform 80ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const host = cardHostRef.current;
    if (host) {
      host.style.setProperty('--rx', '0deg');
      host.style.setProperty('--ry', '0deg');
      host.style.setProperty('--mx', '50%');
      host.style.setProperty('--my', '50%');
      host.style.setProperty('--holo-angle', '128deg');
      host.style.setProperty('--holo-shift', '50%');
      host.style.setProperty('--holo-opacity', '0.45');
    }
    if (tiltLayerRef.current) {
      tiltLayerRef.current.style.transition = `transform 460ms ${CARD_EASING}`;
    }
  };

  const openEditModal = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDraftName(bioData.displayName || activeProfile.name);
    setDraftBirthDate(bioData.birthDate || '');
    setDraftBio(bioData.bio || '');
    setDraftPhoto(bioData.customPhoto || '');
    setPhotoError('');
    setIsProcessingPhoto(false);
    setEditModalOpen(true);
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพเท่านั้นครับ'
          : 'Please select an image file.'
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setPhotoError(
        lang === 'th'
          ? 'ขนาดไฟล์รูปต้องไม่เกิน 3 MB ครับ'
          : 'Image file must be under 3 MB.'
      );
      return;
    }

    setPhotoError('');
    setIsProcessingPhoto(true);

    try {
      const compressedDataUrl = await compressImageToSquareDataUrl(file);
      setDraftPhoto(compressedDataUrl);
    } catch {
      setPhotoError(
        lang === 'th'
          ? 'ไม่สามารถอ่านไฟล์รูปนี้ได้ กรุณาลองเลือกไฟล์ JPG หรือ PNG ครับ'
          : 'Could not process this image. Please try a JPG or PNG file.'
      );
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessingPhoto) return;

    const cleanName = draftName.trim() || activeProfile.name;
    const nextData: BioCardData = {
      displayName: cleanName,
      birthDate: draftBirthDate.trim(),
      bio: draftBio.trim(),
      customPhoto: draftPhoto || undefined,
    };

    const ok = await saveBioCardDataPersistent(activeProfile.id, nextData);
    if (!ok) {
      setPhotoError(
        lang === 'th'
          ? 'พื้นที่จัดเก็บเต็ม ไม่สามารถบันทึกรูปภาพได้'
          : 'Storage quota exceeded. Could not save photo.'
      );
      return;
    }

    setBioData(nextData);
    setEditModalOpen(false);
  };

  const hostVarsStyle: React.CSSProperties = {
    perspective: '1300px',
    '--rx': '0deg',
    '--ry': '0deg',
    '--mx': '50%',
    '--my': '50%',
    '--holo-angle': '128deg',
    '--holo-shift': '50%',
    '--holo-opacity': '0.45',
  } as React.CSSProperties;

  return (
    <>
      <div
        ref={cardHostRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={() => setIsFlipped((prev) => !prev)}
        style={hostVarsStyle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsFlipped((prev) => !prev);
          }
        }}
        aria-label={
          isFlipped
            ? lang === 'th'
              ? 'คลิกเพื่อพลิกกลับด้านหน้าบัตร'
              : 'Click to flip to front ID card'
            : lang === 'th'
              ? 'คลิกเพื่อพลิกดูยอดเงินคงเหลือรวมด้านหลังบัตร'
              : 'Click to flip to total balance summary'
        }
        className="h-full min-h-[385px] cursor-pointer select-none focus:outline-none"
      >
        {/* Outer Hover Tilt Wrapper */}
        <div
          ref={tiltLayerRef}
          style={{
            transform: 'rotateX(var(--rx)) rotateY(var(--ry))',
            transformStyle: 'preserve-3d',
            willChange: 'transform',
          }}
          className="relative h-full w-full"
        >
          {/* Inner 3D Flip Wrapper */}
          <div
            style={{
              transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              transformStyle: 'preserve-3d',
              transition: `transform 680ms ${CARD_EASING}`,
              willChange: 'transform',
            }}
            className="relative h-full w-full"
          >
            {/* ==================== FRONT FACE: EMPLOYEE ID BIO CARD ==================== */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              className="relative h-full w-full rounded-[32px] bg-white border border-[#18181B]/10 p-5 flex flex-col justify-between shadow-[0_14px_34px_-16px_rgba(24,24,27,0.16)] overflow-hidden"
            >
              {/* Top Lanyard Slot & Header */}
              <div className="space-y-2.5">
                <div className="flex justify-center">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-14 rounded-full bg-[#F3F3F1] ring-1 ring-inset ring-[#18181B]/12"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] tracking-[0.14em] uppercase text-[#71717A] tabular-nums">
                  <span>SOLACE · ID</span>
                  <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[#18181B] ring-1 ring-[#18181B]/8">
                    {profileIndexBadge}
                  </span>
                </div>
              </div>

              {/* Center Photo Frame + Name + Date of Birth + Bio */}
              <div className="flex flex-col items-center text-center my-auto py-3 space-y-3">
                <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-[26px] bg-[#F7F7F6] ring-1 ring-[#18181B]/10 shadow-2xs overflow-hidden flex items-center justify-center shrink-0">
                  {resolvedPhoto ? (
                    <img
                      src={resolvedPhoto}
                      alt={resolvedName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-3xl text-[#18181B]">
                      {resolvedInitial}
                    </span>
                  )}
                </div>

                <div className="space-y-1 max-w-full px-1">
                  <h2 className="text-xl text-[#18181B] leading-tight truncate">
                    {resolvedName}
                  </h2>

                  <p className="text-xs text-[#71717A] tabular-nums">
                    {formatBirthDateDisplay(bioData.birthDate, lang)}
                  </p>

                  <p className="text-xs text-[#52525B] line-clamp-2 pt-0.5 leading-relaxed">
                    {bioData.bio.trim()
                      ? bioData.bio
                      : lang === 'th'
                        ? 'แตะเพื่อพลิกดูสรุปยอดเงินคงเหลือและมูลค่าสุทธิ'
                        : 'Tap card to flip for total balance & net worth'}
                  </p>
                </div>
              </div>

              {/* Bottom Divider + TAP TO FLIP + Edit Button */}
              <div className="pt-3 border-t border-[#18181B]/8 flex items-center justify-between gap-2">
                <span className="text-[10px] tracking-[0.12em] uppercase text-[#71717A]">
                  {lang === 'th' ? 'แตะเพื่อพลิกบัตร ⇄' : 'TAP TO FLIP ⇄'}
                </span>

                <button
                  type="button"
                  onClick={openEditModal}
                  title={lang === 'th' ? 'แก้ไขข้อมูลบัตร' : 'Edit ID Card'}
                  aria-label={lang === 'th' ? 'แก้ไขข้อมูลบัตร' : 'Edit ID Card'}
                  className="h-8 w-8 rounded-full gf-tactile-dark text-xs flex items-center justify-center cursor-pointer shrink-0"
                >
                  ✎
                </button>
              </div>
            </div>

            {/* ==================== BACK FACE: BALANCE SUMMARY + LUMINANCE HOLOGRAPHIC FILM ==================== */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
                background:
                  'linear-gradient(155deg, rgba(247, 250, 255, 0.96) 0%, rgba(252, 246, 252, 0.94) 50%, rgba(244, 252, 249, 0.96) 100%)',
              }}
              className="absolute inset-0 h-full w-full rounded-[32px] border border-white/95 p-5 flex flex-col justify-between shadow-[0_16px_36px_-16px_rgba(24,24,27,0.22)] overflow-hidden"
            >
              {/* Luminance Holographic Iridescent Film Overlay */}
              <div
                aria-hidden="true"
                style={{
                  background: `
                    linear-gradient(
                      var(--holo-angle),
                      rgba(125, 211, 252, 0.34) 0%,
                      rgba(244, 114, 182, 0.30) 24%,
                      rgba(253, 224, 71, 0.28) 46%,
                      rgba(110, 231, 183, 0.34) 68%,
                      rgba(196, 181, 253, 0.34) 88%,
                      rgba(125, 211, 252, 0.30) 100%
                    )
                  `,
                  backgroundSize: '220% 220%',
                  backgroundPosition: 'var(--holo-shift) var(--holo-shift)',
                  opacity: 'var(--holo-opacity)',
                  mixBlendMode: 'multiply',
                  transition: 'opacity 260ms ease',
                }}
                className="pointer-events-none absolute inset-0 rounded-[32px]"
              />

              {/* Specular Light Sheen following Cursor */}
              <div
                aria-hidden="true"
                style={{
                  background:
                    'radial-gradient(circle at var(--mx) var(--my), rgba(255, 255, 255, 0.88) 0%, rgba(255, 255, 255, 0.24) 38%, transparent 68%)',
                  mixBlendMode: 'screen',
                }}
                className="pointer-events-none absolute inset-0 rounded-[32px]"
              />

              {/* Top Header */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-[10px] tracking-[0.14em] uppercase text-[#52525B]">
                  BALANCE · SUMMARY
                </span>

                <span className="h-7 w-7 rounded-full bg-white/80 ring-1 ring-[#18181B]/10 flex items-center justify-center text-xs text-[#18181B]">
                  ⇄
                </span>
              </div>

              {/* Compact Profile Header Row */}
              <div className="relative z-10 flex items-center gap-3 pt-1">
                <div className="h-11 w-11 rounded-full bg-white ring-1 ring-[#18181B]/12 overflow-hidden flex items-center justify-center shrink-0">
                  {resolvedPhoto ? (
                    <img
                      src={resolvedPhoto}
                      alt={resolvedName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-sm text-[#18181B]">
                      {resolvedInitial}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#18181B] truncate leading-tight">
                    {resolvedName}
                  </p>
                  <p className="text-[11px] text-[#52525B] truncate mt-0.5">
                    {bioData.bio.trim() ||
                      formatBirthDateDisplay(bioData.birthDate, lang)}
                  </p>
                </div>
              </div>

              {/* Center Financial Metrics: Total Balance & Total Net Worth */}
              <div className="relative z-10 my-auto py-2 space-y-2.5 tabular-nums">
                <div className="rounded-2xl bg-white/75 backdrop-blur-xs px-4 py-3 ring-1 ring-white/90">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#71717A]">
                    <span>
                      {lang === 'th' ? 'ยอดคงเหลือรวม' : 'TOTAL BALANCE'}
                    </span>
                    <span>
                      {totalBalanceInfo.countedAccountsCount}{' '}
                      {lang === 'th' ? 'บัญชี' : 'ACCTS'}
                    </span>
                  </div>
                  <div className="text-2xl text-[#18181B] mt-0.5 truncate">
                    <DotMatrixMoney
                      value={formatMoney(
                        totalBalanceInfo.total,
                        baseCurrency,
                        locale
                      )}
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-white/75 backdrop-blur-xs px-4 py-3 ring-1 ring-white/90">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#71717A]">
                    <span>
                      {lang === 'th' ? 'มูลค่าสุทธิรวม' : 'TOTAL NET WORTH'}
                    </span>
                    <span>
                      {debtSummary.netWorthDeductibleDebt > 0
                        ? lang === 'th'
                          ? 'หักหนี้แล้ว'
                          : 'NET OF DEBT'
                        : baseCurrency}
                    </span>
                  </div>
                  <div className="text-2xl text-[#18181B] mt-0.5 truncate">
                    <DotMatrixMoney
                      value={formatMoney(totalNetWorth, baseCurrency, locale)}
                    />
                  </div>
                </div>
              </div>

              {/* Bottom Footer */}
              <div className="relative z-10 pt-2.5 border-t border-[#18181B]/10 flex items-center justify-between gap-2 text-[10px] tracking-[0.12em] uppercase text-[#52525B]">
                <span className="truncate">{activeProfile.name}</span>
                <span className="shrink-0">
                  {lang === 'th' ? 'แตะเพื่อพลิกกลับ' : 'TAP TO FLIP'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Bio ID Card Pop-up Modal */}
      {editModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setEditModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'th' ? 'แก้ไขข้อมูลบัตรโปรไฟล์' : 'Edit ID Card'}
            className="fixed inset-0 z-[140] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
          >
            <form
              onSubmit={handleSaveBio}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/10 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#18181B]/8 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    SOLACE · ID CARD
                  </span>
                  <h3 className="text-lg text-[#18181B] mt-0.5">
                    {lang === 'th'
                      ? 'แก้ไขข้อมูลบนบัตรโปรไฟล์'
                      : 'Edit Profile ID Card'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Photo Upload Row */}
              <div className="flex items-center gap-3.5 rounded-2xl bg-[#F7F7F6] p-3.5">
                <div className="h-16 w-16 rounded-2xl bg-white ring-1 ring-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0">
                  {draftPhoto || profileAvatar ? (
                    <img
                      src={draftPhoto || profileAvatar}
                      alt={draftName || resolvedName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xl text-[#18181B]">
                      {resolvedInitial}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 min-w-0 flex-1">
                  <p className="text-xs text-[#18181B]">
                    {lang === 'th'
                      ? 'รูปโปรไฟล์บนบัตร (ไม่เกิน 3 MB)'
                      : 'Card Photo (max 3 MB)'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center rounded-xl gf-tactile-light px-3 py-1.5 text-xs ${
                        isProcessingPhoto
                          ? 'opacity-50 cursor-wait'
                          : 'cursor-pointer'
                      }`}
                    >
                      {isProcessingPhoto
                        ? lang === 'th'
                          ? 'กำลังบีบอัดรูป...'
                          : 'Optimizing...'
                        : lang === 'th'
                          ? 'อัปโหลดรูป'
                          : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isProcessingPhoto}
                        onChange={handleUploadPhoto}
                        className="hidden"
                      />
                    </label>

                    {draftPhoto && (
                      <button
                        type="button"
                        onClick={() => setDraftPhoto('')}
                        className="rounded-xl bg-white px-2.5 py-1.5 text-xs text-[#E11D48] ring-1 ring-[#18181B]/10 cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบรูป' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {photoError && (
                <p className="text-xs text-[#E11D48]">{photoError}</p>
              )}

              {/* Display Name */}
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ชื่อที่แสดงบนบัตร' : 'Display Name'}
                </label>
                <input
                  type="text"
                  required
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder={activeProfile.name}
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              {/* Date of Birth */}
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'วันเดือนปีเกิด' : 'Date of Birth'}
                </label>
                <MinimalDatePicker
                  value={draftBirthDate}
                  onChange={setDraftBirthDate}
                  mode="date"
                  lang={lang}
                  allowClear
                  buttonClassName="bg-[#F7F7F6]"
                />
              </div>

              {/* Bio */}
              <div className="space-y-1">
                <label className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ข้อความ Bio สั้นๆ' : 'Short Bio'}
                </label>
                <textarea
                  rows={2}
                  maxLength={120}
                  value={draftBio}
                  onChange={(e) => setDraftBio(e.target.value)}
                  placeholder={
                    lang === 'th'
                      ? 'เช่น Personal Finance & Savings Goal...'
                      : 'e.g. Personal Finance & Savings Goal...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="rounded-xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#18181B] cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isProcessingPhoto}
                  className={`rounded-xl gf-tactile-dark px-4 py-2 text-xs ${
                    isProcessingPhoto ? 'opacity-50 cursor-wait' : 'cursor-pointer'
                  }`}
                >
                  {lang === 'th' ? 'บันทึกข้อมูล' : 'Save'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </>
  );
};