export interface CustomChartColorSettings {
  spendingVsLast: {
    current: string;
    last: string;
  };
  whereSpendingPalette: string[];
  whereSpendingByCategory: Record<string, string>;
  incomeVsExpense: {
    income: string;
    expense: string;
  };
  cumulativeTrend: {
    line: string;
  };
  radarCompare: {
    seriesA: string;
    seriesB: string;
  };
}

export const CHART_COLORS_STORAGE_KEY = 'grace_finance_chart_colors_v1';

export const DEFAULT_DONUT_PALETTE = [
  '#F582A8',
  '#F7B280',
  '#CAE886',
  '#8BD4B8',
  '#B8CBEB',
  '#E3B6E5',
  '#D4D4D8',
];

export const DEFAULT_CHART_COLORS: CustomChartColorSettings = {
  spendingVsLast: {
    current: '#F27824',
    last: '#8E8E93',
  },
  whereSpendingPalette: [...DEFAULT_DONUT_PALETTE],
  whereSpendingByCategory: {},
  incomeVsExpense: {
    income: '#16A34A',
    expense: '#F43F5E',
  },
  cumulativeTrend: {
    line: '#18181B',
  },
  radarCompare: {
    seriesA: '#18181B',
    seriesB: '#F27824',
  },
};

export function loadCustomChartColors(): CustomChartColorSettings {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_CHART_COLORS,
      whereSpendingPalette: [...DEFAULT_DONUT_PALETTE],
      whereSpendingByCategory: {},
    };
  }
  try {
    const raw = window.localStorage.getItem(CHART_COLORS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_CHART_COLORS,
        whereSpendingPalette: [...DEFAULT_DONUT_PALETTE],
        whereSpendingByCategory: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<CustomChartColorSettings>;
    return {
      spendingVsLast: {
        current:
          parsed.spendingVsLast?.current ||
          DEFAULT_CHART_COLORS.spendingVsLast.current,
        last:
          parsed.spendingVsLast?.last ||
          DEFAULT_CHART_COLORS.spendingVsLast.last,
      },
      whereSpendingPalette:
        Array.isArray(parsed.whereSpendingPalette) &&
        parsed.whereSpendingPalette.length > 0
          ? parsed.whereSpendingPalette
          : [...DEFAULT_DONUT_PALETTE],
      whereSpendingByCategory:
        parsed.whereSpendingByCategory &&
        typeof parsed.whereSpendingByCategory === 'object'
          ? parsed.whereSpendingByCategory
          : {},
      incomeVsExpense: {
        income:
          parsed.incomeVsExpense?.income ||
          DEFAULT_CHART_COLORS.incomeVsExpense.income,
        expense:
          parsed.incomeVsExpense?.expense ||
          DEFAULT_CHART_COLORS.incomeVsExpense.expense,
      },
      cumulativeTrend: {
        line:
          parsed.cumulativeTrend?.line ||
          DEFAULT_CHART_COLORS.cumulativeTrend.line,
      },
      radarCompare: {
        seriesA:
          parsed.radarCompare?.seriesA ||
          DEFAULT_CHART_COLORS.radarCompare.seriesA,
        seriesB:
          parsed.radarCompare?.seriesB ||
          DEFAULT_CHART_COLORS.radarCompare.seriesB,
      },
    };
  } catch {
    return {
      ...DEFAULT_CHART_COLORS,
      whereSpendingPalette: [...DEFAULT_DONUT_PALETTE],
      whereSpendingByCategory: {},
    };
  }
}

export function saveCustomChartColors(next: CustomChartColorSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHART_COLORS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('gf-chart-colors-updated'));
  } catch {
    // ignore storage quota errors
  }
}