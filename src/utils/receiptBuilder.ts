import {
  FinanceAccount,
  FinanceCategory,
  FinanceTransaction,
  LanguageCode,
} from '../types/finance';
import { formatMoney } from './financeCalc';

export type ReceiptBillType = 'all' | 'expense' | 'income';
export type ReceiptDisplayMode = 'itemized' | 'category_summary';
export type ReceiptDateMode = 'month' | 'range';
export type ReceiptPaperTone = 'pure_white' | 'warm_cream' | 'soft_ivory';

export interface ReceiptFilterOptions {
  billType: ReceiptBillType;
  accountIds: string[]; // ว่าง [] = ทุกบัญชี
  categoryIds: string[]; // ว่าง [] = ทุกหมวดหมู่
  dateMode: ReceiptDateMode;
  yearMonth: string; // YYYY-MM (ใช้เมื่อ dateMode === 'month')
  startDate: string; // YYYY-MM-DD (ใช้เมื่อ dateMode === 'range')
  endDate: string; // YYYY-MM-DD (ใช้เมื่อ dateMode === 'range')
  displayMode: ReceiptDisplayMode;
  paperTone: ReceiptPaperTone;
}

export interface ReceiptLineItem {
  id: string;
  indexLabel: string; // เช่น '01', '02'
  title: string; // ชื่อรายการหรือชื่อหมวดหมู่
  subLabel?: string; // วันที่+บัญชี (itemized) หรือ จำนวนรายการ (summary)
  amount: number;
  signedAmountText: string; // เช่น -฿240.00 หรือ +฿9,140.00
  txType: 'expense' | 'income';
}

export interface ReceiptPageData {
  pageNumber: number; // 1-based
  totalPages: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  items: ReceiptLineItem[];
  pageSubtotalText: string;
}

export interface BuiltReceiptData {
  receiptNo: string;
  barcodeDigits: string;
  printedAtText: string;
  ledgerName: string;
  dateRangeLabel: string;
  accountsLabel: string;
  categoriesLabel: string;
  modeLabel: string;
  billTypeLabel: string;
  paperTone: ReceiptPaperTone;
  currency: string;
  lang: LanguageCode;
  totalIncome: number;
  totalExpense: number;
  netTotal: number;
  primaryTotalLabel: string;
  primaryTotalText: string;
  incomeText: string;
  expenseText: string;
  netText: string;
  transactionCount: number;
  allItems: ReceiptLineItem[];
  pages: ReceiptPageData[];
}

// ตัดช่วงบิล 7 รายการต่อแผ่น ให้ความสูงแต่ละบิลพอดีกับขนาดหน้าจอมือถือ
export const RECEIPT_ITEMS_PER_PAGE = 7;

function getCategoryDisplayName(
  cat: FinanceCategory | undefined,
  fallbackId: string,
  lang: LanguageCode
): string {
  if (!cat) {
    return fallbackId || (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized');
  }
  if (lang === 'en' && cat.nameEn && cat.nameEn.trim()) {
    return cat.nameEn.trim();
  }
  return (cat.name || '').trim() || fallbackId;
}

function formatMonthDisplay(ym: string, lang: LanguageCode): string {
  const [yStr, mStr] = (ym || '').split('-');
  const yr = Number(yStr);
  const mo = Number(mStr);
  if (!yr || !mo) return ym || '-';
  const d = new Date(yr, mo - 1, 1);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });
}

function formatShortIsoDate(iso: string, lang: LanguageCode): string {
  const parts = (iso || '').split('-');
  if (parts.length !== 3) return iso;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    day: 'numeric',
    month: 'short',
  });
}

function formatRangeDisplay(
  options: ReceiptFilterOptions,
  lang: LanguageCode
): string {
  if (options.dateMode === 'month') {
    return formatMonthDisplay(options.yearMonth, lang);
  }
  const s = (options.startDate || '').trim();
  const e = (options.endDate || '').trim();
  if (s && e) {
    return s === e ? s : `${s} - ${e}`;
  }
  if (s) return `${lang === 'th' ? 'ตั้งแต่' : 'From'} ${s}`;
  if (e) return `${lang === 'th' ? 'ถึง' : 'Until'} ${e}`;
  return lang === 'th' ? 'ทุกช่วงเวลา' : 'ALL DATES';
}

function generateDeterministicBarcode(seedText: string): {
  receiptNo: string;
  barcodeDigits: string;
} {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = Math.abs(hash >>> 0);
  const seq = String((positive % 9999) + 1).padStart(4, '0');
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const tail = String(positive).padStart(8, '0').slice(0, 8);
  return {
    receiptNo: `#${seq}`,
    barcodeDigits: `${y}${m}${d}${tail}`,
  };
}

export interface BuildReceiptParams {
  transactions: FinanceTransaction[];
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  profileId: string;
  profileName: string;
  currency: string;
  lang: LanguageCode;
  options: ReceiptFilterOptions;
}

export function buildReceiptData({
  transactions,
  accounts,
  categories,
  profileId,
  profileName,
  currency,
  lang,
  options,
}: BuildReceiptParams): BuiltReceiptData {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const accountMap = new Map<string, FinanceAccount>();
  for (const acc of accounts) {
    accountMap.set(acc.id, acc);
  }

  const categoryMap = new Map<string, FinanceCategory>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const selectedAccSet = new Set(options.accountIds);
  const selectedCatSet = new Set(options.categoryIds);

  // 1. กรองธุรกรรมตามเงื่อนไขทั้งหมด (ไม่รวม transfer ในใบเสร็จรายรับ-รายจ่าย)
  const matched = transactions
    .filter((tx) => {
      if (tx.profileId !== profileId) return false;
      if (tx.type === 'transfer') return false;

      if (options.billType !== 'all' && tx.type !== options.billType) {
        return false;
      }

      if (selectedAccSet.size > 0 && !selectedAccSet.has(tx.accountId)) {
        return false;
      }

      if (selectedCatSet.size > 0 && !selectedCatSet.has(tx.categoryId)) {
        return false;
      }

      if (options.dateMode === 'month') {
        if (options.yearMonth && !tx.date.startsWith(`${options.yearMonth}-`)) {
          return false;
        }
      } else {
        if (options.startDate && tx.date < options.startDate) return false;
        if (options.endDate && tx.date > options.endDate) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.id.localeCompare(b.id);
    });

  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of matched) {
    if (tx.type === 'income') totalIncome += tx.baseAmount;
    else if (tx.type === 'expense') totalExpense += tx.baseAmount;
  }

  const netTotal = totalIncome - totalExpense;

  // 2. สร้างรายการบรรทัดใบเสร็จตามโหมด (Itemized vs Category Summary)
  let allItems: ReceiptLineItem[] = [];

  if (options.displayMode === 'category_summary') {
    const grouped = new Map<
      string,
      {
        categoryId: string;
        txType: 'expense' | 'income';
        amount: number;
        count: number;
      }
    >();

    for (const tx of matched) {
      const txType = tx.type === 'income' ? 'income' : 'expense';
      const key = `${txType}::${tx.categoryId}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.amount += tx.baseAmount;
        existing.count += 1;
      } else {
        grouped.set(key, {
          categoryId: tx.categoryId,
          txType,
          amount: tx.baseAmount,
          count: 1,
        });
      }
    }

    const sortedGroups = Array.from(grouped.values()).sort(
      (a, b) => b.amount - a.amount
    );

    allItems = sortedGroups.map((grp, idx) => {
      const cat = categoryMap.get(grp.categoryId);
      const catTitle = getCategoryDisplayName(cat, grp.categoryId, lang);
      const signPrefix =
        options.billType === 'all'
          ? grp.txType === 'income'
            ? '+'
            : '-'
          : '';
      return {
        id: `sum-${grp.txType}-${grp.categoryId}`,
        indexLabel: String(idx + 1).padStart(2, '0'),
        title: catTitle,
        subLabel:
          lang === 'th'
            ? `${grp.count} รายการ`
            : `${grp.count} ${grp.count === 1 ? 'item' : 'items'}`,
        amount: grp.amount,
        signedAmountText: `${signPrefix}${formatMoney(
          grp.amount,
          currency,
          locale
        )}`,
        txType: grp.txType,
      };
    });
  } else {
    allItems = matched.map((tx, idx) => {
      const txType = tx.type === 'income' ? 'income' : 'expense';
      const cat = categoryMap.get(tx.categoryId);
      const catTitle = getCategoryDisplayName(cat, tx.categoryId, lang);
      const accName = accountMap.get(tx.accountId)?.name || '';
      const cleanNote = (tx.note || '').trim();
      const title = cleanNote || catTitle;
      const shortDate = formatShortIsoDate(tx.date, lang);
      const subParts = [shortDate];
      if (cleanNote && catTitle) subParts.push(catTitle);
      if (accName) subParts.push(accName);

      const signPrefix =
        options.billType === 'all'
          ? txType === 'income'
            ? '+'
            : '-'
          : '';

      return {
        id: tx.id,
        indexLabel: String(idx + 1).padStart(2, '0'),
        title,
        subLabel: subParts.join(' · '),
        amount: tx.baseAmount,
        signedAmountText: `${signPrefix}${formatMoney(
          tx.baseAmount,
          currency,
          locale
        )}`,
        txType,
      };
    });
  }

  // 3. แบ่งหน้าใบเสร็จพร้อมรอยปะอัตโนมัติ (พอดีหน้าจอมือถือทุกแผ่น)
  const pages: ReceiptPageData[] = [];
  if (allItems.length === 0) {
    pages.push({
      pageNumber: 1,
      totalPages: 1,
      isFirstPage: true,
      isLastPage: true,
      items: [],
      pageSubtotalText: formatMoney(0, currency, locale),
    });
  } else {
    const totalPages = Math.ceil(allItems.length / RECEIPT_ITEMS_PER_PAGE);
    for (let p = 0; p < totalPages; p += 1) {
      const slice = allItems.slice(
        p * RECEIPT_ITEMS_PER_PAGE,
        (p + 1) * RECEIPT_ITEMS_PER_PAGE
      );
      const pageSum = slice.reduce(
        (acc, item) =>
          options.billType === 'all'
            ? acc + (item.txType === 'income' ? item.amount : -item.amount)
            : acc + item.amount,
        0
      );

      pages.push({
        pageNumber: p + 1,
        totalPages,
        isFirstPage: p === 0,
        isLastPage: p === totalPages - 1,
        items: slice,
        pageSubtotalText:
          options.billType === 'all' && pageSum > 0
            ? `+${formatMoney(pageSum, currency, locale)}`
            : formatMoney(pageSum, currency, locale),
      });
    }
  }

  // 4. สร้างข้อความเมทาดาต้าบนหัวใบเสร็จ
  const accountsLabel =
    options.accountIds.length === 0
      ? lang === 'th'
        ? 'ทุกบัญชี'
        : 'ALL ACCOUNTS'
      : options.accountIds
          .map((id) => accountMap.get(id)?.name || id)
          .join(', ');

  const categoriesLabel =
    options.categoryIds.length === 0
      ? lang === 'th'
        ? 'ทุกหมวดหมู่'
        : 'ALL CATEGORIES'
      : options.categoryIds
          .map((id) => getCategoryDisplayName(categoryMap.get(id), id, lang))
          .join(', ');

  const billTypeLabel =
    options.billType === 'expense'
      ? lang === 'th'
        ? 'รายจ่าย (EXPENSE)'
        : 'EXPENSE'
      : options.billType === 'income'
        ? lang === 'th'
          ? 'รายรับ (INCOME)'
          : 'INCOME'
        : lang === 'th'
          ? 'รายรับ & รายจ่าย'
          : 'ALL FLOW';

  const modeLabel =
    options.displayMode === 'category_summary'
      ? lang === 'th'
        ? 'สรุปตามหมวดหมู่'
        : 'CATEGORY SUMMARY'
      : lang === 'th'
        ? 'แสดงทุกรายการ'
        : 'ITEMIZED LIST';

  const primaryTotalLabel =
    options.billType === 'expense'
      ? 'TOTAL EXPENSE'
      : options.billType === 'income'
        ? 'TOTAL INCOME'
        : 'NET BALANCE';

  const primaryTotalText =
    options.billType === 'expense'
      ? formatMoney(totalExpense, currency, locale)
      : options.billType === 'income'
        ? formatMoney(totalIncome, currency, locale)
        : netTotal > 0
          ? `+${formatMoney(netTotal, currency, locale)}`
          : formatMoney(netTotal, currency, locale);

  const dateRangeLabel = formatRangeDisplay(options, lang);
  const now = new Date();
  const printedAtText = now.toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const { receiptNo, barcodeDigits } = generateDeterministicBarcode(
    `${profileId}|${dateRangeLabel}|${options.billType}|${matched.length}|${netTotal.toFixed(2)}`
  );

  return {
    receiptNo,
    barcodeDigits,
    printedAtText,
    ledgerName: profileName,
    dateRangeLabel,
    accountsLabel,
    categoriesLabel,
    modeLabel,
    billTypeLabel,
    paperTone: options.paperTone,
    currency,
    lang,
    totalIncome,
    totalExpense,
    netTotal,
    primaryTotalLabel,
    primaryTotalText,
    incomeText: `+${formatMoney(totalIncome, currency, locale)}`,
    expenseText: `-${formatMoney(totalExpense, currency, locale)}`,
    netText:
      netTotal > 0
        ? `+${formatMoney(netTotal, currency, locale)}`
        : formatMoney(netTotal, currency, locale),
    transactionCount: matched.length,
    allItems,
    pages,
  };
}