export interface CalendarThemeColors {
  logged: string; // วันที่มียอดใช้จ่าย (Spend / Logged)
  noSpend: string; // วันที่ไม่มียอดจ่าย (No spend)
  today: string; // วันนี้ (Today)
}

export const CALENDAR_COLORS_STORAGE_PREFIX = 'silkysolace_calendar_colors_v1_';
export const CALENDAR_COLORS_UPDATED_EVENT = 'gf-calendar-colors-updated';

export const DEFAULT_CALENDAR_COLORS: CalendarThemeColors = {
  logged: '#F59BB8',
  noSpend: '#9BB664',
  today: '#2B1E29',
};

function isValidHex(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val.trim());
}

export function loadCalendarColors(profileId: string): CalendarThemeColors {
  if (typeof window === 'undefined') return { ...DEFAULT_CALENDAR_COLORS };
  try {
    const raw = window.localStorage.getItem(
      `${CALENDAR_COLORS_STORAGE_PREFIX}${profileId}`
    );
    if (!raw) return { ...DEFAULT_CALENDAR_COLORS };
    const parsed = JSON.parse(raw) as Partial<CalendarThemeColors>;
    return {
      logged: isValidHex(parsed.logged)
        ? parsed.logged
        : DEFAULT_CALENDAR_COLORS.logged,
      noSpend: isValidHex(parsed.noSpend)
        ? parsed.noSpend
        : DEFAULT_CALENDAR_COLORS.noSpend,
      today: isValidHex(parsed.today)
        ? parsed.today
        : DEFAULT_CALENDAR_COLORS.today,
    };
  } catch {
    return { ...DEFAULT_CALENDAR_COLORS };
  }
}

export function saveCalendarColors(
  profileId: string,
  colors: CalendarThemeColors
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${CALENDAR_COLORS_STORAGE_PREFIX}${profileId}`,
      JSON.stringify(colors)
    );
    window.dispatchEvent(new Event(CALENDAR_COLORS_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function resetCalendarColors(profileId: string): CalendarThemeColors {
  const next = { ...DEFAULT_CALENDAR_COLORS };
  saveCalendarColors(profileId, next);
  return next;
}

export function isDarkHexColor(hexColor: string): boolean {
  const cleaned = (hexColor || '').replace('#', '').trim();
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

export function getReadableCalendarTextColor(hexColor: string): string {
  return isDarkHexColor(hexColor) ? '#FFFFFF' : '#18181B';
}