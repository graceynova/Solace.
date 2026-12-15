import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uploadCompressedMediaFile } from '../lib/cloudStorage';
import { useFinance } from '../store/financeStore';
import { AccountKind, CardColorMode } from '../types/finance';
import {
  BANK_LOGO_PRESETS,
  BANK_LOGO_PRESETS_UPDATED_EVENT,
  BankLogoBadge,
  BankLogoPreset,
  isImageDataOrUrl,
  loadBankLogoPresets,
  resetBankLogoPresets,
  saveBankLogoPresets,
} from '../utils/bankLogos';
import {
  getCardBackgroundStyle,
  isValidHexColor,
  loadTextColorPresets,
  normalizeHexColor,
  resolveCardTextColors,
  saveTextColorPresets,
} from '../utils/cardStyle';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { DropdownSelect } from './DropdownSelect';
import { MiniCalculatorModal } from './MiniCalculatorModal';

export type CardFormKind = AccountKind | 'debit_card';

export interface LinkableBankOption {
  id: string;
  name: string;
  currency: string;
  balance: number;
}

export interface AccountFormValues {
  name: string;
  kind: CardFormKind;
  linkedAccountId: string;
  colorMode: CardColorMode;
  color: string;
  color2: string;
  color3: string;
  gradientAngle: number;
  textColor: string;
  currency: string;
  balanceStr: string;
  creditLimitStr: string;
  last4: string;
  expiry: string;
  artworkUrl: string;
  bankLogoUrl: string;
}

interface AccountFormModalProps {
  isOpen: boolean;
  mode: 'add' | 'edit';
  lang: 'th' | 'en';
  currencies: string[];
  bankAccounts?: LinkableBankOption[];
  initialValues: AccountFormValues;
  onClose: () => void;
  onSubmit: (values: AccountFormValues) => void;
}

interface CustomBankLogoItem {
  id: string;
  url: string;
  label: string;
}

const MAX_RAW_UPLOAD_BYTES = 15 * 1024 * 1024; // รับไฟล์ต้นฉบับจากมือถือสูงสุด 15 MB แล้วบีบอัดอัตโนมัติ
const CUSTOM_BANK_LOGOS_KEY = 'grace_finance_custom_bank_logos_v1';

function loadCustomBankLogos(): CustomBankLogoItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_BANK_LOGOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomBankLogoItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as CustomBankLogoItem).id === 'string' &&
            typeof (item as CustomBankLogoItem).url === 'string' &&
            (item as CustomBankLogoItem).url.trim().length > 0
        )
    );
  } catch {
    return [];
  }
}

function saveCustomBankLogos(items: CustomBankLogoItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_BANK_LOGOS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function supportsLast4(kindValue: string): boolean {
  return (
    kindValue === 'bank' ||
    kindValue === 'debit_card' ||
    kindValue === 'credit_card'
  );
}

export function supportsExpiry(kindValue: string): boolean {
  return kindValue === 'debit_card' || kindValue === 'credit_card';
}

function formatCurrencyDisplay(code: string): string {
  const upper = (code || 'THB').toUpperCase();
  if (upper === 'THB') return '฿';
  return upper;
}

function getKindLabel(kindValue: string, lang: 'th' | 'en'): string {
  if (kindValue === 'bank') return lang === 'th' ? 'บัญชีธนาคาร' : 'Bank Account';
  if (kindValue === 'debit_card') return lang === 'th' ? 'บัตรเดบิต' : 'Debit Card';
  if (kindValue === 'credit_card') return lang === 'th' ? 'บัตรเครดิต' : 'Credit Card';
  if (kindValue === 'cash') return lang === 'th' ? 'เงินสด' : 'Cash';
  return 'E-Wallet';
}

export const AccountFormModal: React.FC<AccountFormModalProps> = ({
  isOpen,
  mode,
  lang,
  currencies,
  bankAccounts = [],
  initialValues,
  onClose,
  onSubmit,
}) => {
  const { authUserId } = useFinance();

  const [form, setForm] = useState<AccountFormValues>(initialValues);
  const [step, setStep] = useState<'design' | 'details'>('design');
  const [showArtworkInfo, setShowArtworkInfo] = useState(false);
  const [artworkError, setArtworkError] = useState('');
  const [artworkStatus, setArtworkStatus] = useState('');
  const [isUploadingArtwork, setIsUploadingArtwork] = useState(false);

  const [bankLogoError, setBankLogoError] = useState('');
  const [bankLogoStatus, setBankLogoStatus] = useState('');
  const [isUploadingBankLogo, setIsUploadingBankLogo] = useState(false);
  const [customBankLogos, setCustomBankLogos] = useState<CustomBankLogoItem[]>(
    () => loadCustomBankLogos()
  );

  // รายการตัวย่อธนาคาร (เพิ่ม / เปลี่ยนชื่อ / ลบ / รีเซ็ตได้)
  const [bankPresets, setBankPresets] = useState<BankLogoPreset[]>(() =>
    loadBankLogoPresets()
  );
  const [shortmarkEditorMode, setShortmarkEditorMode] = useState<
    'add' | 'edit' | null
  >(null);
  const [draftShortMark, setDraftShortMark] = useState<string>('');
  const [draftShortLabel, setDraftShortLabel] = useState<string>('');
  const [draftShortBg, setDraftShortBg] = useState<string>('#18181B');
  const [draftShortText, setDraftShortText] = useState<string>('#FFFFFF');

  const [calcField, setCalcField] = useState<'balance' | 'creditLimit' | null>(
    null
  );

  // Preset สีตัวหนังสือที่ผู้ใช้เพิ่ม/ลบเองได้
  const [textPresets, setTextPresets] = useState<string[]>(() =>
    loadTextColorPresets()
  );
  const [customTextDraft, setCustomTextDraft] = useState<string>('#FFFFFF');

  // Refs สำหรับ Hover Tilt เฉพาะเมาส์บนคอมพิวเตอร์
  const previewHostRef = useRef<HTMLDivElement | null>(null);
  const previewTiltRef = useRef<HTMLDivElement | null>(null);
  const previewRafRef = useRef<number | null>(null);

  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  useEffect(() => {
    const syncPresets = () => setBankPresets(loadBankLogoPresets());
    window.addEventListener(BANK_LOGO_PRESETS_UPDATED_EVENT, syncPresets);
    return () => {
      window.removeEventListener(BANK_LOGO_PRESETS_UPDATED_EVENT, syncPresets);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      const normalizedText = isValidHexColor(initialValues.textColor)
        ? normalizeHexColor(initialValues.textColor)
        : '';

      setForm({
        ...initialValues,
        linkedAccountId: initialValues.linkedAccountId || '',
        colorMode: 'solid',
        color: normalizeHexColor(initialValues.color, '#18181B'),
        color2: normalizeHexColor(initialValues.color2, '#6366F1'),
        color3: normalizeHexColor(initialValues.color3, '#EC4899'),
        gradientAngle:
          typeof initialValues.gradientAngle === 'number' &&
          Number.isFinite(initialValues.gradientAngle)
            ? initialValues.gradientAngle
            : 135,
        textColor: normalizedText,
        bankLogoUrl: initialValues.bankLogoUrl || '',
      });
      setCustomTextDraft(normalizedText || '#FFFFFF');
      setTextPresets(loadTextColorPresets());
      setCustomBankLogos(loadCustomBankLogos());
      setBankPresets(loadBankLogoPresets());
      setShortmarkEditorMode(null);
      setStep('design');
      setShowArtworkInfo(false);
      setArtworkError('');
      setArtworkStatus('');
      setIsUploadingArtwork(false);
      setBankLogoError('');
      setBankLogoStatus('');
      setIsUploadingBankLogo(false);
      setCalcField(null);
    }
    return () => {
      if (previewRafRef.current !== null) {
        window.cancelAnimationFrame(previewRafRef.current);
      }
    };
  }, [isOpen, initialValues]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && calcField === null) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, calcField, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const selectedLinkedBank =
    form.kind === 'debit_card' && form.linkedAccountId
      ? bankAccounts.find((b) => b.id === form.linkedAccountId)
      : undefined;

  const selectedShortmarkPreset = bankPresets.find(
    (p) => p.key === form.bankLogoUrl
  );

  const isBankPresetsCustomized =
    JSON.stringify(bankPresets) !== JSON.stringify(BANK_LOGO_PRESETS);

  const handleLinkedBankChange = (nextBankId: string) => {
    if (!nextBankId) {
      setForm((prev) => ({ ...prev, linkedAccountId: '' }));
      return;
    }
    const targetBank = bankAccounts.find((b) => b.id === nextBankId);
    setForm((prev) => ({
      ...prev,
      linkedAccountId: nextBankId,
      currency: targetBank ? targetBank.currency : prev.currency,
      balanceStr: targetBank ? String(targetBank.balance) : prev.balanceStr,
    }));
  };

  // อัปโหลดรูปลายบัตรพร้อมบีบอัดอัตโนมัติ (720px) ขึ้น Supabase Storage
  const handleArtworkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setArtworkError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพ (PNG, JPG หรือ WEBP)'
          : 'Please select an image file (PNG, JPG, or WEBP).'
      );
      return;
    }

    if (file.size > MAX_RAW_UPLOAD_BYTES) {
      setArtworkError(
        lang === 'th'
          ? 'ไฟล์ต้นฉบับมีขนาดเกิน 15 MB กรุณาเลือกไฟล์ที่เล็กลง'
          : 'Original file exceeds 15 MB. Please choose a smaller image.'
      );
      return;
    }

    setArtworkError('');
    setArtworkStatus(
      lang === 'th' ? 'กำลังบีบอัดรูปลายบัตร...' : 'Compressing card artwork...'
    );
    setIsUploadingArtwork(true);

    try {
      const uploaded = await uploadCompressedMediaFile({
        userId: authUserId,
        file,
        folder: 'cards',
        preset: 'card_artwork',
      });
      setForm((prev) => ({ ...prev, artworkUrl: uploaded.url }));
      setArtworkStatus(
        lang === 'th'
          ? `บีบอัดเรียบร้อย (${formatKb(uploaded.byteSize)})`
          : `Compressed (${formatKb(uploaded.byteSize)})`
      );
    } catch {
      setArtworkStatus('');
      setArtworkError(
        lang === 'th'
          ? 'ไม่สามารถอัปโหลดรูปลายบัตรได้ กรุณาลองอีกครั้ง'
          : 'Could not upload card artwork. Please try again.'
      );
    } finally {
      setIsUploadingArtwork(false);
    }
  };

  // อัปโหลดโลโก้ธนาคารเองพร้อมบีบอัดอัตโนมัติ (160×160 คงพื้นหลังใส) + บันทึกไว้ในรายการเลือกซ้ำได้
  const handleBankLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setBankLogoError(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพโลโก้ (PNG, JPG, WEBP)'
          : 'Please select a valid image file.'
      );
      return;
    }

    if (file.size > MAX_RAW_UPLOAD_BYTES) {
      setBankLogoError(
        lang === 'th'
          ? 'ไฟล์ต้นฉบับต้องไม่เกิน 15 MB'
          : 'Original logo file must be under 15 MB.'
      );
      return;
    }

    setBankLogoError('');
    setBankLogoStatus(
      lang === 'th' ? 'กำลังบีบอัดโลโก้...' : 'Compressing logo...'
    );
    setIsUploadingBankLogo(true);

    try {
      const uploaded = await uploadCompressedMediaFile({
        userId: authUserId,
        file,
        folder: 'icons',
        preset: 'icon',
      });

      const baseLabel = file.name
        .replace(/\.[^/.]+$/, '')
        .trim()
        .slice(0, 14);
      const nextItem: CustomBankLogoItem = {
        id: `cblogo-${Date.now()}`,
        url: uploaded.url,
        label: baseLabel || (lang === 'th' ? 'โลโก้เอง' : 'Custom'),
      };

      setForm((prev) => ({ ...prev, bankLogoUrl: uploaded.url }));
      setCustomBankLogos((prev) => {
        const deduped = prev.filter((item) => item.url !== uploaded.url);
        const next = [nextItem, ...deduped].slice(0, 20);
        saveCustomBankLogos(next);
        return next;
      });
      setShortmarkEditorMode(null);
      setBankLogoStatus(
        lang === 'th'
          ? `บีบอัดและบันทึกโลโก้แล้ว (${formatKb(uploaded.byteSize)})`
          : `Compressed & saved (${formatKb(uploaded.byteSize)})`
      );
    } catch {
      setBankLogoStatus('');
      setBankLogoError(
        lang === 'th'
          ? 'ไม่สามารถอัปโหลดโลโก้ธนาคารได้ กรุณาลองอีกครั้ง'
          : 'Could not upload bank logo. Please try again.'
      );
    } finally {
      setIsUploadingBankLogo(false);
    }
  };

  const handleRemoveCustomBankLogoPreset = (target: CustomBankLogoItem) => {
    setCustomBankLogos((prev) => {
      const next = prev.filter((item) => item.id !== target.id);
      saveCustomBankLogos(next);
      return next;
    });
    if (form.bankLogoUrl === target.url) {
      setForm((prev) => ({ ...prev, bankLogoUrl: '' }));
    }
  };

  // เปิดฟอร์มเพิ่มตัวย่อธนาคารใหม่
  const handleOpenAddShortmark = () => {
    setBankLogoError('');
    setDraftShortMark('');
    setDraftShortLabel('');
    setDraftShortBg('#18181B');
    setDraftShortText('#FFFFFF');
    setShortmarkEditorMode('add');
  };

  // เปิดฟอร์มแก้ไขชื่อ/สีตัวย่อธนาคารที่เลือกอยู่
  const handleOpenEditShortmark = (target: BankLogoPreset) => {
    setBankLogoError('');
    setDraftShortMark(target.shortMark);
    setDraftShortLabel(
      lang === 'th' ? target.labelTh : target.labelEn || target.labelTh
    );
    setDraftShortBg(target.bgColor || '#18181B');
    setDraftShortText(target.textColor || '#FFFFFF');
    setShortmarkEditorMode('edit');
  };

  // บันทึกการเพิ่มหรือแก้ไขชื่อ/สีตัวย่อธนาคาร
  const handleSaveShortmarkPreset = () => {
    const cleanMark = draftShortMark.trim().slice(0, 6);
    if (!cleanMark) {
      setBankLogoError(
        lang === 'th'
          ? 'กรุณากรอกชื่อตัวย่อธนาคาร (เช่น KKP, CIMB)'
          : 'Please enter a shortmark (e.g. KKP, CIMB).'
      );
      return;
    }

    const cleanLabel = draftShortLabel.trim() || cleanMark;
    const bg = normalizeHexColor(draftShortBg, '#18181B');
    const txt = normalizeHexColor(draftShortText, '#FFFFFF');

    if (shortmarkEditorMode === 'add') {
      const newKey = `bank:custom-${Date.now()}`;
      const created: BankLogoPreset = {
        key: newKey,
        labelTh: cleanLabel,
        labelEn: cleanLabel,
        shortMark: cleanMark,
        bgColor: bg,
        textColor: txt,
      };
      const nextList = [created, ...bankPresets];
      setBankPresets(nextList);
      saveBankLogoPresets(nextList);
      setForm((prev) => ({ ...prev, bankLogoUrl: newKey }));
      setBankLogoStatus(
        lang === 'th'
          ? `เพิ่มตัวย่อ "${cleanMark}" เรียบร้อยแล้ว`
          : `Added shortmark "${cleanMark}".`
      );
    } else if (shortmarkEditorMode === 'edit' && selectedShortmarkPreset) {
      const nextList = bankPresets.map((item) =>
        item.key === selectedShortmarkPreset.key
          ? {
              ...item,
              shortMark: cleanMark,
              labelTh: cleanLabel,
              labelEn: cleanLabel,
              bgColor: bg,
              textColor: txt,
            }
          : item
      );
      setBankPresets(nextList);
      saveBankLogoPresets(nextList);
      setBankLogoStatus(
        lang === 'th'
          ? `อัปเดตตัวย่อเป็น "${cleanMark}" เรียบร้อยแล้ว`
          : `Updated shortmark to "${cleanMark}".`
      );
    }

    setBankLogoError('');
    setShortmarkEditorMode(null);
  };

  // ลบตัวย่อธนาคารออก
  const handleDeleteShortmarkPreset = (targetKey: string) => {
    const nextList = bankPresets.filter((item) => item.key !== targetKey);
    setBankPresets(nextList);
    saveBankLogoPresets(nextList);
    if (form.bankLogoUrl === targetKey) {
      setForm((prev) => ({ ...prev, bankLogoUrl: '' }));
    }
    setShortmarkEditorMode(null);
    setBankLogoError('');
  };

  const handleResetAllBankPresets = () => {
    const restored = resetBankLogoPresets();
    setBankPresets(restored);
    setShortmarkEditorMode(null);
    setBankLogoError('');
    setBankLogoStatus(
      lang === 'th'
        ? 'คืนค่าตัวย่อธนาคารเริ่มต้นแล้ว'
        : 'Default bank shortmarks restored.'
    );
  };

  const handleAddTextPreset = () => {
    const hex = normalizeHexColor(customTextDraft, '#FFFFFF');
    setForm((prev) => ({ ...prev, textColor: hex }));
    if (!textPresets.some((item) => item.toUpperCase() === hex.toUpperCase())) {
      const next = [...textPresets, hex];
      setTextPresets(next);
      saveTextColorPresets(next);
    }
  };

  const handleRemoveTextPreset = (hexToRemove: string) => {
    const next = textPresets.filter(
      (item) => item.toUpperCase() !== hexToRemove.toUpperCase()
    );
    setTextPresets(next);
    saveTextColorPresets(next);
    if (form.textColor.toUpperCase() === hexToRemove.toUpperCase()) {
      setForm((prev) => ({ ...prev, textColor: '' }));
    }
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      e.pointerType !== 'mouse' ||
      (typeof window !== 'undefined' && window.innerWidth < 768)
    ) {
      return;
    }
    const host = previewHostRef.current;
    if (!host) return;
    const clientX = e.clientX;
    const clientY = e.clientY;

    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
    }

    previewRafRef.current = window.requestAnimationFrame(() => {
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - ny) * 10;
      const ry = (nx - 0.5) * 12;

      host.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      host.style.setProperty('--ry', `${ry.toFixed(2)}deg`);

      if (previewTiltRef.current) {
        previewTiltRef.current.style.transition =
          'transform 70ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
    });
  };

  const handlePreviewMouseLeave = () => {
    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    const host = previewHostRef.current;
    if (!host) return;

    if (previewTiltRef.current) {
      previewTiltRef.current.style.transition =
        'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
    host.style.setProperty('--rx', '0deg');
    host.style.setProperty('--ry', '0deg');
  };

  const buildCleanedValues = (): AccountFormValues => ({
    ...form,
    name: form.name.trim(),
    linkedAccountId: form.kind === 'debit_card' ? form.linkedAccountId : '',
    colorMode: 'solid',
    color: normalizeHexColor(form.color, '#18181B'),
    color2: normalizeHexColor(form.color2, '#6366F1'),
    color3: normalizeHexColor(form.color3, '#EC4899'),
    gradientAngle: form.gradientAngle || 135,
    textColor: isValidHexColor(form.textColor)
      ? normalizeHexColor(form.textColor)
      : '',
    last4: supportsLast4(form.kind)
      ? form.last4.replace(/\D/g, '').slice(0, 4)
      : '',
    expiry: supportsExpiry(form.kind) ? form.expiry.trim() : '',
    bankLogoUrl: (form.bankLogoUrl || '').trim(),
  });

  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || isUploadingArtwork || isUploadingBankLogo) return;
    onSubmit(buildCleanedValues());
  };

  const handleQuickSaveFromDesign = () => {
    if (isUploadingArtwork || isUploadingBankLogo) return;
    if (!form.name.trim()) {
      setStep('details');
      return;
    }
    onSubmit(buildCleanedValues());
  };

  const c1 = normalizeHexColor(form.color, '#18181B');

  const cardBgStyle = getCardBackgroundStyle(
    {
      colorMode: 'solid',
      accentColor: c1,
      artworkUrl: form.artworkUrl,
    },
    [0, 0]
  );

  const textColors = resolveCardTextColors({
    colorMode: 'solid',
    accentColor: c1,
    textColor: form.textColor,
    artworkUrl: form.artworkUrl,
  });

  const frostedAcrylicModalStyle: React.CSSProperties = {
    background: `
      radial-gradient(85% 65% at 16% 12%, rgba(215, 242, 238, 0.55) 0%, transparent 58%),
      radial-gradient(85% 65% at 88% 86%, rgba(248, 226, 230, 0.48) 0%, transparent 58%),
      rgba(255, 255, 255, 0.94)
    `,
    backdropFilter: 'blur(26px) saturate(135%)',
    WebkitBackdropFilter: 'blur(26px) saturate(135%)',
    boxShadow: `
      0 0 0 1px rgba(24, 24, 27, 0.07),
      0 28px 64px -16px rgba(24, 24, 27, 0.24),
      inset 0 1.5px 1px rgba(255, 255, 255, 0.98),
      inset 1.5px 0 1px rgba(255, 255, 255, 0.85),
      inset 0 -2px 6px rgba(24, 24, 27, 0.04)
    `,
  };

  const displayBalanceNumeric = selectedLinkedBank
    ? selectedLinkedBank.balance
    : Number(form.balanceStr) || 0;
  const displayLimitNumeric = Number(form.creditLimitStr) || 0;
  const isBusyUploading = isUploadingArtwork || isUploadingBankLogo;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[165] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === 'edit'
            ? lang === 'th'
              ? 'ปรับแต่งดีไซน์และข้อมูลบัตร'
              : 'Customize Card & Details'
            : t(lang, 'addAccount')
        }
      >
        <div
          style={frostedAcrylicModalStyle}
          className="relative w-full h-[100dvh] md:h-auto md:max-h-[92vh] md:max-w-lg overflow-y-auto overscroll-contain rounded-none md:rounded-[32px] md:border md:border-white/90 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 space-y-4 text-[#18181B]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <div
              style={{
                boxShadow:
                  'inset 0 1px 2px rgba(24,24,27,0.06), 0 1px 0 rgba(255,255,255,0.9)',
              }}
              className="inline-flex rounded-full bg-[#F3F3F1]/90 p-1 ring-1 ring-[#18181B]/8"
            >
              <button
                type="button"
                onClick={() => setStep('design')}
                className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                  step === 'design'
                    ? 'bg-white text-[#18181B] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.14),inset_0_1px_0_rgba(255,255,255,1)]'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? '1. ดีไซน์บัตร' : '1. Card Design'}
              </button>
              <button
                type="button"
                onClick={() => setStep('details')}
                className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                  step === 'details'
                    ? 'bg-white text-[#18181B] shadow-[0_2px_8px_-2px_rgba(24,24,27,0.14),inset_0_1px_0_rgba(255,255,255,1)]'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? '2. ข้อมูลบัญชี' : '2. Account Info'}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'th' ? 'ปิดหน้าต่าง' : 'Close modal'}
              className="h-8 w-8 rounded-full bg-white/95 hover:bg-white text-[#18181B] ring-1 ring-[#18181B]/10 shadow-2xs flex items-center justify-center text-sm transition cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>

          {/* ============================================================ */}
          {/* STEP 1: CARD DESIGN & BANK LOGO                              */}
          {/* ============================================================ */}
          {step === 'design' ? (
            <div className="space-y-4">
              <div className="text-center space-y-0.5">
                <h2 className="text-xl sm:text-2xl tracking-tight text-[#18181B]">
                  {lang === 'th' ? 'ปรับแต่งสไตล์บัตร' : 'Customize Card Style'}
                </h2>
                <p className="text-xs text-[#52525B]">
                  {lang === 'th'
                    ? 'ปรับสีตัวหนังสือ รูปลายบัตร และโลโก้หรือตัวย่อธนาคาร'
                    : 'Customize text color, card artwork & bank logo'}
                </p>
              </div>

              {/* เวทีแสดงตัวอย่างหน้าบัตร */}
              <div className="relative flex items-center justify-center py-1">
                <div
                  ref={previewHostRef}
                  onPointerMove={handlePreviewPointerMove}
                  onPointerLeave={handlePreviewMouseLeave}
                  style={
                    {
                      perspective: '1100px',
                      '--rx': '0deg',
                      '--ry': '0deg',
                    } as React.CSSProperties
                  }
                  className="relative z-10 w-full max-w-[300px] aspect-[1.586/1] select-none"
                >
                  <div
                    ref={previewTiltRef}
                    style={{
                      ...cardBgStyle,
                      transform:
                        'rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))',
                      transition:
                        'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className={`relative h-full w-full rounded-[20px] p-4 sm:p-5 flex flex-col justify-between ring-1 ring-[#18181B]/10 ${
                      form.artworkUrl
                        ? 'shadow-[0_8px_20px_-10px_rgba(24,24,27,0.12)]'
                        : 'shadow-[0_14px_28px_-14px_rgba(24,24,27,0.2)]'
                    } overflow-hidden`}
                  >
                    <div className="relative z-10 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          style={{ color: textColors.primary }}
                          className="text-sm sm:text-lg tracking-tight truncate"
                        >
                          {form.name.trim() ||
                            (lang === 'th'
                              ? 'ชื่อบัตรของคุณ'
                              : 'Your Card Name')}
                        </p>
                        <p
                          style={{ color: textColors.secondary }}
                          className="text-[11px] sm:text-xs truncate mt-0.5"
                        >
                          {getKindLabel(form.kind, lang)}
                        </p>
                      </div>

                      {supportsExpiry(form.kind) && (
                        <div className="h-6 w-8 sm:h-7 sm:w-9 rounded-[5px] bg-gradient-to-br from-[#F3F4F6] via-[#D1D5DB] to-[#9CA3AF] ring-1 ring-black/20 p-1 grid grid-cols-2 gap-0.5 shrink-0">
                          <div className="rounded-[1.5px] border border-black/25" />
                          <div className="rounded-[1.5px] border border-black/25" />
                        </div>
                      )}
                    </div>

                    <div className="relative z-10 my-auto">
                      <div
                        style={{ color: textColors.primary }}
                        className="text-xl sm:text-3xl tracking-tight tabular-nums leading-none truncate"
                      >
                        {formatMoney(
                          displayBalanceNumeric,
                          form.currency,
                          locale
                        )}
                      </div>
                    </div>

                    <div
                      style={{ color: textColors.secondary }}
                      className="relative z-10 flex items-center justify-between text-[11px] sm:text-xs tabular-nums"
                    >
                      <div className="flex items-center gap-3">
                        {supportsLast4(form.kind) && form.last4 && (
                          <span>*{form.last4}</span>
                        )}
                        {supportsExpiry(form.kind) && form.expiry && (
                          <span>{form.expiry}</span>
                        )}
                      </div>
                      <span className="tracking-wider uppercase text-[11px]">
                        {form.kind === 'credit_card'
                          ? 'CREDIT'
                          : form.kind === 'debit_card'
                            ? 'DEBIT'
                            : formatCurrencyDisplay(form.currency)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* กล่องปรับจูนสีตัวหนังสือ รูปลายบัตร และโลโก้ธนาคาร */}
              <div className="rounded-2xl bg-white/95 ring-1 ring-[#18181B]/8 shadow-[0_4px_16px_-6px_rgba(24,24,27,0.06)] p-4 space-y-3.5">
                {/* 1. ปรับสีตัวหนังสือ */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[#52525B]">
                      {lang === 'th'
                        ? 'สีตัวหนังสือบนบัตร (เลือกสี & Preset)'
                        : 'Card Text Color (Picker & Presets)'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <div className="relative inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1 ring-1 ring-[#18181B]/10 cursor-pointer text-xs tabular-nums text-[#18181B]">
                        <span
                          style={{ backgroundColor: customTextDraft }}
                          className="h-4 w-4 rounded-full ring-1 ring-black/20 shrink-0"
                        />
                        <span>{customTextDraft}</span>
                        <input
                          type="color"
                          aria-label={
                            lang === 'th'
                              ? 'เลือกสีตัวหนังสือ'
                              : 'Pick card text color'
                          }
                          value={customTextDraft}
                          onChange={(e) => {
                            const picked = e.target.value.toUpperCase();
                            setCustomTextDraft(picked);
                            setForm((prev) => ({ ...prev, textColor: picked }));
                          }}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleAddTextPreset}
                        className="rounded-full bg-[#18181B] hover:opacity-90 text-white px-3 py-1 text-xs transition cursor-pointer"
                      >
                        + Preset
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, textColor: '' }))
                      }
                      className={`rounded-full px-3 py-1 text-xs transition cursor-pointer ring-1 ${
                        !form.textColor
                          ? 'bg-[#18181B] text-white ring-[#18181B]'
                          : 'bg-[#F7F7F6] text-[#18181B] ring-[#18181B]/12 hover:bg-[#EFEFEE]'
                      }`}
                    >
                      {lang === 'th' ? 'อัตโนมัติ (Auto)' : 'Auto'}
                    </button>

                    {textPresets.map((hex) => {
                      const isPicked =
                        (form.textColor || '').toUpperCase() ===
                        hex.toUpperCase();
                      return (
                        <div
                          key={hex}
                          className={`inline-flex items-center gap-1 rounded-full pl-1 pr-2 py-0.5 ring-1 transition ${
                            isPicked
                              ? 'bg-[#18181B]/8 ring-[#18181B]'
                              : 'bg-[#F7F7F6] ring-[#18181B]/10'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({ ...prev, textColor: hex }));
                              setCustomTextDraft(hex);
                            }}
                            title={hex}
                            className="inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span
                              style={{ backgroundColor: hex }}
                              className="h-5 w-5 rounded-full ring-1 ring-black/20 shrink-0"
                            />
                            <span className="text-[11px] text-[#18181B] tabular-nums">
                              {hex}
                            </span>
                          </button>

                          {textPresets.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTextPreset(hex)}
                              aria-label={`Remove ${hex}`}
                              title={lang === 'th' ? 'ลบสีนี้' : 'Remove preset'}
                              className="ml-0.5 text-[11px] text-[#71717A] hover:text-[#E11D48] cursor-pointer leading-none"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. อัปโหลดรูปลายบัตร (Card Artwork + บีบอัดอัตโนมัติ) */}
                <div className="space-y-1.5 pt-3 border-t border-[#18181B]/8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#52525B]">
                        {lang === 'th' ? 'รูปลายบัตร' : 'Card Artwork'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowArtworkInfo((prev) => !prev)}
                        aria-label="Artwork info"
                        className="h-4 w-4 rounded-full border border-[#18181B]/25 text-[10px] text-[#18181B] hover:bg-[#18181B]/6 flex items-center justify-center cursor-pointer"
                      >
                        i
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {form.artworkUrl && (
                        <>
                          <img
                            src={form.artworkUrl}
                            alt="Artwork"
                            className="h-6 w-9 rounded object-cover ring-1 ring-black/10"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({ ...prev, artworkUrl: '' }));
                              setArtworkStatus('');
                            }}
                            className="text-[11px] text-[#E11D48] hover:underline cursor-pointer"
                          >
                            {lang === 'th' ? 'ลบรูป' : 'Remove'}
                          </button>
                        </>
                      )}

                      <label
                        className={`inline-flex items-center rounded-xl gf-tactile-light px-3 py-1 text-xs cursor-pointer whitespace-nowrap ${
                          isUploadingArtwork ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        {isUploadingArtwork
                          ? lang === 'th'
                            ? 'กำลังบีบอัด...'
                            : 'Compressing...'
                          : form.artworkUrl
                            ? lang === 'th'
                              ? 'เปลี่ยนรูป'
                              : 'Change'
                            : lang === 'th'
                              ? 'อัปโหลดรูป'
                              : 'Upload'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={isUploadingArtwork}
                          onChange={(ev) => void handleArtworkFile(ev)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {showArtworkInfo && (
                    <div className="rounded-xl bg-[#F7F7F6] px-3 py-2 text-[11px] text-[#52525B] space-y-0.5">
                      <div>
                        {lang === 'th'
                          ? '• ขนาดแนะนำ: แนวนอน 1.586 : 1 (ระบบย่อและบีบอัดให้เหลือ ~35–65 KB อัตโนมัติ)'
                          : '• Recommended: 1.586 : 1 landscape (auto-compressed to ~35–65 KB)'}
                      </div>
                      <div>
                        {lang === 'th'
                          ? '• รองรับ PNG, JPG, WEBP ต้นฉบับสูงสุด 15 MB'
                          : '• Supports PNG, JPG, WEBP up to 15 MB original'}
                      </div>
                    </div>
                  )}

                  {artworkStatus && !artworkError && (
                    <p className="text-[11px] text-[#15803D]">{artworkStatus}</p>
                  )}
                  {artworkError && (
                    <p className="text-xs text-[#E11D48]">{artworkError}</p>
                  )}
                </div>

                {/* 3. โลโก้ธนาคาร / กระเป๋าเงิน (อัปโหลดรูป + บีบอัดอัตโนมัติ + เพิ่ม/เปลี่ยนชื่อ/ลบตัวย่อได้) */}
                <div className="space-y-2.5 pt-3 border-t border-[#18181B]/8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-xs text-[#52525B]">
                        {lang === 'th'
                          ? 'โลโก้ / ตัวย่อธนาคาร'
                          : 'Bank / Wallet Logo'}
                      </span>
                      <span className="block text-[10px] text-[#71717A]">
                        {lang === 'th'
                          ? 'ซ่อนบนหน้าบัตร · แสดงหน้า Transfer (บีบอัดรูปอัตโนมัติ)'
                          : 'Hidden on card face · Shown on Transfer (auto-compressed)'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {form.bankLogoUrl && (
                        <>
                          <BankLogoBadge
                            bankLogoUrl={form.bankLogoUrl}
                            size="sm"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({ ...prev, bankLogoUrl: '' }));
                              setBankLogoStatus('');
                              setShortmarkEditorMode(null);
                            }}
                            className="text-[11px] text-[#E11D48] hover:underline cursor-pointer px-1"
                          >
                            {lang === 'th' ? 'เอาออก' : 'Clear'}
                          </button>
                        </>
                      )}

                      {selectedShortmarkPreset && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenEditShortmark(selectedShortmarkPreset)
                          }
                          className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/12 px-2.5 py-1 text-xs cursor-pointer whitespace-nowrap"
                        >
                          ✎ {lang === 'th' ? 'เปลี่ยนชื่อ' : 'Edit'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleOpenAddShortmark}
                        className="rounded-xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/12 px-2.5 py-1 text-xs cursor-pointer whitespace-nowrap"
                      >
                        + {lang === 'th' ? 'ตัวย่อ' : 'Shortmark'}
                      </button>

                      <label
                        className={`inline-flex items-center rounded-xl gf-tactile-light px-3 py-1 text-xs cursor-pointer whitespace-nowrap ${
                          isUploadingBankLogo
                            ? 'opacity-60 pointer-events-none'
                            : ''
                        }`}
                      >
                        {isUploadingBankLogo
                          ? lang === 'th'
                            ? 'กำลังบีบอัด...'
                            : 'Compressing...'
                          : isImageDataOrUrl(form.bankLogoUrl)
                            ? lang === 'th'
                              ? 'เปลี่ยนรูป'
                              : 'Change Image'
                            : lang === 'th'
                              ? '+ อัปโหลดรูป'
                              : '+ Upload Image'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={isUploadingBankLogo}
                          onChange={(ev) => void handleBankLogoFile(ev)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {/* ฟอร์มเพิ่ม / แก้ไขชื่อ / ลบตัวย่อธนาคาร */}
                  {shortmarkEditorMode !== null && (
                    <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/10 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#18181B]">
                          {shortmarkEditorMode === 'add'
                            ? lang === 'th'
                              ? 'เพิ่มตัวย่อธนาคารใหม่'
                              : 'New Bank Shortmark'
                            : lang === 'th'
                              ? 'แก้ไขชื่อและสีตัวย่อธนาคาร'
                              : 'Edit Bank Shortmark'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShortmarkEditorMode(null)}
                          className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {/* ตัวอย่างวงกลมเรียลไทม์ */}
                        <div
                          style={{
                            backgroundColor: draftShortBg,
                            color: draftShortText,
                          }}
                          className="h-10 w-10 rounded-full ring-1 ring-black/15 flex items-center justify-center font-bold text-xs shrink-0 select-none"
                        >
                          {draftShortMark.trim().slice(0, 6) || 'BANK'}
                        </div>

                        <input
                          type="text"
                          maxLength={6}
                          value={draftShortMark}
                          onChange={(e) => setDraftShortMark(e.target.value)}
                          placeholder={
                            lang === 'th' ? 'ตัวย่อ (เช่น KKP)' : 'Code (KKP)'
                          }
                          className="w-28 rounded-xl bg-white px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/12 focus:outline-none"
                        />

                        <input
                          type="text"
                          maxLength={24}
                          value={draftShortLabel}
                          onChange={(e) => setDraftShortLabel(e.target.value)}
                          placeholder={
                            lang === 'th'
                              ? 'ชื่อเต็ม (ไม่บังคับ)'
                              : 'Bank name (optional)'
                          }
                          className="flex-1 min-w-0 rounded-xl bg-white px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/12 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <label className="relative inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 ring-1 ring-[#18181B]/10 cursor-pointer">
                            <span
                              style={{ backgroundColor: draftShortBg }}
                              className="h-4 w-4 rounded-full ring-1 ring-black/20"
                            />
                            <span className="text-[11px] text-[#52525B]">
                              {lang === 'th' ? 'สีพื้น' : 'Bg'}
                            </span>
                            <input
                              type="color"
                              value={draftShortBg}
                              onChange={(e) =>
                                setDraftShortBg(e.target.value.toUpperCase())
                              }
                              className="absolute inset-0 opacity-0 cursor-pointer"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              setDraftShortText((prev) =>
                                prev === '#FFFFFF' ? '#18181B' : '#FFFFFF'
                              )
                            }
                            className="rounded-full bg-white px-2.5 py-1 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer"
                          >
                            {lang === 'th' ? 'ตัวอักษร:' : 'Text:'}{' '}
                            <strong>
                              {draftShortText === '#FFFFFF'
                                ? lang === 'th'
                                  ? 'ขาว'
                                  : 'White'
                                : lang === 'th'
                                  ? 'ดำ'
                                  : 'Dark'}
                            </strong>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          {shortmarkEditorMode === 'edit' &&
                            selectedShortmarkPreset && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteShortmarkPreset(
                                    selectedShortmarkPreset.key
                                  )
                                }
                                className="rounded-xl bg-rose-50 hover:bg-rose-100 text-[#E11D48] px-3 py-1.5 text-xs cursor-pointer"
                              >
                                {lang === 'th' ? 'ลบตัวย่อนี้' : 'Delete'}
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={handleSaveShortmarkPreset}
                            className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                          >
                            {lang === 'th' ? 'บันทึกตัวย่อ' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* แถบโลโก้รูปภาพที่อัปโหลดเอง (บีบอัดแล้ว + เลือกใช้ซ้ำได้) */}
                  {customBankLogos.length > 0 && (
                    <div className="space-y-1">
                      <span className="block text-[10px] text-[#71717A]">
                        {lang === 'th'
                          ? 'รูปโลโก้ที่คุณอัปโหลดไว้'
                          : 'Your Uploaded Logos'}
                      </span>
                      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 -mx-0.5 px-0.5 no-scrollbar">
                        {customBankLogos.map((item) => {
                          const isPicked = form.bankLogoUrl === item.url;
                          return (
                            <div
                              key={item.id}
                              className={`inline-flex items-center gap-1.5 rounded-full pl-1 pr-2 py-1 text-[11px] transition shrink-0 ring-1 ${
                                isPicked
                                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                                  : 'bg-[#F7F7F6] text-[#18181B] ring-[#18181B]/10'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setForm((prev) => ({
                                    ...prev,
                                    bankLogoUrl: isPicked ? '' : item.url,
                                  }));
                                  setShortmarkEditorMode(null);
                                }}
                                className="inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <img
                                  src={item.url}
                                  alt={item.label}
                                  className="h-5 w-5 rounded-full object-cover bg-white ring-1 ring-black/10 shrink-0"
                                />
                                <span className="max-w-[78px] truncate">
                                  {item.label}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveCustomBankLogoPreset(item)
                                }
                                aria-label={`Remove ${item.label}`}
                                className={`text-[10px] leading-none cursor-pointer pl-0.5 ${
                                  isPicked
                                    ? 'text-white/70 hover:text-white'
                                    : 'text-[#71717A] hover:text-[#E11D48]'
                                }`}
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* แถบเลือกตัวย่อธนาคาร (เพิ่ม/แก้ชื่อ/ลบได้) */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 -mx-0.5 px-0.5 no-scrollbar">
                      {bankPresets.map((preset) => {
                        const isPicked = form.bankLogoUrl === preset.key;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({
                                ...prev,
                                bankLogoUrl: isPicked ? '' : preset.key,
                              }));
                              if (isPicked) {
                                setShortmarkEditorMode(null);
                              }
                            }}
                            title={
                              lang === 'th' ? preset.labelTh : preset.labelEn
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full pl-1 pr-2.5 py-1 text-[11px] transition cursor-pointer shrink-0 whitespace-nowrap ring-1 ${
                              isPicked
                                ? 'bg-[#18181B] text-white ring-[#18181B]'
                                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-[#18181B]/10'
                            }`}
                          >
                            <span
                              style={{
                                backgroundColor: preset.bgColor,
                                color: preset.textColor,
                              }}
                              className="h-5 w-5 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0"
                            >
                              {preset.shortMark}
                            </span>
                            <span>{preset.shortMark}</span>
                          </button>
                        );
                      })}
                    </div>

                    {isBankPresetsCustomized && (
                      <button
                        type="button"
                        onClick={handleResetAllBankPresets}
                        title={
                          lang === 'th'
                            ? 'คืนค่าตัวย่อธนาคารเริ่มต้น'
                            : 'Reset bank shortmarks'
                        }
                        className="text-[11px] text-[#71717A] hover:text-[#18181B] underline shrink-0 cursor-pointer"
                      >
                        {lang === 'th' ? 'รีเซ็ต' : 'Reset'}
                      </button>
                    )}
                  </div>

                  {bankLogoStatus && !bankLogoError && (
                    <p className="text-[11px] text-[#15803D]">
                      {bankLogoStatus}
                    </p>
                  )}
                  {bankLogoError && (
                    <p className="text-xs text-[#E11D48]">{bankLogoError}</p>
                  )}
                </div>
              </div>

              {/* แถบปุ่มล่าง */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full px-4 py-2 text-xs text-[#52525B] hover:text-[#18181B] hover:bg-[#18181B]/6 transition cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>

                <div className="flex items-center gap-2.5">
                  {mode === 'edit' && (
                    <button
                      type="button"
                      onClick={() => setStep('details')}
                      className="rounded-full gf-tactile-light px-4 py-2 text-xs cursor-pointer"
                    >
                      {lang === 'th' ? 'แก้ไขข้อมูลบัญชี' : 'Edit Info'}
                    </button>
                  )}

                  {mode === 'edit' ? (
                    <button
                      type="button"
                      disabled={isBusyUploading}
                      onClick={handleQuickSaveFromDesign}
                      className="rounded-full gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
                    >
                      {t(lang, 'saveBtn')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusyUploading}
                      onClick={() => setStep('details')}
                      className="rounded-full gf-tactile-dark px-5 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <span>{lang === 'th' ? 'ถัดไป' : 'Next'}</span>
                      <span>→</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* ============================================================ */
            /* STEP 2: ACCOUNT DETAILS (ใช้ Mini Calculator แทนแป้นพิมพ์เครื่อง) */
            /* ============================================================ */
            <form onSubmit={handleDetailsSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/95 p-3 ring-1 ring-[#18181B]/8 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    style={cardBgStyle}
                    className="relative h-11 w-[70px] rounded-xl ring-1 ring-black/10 overflow-hidden shrink-0 flex items-end p-1.5"
                  >
                    <span
                      style={{ color: textColors.primary }}
                      className="relative z-10 text-[9px] truncate"
                    >
                      {form.name.trim() || 'CARD'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#18181B] truncate">
                      {form.name.trim() ||
                        (lang === 'th'
                          ? 'ตั้งชื่อบัญชี/บัตร'
                          : 'Name your card')}
                    </p>
                    <p className="text-[11px] text-[#52525B] truncate">
                      {getKindLabel(form.kind, lang)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStep('design')}
                  className="rounded-xl gf-tactile-light px-3 py-1.5 text-xs cursor-pointer shrink-0"
                >
                  {lang === 'th' ? 'ปรับดีไซน์' : 'Style'}
                </button>
              </div>

              {/* ชื่อบัญชี / บัตร */}
              <div className="space-y-1">
                <label className="text-xs text-[#52525B]">
                  {t(lang, 'accountNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder={t(lang, 'accountNamePlaceholder')}
                  className="w-full rounded-2xl bg-white/95 px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/12 focus:bg-white focus:outline-none"
                />
              </div>

              {/* ประเภท & สกุลเงิน/ยอดคงเหลือ */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs text-[#52525B]">
                    {t(lang, 'accountKindLabel')}
                  </label>
                  <DropdownSelect
                    value={form.kind}
                    onChange={(nextKind) => {
                      const k = nextKind as CardFormKind;
                      setForm((prev) => ({
                        ...prev,
                        kind: k,
                        linkedAccountId:
                          k === 'debit_card' ? prev.linkedAccountId : '',
                        last4: supportsLast4(k) ? prev.last4 : '',
                        expiry: supportsExpiry(k) ? prev.expiry : '',
                      }));
                    }}
                    ariaLabel={t(lang, 'accountKindLabel')}
                    options={[
                      { value: 'bank', label: t(lang, 'kindBankOption') },
                      {
                        value: 'debit_card',
                        label: lang === 'th' ? 'บัตรเดบิต' : 'Debit Card',
                      },
                      {
                        value: 'credit_card',
                        label: t(lang, 'kindCreditCardOption'),
                      },
                      { value: 'cash', label: t(lang, 'kindCashOption') },
                      { value: 'ewallet', label: t(lang, 'kindEwalletOption') },
                    ]}
                  />
                </div>

                {mode === 'add' ? (
                  <div className="space-y-1">
                    <label className="text-xs text-[#52525B]">
                      {t(lang, 'currencyLabel')}
                    </label>
                    {selectedLinkedBank ? (
                      <div className="w-full rounded-2xl bg-white/95 px-3.5 py-2.5 text-sm text-[#52525B] ring-1 ring-[#18181B]/12">
                        {formatCurrencyDisplay(selectedLinkedBank.currency)} (
                        {lang === 'th' ? 'ตามบัญชีที่เชื่อม' : 'Synced'})
                      </div>
                    ) : (
                      <DropdownSelect
                        value={form.currency}
                        onChange={(nextCur) =>
                          setForm((prev) => ({ ...prev, currency: nextCur }))
                        }
                        ariaLabel={t(lang, 'currencyLabel')}
                        options={currencies.map((cur) => ({
                          value: cur,
                          label: formatCurrencyDisplay(cur),
                        }))}
                      />
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs text-[#52525B]">
                      {lang === 'th' ? 'ยอดคงเหลือปัจจุบัน' : 'Current Balance'}{' '}
                      ({formatCurrencyDisplay(form.currency)})
                    </label>
                    <button
                      type="button"
                      disabled={Boolean(selectedLinkedBank)}
                      onClick={() => setCalcField('balance')}
                      className="w-full rounded-2xl bg-white/95 hover:bg-white px-3.5 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/12 flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                    >
                      <span className="truncate">
                        {formatMoney(
                          displayBalanceNumeric,
                          form.currency,
                          locale
                        )}
                      </span>
                      {!selectedLinkedBank && (
                        <span className="text-xs text-[#71717A] shrink-0">
                          ⌨
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* ช่องเชื่อมบัญชีธนาคารสำหรับบัตรเดบิต */}
              {form.kind === 'debit_card' && (
                <div className="rounded-2xl bg-white/95 p-3.5 ring-1 ring-[#18181B]/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs text-[#18181B]">
                      {lang === 'th'
                        ? 'เชื่อมกับบัญชีธนาคาร (ซิงก์ยอดอัตโนมัติ)'
                        : 'Link to Bank Account (Auto-Sync Balance)'}
                    </label>
                    {selectedLinkedBank && (
                      <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#15803D] ring-1 ring-[#18181B]/10 tabular-nums">
                        {formatMoney(
                          selectedLinkedBank.balance,
                          selectedLinkedBank.currency,
                          locale
                        )}
                      </span>
                    )}
                  </div>

                  <DropdownSelect
                    value={form.linkedAccountId}
                    onChange={handleLinkedBankChange}
                    ariaLabel={
                      lang === 'th'
                        ? 'เลือกบัญชีธนาคารที่จะเชื่อม'
                        : 'Select linked bank account'
                    }
                    options={[
                      {
                        value: '',
                        label:
                          lang === 'th'
                            ? 'ไม่เชื่อม (แยกยอดคงเหลืออิสระ)'
                            : 'Not linked (Standalone balance)',
                      },
                      ...bankAccounts.map((bank) => ({
                        value: bank.id,
                        label: `${bank.name} (${formatMoney(
                          bank.balance,
                          bank.currency,
                          locale
                        )})`,
                      })),
                    ]}
                  />

                  <p className="text-[11px] text-[#52525B] leading-relaxed">
                    {selectedLinkedBank
                      ? lang === 'th'
                        ? `ยอดบนบัตรเดบิตนี้จะเท่ากับบัญชี "${selectedLinkedBank.name}" ตลอดเวลา เมื่อมีเงินเข้าบัญชีหรือใช้จ่ายผ่านบัตร ระบบจะตัด/บวกยอดร่วมกันและไม่นับยอดซ้ำ`
                        : `Synced with "${selectedLinkedBank.name}". Deposits and debit card spending share the same balance without double-counting.`
                      : lang === 'th'
                        ? 'หากเลือกบัญชีธนาคาร ยอดเงินเข้า-ออกระหว่างบัญชีธนาคารและบัตรเดบิตใบนี้จะอัปเดตพร้อมกัน'
                        : 'Link a bank account so deposits and debit card expenses update the same balance automatically.'}
                  </p>
                </div>
              )}

              {/* ยอดเริ่มต้น (โหมดเพิ่ม) และวงเงินบัตรเครดิต */}
              {(!selectedLinkedBank || form.kind === 'credit_card') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {mode === 'add' && !selectedLinkedBank && (
                    <div className="space-y-1">
                      <label className="text-xs text-[#52525B]">
                        {t(lang, 'initialBalanceLabel')} (
                        {formatCurrencyDisplay(form.currency)})
                      </label>
                      <button
                        type="button"
                        onClick={() => setCalcField('balance')}
                        className="w-full rounded-2xl bg-white/95 hover:bg-white px-3.5 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/12 flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <span className="truncate">
                          {formatMoney(
                            displayBalanceNumeric,
                            form.currency,
                            locale
                          )}
                        </span>
                        <span className="text-xs text-[#71717A] shrink-0">
                          ⌨
                        </span>
                      </button>
                    </div>
                  )}

                  {form.kind === 'credit_card' && (
                    <div className="space-y-1">
                      <label className="text-xs text-[#52525B]">
                        {t(lang, 'creditLimitLabel')} (
                        {formatCurrencyDisplay(form.currency)})
                      </label>
                      <button
                        type="button"
                        onClick={() => setCalcField('creditLimit')}
                        className="w-full rounded-2xl bg-white/95 hover:bg-white px-3.5 py-2.5 text-sm tabular-nums ring-1 ring-[#18181B]/12 flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <span
                          className={
                            displayLimitNumeric > 0
                              ? 'text-[#18181B] truncate'
                              : 'text-[#A1A1AA] truncate'
                          }
                        >
                          {displayLimitNumeric > 0
                            ? formatMoney(
                                displayLimitNumeric,
                                form.currency,
                                locale
                              )
                            : lang === 'th'
                              ? 'แตะเพื่อกรอกวงเงิน...'
                              : 'Tap to enter limit...'}
                        </span>
                        <span className="text-xs text-[#71717A] shrink-0">
                          ⌨
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* เลขท้าย 4 ตัว และ วันหมดอายุ */}
              {supportsLast4(form.kind) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-xs text-[#52525B]">
                      {lang === 'th'
                        ? 'เลขท้าย 4 ตัว (*xxxx)'
                        : 'Last 4 Digits (*xxxx)'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={form.last4}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                        }))
                      }
                      placeholder="9423"
                      className="w-full rounded-2xl bg-white/95 px-3.5 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/12 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {supportsExpiry(form.kind) && (
                    <div className="space-y-1">
                      <label className="text-xs text-[#52525B]">
                        {lang === 'th'
                          ? 'วันหมดอายุบัตร (MM/YY)'
                          : 'Card Expiry (MM/YY)'}
                      </label>
                      <input
                        type="text"
                        maxLength={5}
                        value={form.expiry}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            expiry: e.target.value,
                          }))
                        }
                        placeholder="06/28"
                        className="w-full rounded-2xl bg-white/95 px-3.5 py-2.5 text-sm text-[#18181B] tabular-nums ring-1 ring-[#18181B]/12 focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ปุ่มย้อนกลับ / บันทึก */}
              <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-[#18181B]/10">
                <button
                  type="button"
                  onClick={() => setStep('design')}
                  className="rounded-full px-4 py-2 text-xs text-[#52525B] hover:text-[#18181B] hover:bg-[#18181B]/6 transition cursor-pointer"
                >
                  ← {lang === 'th' ? 'ดีไซน์บัตร' : 'Back'}
                </button>

                <button
                  type="submit"
                  disabled={isBusyUploading}
                  className="rounded-full gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
                >
                  {mode === 'edit'
                    ? t(lang, 'saveBtn')
                    : `+ ${t(lang, 'saveAccountBtn')}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Mini Calculator สำหรับช่อง Balance & Credit Limit */}
      <MiniCalculatorModal
        open={calcField !== null}
        title={
          calcField === 'creditLimit'
            ? t(lang, 'creditLimitLabel')
            : mode === 'edit'
              ? lang === 'th'
                ? 'ยอดคงเหลือปัจจุบัน'
                : 'Current Balance'
              : t(lang, 'initialBalanceLabel')
        }
        subtitle={form.name.trim() || undefined}
        initialValue={
          calcField === 'creditLimit' ? form.creditLimitStr : form.balanceStr
        }
        currency={form.currency}
        allowZero={true}
        lang={lang}
        onConfirm={(val) => {
          if (calcField === 'creditLimit') {
            setForm((prev) => ({
              ...prev,
              creditLimitStr: val > 0 ? String(val) : '',
            }));
          } else {
            setForm((prev) => ({ ...prev, balanceStr: String(val) }));
          }
        }}
        onClose={() => setCalcField(null)}
      />
    </>,
    document.body
  );
};