import React, { useMemo, useState } from 'react';
import { DropdownSelect } from './DropdownSelect';
import {
  AccountMappingChoice,
  CategoryMappingChoice,
  ImportReconcileModal,
  SubcategoryMappingChoice,
} from './ImportReconcileModal';
import { MinimalDatePicker } from './MinimalDatePicker';
import { saveNoSpendDates } from '../pages/CalendarPage';
import { useFinance } from '../store/financeStore';
import { LanguageCode } from '../types/finance';
import { convertCurrencyAmount } from '../utils/financeCalc';
import {
  ExportBillType,
  ParsedImportResult,
  TransactionExportFilters,
  exportTransactionsToExcel,
  filterTransactionsForExport,
  parseTransactionsFromFile,
} from '../utils/excelTransactions';

interface TransactionExcelPanelProps {
  onStatusMessage?: (kind: 'ok' | 'err', message: string) => void;
}

type ImportConflictMode = 'skip_duplicates' | 'empty_and_replace';

const SUBCAT_STORAGE_KEY = 'grace_finance_subcategories_v1';

interface StoredSubCategoryItem {
  id: string;
  parentCategoryId: string;
  profileId: string;
  name: string;
  iconValue?: string;
  color?: string;
}

function loadStoredSubCategories(): StoredSubCategoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUBCAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredSubCategories(items: StoredSubCategoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SUBCAT_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

const AUTO_PALETTE = [
  '#4F46E5',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
  '#F97316',
  '#14B8A6',
  '#EF4444',
  '#84CC16',
];

function detectCardLast4(rawText: string): string | null {
  const match = rawText.match(/(?:\*{2,4}|x{2,4}|#|-|\s)(\d{4})\b/i);
  if (match) return match[1];
  const trailing = rawText.trim().match(/(\d{4})$/);
  return trailing ? trailing[1] : null;
}

function inferAccountKind(rawName: string): 'credit_card' | 'bank' | 'cash' {
  const lower = rawName.toLowerCase();
  if (
    lower.includes('credit') ||
    lower.includes('card') ||
    lower.includes('visa') ||
    lower.includes('mastercard') ||
    lower.includes('jcb') ||
    lower.includes('บัตร') ||
    detectCardLast4(rawName) !== null
  ) {
    return 'credit_card';
  }
  if (lower.includes('cash') || lower.includes('เงินสด')) {
    return 'cash';
  }
  return 'bank';
}

function buildTransactionFingerprint(params: {
  date: string;
  type: string;
  amount: number;
  currency: string;
  categoryName: string;
  note: string;
}): string {
  const datePart = (params.date || '').trim();
  const typePart = (params.type || '').trim().toLowerCase();
  const amtPart = (Number(params.amount) || 0).toFixed(2);
  const curPart = (params.currency || 'THB').trim().toUpperCase();
  const catPart = (params.categoryName || '').trim().toLowerCase();
  const notePart = (params.note || '').trim().toLowerCase();
  return `${datePart}|${typePart}|${amtPart}|${curPart}|${catPart}|${notePart}`;
}

export const TransactionExcelPanel: React.FC<TransactionExcelPanelProps> = ({
  onStatusMessage,
}) => {
  const {
    state,
    activeProfile,
    exportStateJson,
    importStateJson,
  } = useFinance();

  const lang: LanguageCode = activeProfile.language;
  const baseCurrency = activeProfile.baseCurrency || 'THB';

  const profileAccounts = useMemo(
    () =>
      (state.accounts || []).filter(
        (acc) => acc.profileId === activeProfile.id && !acc.archived
      ),
    [state.accounts, activeProfile.id]
  );

  const profileCategories = useMemo(
    () =>
      (state.categories || []).filter(
        (cat: any) => !cat.profileId || cat.profileId === activeProfile.id
      ),
    [state.categories, activeProfile.id]
  );

  const profileSubcategories = useMemo(() => {
    const allSubs = loadStoredSubCategories();
    const catNameById = new Map<string, string>();
    profileCategories.forEach((c: any) => {
      catNameById.set(c.id, c.name || '');
    });
    return allSubs
      .filter((s) => !s.profileId || s.profileId === activeProfile.id)
      .map((s) => ({
        ...s,
        parentCategoryName: catNameById.get(s.parentCategoryId) || '',
      }));
  }, [profileCategories, activeProfile.id]);

  const profileBudgets = useMemo(
    () =>
      (state.budgets || []).filter((b) => b.profileId === activeProfile.id),
    [state.budgets, activeProfile.id]
  );

  const profileTransactions = useMemo(
    () =>
      (state.transactions || []).filter(
        (tx) => tx.profileId === activeProfile.id
      ),
    [state.transactions, activeProfile.id]
  );

  // สถานะฟิลเตอร์ Export (ค่าเริ่มต้นเป็น All ทุกช่อง)
  const [filters, setFilters] = useState<TransactionExportFilters>({
    startDate: '',
    endDate: '',
    accountId: 'all',
    billType: 'all',
    categoryId: 'all',
    tagId: 'all',
  });

  // สถานะสำหรับ Import Excel / CSV
  const [pendingFileName, setPendingFileName] = useState<string>('');
  const [parsedImport, setParsedImport] = useState<ParsedImportResult | null>(
    null
  );
  const [importMode, setImportMode] =
    useState<ImportConflictMode>('skip_duplicates');
  const [updateBalancesOnImport, setUpdateBalancesOnImport] =
    useState<boolean>(true);
  const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState<boolean>(false);
  const [reconcileOpen, setReconcileOpen] = useState<boolean>(false);
  const [localNotice, setLocalNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const filteredExportTransactions = useMemo(
    () => filterTransactionsForExport(profileTransactions, filters),
    [profileTransactions, filters]
  );

  const notify = (kind: 'ok' | 'err', text: string) => {
    setLocalNotice({ kind, text });
    if (onStatusMessage) {
      onStatusMessage(kind, text);
    }
  };

  const handleResetFilters = () => {
    setFilters({
      startDate: '',
      endDate: '',
      accountId: 'all',
      billType: 'all',
      categoryId: 'all',
      tagId: 'all',
    });
  };

  // ล้างข้อมูลเก่าทั้งหมดของโปรไฟล์ปัจจุบัน (Transactions, Accounts/Cards, Categories, Sub-categories, Budgets & Targets, Tags, No-spend)
  const handleClearAllProfileData = () => {
    try {
      const clonedState = JSON.parse(exportStateJson());

      clonedState.transactions = (
        Array.isArray(clonedState.transactions) ? clonedState.transactions : []
      ).filter((tx: any) => tx.profileId !== activeProfile.id);

      clonedState.accounts = (
        Array.isArray(clonedState.accounts) ? clonedState.accounts : []
      ).filter((acc: any) => acc.profileId !== activeProfile.id);

      clonedState.categories = (
        Array.isArray(clonedState.categories) ? clonedState.categories : []
      ).filter(
        (cat: any) => cat.profileId && cat.profileId !== activeProfile.id
      );

      clonedState.budgets = (
        Array.isArray(clonedState.budgets) ? clonedState.budgets : []
      ).filter((b: any) => b.profileId !== activeProfile.id);

      clonedState.tags = (
        Array.isArray(clonedState.tags) ? clonedState.tags : []
      ).filter(
        (tg: any) => tg.profileId && tg.profileId !== activeProfile.id
      );

      if (Array.isArray(clonedState.monthlyEstimates)) {
        clonedState.monthlyEstimates = clonedState.monthlyEstimates.filter(
          (est: any) => est.profileId !== activeProfile.id
        );
      }

      const res = importStateJson(JSON.stringify(clonedState));
      if (!res.ok) {
        notify(
          'err',
          res.error ||
            (lang === 'th'
              ? 'ไม่สามารถล้างข้อมูลเก่าได้ครับ'
              : 'Failed to clear old profile data.')
        );
        return;
      }

      const remainingSubs = loadStoredSubCategories().filter(
        (s) => s.profileId && s.profileId !== activeProfile.id
      );
      saveStoredSubCategories(remainingSubs);
      saveNoSpendDates(activeProfile.id, []);

      setConfirmClearOpen(false);
      notify(
        'ok',
        lang === 'th'
          ? `ล้างข้อมูลเก่าทั้งหมดของโปรไฟล์ "${activeProfile.name}" (รายการ, บัตร/บัญชี, หมวดหมู่, หมวดย่อย, งบประมาณและเป้าหมาย) เรียบร้อยแล้วครับ`
          : `Cleared all transactions, cards/accounts, categories, sub-categories, and budgets for "${activeProfile.name}".`
      );
    } catch {
      notify(
        'err',
        lang === 'th'
          ? 'เกิดข้อผิดพลาดระหว่างล้างข้อมูลเก่าครับ'
          : 'An error occurred while clearing old data.'
      );
    }
  };

  const handleExportExcel = () => {
    if (filteredExportTransactions.length === 0) {
      notify(
        'err',
        lang === 'th'
          ? 'ไม่มีรายการที่ตรงตามเงื่อนไขที่เลือกสำหรับส่งออกครับ'
          : 'No transactions match the selected export filters.'
      );
      return;
    }

    const accountNameById: Record<string, string> = {};
    (state.accounts || []).forEach((acc) => {
      accountNameById[acc.id] = acc.name;
    });

    const categoryNameById: Record<string, string> = {};
    (state.categories || []).forEach((cat) => {
      categoryNameById[cat.id] = cat.name;
    });

    const tagNameById: Record<string, string> = {};
    (state.tags || []).forEach((tg) => {
      tagNameById[tg.id] = tg.name;
    });

    const todayStamp = new Date().toISOString().slice(0, 10);
    const filename = `grace-finance-transactions-${todayStamp}.xlsx`;

    exportTransactionsToExcel(
      filteredExportTransactions,
      {
        accountNameById,
        categoryNameById,
        tagNameById,
      },
      filename
    );

    notify(
      'ok',
      lang === 'th'
        ? `ส่งออกไฟล์ Excel (${filteredExportTransactions.length} รายการ) เรียบร้อยแล้วครับ`
        : `Exported ${filteredExportTransactions.length} transactions to Excel.`
    );
  };

  const handleSelectImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsParsingFile(true);
    setLocalNotice(null);

    try {
      const result = await parseTransactionsFromFile(file);
      if (result.rows.length === 0) {
        setParsedImport(null);
        setPendingFileName('');
        notify(
          'err',
          lang === 'th'
            ? 'ไม่พบรายการรายรับ-รายจ่ายที่นำเข้าได้ในไฟล์นี้ครับ'
            : 'No valid transaction rows found in this file.'
        );
        return;
      }

      setPendingFileName(file.name);
      setParsedImport(result);
    } catch {
      setParsedImport(null);
      setPendingFileName('');
      notify(
        'err',
        lang === 'th'
          ? 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบว่าเป็นไฟล์ .xlsx หรือ .csv ที่ถูกต้องครับ'
          : 'Failed to read file. Please check that it is a valid .xlsx or .csv file.'
      );
    } finally {
      setIsParsingFile(false);
    }
  };

  // คำนวณรายการใหม่ vs รายการซ้ำ สำหรับโหมด Replace / ไม่นับรายการซ้ำ
  const duplicatePreview = useMemo(() => {
    if (!parsedImport) {
      return { newRows: [], duplicateCount: 0 };
    }

    const categoryNameById = new Map<string, string>();
    (state.categories || []).forEach((c) => {
      categoryNameById.set(c.id, c.name || '');
    });

    const existingCountMap = new Map<string, number>();
    profileTransactions.forEach((tx) => {
      const catName =
        tx.type === 'transfer' ? '' : categoryNameById.get(tx.categoryId) || '';
      const fp = buildTransactionFingerprint({
        date: tx.date,
        type: tx.type,
        amount: tx.amount,
        currency: tx.currency || baseCurrency,
        categoryName: catName,
        note: tx.note || '',
      });
      existingCountMap.set(fp, (existingCountMap.get(fp) || 0) + 1);
    });

    const newRows: ParsedImportResult['rows'] = [];
    let duplicateCount = 0;

    parsedImport.rows.forEach((row) => {
      const fp = buildTransactionFingerprint({
        date: row.date,
        type: row.billType,
        amount: row.amount,
        currency: row.currency || baseCurrency,
        categoryName: row.billType === 'transfer' ? '' : row.categoryName || '',
        note: row.note || '',
      });
      const remaining = existingCountMap.get(fp) || 0;
      if (remaining > 0) {
        existingCountMap.set(fp, remaining - 1);
        duplicateCount += 1;
      } else {
        newRows.push(row);
      }
    });

    return { newRows, duplicateCount };
  }, [parsedImport, profileTransactions, state.categories, baseCurrency]);

  // หาหมวดหมู่หลัก, หมวดหมู่ย่อย และบัตร/บัญชีที่ไม่ตรงกับของเดิม เพื่อแสดง Pop-up Reconcile
  const unmatchedItems = useMemo(() => {
    if (!parsedImport) {
      return {
        unmatchedCategories: [] as string[],
        unmatchedSubcategories: [] as ParsedImportResult['summary']['uniqueSubcategories'],
        unmatchedAccounts: [] as string[],
      };
    }

    const existingCatNames = new Set<string>();
    profileCategories.forEach((c: any) => {
      if (c.name) existingCatNames.add(String(c.name).trim().toLowerCase());
      if (c.nameEn) existingCatNames.add(String(c.nameEn).trim().toLowerCase());
    });

    const existingSubcatNames = new Set<string>();
    profileSubcategories.forEach((sc) => {
      if (sc.name) existingSubcatNames.add(String(sc.name).trim().toLowerCase());
    });

    const isMatchingExistingAccount = (rawName: string): boolean => {
      const lower = rawName.trim().toLowerCase();
      const last4 = detectCardLast4(rawName);
      return profileAccounts.some((a) => {
        const accName = String(a.name || '').trim().toLowerCase();
        const accLast4 = String((a as any).last4 || '').trim();
        if (accName === lower) return true;
        if (last4 && (accLast4 === last4 || accName.endsWith(last4))) return true;
        return false;
      });
    };

    const unmatchedCategories = parsedImport.summary.uniqueCategories.filter(
      (name) => !existingCatNames.has(name.trim().toLowerCase())
    );
    const unmatchedSubcategories = (
      parsedImport.summary.uniqueSubcategories || []
    ).filter(
      (entry) => !existingSubcatNames.has(entry.name.trim().toLowerCase())
    );
    const unmatchedAccounts = parsedImport.summary.uniqueAccounts.filter(
      (name) => !isMatchingExistingAccount(name)
    );

    return {
      unmatchedCategories,
      unmatchedSubcategories,
      unmatchedAccounts,
    };
  }, [
    parsedImport,
    profileCategories,
    profileSubcategories,
    profileAccounts,
  ]);

  const effectiveRowsToImport = useMemo(() => {
    if (!parsedImport) return [];
    return importMode === 'empty_and_replace'
      ? parsedImport.rows
      : duplicatePreview.newRows;
  }, [parsedImport, importMode, duplicatePreview.newRows]);

  const executeImportWithMappings = (mappings?: {
    categoryMappings: Record<string, CategoryMappingChoice>;
    subcategoryMappings: Record<string, SubcategoryMappingChoice>;
    accountMappings: Record<string, AccountMappingChoice>;
  }) => {
    if (!parsedImport || effectiveRowsToImport.length === 0) return;

    try {
      const clonedState = JSON.parse(exportStateJson());
      let accounts: any[] = Array.isArray(clonedState.accounts)
        ? [...clonedState.accounts]
        : [];
      let categories: any[] = Array.isArray(clonedState.categories)
        ? [...clonedState.categories]
        : [];
      let tags: any[] = Array.isArray(clonedState.tags)
        ? [...clonedState.tags]
        : [];
      let transactions: any[] = Array.isArray(clonedState.transactions)
        ? [...clonedState.transactions]
        : [];
      let storedSubcats: StoredSubCategoryItem[] = loadStoredSubCategories();
      const rates: Record<string, number> =
        clonedState.exchangeRatesToTHB || state.exchangeRatesToTHB || { THB: 1 };

      // หากเลือก Empty & Import ให้ล้างข้อมูลเก่าของโปรไฟล์นี้ครบทั้งหมดก่อน
      if (importMode === 'empty_and_replace') {
        transactions = transactions.filter(
          (tx) => tx.profileId !== activeProfile.id
        );
        accounts = accounts.filter(
          (acc) => acc.profileId !== activeProfile.id
        );
        categories = categories.filter(
          (cat) => cat.profileId && cat.profileId !== activeProfile.id
        );
        tags = tags.filter(
          (tg) => tg.profileId && tg.profileId !== activeProfile.id
        );
        clonedState.budgets = (
          Array.isArray(clonedState.budgets) ? clonedState.budgets : []
        ).filter((b: any) => b.profileId !== activeProfile.id);
        storedSubcats = storedSubcats.filter(
          (s) => s.profileId && s.profileId !== activeProfile.id
        );
        saveNoSpendDates(activeProfile.id, []);
      }

      const nowTs = Date.now();
      const nowIso = new Date().toISOString();
      let autoAccCount = 0;
      let autoCatCount = 0;
      let autoSubcatCount = 0;
      let autoTagCount = 0;

      const resolveOrCreateAccountId = (
        rawAccountName: string,
        currency: string
      ): string => {
        const trimmed = rawAccountName.trim();
        if (!trimmed) return '';

        const userChoice = mappings?.accountMappings?.[trimmed];
        if (userChoice) {
          if (userChoice.action === 'unbound') {
            return '';
          }
          if (userChoice.action === 'map' && userChoice.targetAccountId) {
            return userChoice.targetAccountId;
          }
        }

        const finalName =
          (userChoice?.action === 'create' && userChoice.customName.trim()) ||
          trimmed;
        const lower = finalName.toLowerCase();
        const last4 = detectCardLast4(finalName);

        const existing = accounts.find((a) => {
          if (a.profileId !== activeProfile.id || a.archived) return false;
          const accName = String(a.name || '').trim().toLowerCase();
          const accLast4 = String(a.last4 || '').trim();
          if (accName === lower) return true;
          if (last4 && (accLast4 === last4 || accName.endsWith(last4))) {
            return true;
          }
          return false;
        });
        if (existing) return existing.id;

        const inferredKind = inferAccountKind(finalName);
        const newId = `acc-imp-${nowTs}-${autoAccCount}`;
        accounts.push({
          id: newId,
          profileId: activeProfile.id,
          name: finalName,
          kind: inferredKind,
          ...(last4 ? { last4 } : {}),
          currency: currency || baseCurrency,
          balance: 0,
          archived: false,
          iconType: 'preset',
          iconValue: inferredKind === 'credit_card' ? 'card' : 'bank',
          accentColor:
            AUTO_PALETTE[(accounts.length + autoAccCount) % AUTO_PALETTE.length],
        });
        autoAccCount += 1;
        return newId;
      };

      const resolveOrCreateCategoryId = (
        rawCategoryName: string,
        billType: 'expense' | 'income'
      ): string => {
        const trimmed = rawCategoryName.trim();
        if (!trimmed) return '';

        const userChoice = mappings?.categoryMappings?.[trimmed];
        if (userChoice?.action === 'map' && userChoice.targetCategoryId) {
          return userChoice.targetCategoryId;
        }

        const finalName =
          (userChoice?.action === 'create' && userChoice.customName.trim()) ||
          trimmed;

        const existing = categories.find((c) => {
          if (c.profileId && c.profileId !== activeProfile.id) return false;
          const cTh = String(c.name || '').trim().toLowerCase();
          const cEn = String(c.nameEn || '').trim().toLowerCase();
          return (
            cTh === finalName.toLowerCase() || cEn === finalName.toLowerCase()
          );
        });
        if (existing) return existing.id;

        const newId = `cat-imp-${nowTs}-${autoCatCount}`;
        categories.push({
          id: newId,
          profileId: activeProfile.id,
          name: finalName,
          type: billType,
          iconType: 'preset',
          iconValue: '•',
          color:
            AUTO_PALETTE[(categories.length + autoCatCount) % AUTO_PALETTE.length],
        });
        autoCatCount += 1;
        return newId;
      };

      const resolveOrCreateSubcategoryName = (
        rawSubcategoryName: string,
        parentCategoryId: string
      ): string => {
        const trimmed = rawSubcategoryName.trim();
        if (!trimmed) return '';

        const userChoice = mappings?.subcategoryMappings?.[trimmed];
        if (userChoice?.action === 'map' && userChoice.targetSubcategoryId) {
          const matchedSub = storedSubcats.find(
            (s) => s.id === userChoice.targetSubcategoryId
          );
          if (matchedSub) return matchedSub.name;
        }

        const finalName =
          (userChoice?.action === 'create' && userChoice.customName.trim()) ||
          trimmed;

        const existing = storedSubcats.find(
          (s) =>
            (!s.profileId || s.profileId === activeProfile.id) &&
            s.name.trim().toLowerCase() === finalName.toLowerCase()
        );
        if (existing) return existing.name;

        const parentCat = categories.find((c) => c.id === parentCategoryId);
        storedSubcats.push({
          id: `subcat-imp-${nowTs}-${autoSubcatCount}`,
          parentCategoryId: parentCategoryId || categories[0]?.id || '',
          profileId: activeProfile.id,
          name: finalName,
          iconValue: '•',
          color:
            parentCat?.color ||
            AUTO_PALETTE[
              (storedSubcats.length + autoSubcatCount) % AUTO_PALETTE.length
            ],
        });
        autoSubcatCount += 1;
        return finalName;
      };

      const resolveOrCreateTagId = (tagName: string): string => {
        const trimmed = tagName.trim().replace(/^#/, '');
        if (!trimmed) return '';

        const existing = tags.find(
          (tg) =>
            String(tg.name || '').trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (existing) return existing.id;

        const newId = `tag-imp-${nowTs}-${autoTagCount}`;
        tags.push({
          id: newId,
          profileId: activeProfile.id,
          name: trimmed,
          color: AUTO_PALETTE[(tags.length + autoTagCount) % AUTO_PALETTE.length],
        });
        autoTagCount += 1;
        return newId;
      };

      const accountById = () => {
        const map = new Map<string, any>();
        accounts.forEach((a) => map.set(a.id, a));
        return map;
      };

      effectiveRowsToImport.forEach((row, rowIdx) => {
        const fromAccountId = resolveOrCreateAccountId(
          row.accountName,
          row.currency
        );
        const toAccountId =
          row.billType === 'transfer' && row.toAccountName
            ? resolveOrCreateAccountId(row.toAccountName, row.currency)
            : undefined;

        const categoryId =
          row.billType === 'transfer'
            ? ''
            : resolveOrCreateCategoryId(row.categoryName, row.billType);

        const resolvedSubcatName =
          row.billType !== 'transfer' && row.subcategoryName
            ? resolveOrCreateSubcategoryName(row.subcategoryName, categoryId)
            : '';

        const cleanRawNote =
          typeof row.rawNote === 'string' ? row.rawNote : row.note;
        const finalNote = resolvedSubcatName
          ? cleanRawNote
            ? `[${resolvedSubcatName}] ${cleanRawNote}`
            : `[${resolvedSubcatName}]`
          : row.note;

        const tagIds = row.tagNames
          .map((tgName) => resolveOrCreateTagId(tgName))
          .filter(Boolean);

        const baseAmount = convertCurrencyAmount(
          row.amount,
          row.currency,
          baseCurrency,
          rates
        );
        const exchangeRateToBase =
          row.amount > 0 ? baseAmount / row.amount : 1;

        transactions.push({
          id: `tx-imp-${nowTs}-${rowIdx}`,
          profileId: activeProfile.id,
          type: row.billType,
          amount: row.amount,
          currency: row.currency,
          baseAmount,
          exchangeRateToBase,
          accountId: fromAccountId,
          ...(toAccountId ? { toAccountId } : {}),
          categoryId,
          tagIds,
          date: row.date,
          note: finalNote,
          createdAt: nowIso,
        });

        // อัปเดตยอดคงเหลือเฉพาะรายการที่ผูกกับบัญชี/บัตร
        if (updateBalancesOnImport && fromAccountId) {
          const map = accountById();
          const fromAcc = map.get(fromAccountId);
          if (fromAcc) {
            const deltaInFromCur = convertCurrencyAmount(
              row.amount,
              row.currency,
              fromAcc.currency || baseCurrency,
              rates
            );
            if (row.billType === 'income') {
              fromAcc.balance = (Number(fromAcc.balance) || 0) + deltaInFromCur;
            } else {
              fromAcc.balance = (Number(fromAcc.balance) || 0) - deltaInFromCur;
            }
          }

          if (row.billType === 'transfer' && toAccountId) {
            const toAcc = map.get(toAccountId);
            if (toAcc) {
              const deltaInToCur = convertCurrencyAmount(
                row.amount,
                row.currency,
                toAcc.currency || baseCurrency,
                rates
              );
              toAcc.balance = (Number(toAcc.balance) || 0) + deltaInToCur;
            }
          }
        }
      });

      clonedState.accounts = accounts;
      clonedState.categories = categories;
      clonedState.tags = tags;
      clonedState.transactions = transactions;

      const res = importStateJson(JSON.stringify(clonedState));
      if (!res.ok) {
        notify(
          'err',
          res.error ||
            (lang === 'th'
              ? 'ไม่สามารถบันทึกข้อมูลที่นำเข้าได้ครับ'
              : 'Failed to save imported transactions.')
        );
        return;
      }

      saveStoredSubCategories(storedSubcats);

      const importedTotal = effectiveRowsToImport.length;
      const skippedDupCount =
        importMode === 'skip_duplicates' ? duplicatePreview.duplicateCount : 0;
      setParsedImport(null);
      setPendingFileName('');
      setReconcileOpen(false);

      if (importMode === 'empty_and_replace') {
        notify(
          'ok',
          lang === 'th'
            ? `ล้างข้อมูลเก่าทั้งหมดและนำเข้าใหม่ ${importedTotal} รายการเรียบร้อยแล้วครับ`
            : `Cleared old data and imported ${importedTotal} transactions.`
        );
      } else {
        notify(
          'ok',
          lang === 'th'
            ? `นำเข้าใหม่ ${importedTotal} รายการ (ข้ามซ้ำ ${skippedDupCount} · บัตร/บัญชีใหม่ ${autoAccCount} · หมวดหลักใหม่ ${autoCatCount} · หมวดย่อยใหม่ ${autoSubcatCount}) แล้วครับ`
            : `Imported ${importedTotal} new rows (skipped ${skippedDupCount} duplicates, created ${autoAccCount} cards/accounts, ${autoCatCount} categories, ${autoSubcatCount} sub-categories).`
        );
      }
    } catch {
      notify(
        'err',
        lang === 'th'
          ? 'เกิดข้อผิดพลาดระหว่างนำเข้าข้อมูลครับ'
          : 'An error occurred during import.'
      );
    }
  };

  const handleClickConfirmImport = () => {
    if (!parsedImport || effectiveRowsToImport.length === 0) return;

    if (
      importMode === 'skip_duplicates' &&
      (unmatchedItems.unmatchedCategories.length > 0 ||
        unmatchedItems.unmatchedSubcategories.length > 0 ||
        unmatchedItems.unmatchedAccounts.length > 0)
    ) {
      setReconcileOpen(true);
      return;
    }

    executeImportWithMappings();
  };

  const hasAnyProfileData =
    profileTransactions.length > 0 ||
    profileAccounts.length > 0 ||
    profileBudgets.length > 0;

  return (
    <div className="pt-5 border-t border-[#18181B]/8 space-y-5">
      <div>
        <h3 className="text-base text-[#18181B]">
          {lang === 'th'
            ? 'ส่งออก / นำเข้ารายการรายรับ-รายจ่าย (Excel .xlsx & CSV)'
            : 'Transactions Export & Import (Excel .xlsx & CSV)'}
        </h3>
        <p className="text-xs text-[#71717A] mt-0.5">
          {lang === 'th'
            ? 'เลือกกรองข้อมูลก่อนส่งออกเป็นไฟล์ Excel หรืออัปโหลดไฟล์ Excel / CSV (รองรับไฟล์จาก Money Manager) เพื่อนำเข้าสู่ระบบทันที'
            : 'Filter transactions to export as Excel (.xlsx) or import from Excel / CSV (Money Manager compatible).'}
        </p>
      </div>

      {localNotice && (
        <div
          className={`rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 px-4 py-2.5 text-xs ${
            localNotice.kind === 'ok' ? 'text-[#15803D]' : 'text-[#E11D48]'
          }`}
        >
          {localNotice.text}
        </div>
      )}

      {/* ส่วนที่ 1: Export Transactions เป็น Excel (.xlsx) */}
      <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/6 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-[#18181B]">
            {lang === 'th'
              ? 'ตั้งค่าการส่งออกไฟล์ Excel (.xlsx)'
              : 'Export Transactions to Excel (.xlsx)'}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-[#71717A] tabular-nums">
              {lang === 'th'
                ? `ตรงเงื่อนไข ${filteredExportTransactions.length} รายการ`
                : `${filteredExportTransactions.length} matching rows`}
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-lg gf-tactile-light px-2.5 py-1 text-xs cursor-pointer"
            >
              {lang === 'th' ? 'เลือก All ทั้งหมด' : 'Reset to All'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Start Time */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[#71717A]">
              <label>
                {lang === 'th' ? 'วันที่เริ่มต้น (Start time)' : 'Start time'}
              </label>
              {filters.startDate ? (
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, startDate: '' }))
                  }
                  className="text-[11px] text-[#18181B] hover:underline cursor-pointer"
                >
                  All
                </button>
              ) : (
                <span className="text-[11px]">All</span>
              )}
            </div>
            <MinimalDatePicker
              value={filters.startDate}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, startDate: val }))
              }
              mode="date"
              lang={lang}
              placeholder={lang === 'th' ? 'ทั้งหมด (All)' : 'All'}
              allowClear
              clearLabel={lang === 'th' ? 'ทั้งหมด (All)' : 'All'}
              align="left"
              ariaLabel="Start time filter"
              buttonClassName="rounded-xl py-2"
            />
          </div>

          {/* End Time */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[#71717A]">
              <label>
                {lang === 'th' ? 'วันที่สิ้นสุด (End time)' : 'End time'}
              </label>
              {filters.endDate ? (
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, endDate: '' }))
                  }
                  className="text-[11px] text-[#18181B] hover:underline cursor-pointer"
                >
                  All
                </button>
              ) : (
                <span className="text-[11px]">All</span>
              )}
            </div>
            <MinimalDatePicker
              value={filters.endDate}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, endDate: val }))
              }
              mode="date"
              lang={lang}
              placeholder={lang === 'th' ? 'ทั้งหมด (All)' : 'All'}
              allowClear
              clearLabel={lang === 'th' ? 'ทั้งหมด (All)' : 'All'}
              align="right"
              ariaLabel="End time filter"
              buttonClassName="rounded-xl py-2"
            />
          </div>

          {/* Accounts */}
          <div className="space-y-1">
            <label className="block text-xs text-[#71717A]">
              {lang === 'th' ? 'บัญชี / บัตร (Accounts)' : 'Accounts'}
            </label>
            <DropdownSelect
              value={filters.accountId}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, accountId: val }))
              }
              ariaLabel="Accounts filter"
              options={[
                { value: 'all', label: lang === 'th' ? 'ทั้งหมด (All)' : 'All' },
                ...profileAccounts.map((acc) => ({
                  value: acc.id,
                  label: acc.name,
                })),
              ]}
            />
          </div>

          {/* Bill type */}
          <div className="space-y-1">
            <label className="block text-xs text-[#71717A]">
              {lang === 'th' ? 'ประเภทรายการ (Bill type)' : 'Bill type'}
            </label>
            <DropdownSelect
              value={filters.billType}
              onChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  billType: val as ExportBillType,
                }))
              }
              ariaLabel="Bill type filter"
              options={[
                { value: 'all', label: lang === 'th' ? 'ทั้งหมด (All)' : 'All' },
                {
                  value: 'expense',
                  label: lang === 'th' ? 'รายจ่าย (Expenses)' : 'Expenses',
                },
                {
                  value: 'income',
                  label: lang === 'th' ? 'รายรับ (Income)' : 'Income',
                },
                {
                  value: 'transfer',
                  label: lang === 'th' ? 'โอนย้าย (Transfer)' : 'Transfer',
                },
              ]}
            />
          </div>

          {/* Category */}
          <div className="space-y-1">
            <label className="block text-xs text-[#71717A]">
              {lang === 'th' ? 'หมวดหมู่ (Category)' : 'Category'}
            </label>
            <DropdownSelect
              value={filters.categoryId}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, categoryId: val }))
              }
              ariaLabel="Category filter"
              options={[
                { value: 'all', label: lang === 'th' ? 'ทั้งหมด (All)' : 'All' },
                ...profileCategories.map((cat) => ({
                  value: cat.id,
                  label: cat.name,
                })),
              ]}
            />
          </div>

          {/* Tags */}
          <div className="space-y-1">
            <label className="block text-xs text-[#71717A]">
              {lang === 'th' ? 'แท็ก (Tags)' : 'Tags'}
            </label>
            <DropdownSelect
              value={filters.tagId}
              onChange={(val) =>
                setFilters((prev) => ({ ...prev, tagId: val }))
              }
              ariaLabel="Tags filter"
              options={[
                { value: 'all', label: lang === 'th' ? 'ทั้งหมด (All)' : 'All' },
                ...(state.tags || []).map((tg) => ({
                  value: tg.id,
                  label: `#${tg.name}`,
                })),
              ]}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleExportExcel}
            className="rounded-xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
          >
            {lang === 'th'
              ? `ส่งออก Excel (.xlsx) · ${filteredExportTransactions.length} รายการ`
              : `Export Excel (.xlsx) · ${filteredExportTransactions.length}`}
          </button>
        </div>
      </div>

      {/* ส่วนที่ 2: Import Transactions จากไฟล์ Excel (.xlsx / .xls) หรือ CSV */}
      <div className="rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/6 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm text-[#18181B]">
              {lang === 'th'
                ? 'นำเข้าข้อมูลจากไฟล์ Excel หรือ CSV'
                : 'Import Transactions from Excel / CSV'}
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'รายการที่ไม่ได้ระบุบัญชีจะถูกคำนวณยอดรวมปกติโดยไม่ผูกกับบัตรใด ส่วนรายการที่มีบัตร หมวดหลัก หรือหมวดย่อยใหม่จะเลือกจับคู่หรือเพิ่มใหม่ได้'
                : 'Rows without an account are counted in totals without binding to any card; unmatched categories, sub-categories, or cards can be mapped or created.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasAnyProfileData && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen((prev) => !prev)}
                className="rounded-xl bg-white text-[#E11D48] ring-1 ring-[#E11D48]/20 hover:bg-rose-50 px-3.5 py-2 text-xs transition cursor-pointer"
              >
                {lang === 'th'
                  ? 'Clear Old Data (ล้างทั้งหมด)'
                  : 'Clear Old Data'}
              </button>
            )}

            <label className="inline-flex items-center rounded-xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer">
              {isParsingFile
                ? lang === 'th'
                  ? 'กำลังอ่านไฟล์...'
                  : 'Reading file...'
                : lang === 'th'
                  ? 'เลือกไฟล์ Excel / CSV'
                  : 'Choose Excel / CSV'}
              <input
                type="file"
                accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={handleSelectImportFile}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* แถบยืนยันก่อนล้างข้อมูลเก่าทั้งหมด */}
        {confirmClearOpen && (
          <div className="rounded-2xl bg-rose-50/80 ring-1 ring-rose-500/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#9F1239]">
              {lang === 'th'
                ? `ยืนยันล้างข้อมูลเก่าทั้งหมดของโปรไฟล์ "${activeProfile.name}" (รายการ ${profileTransactions.length}, บัญชี/บัตร ${profileAccounts.length}, หมวดหมู่, หมวดย่อย, งบประมาณและเป้าหมาย ${profileBudgets.length}) ใช่ไหมครับ?`
                : `Clear ALL data in "${activeProfile.name}" (${profileTransactions.length} transactions, ${profileAccounts.length} cards/accounts, categories, sub-categories, and ${profileBudgets.length} budgets/targets)?`}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-xl bg-white px-3 py-1.5 text-xs text-[#52525B] ring-1 ring-[#18181B]/10 hover:text-[#18181B] cursor-pointer"
              >
                {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleClearAllProfileData}
                className="rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white px-3.5 py-1.5 text-xs transition cursor-pointer"
              >
                {lang === 'th' ? 'ยืนยันล้างทั้งหมด' : 'Confirm Clear All'}
              </button>
            </div>
          </div>
        )}

        {/* แสดงพรีวิวสรุปก่อนกดยืนยันนำเข้าจริง */}
        {parsedImport && (
          <div className="rounded-2xl bg-white ring-1 ring-[#18181B]/10 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#18181B]">
                <span className="text-[#71717A]">
                  {lang === 'th' ? 'ไฟล์ที่เลือก:' : 'Selected file:'}{' '}
                </span>
                <span>{pendingFileName}</span>
              </div>
              <span className="text-xs text-[#71717A] tabular-nums">
                {parsedImport.summary.dateMin} → {parsedImport.summary.dateMax}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
              <div className="rounded-xl bg-[#F7F7F6] px-3 py-2">
                <div className="text-[#71717A]">
                  {lang === 'th' ? 'ทั้งหมดในไฟล์' : 'Total Rows'}
                </div>
                <div className="text-sm text-[#18181B] mt-0.5">
                  {parsedImport.summary.total}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F6] px-3 py-2">
                <div className="text-[#71717A]">
                  {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
                </div>
                <div className="text-sm text-[#18181B] mt-0.5">
                  {parsedImport.summary.expenses}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F6] px-3 py-2">
                <div className="text-[#71717A]">
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </div>
                <div className="text-sm text-[#18181B] mt-0.5">
                  {parsedImport.summary.income}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F7F6] px-3 py-2">
                <div className="text-[#71717A]">
                  {lang === 'th' ? 'โอนย้าย' : 'Transfers'}
                </div>
                <div className="text-sm text-[#18181B] mt-0.5">
                  {parsedImport.summary.transfers}
                </div>
              </div>
            </div>

            {/* ตัวเลือกโหมดการนำเข้า */}
            <div className="rounded-xl bg-[#F7F7F6] p-3 space-y-2.5">
              <div className="text-xs text-[#18181B]">
                {lang === 'th'
                  ? 'รูปแบบการจัดการข้อมูลเดิมก่อนนำเข้า:'
                  : 'How to handle existing data:'}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('skip_duplicates')}
                  className={`rounded-xl p-3 text-left transition cursor-pointer ring-1 ${
                    importMode === 'skip_duplicates'
                      ? 'bg-[#18181B] text-white ring-[#18181B]'
                      : 'bg-white text-[#18181B] ring-[#18181B]/10 hover:bg-[#FAFAFA]'
                  }`}
                >
                  <div className="text-xs font-medium">
                    {lang === 'th'
                      ? 'Replace (ไม่นับรายการซ้ำ)'
                      : 'Replace (Skip duplicates)'}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 tabular-nums ${
                      importMode === 'skip_duplicates'
                        ? 'text-white/75'
                        : 'text-[#71717A]'
                    }`}
                  >
                    {lang === 'th'
                      ? `นำเข้าใหม่ ${duplicatePreview.newRows.length} รายการ · ข้ามซ้ำ ${duplicatePreview.duplicateCount}`
                      : `Import ${duplicatePreview.newRows.length} new · Skip ${duplicatePreview.duplicateCount} duplicates`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setImportMode('empty_and_replace')}
                  className={`rounded-xl p-3 text-left transition cursor-pointer ring-1 ${
                    importMode === 'empty_and_replace'
                      ? 'bg-[#E11D48] text-white ring-[#E11D48]'
                      : 'bg-white text-[#18181B] ring-[#18181B]/10 hover:bg-rose-50/60'
                  }`}
                >
                  <div className="text-xs font-medium">
                    {lang === 'th'
                      ? 'Empty & Import (ล้างเก่าทั้งหมด)'
                      : 'Empty & Import (Clear all first)'}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 tabular-nums ${
                      importMode === 'empty_and_replace'
                        ? 'text-white/80'
                        : 'text-[#71717A]'
                    }`}
                  >
                    {lang === 'th'
                      ? `ล้างรายการ บัตร หมวดหลัก/ย่อย งบ/เป้าเดิม แล้วนำเข้าใหม่ ${parsedImport.rows.length} รายการ`
                      : `Clear all old data, import all ${parsedImport.rows.length} rows`}
                  </div>
                </button>
              </div>
            </div>

            {parsedImport.summary.missingAccountCount > 0 && (
              <div className="rounded-xl bg-[#F7F7F6] px-3.5 py-2.5 text-xs text-[#52525B]">
                {lang === 'th'
                  ? `• มี ${parsedImport.summary.missingAccountCount} รายการที่ไม่ได้ระบุบัญชีในไฟล์: ระบบจะคำนวณยอดรวมปกติโดยไม่ผูกกับบัตรหรือบัญชีใด`
                  : `• ${parsedImport.summary.missingAccountCount} rows have no account specified: counted in totals without binding to any card or account.`}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={updateBalancesOnImport}
                onChange={(e) => setUpdateBalancesOnImport(e.target.checked)}
                className="h-4 w-4 accent-[#18181B] cursor-pointer"
              />
              <span>
                {lang === 'th'
                  ? 'อัปเดตยอดคงเหลือในบัตร/บัญชีเฉพาะรายการที่ผูกบัญชีไว้'
                  : 'Update card/account balances for bound transactions'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setParsedImport(null);
                  setPendingFileName('');
                }}
                className="rounded-xl px-3.5 py-2 text-xs text-[#71717A] hover:text-[#18181B] hover:bg-[#18181B]/5 transition cursor-pointer"
              >
                {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={effectiveRowsToImport.length === 0}
                onClick={handleClickConfirmImport}
                className={`rounded-xl px-4 py-2 text-xs transition ${
                  effectiveRowsToImport.length === 0
                    ? 'bg-[#E4E4E7] text-[#A1A1AA] cursor-not-allowed'
                    : 'gf-tactile-dark cursor-pointer'
                }`}
              >
                {effectiveRowsToImport.length === 0
                  ? lang === 'th'
                    ? 'ไม่มีรายการใหม่ (ซ้ำทั้งหมด)'
                    : 'No new rows (all duplicates)'
                  : importMode === 'empty_and_replace'
                    ? lang === 'th'
                      ? `ล้างข้อมูลเก่าและนำเข้า ${effectiveRowsToImport.length} รายการ`
                      : `Empty & Import (${effectiveRowsToImport.length} rows)`
                    : lang === 'th'
                      ? `ยืนยันนำเข้า ${effectiveRowsToImport.length} รายการใหม่`
                      : `Confirm Import (${effectiveRowsToImport.length} new rows)`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pop-up เทียบ/จับคู่/แก้ชื่อหมวดหมู่หลัก หมวดหมู่ย่อย และบัตรก่อน Replace CSV */}
      <ImportReconcileModal
        open={reconcileOpen}
        lang={lang}
        unmatchedCategories={unmatchedItems.unmatchedCategories}
        unmatchedSubcategories={unmatchedItems.unmatchedSubcategories}
        unmatchedAccounts={unmatchedItems.unmatchedAccounts}
        existingCategories={profileCategories}
        existingSubcategories={profileSubcategories}
        existingAccounts={profileAccounts}
        onClose={() => setReconcileOpen(false)}
        onConfirmReconcile={(mappings) => executeImportWithMappings(mappings)}
      />
    </div>
  );
};