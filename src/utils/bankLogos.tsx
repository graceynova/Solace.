import React from 'react';
import { FinanceAccount } from '../types/finance';

export interface BankLogoPreset {
  key: string; // e.g. 'bank:kbank'
  labelTh: string;
  labelEn: string;
  shortMark: string;
  bgColor: string;
  textColor: string;
  accentColor?: string;
}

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
  return BANK_LOGO_PRESETS.find((item) => item.key === bankLogoUrl);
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
  const resolvedValue = (bankLogoUrl ?? account?.bankLogoUrl ?? '').trim();

  const sizeClasses =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-lg'
        : 'h-11 w-11 text-sm';

  // 1. กรณีอัปโหลดรูปโลโก้ธนาคารเอง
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

  // 2. กรณีเลือกโลโก้ธนาคารสำเร็จรูป (Preset)
  const preset = findBankLogoPreset(resolvedValue);
  if (preset) {
    return (
      <div
        style={{
          backgroundColor: preset.bgColor,
          color: preset.textColor,
        }}
        className={`${sizeClasses} rounded-full ring-1 ring-black/10 flex items-center justify-center font-bold tracking-tight shrink-0 shadow-2xs select-none ${className}`.trim()}
      >
        <span>{preset.shortMark}</span>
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