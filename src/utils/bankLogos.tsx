import React, { useEffect, useState } from 'react';
import { FinanceAccount } from '../types/finance';

export interface BankLogoPreset {
  key: string; // e.g. 'bank:kbank' or 'bank:custom-173...'
  labelTh: string;
  labelEn: string;
  shortMark: string;
  bgColor: string;
  textColor: string;
  accentColor?: string;
}

export const BANK_LOGO_PRESETS_STORAGE_KEY =
  'grace_finance_bank_logo_presets_v1';
export const BANK_LOGO_PRESETS_UPDATED_EVENT =
  'gf-bank-logo-presets-updated';

export const BANK_LOGO_PRESETS: BankLogoPreset[] = [
  {
    key: 'bank:kbank',
    labelTh: 'กสิกรไทย (K+)',
    labelEn: 'KBank (K+)',
    shortMark: 'K+',
    bgColor: '#138F2D',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:scb',
    labelTh: 'ไทยพาณิชย์ (SCB)',
    labelEn: 'SCB',
    shortMark: 'SCB',
    bgColor: '#4E2A84',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:bbl',
    labelTh: 'กรุงเทพ (BBL)',
    labelEn: 'Bangkok Bank',
    shortMark: 'BBL',
    bgColor: '#1E4598',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:ktb',
    labelTh: 'กรุงไทย (KTB)',
    labelEn: 'Krungthai',
    shortMark: 'KTB',
    bgColor: '#1BA5E0',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:bay',
    labelTh: 'กรุงศรี (Krungsri)',
    labelEn: 'Krungsri',
    shortMark: 'BAY',
    bgColor: '#FEC43B',
    textColor: '#3D2B1F',
  },
  {
    key: 'bank:ttb',
    labelTh: 'ทีทีบี (ttb)',
    labelEn: 'ttb',
    shortMark: 'ttb',
    bgColor: '#0050F0',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:gsb',
    labelTh: 'ออมสิน (GSB)',
    labelEn: 'GSB',
    shortMark: 'GSB',
    bgColor: '#EB198D',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:uob',
    labelTh: 'ยูโอบี (UOB)',
    labelEn: 'UOB',
    shortMark: 'UOB',
    bgColor: '#0B3979',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:truemoney',
    labelTh: 'ทรูมันนี่ (TrueMoney)',
    labelEn: 'TrueMoney',
    shortMark: 'TMN',
    bgColor: '#FF6A00',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:wise',
    labelTh: 'Wise',
    labelEn: 'Wise',
    shortMark: 'W',
    bgColor: '#9FE870',
    textColor: '#163300',
  },
  {
    key: 'bank:paypal',
    labelTh: 'PayPal',
    labelEn: 'PayPal',
    shortMark: 'PP',
    bgColor: '#003087',
    textColor: '#FFFFFF',
  },
  {
    key: 'bank:cash',
    labelTh: 'เงินสด (Cash)',
    labelEn: 'Cash',
    shortMark: '฿',
    bgColor: '#18181B',
    textColor: '#FFFFFF',
  },
];

export function loadBankLogoPresets(): BankLogoPreset[] {
  if (typeof window === 'undefined') return [...BANK_LOGO_PRESETS];
  try {
    const raw = window.localStorage.getItem(BANK_LOGO_PRESETS_STORAGE_KEY);
    if (!raw) return [...BANK_LOGO_PRESETS];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...BANK_LOGO_PRESETS];
    return parsed.filter(
      (item): item is BankLogoPreset =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as BankLogoPreset).key === 'string' &&
            typeof (item as BankLogoPreset).shortMark === 'string' &&
            (item as BankLogoPreset).shortMark.trim().length > 0
        )
    );
  } catch {
    return [...BANK_LOGO_PRESETS];
  }
}

export function saveBankLogoPresets(presets: BankLogoPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BANK_LOGO_PRESETS_STORAGE_KEY,
      JSON.stringify(presets)
    );
    window.dispatchEvent(new Event(BANK_LOGO_PRESETS_UPDATED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function resetBankLogoPresets(): BankLogoPreset[] {
  const defaults = [...BANK_LOGO_PRESETS];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(BANK_LOGO_PRESETS_STORAGE_KEY);
      window.dispatchEvent(new Event(BANK_LOGO_PRESETS_UPDATED_EVENT));
    } catch {
      // ignore
    }
  }
  return defaults;
}

export function isImageDataOrUrl(val?: string): boolean {
  if (!val || typeof val !== 'string') return false;
  return (
    val.startsWith('data:image/') ||
    val.startsWith('http://') ||
    val.startsWith('https://') ||
    val.startsWith('/')
  );
}

export function findBankLogoPreset(
  bankLogoUrl?: string
): BankLogoPreset | undefined {
  if (!bankLogoUrl) return undefined;
  const activeList = loadBankLogoPresets();
  return (
    activeList.find((item) => item.key === bankLogoUrl) ||
    BANK_LOGO_PRESETS.find((item) => item.key === bankLogoUrl)
  );
}

interface BankLogoBadgeProps {
  bankLogoUrl?: string;
  account?: Pick<FinanceAccount, 'name' | 'kind' | 'accentColor' | 'bankLogoUrl'>;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BankLogoBadge: React.FC<BankLogoBadgeProps> = ({
  bankLogoUrl,
  account,
  size = 'md',
  className = '',
}) => {
  const [, setRevision] = useState(0);

  useEffect(() => {
    const sync = () => setRevision((r) => r + 1);
    window.addEventListener(BANK_LOGO_PRESETS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BANK_LOGO_PRESETS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const resolvedValue = (bankLogoUrl ?? account?.bankLogoUrl ?? '').trim();

  const sizeClasses =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-lg'
        : 'h-11 w-11 text-sm';

  // 1. กรณีอัปโหลดรูปโลโก้ธนาคารเอง (บีบอัดแล้ว)
  if (isImageDataOrUrl(resolvedValue)) {
    return (
      <div
        className={`${sizeClasses} rounded-full bg-white ring-1 ring-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs ${className}`.trim()}
      >
        <img
          src={resolvedValue}
          alt={account?.name || 'Bank Logo'}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  // 2. กรณีเลือกตัวย่อธนาคาร (Preset หรือที่ผู้ใช้เพิ่ม/แก้ไขชื่อเอง)
  const preset = findBankLogoPreset(resolvedValue);
  if (preset) {
    const dynamicTextSize =
      preset.shortMark.length >= 5
        ? 'text-[9px]'
        : preset.shortMark.length === 4
          ? 'text-[10px]'
          : '';
    return (
      <div
        style={{
          backgroundColor: preset.bgColor,
          color: preset.textColor,
        }}
        className={`${sizeClasses} rounded-full ring-1 ring-black/10 flex items-center justify-center font-bold tracking-tight shrink-0 shadow-2xs select-none ${className}`.trim()}
      >
        <span className={dynamicTextSize}>{preset.shortMark}</span>
      </div>
    );
  }

  // 3. กรณีบัญชียังไม่ได้ตั้งโลโก้แบงค์: แสดงวงกลมสีบัญชีพร้อมอักษรย่อชื่อบัญชี
  const fallbackBg =
    account?.accentColor && account.accentColor.startsWith('#')
      ? account.accentColor
      : '#18181B';
  const initialLetter = (account?.name || 'B')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div
      style={{
        backgroundColor: fallbackBg,
        color: '#FFFFFF',
      }}
      className={`${sizeClasses} rounded-full ring-1 ring-black/10 flex items-center justify-center font-semibold shrink-0 shadow-2xs select-none ${className}`.trim()}
    >
      <span>{initialLetter}</span>
    </div>
  );
};