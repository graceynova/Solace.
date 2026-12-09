export type ThousandsSeparatorOption = 'comma' | 'dot' | 'space' | 'none';
export type DecimalPlacesOption = 0 | 2;
export type FirstDayOfWeekOption = 0 | 1; // 0 = Sunday, 1 = Monday

export interface AppPreferences {
  thousandsSeparator: ThousandsSeparatorOption;
  decimalPlaces: DecimalPlacesOption;
  firstDayOfWeek: FirstDayOfWeekOption;
  includeFutureBills: boolean;
}

export const PREFERENCES_STORAGE_KEY = 'grace_finance_preferences_v1';

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  thousandsSeparator: 'comma',
  decimalPlaces: 2,
  firstDayOfWeek: 0,
  includeFutureBills: true,
};

export function loadAppPreferences(): AppPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_APP_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const sep: ThousandsSeparatorOption =
      parsed.thousandsSeparator === 'dot' ||
      parsed.thousandsSeparator === 'space' ||
      parsed.thousandsSeparator === 'none' ||
      parsed.thousandsSeparator === 'comma'
        ? parsed.thousandsSeparator
        : 'comma';
    const dec: DecimalPlacesOption =
      parsed.decimalPlaces === 0 || parsed.decimalPlaces === 2
        ? parsed.decimalPlaces
        : 2;
    const dow: FirstDayOfWeekOption =
      parsed.firstDayOfWeek === 0 || parsed.firstDayOfWeek === 1
        ? parsed.firstDayOfWeek
        : 0;
    const includeFuture =
      typeof parsed.includeFutureBills === 'boolean'
        ? parsed.includeFutureBills
        : true;

    return {
      thousandsSeparator: sep,
      decimalPlaces: dec,
      firstDayOfWeek: dow,
      includeFutureBills: includeFuture,
    };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(next: AppPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('gf-preferences-updated'));
  } catch {
    // ignore storage quota errors
  }
}

export function formatNumberWithPreferences(
  amount: number,
  prefs: AppPreferences = loadAppPreferences()
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  const fixed = abs.toFixed(prefs.decimalPlaces);
  const [intRaw, decPart] = fixed.split('.');

  let sepChar = ',';
  if (prefs.thousandsSeparator === 'dot') sepChar = '.';
  else if (prefs.thousandsSeparator === 'space') sepChar = ' ';
  else if (prefs.thousandsSeparator === 'none') sepChar = '';

  const intFormatted = sepChar
    ? intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, sepChar)
    : intRaw;

  const decimalJoiner = prefs.thousandsSeparator === 'dot' ? ',' : '.';
  const sign = isNeg ? '-' : '';

  if (prefs.decimalPlaces === 0 || !decPart) {
    return `${sign}${intFormatted}`;
  }
  return `${sign}${intFormatted}${decimalJoiner}${decPart}`;
}