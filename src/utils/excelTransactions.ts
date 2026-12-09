import * as XLSX from 'xlsx';

export type ExportBillType = 'all' | 'expense' | 'income' | 'transfer';

export interface TransactionExportFilters {
  startDate: string; // 'YYYY-MM-DD' หรือ '' สำหรับ All
  endDate: string;   // 'YYYY-MM-DD' หรือ '' สำหรับ All
  accountId: string; // 'all' หรือ account.id
  billType: ExportBillType;
  categoryId: string; // 'all' หรือ category.id
  tagId: string;      // 'all' หรือ tag.id
}

export interface ExportLookups {
  accountNameById: Record<string, string>;
  categoryNameById: Record<string, string>;
  tagNameById: Record<string, string>;
}

export interface ExportableTransaction {
  id: string;
  profileId?: string;
  type: 'expense' | 'income' | 'transfer' | string;
  amount: number;
  currency: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  tagIds?: string[];
  date: string;
  note?: string;
}

export interface ParsedImportRow {
  date: string; // YYYY-MM-DD
  time?: string;
  billType: 'expense' | 'income' | 'transfer';
  amount: number;
  currency: string;
  accountName: string;
  toAccountName?: string;
  categoryName: string;
  subcategoryName: string;
  rawNote: string;
  note: string;
  tagNames: string[];
}

export interface ParsedSubcategoryEntry {
  name: string;
  parentCategoryName: string;
}

export interface ParsedImportSummary {
  total: number;
  expenses: number;
  income: number;
  transfers: number;
  missingAccountCount: number;
  uniqueAccounts: string[];
  uniqueCategories: string[];
  uniqueSubcategories: ParsedSubcategoryEntry[];
  uniqueTags: string[];
  dateMin: string;
  dateMax: string;
}

export interface ParsedImportResult {
  rows: ParsedImportRow[];
  skippedCount: number;
  summary: ParsedImportSummary;
}

function extractIsoDateOnly(rawDate: string): string {
  const s = (rawDate || '').trim();
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return s.slice(0, 10);
}

export function filterTransactionsForExport<T extends ExportableTransaction>(
  transactions: T[],
  filters: TransactionExportFilters
): T[] {
  const start = (filters.startDate || '').trim();
  const end = (filters.endDate || '').trim();

  return transactions
    .filter((tx) => {
      const txDate = extractIsoDateOnly(tx.date);
      if (start && txDate && txDate < start) return false;
      if (end && txDate && txDate > end) return false;

      if (filters.billType !== 'all' && tx.type !== filters.billType) {
        return false;
      }

      if (filters.accountId !== 'all') {
        const matchesFrom = tx.accountId === filters.accountId;
        const matchesTo =
          tx.type === 'transfer' && tx.toAccountId === filters.accountId;
        if (!matchesFrom && !matchesTo) return false;
      }

      if (filters.categoryId !== 'all') {
        if (tx.categoryId !== filters.categoryId) return false;
      }

      if (filters.tagId !== 'all') {
        const tags = Array.isArray(tx.tagIds) ? tx.tagIds : [];
        if (!tags.includes(filters.tagId)) return false;
      }

      return true;
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

function formatBillTypeForSheet(type: string): string {
  if (type === 'income') return 'Income';
  if (type === 'transfer') return 'Transfer';
  return 'Expenses';
}

export function exportTransactionsToExcel(
  transactions: ExportableTransaction[],
  lookups: ExportLookups,
  filename = 'grace-finance-transactions.xlsx'
): void {
  const rows = transactions.map((tx) => {
    const tagLabels = (Array.isArray(tx.tagIds) ? tx.tagIds : [])
      .map((id) => lookups.tagNameById[id] || '')
      .filter(Boolean)
      .join(', ');

    const fromAccountName = lookups.accountNameById[tx.accountId] || '';
    const toAccountName = tx.toAccountId
      ? lookups.accountNameById[tx.toAccountId] || ''
      : '';
    const categoryName = tx.categoryId
      ? lookups.categoryNameById[tx.categoryId] || ''
      : '';

    return {
      Date: tx.date || '',
      Category: categoryName,
      Subcategory: '',
      'Bill type': formatBillTypeForSheet(tx.type),
      Amount: Number.isFinite(tx.amount) ? Number(tx.amount) : 0,
      Currency: (tx.currency || 'THB').toUpperCase(),
      Notes: tx.note || '',
      Account: fromAccountName,
      'To Account': toAccountName,
      Tags: tagLabels,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [
      'Date',
      'Category',
      'Subcategory',
      'Bill type',
      'Amount',
      'Currency',
      'Notes',
      'Account',
      'To Account',
      'Tags',
    ],
  });

  worksheet['!cols'] = [
    { wch: 14 }, // Date
    { wch: 20 }, // Category
    { wch: 16 }, // Subcategory
    { wch: 12 }, // Bill type
    { wch: 14 }, // Amount
    { wch: 10 }, // Currency
    { wch: 32 }, // Notes
    { wch: 22 }, // Account
    { wch: 22 }, // To Account
    { wch: 22 }, // Tags
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');

  const safeFilename = filename.endsWith('.xlsx')
    ? filename
    : `${filename}.xlsx`;
  XLSX.writeFile(workbook, safeFilename);
}

function getFieldValue(
  row: Record<string, unknown>,
  candidateKeys: string[]
): unknown {
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const key of candidateKeys) {
    const found = lowerMap.get(key.toLowerCase());
    if (found !== undefined && found !== null && String(found).trim() !== '') {
      return found;
    }
  }
  return '';
}

function parseDateAndTime(raw: unknown): { date: string; time?: string } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    const hh = String(raw.getHours()).padStart(2, '0');
    const mm = String(raw.getMinutes()).padStart(2, '0');
    const ss = String(raw.getSeconds()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}:${ss}` };
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = String(parsed.y);
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      const hh = String(parsed.H || 0).padStart(2, '0');
      const mm = String(parsed.M || 0).padStart(2, '0');
      const ss = String(Math.floor(parsed.S || 0)).padStart(2, '0');
      return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}:${ss}` };
    }
  }

  const text = String(raw ?? '').trim();
  if (!text) return null;

  // YYYY-MM-DD [HH:mm:ss] หรือ YYYY/MM/DD [HH:mm:ss]
  const isoMatch = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?))?/
  );
  if (isoMatch) {
    const [, y, m, d, timeStr] = isoMatch;
    return {
      date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      time: timeStr || undefined,
    };
  }

  // DD/MM/YYYY [HH:mm:ss]
  const dmyMatch = text.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?))?/
  );
  if (dmyMatch) {
    const [, d, m, y, timeStr] = dmyMatch;
    return {
      date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      time: timeStr || undefined,
    };
  }

  const fallback = new Date(text);
  if (!Number.isNaN(fallback.getTime())) {
    const y = fallback.getFullYear();
    const m = String(fallback.getMonth() + 1).padStart(2, '0');
    const d = String(fallback.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}` };
  }

  return null;
}

function normalizeBillType(raw: unknown): 'expense' | 'income' | 'transfer' {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (s.includes('income') || s.includes('รายรับ')) return 'income';
  if (s.includes('transfer') || s.includes('โอน')) return 'transfer';
  return 'expense';
}

function parseAmount(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.abs(raw) : 0;
  const cleaned = String(raw ?? '')
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '')
    .trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.abs(num) : 0;
}

export async function parseTransactionsFromFile(
  file: File
): Promise<ParsedImportResult> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    // อ่าน CSV เป็น UTF-8 string ตรงๆ เพื่อคงภาษาไทยและอีโมจิให้สมบูรณ์
    const text = await file.text();
    workbook = XLSX.read(text, { type: 'string', raw: true });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      rows: [],
      skippedCount: 0,
      summary: {
        total: 0,
        expenses: 0,
        income: 0,
        transfers: 0,
        missingAccountCount: 0,
        uniqueAccounts: [],
        uniqueCategories: [],
        uniqueSubcategories: [],
        uniqueTags: [],
        dateMin: '',
        dateMax: '',
      },
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  const rows: ParsedImportRow[] = [];
  let skippedCount = 0;

  const accountSet = new Set<string>();
  const categorySet = new Set<string>();
  const subcategoryMap = new Map<string, ParsedSubcategoryEntry>();
  const tagSet = new Set<string>();
  let expenses = 0;
  let income = 0;
  let transfers = 0;
  let missingAccountCount = 0;
  let dateMin = '';
  let dateMax = '';

  for (const raw of rawRows) {
    const parsedDate = parseDateAndTime(
      getFieldValue(raw, ['Date', 'วันที่', 'date'])
    );
    const amount = parseAmount(
      getFieldValue(raw, ['Amount', 'จำนวนเงิน', 'amount'])
    );

    if (!parsedDate || amount <= 0) {
      skippedCount += 1;
      continue;
    }

    const billType = normalizeBillType(
      getFieldValue(raw, ['Bill type', 'Type', 'ประเภท', 'bill_type'])
    );
    const rawCurrency = String(
      getFieldValue(raw, ['Currency', 'สกุลเงิน', 'currency']) || 'THB'
    )
      .trim()
      .toUpperCase();
    const currency = rawCurrency || 'THB';

    let accountName = String(
      getFieldValue(raw, ['Account', 'บัญชี', 'From Account', 'account']) || ''
    ).trim();
    let toAccountName = String(
      getFieldValue(raw, ['To Account', 'บัญชีปลายทาง', 'to_account']) || ''
    ).trim();

    let categoryName = String(
      getFieldValue(raw, ['Category', 'หมวดหมู่', 'category']) || ''
    ).trim();
    const subcategoryName = String(
      getFieldValue(raw, [
        'Subcategory',
        'Sub-category',
        'Sub Category',
        'หมวดหมู่ย่อย',
        'subcategory',
      ]) || ''
    ).trim();

    const rawNote = String(
      getFieldValue(raw, ['Notes', 'Note', 'หมายเหตุ', 'notes']) || ''
    ).trim();

    // รองรับรูปแบบ Transfer ของ Money Manager ที่ใส่ "บัญชีต้นทาง\nบัญชีปลายทาง" ในช่อง Category
    if (billType === 'transfer' && !toAccountName && categoryName.includes('\n')) {
      const lines = categoryName
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length >= 2) {
        if (!accountName) accountName = lines[0];
        toAccountName = lines[1];
        categoryName = '';
      }
    }

    const rawTags = String(
      getFieldValue(raw, ['Tags', 'Tag', 'แท็ก', 'tags']) || ''
    ).trim();
    const tagNames = rawTags
      ? rawTags
          .split(/[,;|]/)
          .map((item) => item.trim().replace(/^#/, ''))
          .filter(Boolean)
      : [];

    const combinedNote = subcategoryName
      ? rawNote
        ? `[${subcategoryName}] ${rawNote}`
        : `[${subcategoryName}]`
      : rawNote;

    if (billType === 'expense') expenses += 1;
    else if (billType === 'income') income += 1;
    else transfers += 1;

    if (!accountName) {
      missingAccountCount += 1;
    } else {
      accountSet.add(accountName);
    }
    if (toAccountName) accountSet.add(toAccountName);
    if (billType !== 'transfer' && categoryName) {
      categorySet.add(categoryName);
    }
    if (billType !== 'transfer' && subcategoryName) {
      const subKey = subcategoryName.toLowerCase();
      if (!subcategoryMap.has(subKey)) {
        subcategoryMap.set(subKey, {
          name: subcategoryName,
          parentCategoryName: categoryName,
        });
      }
    }
    tagNames.forEach((tg) => tagSet.add(tg));

    if (!dateMin || parsedDate.date < dateMin) dateMin = parsedDate.date;
    if (!dateMax || parsedDate.date > dateMax) dateMax = parsedDate.date;

    rows.push({
      date: parsedDate.date,
      time: parsedDate.time,
      billType,
      amount,
      currency,
      accountName,
      toAccountName: toAccountName || undefined,
      categoryName,
      subcategoryName,
      rawNote,
      note: combinedNote,
      tagNames,
    });
  }

  return {
    rows,
    skippedCount,
    summary: {
      total: rows.length,
      expenses,
      income,
      transfers,
      missingAccountCount,
      uniqueAccounts: Array.from(accountSet),
      uniqueCategories: Array.from(categorySet),
      uniqueSubcategories: Array.from(subcategoryMap.values()),
      uniqueTags: Array.from(tagSet),
      dateMin,
      dateMax,
    },
  };
}