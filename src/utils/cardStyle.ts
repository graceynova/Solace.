import React from 'react';
import { CardColorMode } from '../types/finance';

export interface SolidColorPreset {
  id: string;
  label: string;
  color: string;
}

export interface GradientColorPreset {
  id: string;
  label: string;
  color1: string;
  color2: string;
  color3: string;
  angle: number;
}

const TEXT_COLOR_PRESETS_STORAGE_KEY = 'grace_finance_card_text_presets_v1';

/** ชุดสีเดี่ยว (Solid) บนวงแหวนสีโค้ง */
export const CARD_SOLID_PRESETS: SolidColorPreset[] = [
  { id: 'obsidian', label: 'Obsidian', color: '#18181B' },
  { id: 'emerald', label: 'Emerald', color: '#22C55E' },
  { id: 'forest', label: 'Forest', color: '#15803D' },
  { id: 'cobalt', label: 'Cobalt', color: '#2563EB' },
  { id: 'indigo', label: 'Indigo', color: '#4F46E5' },
  { id: 'rose', label: 'Rose', color: '#F43F7A' },
  { id: 'sunset', label: 'Coral', color: '#F2762A' },
  { id: 'sage', label: 'Sage', color: '#84A98C' },
  { id: 'sand', label: 'Warm Sand', color: '#E6D7C3' },
  { id: 'pearl', label: 'Pearl Mist', color: '#EEF2F6' },
];

/** ชุดสีไล่เฉด 3 สี (3-Color Gradient) โทนพรีเมียม */
export const CARD_GRADIENT_PRESETS: GradientColorPreset[] = [
  {
    id: 'midnight-aurora',
    label: 'Midnight Aurora',
    color1: '#18181B',
    color2: '#312E81',
    color3: '#0D9488',
    angle: 135,
  },
  {
    id: 'emerald-sun',
    label: 'Emerald Sun',
    color1: '#15803D',
    color2: '#4ADE80',
    color3: '#F59E0B',
    angle: 135,
  },
  {
    id: 'peach-coral-rose',
    label: 'Peach Coral',
    color1: '#FDBA74',
    color2: '#F97316',
    color3: '#E11D48',
    angle: 135,
  },
  {
    id: 'ocean-iris',
    label: 'Ocean Iris',
    color1: '#0284C7',
    color2: '#6366F1',
    color3: '#A855F7',
    angle: 135,
  },
  {
    id: 'pastel-prism',
    label: 'Pastel Prism',
    color1: '#BAE6FD',
    color2: '#FBCFE8',
    color3: '#FDE68A',
    angle: 135,
  },
  {
    id: 'rose-champagne',
    label: 'Rose Champagne',
    color1: '#F43F5E',
    color2: '#FB923C',
    color3: '#FDE047',
    angle: 135,
  },
  {
    id: 'graphite-mist',
    label: 'Graphite Mist',
    color1: '#18181B',
    color2: '#3F3F46',
    color3: '#94A3B8',
    angle: 140,
  },
  {
    id: 'matcha-vanilla',
    label: 'Matcha Vanilla',
    color1: '#34D399',
    color2: '#BEF264',
    color3: '#FEF3C7',
    angle: 135,
  },
  {
    id: 'plum-berry',
    label: 'Plum Berry',
    color1: '#4C1D95',
    color2: '#BE185D',
    color3: '#FB7185',
    angle: 135,
  },
  {
    id: 'ice-lavender',
    label: 'Ice Lavender',
    color1: '#E0F2FE',
    color2: '#DDD6FE',
    color3: '#FCE7F3',
    angle: 135,
  },
];

/** ค่าเริ่มต้นของ Preset สีตัวหนังสือบนบัตร */
export const DEFAULT_TEXT_COLOR_PRESETS: string[] = [
  '#FFFFFF',
  '#18181B',
  '#FEFCE8',
  '#E4E4E7',
  '#FDE68A',
];

export function loadTextColorPresets(): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_TEXT_COLOR_PRESETS];
  try {
    const raw = window.localStorage.getItem(TEXT_COLOR_PRESETS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_TEXT_COLOR_PRESETS];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed
        .filter((item): item is string => typeof item === 'string' && isValidHexColor(item))
        .map((hex) => normalizeHexColor(hex));
      return valid.length > 0 ? valid : [...DEFAULT_TEXT_COLOR_PRESETS];
    }
    return [...DEFAULT_TEXT_COLOR_PRESETS];
  } catch {
    return [...DEFAULT_TEXT_COLOR_PRESETS];
  }
}

export function saveTextColorPresets(presets: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TEXT_COLOR_PRESETS_STORAGE_KEY,
      JSON.stringify(presets)
    );
  } catch {
    // ignore storage quota errors
  }
}

export const GRADIENT_ANGLE_OPTIONS = [45, 90, 135, 180, 225, 315];

export function normalizeHexColor(
  input: string | undefined,
  fallback = '#22C55E'
): string {
  const cleaned = (input || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^#[0-9A-Fa-f]{3}$/.test(cleaned)) {
    const r = cleaned[1];
    const g = cleaned[2];
    const b = cleaned[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function isValidHexColor(input: string | undefined): boolean {
  const cleaned = (input || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(cleaned) || /^#[0-9A-Fa-f]{3}$/.test(cleaned);
}

export function getHexLuminance(hexColor: string): number {
  const normalized = normalizeHexColor(hexColor, '#18181B').slice(1);
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return 0.5;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkHexColor(hexColor: string): boolean {
  return getHexLuminance(hexColor) < 0.52;
}

export function hexToRgba(hexColor: string, alpha: number): string {
  const normalized = normalizeHexColor(hexColor, '#18181B').slice(1);
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
}

export interface CardVisualConfig {
  colorMode?: CardColorMode;
  accentColor?: string;
  accentColor2?: string;
  accentColor3?: string;
  gradientAngle?: number;
  textColor?: string;
  artworkUrl?: string;
  fallbackColor?: string;
}

/** สร้าง CSS พื้นหลังหน้าบัตร (รองรับทั้ง Solid, Gradient 3 สี และ Artwork รูปภาพ) */
export function getCardBackgroundStyle(
  config: CardVisualConfig,
  scrimOpacity: [number, number] = [0.16, 0.42]
): React.CSSProperties {
  const c1 = normalizeHexColor(
    config.accentColor,
    config.fallbackColor || '#22C55E'
  );
  const c2 = normalizeHexColor(config.accentColor2, '#6366F1');
  const c3 = normalizeHexColor(config.accentColor3, '#EC4899');
  const angle =
    typeof config.gradientAngle === 'number' &&
    Number.isFinite(config.gradientAngle)
      ? config.gradientAngle
      : 135;

  if (config.artworkUrl) {
    return {
      backgroundColor: c1,
      backgroundImage: `linear-gradient(135deg, rgba(24,24,27,${scrimOpacity[0]}), rgba(24,24,27,${scrimOpacity[1]})), url(${config.artworkUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }

  if (config.colorMode === 'gradient') {
    return {
      backgroundColor: c1,
      backgroundImage: `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 50%, ${c3} 100%)`,
    };
  }

  return {
    backgroundColor: c1,
  };
}

/** คำนวณสีตัวหนังสือบนบัตร (รองรับทั้งแบบกำหนดเองและแบบ Auto ตามความเข้มของพื้นหลัง 3 สี) */
export function resolveCardTextColors(config: CardVisualConfig): {
  primary: string;
  secondary: string;
  muted: string;
  isDarkSurface: boolean;
} {
  const c1 = normalizeHexColor(
    config.accentColor,
    config.fallbackColor || '#22C55E'
  );
  const c2 = normalizeHexColor(config.accentColor2, '#6366F1');
  const c3 = normalizeHexColor(config.accentColor3, '#EC4899');

  let isDarkSurface = Boolean(config.artworkUrl);
  if (!config.artworkUrl) {
    if (config.colorMode === 'gradient') {
      const avgLum =
        (getHexLuminance(c1) + getHexLuminance(c2) + getHexLuminance(c3)) / 3;
      isDarkSurface = avgLum < 0.52;
    } else {
      isDarkSurface = isDarkHexColor(c1);
    }
  }

  if (config.textColor && isValidHexColor(config.textColor)) {
    const custom = normalizeHexColor(config.textColor);
    return {
      primary: custom,
      secondary: hexToRgba(custom, 0.8),
      muted: hexToRgba(custom, 0.52),
      isDarkSurface,
    };
  }

  const base = isDarkSurface ? '#FFFFFF' : '#18181B';
  return {
    primary: base,
    secondary: hexToRgba(base, isDarkSurface ? 0.8 : 0.72),
    muted: hexToRgba(base, isDarkSurface ? 0.52 : 0.48),
    isDarkSurface,
  };
}