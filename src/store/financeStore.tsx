import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BehaviorTag,
  BillingCycle,
  BudgetTarget,
  DebtItem,
  EstimateSubItem,
  FinanceAccount,
  FinanceCategory,
  FinanceProfile,
  FinanceState,
  FinanceSubCategory,
  FinanceTransaction,
  InsuranceItem,
  LanguageCode,
  MonthlyEstimateGroup,
  OverallBudgetConfig,
  SavingsPlanDeposit,
  SavingsPlanItem,
  SavingsPlanStatus,
  SinkingFundItem,
  SinkingFundStatus,
  SubscriptionItem,
} from '../types/finance';
import { PresetCategoryTemplate } from '../data/presetCategories';
import { CALENDAR_COLORS_UPDATED_EVENT } from '../utils/calendarColors';
import { convertCurrencyAmount } from '../utils/financeCalc';
import {
  createSeedFinanceState,
  getCurrentYearMonth,
  getTodayDateString,
} from './seedData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { migrateDataUrlToCloudStorage } from '../lib/cloudStorage';
import {
  enqueuePendingTxOp,
  getPendingTxOpsForUser,
  loadLocalSyncMeta,
  loadLocalWorkspaceFromIdb,
  saveLocalSyncMeta,
  saveLocalWorkspaceToIdb,
} from '../lib/localDb';
import {
  applyCloudThemeColors,
  applyPendingOpsOverTransactions,
  CloudBackupSummary,
  collectLocalThemeColors,
  ensureDailyCloudBackup,
  fetchAllCloudTransactions,
  fetchLegacyMonolithicState,
  flushPendingTxOps,
  listCloudBackups,
  pushWorkspaceToCloud,
  restoreCloudBackup,
  syncTransactionDelete,
  syncTransactionUpsert,
  WorkspaceCloudPayload,
} from '../lib/cloudSync';

const LEGACY_STORAGE_KEY = 'grace_finance_state_v1';
const LEGACY_SUBCAT_STORAGE_KEY = 'grace_finance_subcategories_v1';
const GUEST_LANG_KEY = 'grace_finance_guest_lang_v1';

// Storage keys สำหรับรูป Profile Photo, Cutout PNG ข้างอีเมล, Big Floating Avatar และคำอธิบายโปรไฟล์
const AVATARS_KEY = 'grace_finance_profile_avatars_v1';
const CUTOUTS_KEY = 'grace_finance_cutout_avatars_v1';
const BIG_AVATARS_KEY = 'grace_finance_big_floating_avatars_v1';
const DESCRIPTIONS_KEY = 'grace_finance_profile_descriptions_v1';
const PIE3D_COLORS_UPDATED_EVENT = 'gf-pie3d-colors-updated';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readStringMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeStringMap(key: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function getUserStorageKey(userId: string): string {
  return `grace_finance_state_user_${userId}`;
}

function getUserBackupStorageKey(userId: string): string {
  return `grace_finance_state_backup_${userId}`;
}

function getUserUpdatedAtKey(userId: string): string {
  return `grace_finance_state_updated_at_${userId}`;
}

function loadLocalUpdatedAt(userId: string): string | null {
  try {
    return localStorage.getItem(getUserUpdatedAtKey(userId));
  } catch {
    return null;
  }
}

function saveLocalUpdatedAt(userId: string, iso: string): void {
  try {
    localStorage.setItem(getUserUpdatedAtKey(userId), iso);
  } catch {
    // ignore storage errors
  }
}

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function loadGuestLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(GUEST_LANG_KEY);
    return saved === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

function loadLegacySubCategories(): FinanceSubCategory[] {
  try {
    const raw = localStorage.getItem(LEGACY_SUBCAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FinanceSubCategory[]) : [];
  } catch {
    return [];
  }
}

function hydrateWithSubCategories(base: FinanceState): FinanceState {
  const withArrays: FinanceState = {
    ...base,
    overallBudgets: Array.isArray(base.overallBudgets) ? base.overallBudgets : [],
    savingsPlans: Array.isArray(base.savingsPlans) ? base.savingsPlans : [],
    debts: Array.isArray(base.debts) ? base.debts : [],
    subscriptions: Array.isArray(base.subscriptions) ? base.subscriptions : [],
    sinkingFunds: Array.isArray(base.sinkingFunds) ? base.sinkingFunds : [],
    insurances: Array.isArray(base.insurances) ? base.insurances : [],
    transactions: Array.isArray(base.transactions) ? base.transactions : [],
  };

  if (
    Array.isArray(withArrays.subCategories) &&
    withArrays.subCategories.length > 0
  ) {
    return withArrays;
  }
  const legacySubs = loadLegacySubCategories();
  return {
    ...withArrays,
    subCategories: legacySubs,
  };
}

function isDefaultOrEmptySeedState(
  st: FinanceState | undefined | null
): boolean {
  if (!st || !Array.isArray(st.profiles) || st.profiles.length === 0) {
    return true;
  }
  const hasAnyTx = Array.isArray(st.transactions) && st.transactions.length > 0;
  if (hasAnyTx) return false;

  const hasCustomProfile = st.profiles.some(
    (p) => p.id !== 'prof-personal' && p.id !== 'guest-unknown'
  );
  if (hasCustomProfile) return false;

  const hasCommitments =
    (st.debts?.length ?? 0) > 0 ||
    (st.subscriptions?.length ?? 0) > 0 ||
    (st.sinkingFunds?.length ?? 0) > 0 ||
    (st.insurances?.length ?? 0) > 0 ||
    (st.savingsPlans?.length ?? 0) > 0;
  if (hasCommitments) return false;

  return true;
}

/**
 * นำรูป Profile / Cutout PNG / Big Floating Avatar (URL สั้นจาก Storage) จาก Cloud ลง localStorage
 * และแจ้งให้ UI ทุกจุดอัปเดตทันที
 */
function syncRemoteMediaToLocalStorage(profiles: FinanceProfile[]): void {
  const nextAvatars = { ...readStringMap(AVATARS_KEY) };
  const nextCutouts = { ...readStringMap(CUTOUTS_KEY) };
  const nextBigAvatars = { ...readStringMap(BIG_AVATARS_KEY) };
  const nextDescs = { ...readStringMap(DESCRIPTIONS_KEY) };

  let avatarChanged = false;
  let cutoutChanged = false;
  let bigChanged = false;
  let descChanged = false;

  for (const prof of profiles) {
    if (prof.avatarUrl !== undefined) {
      if (prof.avatarUrl) {
        if (nextAvatars[prof.id] !== prof.avatarUrl) {
          nextAvatars[prof.id] = prof.avatarUrl;
          avatarChanged = true;
        }
      } else if (prof.id in nextAvatars) {
        delete nextAvatars[prof.id];
        avatarChanged = true;
      }
    }

    if (prof.cutoutAvatarUrl !== undefined) {
      if (prof.cutoutAvatarUrl) {
        if (nextCutouts[prof.id] !== prof.cutoutAvatarUrl) {
          nextCutouts[prof.id] = prof.cutoutAvatarUrl;
          cutoutChanged = true;
        }
      } else if (prof.id in nextCutouts) {
        delete nextCutouts[prof.id];
        cutoutChanged = true;
      }
    }

    if (prof.bigFloatingAvatarUrl !== undefined) {
      if (prof.bigFloatingAvatarUrl) {
        if (nextBigAvatars[prof.id] !== prof.bigFloatingAvatarUrl) {
          nextBigAvatars[prof.id] = prof.bigFloatingAvatarUrl;
          bigChanged = true;
        }
      } else if (prof.id in nextBigAvatars) {
        delete nextBigAvatars[prof.id];
        bigChanged = true;
      }
    }

    if (prof.subtitle !== undefined) {
      if (prof.subtitle) {
        if (nextDescs[prof.id] !== prof.subtitle) {
          nextDescs[prof.id] = prof.subtitle;
          descChanged = true;
        }
      } else if (prof.id in nextDescs) {
        delete nextDescs[prof.id];
        descChanged = true;
      }
    }
  }

  if (avatarChanged) {
    writeStringMap(AVATARS_KEY, nextAvatars);
    window.dispatchEvent(new Event('gf-profile-avatars-updated'));
  }
  if (cutoutChanged) {
    writeStringMap(CUTOUTS_KEY, nextCutouts);
    window.dispatchEvent(new Event('gf-cutout-avatars-updated'));
  }
  if (bigChanged) {
    writeStringMap(BIG_AVATARS_KEY, nextBigAvatars);
    window.dispatchEvent(new Event('gf-big-avatars-updated'));
  }
  if (descChanged) {
    writeStringMap(DESCRIPTIONS_KEY, nextDescs);
  }
}

/**
 * บีบอัดและย้ายรูปโปรไฟล์ที่ยังค้างเป็น Base64 ใน localStorage ขึ้น Supabase Storage
 * เพื่อลดขนาด localStorage บน iPhone/iPad และซิงก์รูปข้ามเครื่องได้จริง
 */
async function migrateLocalProfileMapsToCloud(
  userId: string,
  profiles: FinanceProfile[]
): Promise<FinanceProfile[]> {
  const localAvatars = { ...readStringMap(AVATARS_KEY) };
  const localCutouts = { ...readStringMap(CUTOUTS_KEY) };
  const localBigAvatars = { ...readStringMap(BIG_AVATARS_KEY) };
  const localDescs = readStringMap(DESCRIPTIONS_KEY);

  let avatarDirty = false;
  let cutoutDirty = false;
  let bigDirty = false;

  const updatedProfiles = await Promise.all(
    profiles.map(async (prof) => {
      let avatarUrl = prof.avatarUrl ?? localAvatars[prof.id];
      let cutoutAvatarUrl = prof.cutoutAvatarUrl ?? localCutouts[prof.id];
      let bigFloatingAvatarUrl =
        prof.bigFloatingAvatarUrl ?? localBigAvatars[prof.id];
      const subtitle = prof.subtitle ?? localDescs[prof.id];

      if (avatarUrl && avatarUrl.startsWith('data:image/')) {
        avatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: avatarUrl,
          folder: 'avatars',
          preset: 'avatar',
          fixedName: `${prof.id}_avatar`,
        });
        localAvatars[prof.id] = avatarUrl;
        avatarDirty = true;
      }

      if (cutoutAvatarUrl && cutoutAvatarUrl.startsWith('data:image/')) {
        cutoutAvatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: cutoutAvatarUrl,
          folder: 'cutouts',
          preset: 'cutout',
          fixedName: `${prof.id}_cutout`,
        });
        localCutouts[prof.id] = cutoutAvatarUrl;
        cutoutDirty = true;
      }

      if (
        bigFloatingAvatarUrl &&
        bigFloatingAvatarUrl.startsWith('data:image/')
      ) {
        bigFloatingAvatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: bigFloatingAvatarUrl,
          folder: 'big-avatars',
          preset: 'big_avatar',
          fixedName: `${prof.id}_big`,
        });
        localBigAvatars[prof.id] = bigFloatingAvatarUrl;
        bigDirty = true;
      }

      return {
        ...prof,
        avatarUrl,
        cutoutAvatarUrl,
        bigFloatingAvatarUrl,
        subtitle,
      };
    })
  );

  if (avatarDirty) {
    writeStringMap(AVATARS_KEY, localAvatars);
    window.dispatchEvent(new Event('gf-profile-avatars-updated'));
  }
  if (cutoutDirty) {
    writeStringMap(CUTOUTS_KEY, localCutouts);
    window.dispatchEvent(new Event('gf-cutout-avatars-updated'));
  }
  if (bigDirty) {
    writeStringMap(BIG_AVATARS_KEY, localBigAvatars);
    window.dispatchEvent(new Event('gf-big-avatars-updated'));
  }

  return updatedProfiles;
}

function createGuestEmptyState(
  lang: LanguageCode = loadGuestLanguage()
): FinanceState {
  const guestProfile: FinanceProfile = {
    id: 'guest-unknown',
    name: lang === 'th' ? 'ยังไม่ทราบผู้ใช้งาน' : 'Unknown User',
    subtitle:
      lang === 'th'
        ? 'ยังไม่ได้เข้าสู่ระบบ · ยังไม่ได้บันทึกข้อมูล'
        : 'Not signed in · No saved data',
    baseCurrency: 'THB',
    language: lang,
    carryOverEnabled: false,
  };

  return {
    activeProfileId: guestProfile.id,
    profiles: [guestProfile],
    accounts: [],
    categories: [],
    subCategories: [],
    tags: [],
    transactions: [],
    budgets: [],
    overallBudgets: [],
    savingsPlans: [],
    estimates: [],
    debts: [],
    subscriptions: [],
    sinkingFunds: [],
    insurances: [],
    exchangeRatesToTHB: {
      THB: 1,
      USD: 35.5,
      EUR: 38.2,
      GBP: 44.8,
      JPY: 0.24,
    },
  };
}

function loadLegacyLocalStorageFallback(userId: string): FinanceState {
  try {
    const keysToTry = [
      getUserStorageKey(userId),
      getUserBackupStorageKey(userId),
      LEGACY_STORAGE_KEY,
    ];

    let firstValid: FinanceState | null = null;

    for (const k of keysToTry) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as FinanceState;
      if (
        parsed &&
        Array.isArray(parsed.profiles) &&
        parsed.profiles.length > 0
      ) {
        const hydrated = hydrateWithSubCategories({
          ...createSeedFinanceState(),
          ...parsed,
        });
        if (!firstValid) firstValid = hydrated;
        if (!isDefaultOrEmptySeedState(hydrated)) {
          return hydrated;
        }
      }
    }

    if (firstValid) return firstValid;
  } catch {
    // ignore storage errors
  }
  return hydrateWithSubCategories(createSeedFinanceState());
}

/**
 * เคลียร์คีย์เก่าขนาดใหญ่ใน localStorage หลังจากย้ายไปเก็บใน IndexedDB เรียบร้อยแล้ว
 * เพื่อไม่ให้ Safari iOS ติด QuotaExceededError อีกต่อไป
 */
function cleanupBloatedLocalStorageKeys(userId: string): void {
  try {
    const keys = [
      getUserStorageKey(userId),
      getUserBackupStorageKey(userId),
      LEGACY_STORAGE_KEY,
    ];
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (raw && raw.length > 500_000) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

function buildTxMap(list: FinanceTransaction[]): Map<string, FinanceTransaction> {
  const map = new Map<string, FinanceTransaction>();
  for (const tx of list) {
    map.set(tx.id, tx);
  }
  return map;
}

function roundMoney2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function advanceIsoDateByCycle(isoDate: string, cycle: BillingCycle): string {
  const parts = (isoDate || getTodayDateString()).split('-');
  if (parts.length !== 3) return isoDate || getTodayDateString();
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const dt = new Date(y, m, d);
  if (Number.isNaN(dt.getTime())) return isoDate;

  if (cycle === 'weekly') {
    dt.setDate(dt.getDate() + 7);
  } else if (cycle === 'quarterly') {
    dt.setMonth(dt.getMonth() + 3);
  } else if (cycle === 'yearly') {
    dt.setFullYear(dt.getFullYear() + 1);
  } else {
    dt.setMonth(dt.getMonth() + 1);
  }

  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function resolveDeltaForAccount(
  acc: FinanceAccount,
  tx: FinanceTransaction,
  baseCurrency: string,
  ratesToTHB: Record<string, number>
): number {
  const accCur = (acc.currency || baseCurrency).toUpperCase();
  const txCur = (tx.currency || baseCurrency).toUpperCase();
  const baseCur = (baseCurrency || 'THB').toUpperCase();

  if (accCur === txCur) {
    return roundMoney2(tx.amount);
  }
  if (accCur === baseCur) {
    return roundMoney2(tx.baseAmount);
  }
  return roundMoney2(
    convertCurrencyAmount(tx.baseAmount, baseCur, accCur, ratesToTHB)
  );
}

function applyAccountDelta(
  accounts: FinanceAccount[],
  tx: FinanceTransaction,
  direction: 1 | -1,
  baseCurrency: string,
  ratesToTHB: Record<string, number>
): FinanceAccount[] {
  return accounts.map((acc) => {
    if (tx.type === 'income' && acc.id === tx.accountId) {
      const delta = resolveDeltaForAccount(acc, tx, baseCurrency, ratesToTHB);
      const nextBal =
        acc.kind === 'credit_card'
          ? roundMoney2(acc.balance - direction * delta)
          : roundMoney2(acc.balance + direction * delta);
      return { ...acc, balance: nextBal };
    }
    if (tx.type === 'expense' && acc.id === tx.accountId) {
      const delta = resolveDeltaForAccount(acc, tx, baseCurrency, ratesToTHB);
      const nextBal =
        acc.kind === 'credit_card'
          ? roundMoney2(acc.balance + direction * delta)
          : roundMoney2(acc.balance - direction * delta);
      return { ...acc, balance: nextBal };
    }
    if (tx.type === 'transfer') {
      if (acc.id === tx.accountId) {
        const outDelta = resolveDeltaForAccount(
          acc,
          tx,
          baseCurrency,
          ratesToTHB
        );
        return {
          ...acc,
          balance: roundMoney2(acc.balance - direction * outDelta),
        };
      }
      if (tx.toAccountId && acc.id === tx.toAccountId) {
        const inDelta = resolveDeltaForAccount(
          acc,
          tx,
          baseCurrency,
          ratesToTHB
        );
        return {
          ...acc,
          balance: roundMoney2(acc.balance + direction * inDelta),
        };
      }
    }
    return acc;
  });
}

function applySavingsDepositToAccounts(
  accounts: FinanceAccount[],
  accountId: string | undefined,
  depositAmount: number,
  planCurrency: string,
  direction: 1 | -1,
  ratesToTHB: Record<string, number>
): FinanceAccount[] {
  if (!accountId || !Number.isFinite(depositAmount) || depositAmount <= 0) {
    return accounts;
  }
  return accounts.map((acc) => {
    if (acc.id !== accountId) return acc;
    const accCur = (acc.currency || planCurrency).toUpperCase();
    const srcCur = (planCurrency || accCur).toUpperCase();
    const converted =
      accCur === srcCur
        ? roundMoney2(depositAmount)
        : roundMoney2(
            convertCurrencyAmount(depositAmount, srcCur, accCur, ratesToTHB)
          );
    const nextBal =
      acc.kind === 'credit_card'
        ? roundMoney2(acc.balance - direction * converted)
        : roundMoney2(acc.balance + direction * converted);
    return { ...acc, balance: nextBal };
  });
}

export interface SyncNowResult {
  ok: boolean;
  action?: 'pushed' | 'pulled' | 'up_to_date';
  error?: string;
}

interface FinanceProviderProps {
  authUserId?: string | null;
  children: React.ReactNode;
}

interface FinanceContextValue {
  state: FinanceState;
  activeProfile: FinanceProfile;
  authUserId: string | null;
  isAuthenticated: boolean;
  selectedYearMonth: string;
  setSelectedYearMonth: (ym: string) => void;
  cloudStatus: 'local' | 'syncing' | 'synced' | 'error';
  cloudError: string | null;
  lastSyncAt: string | null;
  pendingSyncCount: number;
  syncNow: (mode?: 'auto' | 'push' | 'pull') => Promise<SyncNowResult>;
  listBackups: () => Promise<CloudBackupSummary[]>;
  restoreBackup: (
    backupId: string
  ) => Promise<{ ok: boolean; error?: string }>;

  // Profile actions
  switchProfile: (profileId: string) => void;
  addProfile: (name: string, baseCurrency?: string, subtitle?: string) => void;
  updateProfile: (profileId: string, patch: Partial<FinanceProfile>) => void;
  deleteProfile: (profileId: string) => void;
  setLanguage: (lang: LanguageCode) => void;
  setBaseCurrency: (currency: string) => void;
  setCarryOverEnabled: (enabled: boolean) => void;
  setExchangeRate: (currency: string, rateToTHB: number) => void;

  // Account & card actions
  addAccount: (account: Omit<FinanceAccount, 'id' | 'profileId'>) => void;
  updateAccount: (accountId: string, patch: Partial<FinanceAccount>) => void;
  deleteAccount: (accountId: string) => void;

  // Category, Sub-category & Tag actions
  addCategory: (
    category: Omit<FinanceCategory, 'id' | 'profileId'> & { profileId?: string }
  ) => FinanceCategory;
  updateCategory: (
    categoryId: string,
    patch: Partial<Omit<FinanceCategory, 'id'>>
  ) => void;
  deleteCategory: (categoryId: string) => void;
  toggleCategoryInUse: (categoryId: string, nextInUse?: boolean) => void;
  activatePresetCategory: (preset: PresetCategoryTemplate) => string;
  reorderCategories: (
    orderedIds: string[],
    kindScope?: 'income' | 'expense'
  ) => void;
  deleteUnusedCategories: (kindScope?: 'income' | 'expense') => void;

  addSubCategory: (
    sub: Omit<FinanceSubCategory, 'id' | 'profileId'> & { profileId?: string }
  ) => FinanceSubCategory;
  updateSubCategory: (
    subId: string,
    patch: Partial<Omit<FinanceSubCategory, 'id'>>
  ) => void;
  deleteSubCategory: (subId: string) => void;

  addTag: (name: string, color?: string) => void;
  deleteTag: (tagId: string) => void;

  // Transaction actions
  addTransaction: (
    tx: Omit<
      FinanceTransaction,
      'id' | 'profileId' | 'baseAmount' | 'exchangeRateToBase' | 'createdAt'
    > & {
      date?: string;
      exchangeRateToBase?: number;
      baseAmount?: number;
      createdAt?: string;
    }
  ) => void;
  updateTransaction: (
    txId: string,
    patch: Partial<Omit<FinanceTransaction, 'id' | 'profileId'>>
  ) => void;
  deleteTransaction: (txId: string) => void;

  // Budget & target actions
  setOverallBudget: (kind: 'expense' | 'income', monthlyAmount: number) => void;
  addBudget: (budget: Omit<BudgetTarget, 'id' | 'profileId'>) => void;
  upsertBudget: (
    budget: Omit<BudgetTarget, 'id' | 'profileId'> & { id?: string }
  ) => void;
  updateBudget: (budgetId: string, patch: Partial<BudgetTarget>) => void;
  deleteBudget: (budgetId: string) => void;

  // Savings plan actions
  addSavingsPlan: (
    plan: Omit<
      SavingsPlanItem,
      'id' | 'profileId' | 'savedAmount' | 'status' | 'deposits' | 'createdAt'
    > & {
      savedAmount?: number;
      status?: SavingsPlanStatus;
      deposits?: SavingsPlanDeposit[];
    }
  ) => SavingsPlanItem;
  updateSavingsPlan: (
    planId: string,
    patch: Partial<Omit<SavingsPlanItem, 'id' | 'profileId'>>
  ) => void;
  deleteSavingsPlan: (planId: string) => void;
  recordSavingsDeposit: (
    planId: string,
    input: {
      amount: number;
      date?: string;
      installmentIndex?: number;
      accountId?: string;
      note?: string;
    }
  ) => void;
  toggleSavingsInstallment: (
    planId: string,
    installmentIndex: number,
    amount: number,
    accountId?: string,
    date?: string
  ) => void;

  // Debt, Subscription, Sinking Fund & Insurance actions (Plans & Bills)
  addDebt: (
    debt: Omit<DebtItem, 'id' | 'profileId' | 'createdAt'> & {
      createdAt?: string;
    }
  ) => void;
  updateDebt: (
    debtId: string,
    patch: Partial<Omit<DebtItem, 'id' | 'profileId'>>
  ) => void;
  deleteDebt: (debtId: string) => void;
  recordDebtPayment: {
    (
      debtId: string,
      options?: {
        amount?: number;
        accountId?: string;
        categoryId?: string;
        date?: string;
        note?: string;
        createTransaction?: boolean;
      }
    ): void;
    (
      debtId: string,
      amount: number,
      accountId?: string,
      date?: string,
      note?: string
    ): void;
  };

  addSubscription: (
    sub: Omit<SubscriptionItem, 'id' | 'profileId' | 'createdAt'> & {
      createdAt?: string;
    }
  ) => void;
  updateSubscription: (
    subId: string,
    patch: Partial<Omit<SubscriptionItem, 'id' | 'profileId'>>
  ) => void;
  deleteSubscription: (subId: string) => void;
  recordSubscriptionPayment: {
    (
      subId: string,
      options?: {
        amount?: number;
        accountId?: string;
        categoryId?: string;
        date?: string;
        note?: string;
        createTransaction?: boolean;
      }
    ): void;
    (subId: string, accountId?: string, date?: string, note?: string): void;
  };

  addSinkingFund: (
    fund: Omit<SinkingFundItem, 'id' | 'profileId' | 'createdAt'> & {
      savedAmount?: number;
      status?: SinkingFundStatus;
      createdAt?: string;
    }
  ) => void;
  updateSinkingFund: (
    fundId: string,
    patch: Partial<Omit<SinkingFundItem, 'id' | 'profileId'>>
  ) => void;
  deleteSinkingFund: (fundId: string) => void;
  contributeSinkingFund: {
    (
      fundId: string,
      options: {
        amount: number;
        fromAccountId?: string;
        toAccountId?: string;
        accountId?: string;
        createTransfer?: boolean;
        date?: string;
        note?: string;
      }
    ): void;
    (
      fundId: string,
      amount: number,
      fromAccountId?: string,
      toAccountId?: string,
      date?: string
    ): void;
  };
  spendFromSinkingFund: {
    (
      fundId: string,
      options: {
        amount: number;
        accountId?: string;
        categoryId?: string;
        date?: string;
        note?: string;
        createExpense?: boolean;
      }
    ): void;
    (
      fundId: string,
      amount: number,
      accountId?: string,
      categoryId?: string,
      date?: string
    ): void;
  };

  addInsurance: (
    ins: Omit<InsuranceItem, 'id' | 'profileId' | 'createdAt'> & {
      createdAt?: string;
    }
  ) => void;
  updateInsurance: (
    insId: string,
    patch: Partial<Omit<InsuranceItem, 'id' | 'profileId'>>
  ) => void;
  deleteInsurance: (insId: string) => void;
  recordInsurancePayment: {
    (
      insId: string,
      options?: {
        amount?: number;
        accountId?: string;
        categoryId?: string;
        date?: string;
        cashValueIncrement?: number;
        note?: string;
        createTransaction?: boolean;
      }
    ): void;
    (insId: string, accountId?: string, date?: string, note?: string): void;
  };

  // Monthly estimate actions
  addEstimateGroup: (title: string, kind: 'income' | 'expense') => void;
  deleteEstimateGroup: (groupId: string) => void;
  addEstimateItem: (groupId: string, label: string, amount: number) => void;
  updateEstimateItem: (
    groupId: string,
    itemId: string,
    patch: Partial<EstimateSubItem>
  ) => void;
  deleteEstimateItem: (groupId: string, itemId: string) => void;

  // Import / Export / Reset
  exportStateJson: () => string;
  importStateJson: (jsonText: string) => { ok: boolean; error?: string };
  resetDemoData: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<FinanceProviderProps> = ({
  authUserId = null,
  children,
}) => {
  const isAuthenticated = Boolean(authUserId);
  const [state, setState] = useState<FinanceState>(() =>
    authUserId
      ? loadLegacyLocalStorageFallback(authUserId)
      : createGuestEmptyState()
  );
  const [selectedYearMonth, setSelectedYearMonth] =
    useState<string>(getCurrentYearMonth);
  const [cloudStatus, setCloudStatus] = useState<
    'local' | 'syncing' | 'synced' | 'error'
  >('local');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() =>
    authUserId ? loadLocalUpdatedAt(authUserId) : null
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [themeSyncTick, setThemeSyncTick] = useState<number>(0);

  const stateRef = useRef<FinanceState>(state);
  const prevTransactionsMapRef = useRef(buildTxMap(state.transactions));
  const prevWorkspaceFingerprintRef = useRef<string>('');
  const hydratedUserRef = useRef<string | null>(null);
  const isApplyingExternalRef = useRef<boolean>(false);
  const isApplyingCloudThemeRef = useRef<boolean>(false);
  const workspaceSyncTimerRef = useRef<number | null>(null);
  const workspaceWriteQueueRef = useRef(Promise.resolve<unknown>(undefined));
  const lastSyncAtRef = useRef<string | null>(
    authUserId ? loadLocalUpdatedAt(authUserId) : null
  );
  const lastFocusPullMsRef = useRef<number>(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const computeWorkspaceFingerprint = useCallback((st: FinanceState): string => {
    const { transactions: _omit, ...rest } = st;
    try {
      return JSON.stringify(rest);
    } catch {
      return String(Date.now());
    }
  }, []);

  const refreshPendingCount = useCallback(async (userId: string | null) => {
    if (!userId) {
      setPendingSyncCount(0);
      return;
    }
    const list = await getPendingTxOpsForUser(userId);
    setPendingSyncCount(list.length);
  }, []);

  const commitExternalState = useCallback(
    (userId: string, nextState: FinanceState, syncTs?: string) => {
      const hydrated = hydrateWithSubCategories(nextState);
      syncRemoteMediaToLocalStorage(hydrated.profiles);

      isApplyingExternalRef.current = true;
      prevTransactionsMapRef.current = buildTxMap(hydrated.transactions);
      prevWorkspaceFingerprintRef.current =
        computeWorkspaceFingerprint(hydrated);
      stateRef.current = hydrated;
      setState(hydrated);

      void saveLocalWorkspaceToIdb(userId, hydrated);

      if (syncTs) {
        lastSyncAtRef.current = syncTs;
        setLastSyncAt(syncTs);
        saveLocalUpdatedAt(userId, syncTs);
      }
    },
    [computeWorkspaceFingerprint]
  );

  const enqueueWorkspacePush = useCallback(
    (userId: string, targetState: FinanceState, updatedAtIso: string) => {
      const task = workspaceWriteQueueRef.current.then(() =>
        pushWorkspaceToCloud(userId, targetState, updatedAtIso)
      );
      workspaceWriteQueueRef.current = task.catch(() => {});
      return task;
    },
    []
  );

  const enqueueAndFlushAllTransactions = useCallback(
    async (userId: string, txs: FinanceTransaction[]) => {
      for (const tx of txs) {
        await enqueuePendingTxOp(userId, 'upsert', tx);
      }
      await refreshPendingCount(userId);
      const res = await flushPendingTxOps(userId);
      await refreshPendingCount(userId);
      return res;
    },
    [refreshPendingCount]
  );

  // ดักฟังเมื่อผู้ใช้เปลี่ยนสีกราฟ สีปฏิทิน หรือสี 3D Pie เพื่อสั่งซิงก์ Workspace ขึ้น Cloud อัตโนมัติ
  useEffect(() => {
    if (!authUserId) return;
    const handleThemeColorUpdated = () => {
      if (isApplyingCloudThemeRef.current) return;
      if (hydratedUserRef.current !== authUserId) return;
      saveLocalUpdatedAt(authUserId, new Date().toISOString());
      setThemeSyncTick((t) => t + 1);
    };

    window.addEventListener(
      'gf-chart-colors-updated',
      handleThemeColorUpdated
    );
    window.addEventListener(
      CALENDAR_COLORS_UPDATED_EVENT,
      handleThemeColorUpdated
    );
    window.addEventListener(
      PIE3D_COLORS_UPDATED_EVENT,
      handleThemeColorUpdated
    );

    return () => {
      window.removeEventListener(
        'gf-chart-colors-updated',
        handleThemeColorUpdated
      );
      window.removeEventListener(
        CALENDAR_COLORS_UPDATED_EVENT,
        handleThemeColorUpdated
      );
      window.removeEventListener(
        PIE3D_COLORS_UPDATED_EVENT,
        handleThemeColorUpdated
      );
    };
  }, [authUserId]);

  // 1. โหลดข้อมูลจาก IndexedDB ทันที แล้วซิงก์กับตารางใหม่บน Supabase (พร้อม Auto-Migration จากตารางเดิม)
  useEffect(() => {
    if (!authUserId) {
      hydratedUserRef.current = null;
      isApplyingExternalRef.current = false;
      lastSyncAtRef.current = null;
      setCloudStatus('local');
      setCloudError(null);
      setLastSyncAt(null);
      setPendingSyncCount(0);
      const guest = createGuestEmptyState(loadGuestLanguage());
      prevTransactionsMapRef.current = new Map();
      prevWorkspaceFingerprintRef.current = computeWorkspaceFingerprint(guest);
      stateRef.current = guest;
      setState(guest);
      return;
    }

    let active = true;

    const bootstrapUserData = async () => {
      const idbState = await loadLocalWorkspaceFromIdb(authUserId);
      const pendingOps = await getPendingTxOpsForUser(authUserId);
      if (!active) return;

      setPendingSyncCount(pendingOps.length);

      let localCandidate = idbState
        ? hydrateWithSubCategories({
            ...createSeedFinanceState(),
            ...idbState,
          })
        : loadLegacyLocalStorageFallback(authUserId);

      if (pendingOps.length > 0) {
        localCandidate = {
          ...localCandidate,
          transactions: applyPendingOpsOverTransactions(
            localCandidate.transactions,
            pendingOps
          ),
        };
      }

      const localMeta = await loadLocalSyncMeta(authUserId);
      const localTs =
        localMeta.workspaceUpdatedAt || loadLocalUpdatedAt(authUserId);

      commitExternalState(authUserId, localCandidate, localTs || undefined);
      cleanupBloatedLocalStorageKeys(authUserId);

      if (!isSupabaseConfigured || !supabase || !UUID_REGEX.test(authUserId)) {
        hydratedUserRef.current = authUserId;
        setCloudStatus('local');
        setCloudError(null);
        return;
      }

      setCloudStatus('syncing');
      setCloudError(null);

      try {
        if (pendingOps.length > 0) {
          await flushPendingTxOps(authUserId);
          if (!active) return;
          await refreshPendingCount(authUserId);
        }

        const [wsRes, txRes] = await Promise.all([
          supabase
            .from('finance_workspace')
            .select('payload, updated_at')
            .eq('user_id', authUserId)
            .maybeSingle(),
          fetchAllCloudTransactions(authUserId),
        ]);

        if (!active) return;

        if (wsRes.error || !txRes.ok) {
          const errMsg =
            wsRes.error?.message || txRes.error || 'Cloud fetch failed';
          console.error('[silkysolace] Normalized cloud fetch error:', errMsg);
          hydratedUserRef.current = authUserId;
          setCloudError(errMsg);
          setCloudStatus('error');
          return;
        }

        const remoteWsRow = wsRes.data as {
          payload?: WorkspaceCloudPayload;
          updated_at?: string;
        } | null;

        const hasRemoteWorkspace = Boolean(
          remoteWsRow?.payload &&
            Array.isArray(remoteWsRow.payload.profiles) &&
            remoteWsRow.payload.profiles.length > 0
        );

        // กรณีอัปเกรดครั้งแรก → ย้ายข้อมูลเก่ามาใส่ตารางใหม่อัตโนมัติ
        if (!hasRemoteWorkspace) {
          const legacyCloud = await fetchLegacyMonolithicState(authUserId);
          if (!active) return;

          const legacyHasReal =
            legacyCloud && !isDefaultOrEmptySeedState(legacyCloud);
          const localHasReal = !isDefaultOrEmptySeedState(localCandidate);

          let seedSource = localCandidate;
          if (legacyHasReal && legacyCloud && !localHasReal) {
            seedSource = hydrateWithSubCategories({
              ...createSeedFinanceState(),
              ...legacyCloud,
            });
          } else if (
            legacyHasReal &&
            legacyCloud &&
            localHasReal &&
            (legacyCloud.transactions?.length || 0) >
              (localCandidate.transactions?.length || 0)
          ) {
            seedSource = hydrateWithSubCategories({
              ...createSeedFinanceState(),
              ...legacyCloud,
            });
          }

          const migratedProfiles = await migrateLocalProfileMapsToCloud(
            authUserId,
            seedSource.profiles
          );
          seedSource = { ...seedSource, profiles: migratedProfiles };

          const nowIso = new Date().toISOString();
          const wsPush = await enqueueWorkspacePush(
            authUserId,
            seedSource,
            nowIso
          );
          const txPush = await enqueueAndFlushAllTransactions(
            authUserId,
            seedSource.transactions
          );

          if (!active) return;

          hydratedUserRef.current = authUserId;
          commitExternalState(authUserId, seedSource, nowIso);

          if (!wsPush.ok || !txPush.ok) {
            setCloudError(
              wsPush.error || txPush.error || 'Initial migration sync failed'
            );
            setCloudStatus('error');
          } else {
            setCloudError(null);
            setCloudStatus('synced');
            void ensureDailyCloudBackup(
              authUserId,
              seedSource,
              getTodayDateString()
            );
          }
          return;
        }

        const { syncedThemeColors, ...remoteWorkspaceData } =
          remoteWsRow!.payload!;
        const remainingPending = await getPendingTxOpsForUser(authUserId);
        if (!active) return;

        const mergedTransactions = applyPendingOpsOverTransactions(
          txRes.transactions,
          remainingPending
        );

        const remoteFullState: FinanceState = hydrateWithSubCategories({
          ...createSeedFinanceState(),
          ...(remoteWorkspaceData as FinanceState),
          transactions: mergedTransactions,
        });

        const remoteMs = parseIsoMs(remoteWsRow?.updated_at);
        const localMs = parseIsoMs(localTs);
        const remoteIsReal = !isDefaultOrEmptySeedState(remoteFullState);
        const localIsReal = !isDefaultOrEmptySeedState(localCandidate);

        const shouldPreferLocalWorkspace =
          localIsReal &&
          (!remoteIsReal || (localMs > 0 && localMs > remoteMs + 2500));

        if (shouldPreferLocalWorkspace) {
          const migratedProfiles = await migrateLocalProfileMapsToCloud(
            authUserId,
            localCandidate.profiles
          );
          const nextLocalMerged: FinanceState = {
            ...localCandidate,
            profiles: migratedProfiles,
            transactions: applyPendingOpsOverTransactions(
              mergedTransactions.length > localCandidate.transactions.length
                ? mergedTransactions
                : localCandidate.transactions,
              remainingPending
            ),
          };
          const nowIso = new Date().toISOString();
          const wsPush = await enqueueWorkspacePush(
            authUserId,
            nextLocalMerged,
            nowIso
          );
          if (!active) return;
          hydratedUserRef.current = authUserId;
          commitExternalState(authUserId, nextLocalMerged, nowIso);
          if (!wsPush.ok) {
            setCloudError(wsPush.error || 'Workspace push failed');
            setCloudStatus('error');
          } else {
            setCloudError(null);
            setCloudStatus('synced');
            void ensureDailyCloudBackup(
              authUserId,
              nextLocalMerged,
              getTodayDateString()
            );
          }
        } else {
          if (syncedThemeColors) {
            isApplyingCloudThemeRef.current = true;
            try {
              applyCloudThemeColors(syncedThemeColors);
            } finally {
              isApplyingCloudThemeRef.current = false;
            }
          }

          const finalTs = remoteWsRow?.updated_at || new Date().toISOString();
          hydratedUserRef.current = authUserId;
          commitExternalState(authUserId, remoteFullState, finalTs);
          await saveLocalSyncMeta({
            ...localMeta,
            workspaceUpdatedAt: finalTs,
          });
          setCloudError(null);
          setCloudStatus('synced');
          void ensureDailyCloudBackup(
            authUserId,
            remoteFullState,
            getTodayDateString()
          );
        }
      } catch (err: unknown) {
        if (!active) return;
        hydratedUserRef.current = authUserId;
        const msg =
          err instanceof Error ? err.message : 'Unexpected cloud sync error';
        setCloudError(msg);
        setCloudStatus('error');
      }
    };

    void bootstrapUserData();

    return () => {
      active = false;
    };
  }, [
    authUserId,
    commitExternalState,
    computeWorkspaceFingerprint,
    enqueueWorkspacePush,
    enqueueAndFlushAllTransactions,
    refreshPendingCount,
  ]);

  // 2. Supabase Realtime + Focus/Online Sync
  useEffect(() => {
    if (!authUserId || !isSupabaseConfigured || !supabase) return;
    if (!UUID_REGEX.test(authUserId)) return;
    const client = supabase;

    const pullOnFocusOrOnline = async () => {
      if (hydratedUserRef.current !== authUserId) return;
      const nowMs = Date.now();
      if (nowMs - lastFocusPullMsRef.current < 3500) return;
      lastFocusPullMsRef.current = nowMs;

      await flushPendingTxOps(authUserId);
      await refreshPendingCount(authUserId);

      const [wsRes, txRes] = await Promise.all([
        client
          .from('finance_workspace')
          .select('payload, updated_at')
          .eq('user_id', authUserId)
          .maybeSingle(),
        fetchAllCloudTransactions(authUserId),
      ]);

      if (wsRes.error || !txRes.ok) return;

      const remoteWsRow = wsRes.data as {
        payload?: WorkspaceCloudPayload;
        updated_at?: string;
      } | null;
      if (!remoteWsRow?.payload) return;

      const remainingPending = await getPendingTxOpsForUser(authUserId);
      const mergedTx = applyPendingOpsOverTransactions(
        txRes.transactions,
        remainingPending
      );

      const remoteMs = parseIsoMs(remoteWsRow.updated_at);
      const localMs = parseIsoMs(lastSyncAtRef.current);

      if (remoteMs > localMs + 1000) {
        const { syncedThemeColors, ...pureWs } = remoteWsRow.payload;
        if (syncedThemeColors) {
          isApplyingCloudThemeRef.current = true;
          try {
            applyCloudThemeColors(syncedThemeColors);
          } finally {
            isApplyingCloudThemeRef.current = false;
          }
        }
        commitExternalState(
          authUserId,
          {
            ...createSeedFinanceState(),
            ...(pureWs as FinanceState),
            transactions: mergedTx,
          },
          remoteWsRow.updated_at
        );
      } else {
        const curIds = stateRef.current.transactions.map((t) => t.id).join(',');
        const nextIds = mergedTx.map((t) => t.id).join(',');
        if (curIds !== nextIds) {
          commitExternalState(authUserId, {
            ...stateRef.current,
            transactions: mergedTx,
          });
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pullOnFocusOrOnline();
      }
    };

    const wsChannel = client
      .channel(`gf-ws-${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'finance_workspace',
          filter: `user_id=eq.${authUserId}`,
        },
        (change: any) => {
          const nextRow = change?.new;
          const nextPayload = nextRow?.payload as
            | WorkspaceCloudPayload
            | undefined;
          if (!nextPayload || !Array.isArray(nextPayload.profiles)) return;
          const remoteMs = parseIsoMs(nextRow?.updated_at);
          const localMs = parseIsoMs(lastSyncAtRef.current);
          if (remoteMs > 0 && localMs > 0 && remoteMs <= localMs + 1000) return;

          const { syncedThemeColors, ...pureWs } = nextPayload;
          if (syncedThemeColors) {
            isApplyingCloudThemeRef.current = true;
            try {
              applyCloudThemeColors(syncedThemeColors);
            } finally {
              isApplyingCloudThemeRef.current = false;
            }
          }

          commitExternalState(
            authUserId,
            {
              ...createSeedFinanceState(),
              ...(pureWs as FinanceState),
              transactions: stateRef.current.transactions,
            },
            nextRow?.updated_at || new Date().toISOString()
          );
        }
      )
      .subscribe();

    const txChannel = client
      .channel(`gf-tx-${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'finance_transactions',
          filter: `user_id=eq.${authUserId}`,
        },
        async (change: any) => {
          const nextRow = change?.new;
          if (!nextRow || !nextRow.id) return;

          const txId = String(nextRow.id);
          const pending = await getPendingTxOpsForUser(authUserId);
          if (pending.some((p) => p.txId === txId)) return;

          const currentList = stateRef.current.transactions;
          let nextList: FinanceTransaction[];

          if (nextRow.deleted_at) {
            nextList = currentList.filter((t) => t.id !== txId);
          } else if (nextRow.payload && typeof nextRow.payload === 'object') {
            const incomingTx = nextRow.payload as FinanceTransaction;
            const exists = currentList.some((t) => t.id === txId);
            nextList = exists
              ? currentList.map((t) => (t.id === txId ? incomingTx : t))
              : [incomingTx, ...currentList];
            nextList.sort((a, b) => {
              const dCmp = (b.date || '').localeCompare(a.date || '');
              if (dCmp !== 0) return dCmp;
              return (b.createdAt || '').localeCompare(a.createdAt || '');
            });
          } else {
            return;
          }

          commitExternalState(authUserId, {
            ...stateRef.current,
            transactions: nextList,
          });
        }
      )
      .subscribe();

    window.addEventListener('focus', pullOnFocusOrOnline);
    window.addEventListener('online', pullOnFocusOrOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', pullOnFocusOrOnline);
      window.removeEventListener('online', pullOnFocusOrOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      void client.removeChannel(wsChannel);
      void client.removeChannel(txChannel);
    };
  }, [authUserId, commitExternalState, refreshPendingCount]);

  // 3. บันทึกลง IndexedDB ทันทีทุกครั้งที่ state เปลี่ยน + ส่งเฉพาะรายการธุรกรรมที่เปลี่ยนและ Workspace ขึ้น Cloud
  useEffect(() => {
    if (!authUserId) return;

    void saveLocalWorkspaceToIdb(authUserId, state);

    if (isApplyingExternalRef.current) {
      isApplyingExternalRef.current = false;
      prevTransactionsMapRef.current = buildTxMap(state.transactions);
      prevWorkspaceFingerprintRef.current = computeWorkspaceFingerprint(state);
      return;
    }

    if (hydratedUserRef.current !== authUserId) return;

    const prevTxMap = prevTransactionsMapRef.current;
    const nextTxMap = buildTxMap(state.transactions);

    const upsertedTxs: FinanceTransaction[] = [];
    const deletedTxIds: string[] = [];

    for (const [id, tx] of nextTxMap.entries()) {
      const prevTx = prevTxMap.get(id);
      if (!prevTx || prevTx !== tx) {
        upsertedTxs.push(tx);
      }
    }
    for (const id of prevTxMap.keys()) {
      if (!nextTxMap.has(id)) {
        deletedTxIds.push(id);
      }
    }

    prevTransactionsMapRef.current = nextTxMap;

    if (upsertedTxs.length > 0 || deletedTxIds.length > 0) {
      const runTxSync = async () => {
        if (isSupabaseConfigured && supabase && UUID_REGEX.test(authUserId)) {
          setCloudStatus('syncing');
        }

        let lastErr = '';
        if (upsertedTxs.length > 5) {
          for (const tx of upsertedTxs) {
            await enqueuePendingTxOp(authUserId, 'upsert', tx);
          }
          for (const id of deletedTxIds) {
            await enqueuePendingTxOp(authUserId, 'delete', id);
          }
          await refreshPendingCount(authUserId);
          const batchRes = await flushPendingTxOps(authUserId);
          if (!batchRes.ok && batchRes.error) lastErr = batchRes.error;
        } else {
          for (const tx of upsertedTxs) {
            const res = await syncTransactionUpsert(authUserId, tx);
            if (!res.ok && res.error) lastErr = res.error;
          }
          for (const id of deletedTxIds) {
            const res = await syncTransactionDelete(authUserId, id);
            if (!res.ok && res.error) lastErr = res.error;
          }
        }

        await refreshPendingCount(authUserId);

        if (isSupabaseConfigured && supabase && UUID_REGEX.test(authUserId)) {
          if (lastErr) {
            setCloudError(lastErr);
            setCloudStatus('error');
          } else {
            const nowIso = new Date().toISOString();
            lastSyncAtRef.current = nowIso;
            setLastSyncAt(nowIso);
            saveLocalUpdatedAt(authUserId, nowIso);
            setCloudError(null);
            setCloudStatus('synced');
          }
        }
      };

      void runTxSync();
    }

    const nextFingerprint = computeWorkspaceFingerprint(state);
    const workspaceChanged =
      nextFingerprint !== prevWorkspaceFingerprintRef.current ||
      themeSyncTick > 0;

    if (!workspaceChanged) return;
    prevWorkspaceFingerprintRef.current = nextFingerprint;

    const localEditIso = new Date().toISOString();
    saveLocalUpdatedAt(authUserId, localEditIso);

    if (!isSupabaseConfigured || !supabase || !UUID_REGEX.test(authUserId)) {
      return;
    }

    if (workspaceSyncTimerRef.current !== null) {
      window.clearTimeout(workspaceSyncTimerRef.current);
    }

    workspaceSyncTimerRef.current = window.setTimeout(() => {
      workspaceSyncTimerRef.current = null;
      setCloudStatus('syncing');
      const nowIso = new Date().toISOString();
      enqueueWorkspacePush(authUserId, stateRef.current, nowIso).then((res) => {
        if (!res.ok) {
          console.error('[silkysolace] Workspace auto-sync failed:', res.error);
          setCloudError(res.error || 'Workspace sync failed');
          setCloudStatus('error');
        } else {
          lastSyncAtRef.current = nowIso;
          setLastSyncAt(nowIso);
          saveLocalUpdatedAt(authUserId, nowIso);
          setCloudError(null);
          setCloudStatus('synced');
        }
      });
    }, 700);

    return () => {
      if (workspaceSyncTimerRef.current !== null) {
        window.clearTimeout(workspaceSyncTimerRef.current);
        workspaceSyncTimerRef.current = null;
      }
    };
  }, [
    state,
    themeSyncTick,
    authUserId,
    computeWorkspaceFingerprint,
    enqueueWorkspacePush,
    refreshPendingCount,
  ]);

  const activeProfile = useMemo(() => {
    return (
      state.profiles.find((p) => p.id === state.activeProfileId) ??
      state.profiles[0]
    );
  }, [state.profiles, state.activeProfileId]);

  const syncNow = useCallback(
    async (mode: 'auto' | 'push' | 'pull' = 'auto'): Promise<SyncNowResult> => {
      if (!authUserId || !isSupabaseConfigured || !supabase) {
        setCloudStatus('local');
        setCloudError('ยังไม่ได้เชื่อมต่อระบบคลาวด์ หรือยังไม่ได้เข้าสู่ระบบ');
        return {
          ok: false,
          error: 'Supabase is not configured or not signed in.',
        };
      }

      if (workspaceSyncTimerRef.current !== null) {
        window.clearTimeout(workspaceSyncTimerRef.current);
        workspaceSyncTimerRef.current = null;
      }

      setCloudStatus('syncing');
      setCloudError(null);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const verifiedUserId = sessionData.session?.user?.id || authUserId;

        if (!UUID_REGEX.test(verifiedUserId)) {
          const msg =
            'บัญชีนี้ล็อกอินแบบ Local กรุณา Log out แล้วเข้าสู่ระบบผ่าน Google / Email จริง';
          setCloudStatus('error');
          setCloudError(msg);
          return { ok: false, error: msg };
        }

        const flushRes = await flushPendingTxOps(verifiedUserId);
        await refreshPendingCount(verifiedUserId);
        if (!flushRes.ok) {
          setCloudStatus('error');
          setCloudError(flushRes.error || 'Failed to sync queued transactions');
          return { ok: false, error: flushRes.error };
        }

        if (mode !== 'push') {
          const [wsRes, txRes] = await Promise.all([
            supabase
              .from('finance_workspace')
              .select('payload, updated_at')
              .eq('user_id', verifiedUserId)
              .maybeSingle(),
            fetchAllCloudTransactions(verifiedUserId),
          ]);

          if (wsRes.error || !txRes.ok) {
            const errMsg =
              wsRes.error?.message || txRes.error || 'Cloud fetch failed';
            setCloudStatus('error');
            setCloudError(errMsg);
            return { ok: false, error: errMsg };
          }

          const remoteWsRow = wsRes.data as {
            payload?: WorkspaceCloudPayload;
            updated_at?: string;
          } | null;

          const hasValidRemote = Boolean(
            remoteWsRow?.payload &&
              Array.isArray(remoteWsRow.payload.profiles) &&
              remoteWsRow.payload.profiles.length > 0
          );

          const remainingPending = await getPendingTxOpsForUser(verifiedUserId);
          const mergedTx = applyPendingOpsOverTransactions(
            txRes.transactions,
            remainingPending
          );

          const remoteMs = parseIsoMs(remoteWsRow?.updated_at);
          const localMs = parseIsoMs(
            loadLocalUpdatedAt(verifiedUserId) || lastSyncAtRef.current
          );

          if (
            hasValidRemote &&
            remoteWsRow?.payload &&
            (mode === 'pull' || remoteMs > localMs + 1500)
          ) {
            const { syncedThemeColors, ...pureWs } = remoteWsRow.payload;
            if (syncedThemeColors) {
              isApplyingCloudThemeRef.current = true;
              try {
                applyCloudThemeColors(syncedThemeColors);
              } finally {
                isApplyingCloudThemeRef.current = false;
              }
            }

            const pulledState: FinanceState = hydrateWithSubCategories({
              ...createSeedFinanceState(),
              ...(pureWs as FinanceState),
              transactions: mergedTx,
            });
            const ts = remoteWsRow.updated_at || new Date().toISOString();
            commitExternalState(verifiedUserId, pulledState, ts);
            setCloudError(null);
            setCloudStatus('synced');
            return { ok: true, action: 'pulled' };
          }
        }

        const migratedProfiles = await migrateLocalProfileMapsToCloud(
          verifiedUserId,
          stateRef.current.profiles
        );
        const stateToPush: FinanceState = {
          ...stateRef.current,
          profiles: migratedProfiles,
        };

        const nowIso = new Date().toISOString();
        const wsPush = await enqueueWorkspacePush(
          verifiedUserId,
          stateToPush,
          nowIso
        );
        if (!wsPush.ok) {
          setCloudStatus('error');
          setCloudError(wsPush.error || 'Cloud sync failed');
          return { ok: false, error: wsPush.error || 'Cloud sync failed' };
        }

        if (mode === 'push' && stateToPush.transactions.length > 0) {
          const allPush = await enqueueAndFlushAllTransactions(
            verifiedUserId,
            stateToPush.transactions
          );
          if (!allPush.ok) {
            setCloudStatus('error');
            setCloudError(allPush.error || 'Transaction push failed');
            return { ok: false, error: allPush.error };
          }
        }

        lastSyncAtRef.current = nowIso;
        setLastSyncAt(nowIso);
        saveLocalUpdatedAt(verifiedUserId, nowIso);
        setCloudError(null);
        setCloudStatus('synced');
        void ensureDailyCloudBackup(
          verifiedUserId,
          stateToPush,
          getTodayDateString()
        );
        return { ok: true, action: 'pushed' };
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Cloud sync failed unexpectedly';
        setCloudStatus('error');
        setCloudError(msg);
        return { ok: false, error: msg };
      }
    },
    [
      authUserId,
      commitExternalState,
      enqueueWorkspacePush,
      enqueueAndFlushAllTransactions,
      refreshPendingCount,
    ]
  );

  const listBackups = useCallback(async (): Promise<CloudBackupSummary[]> => {
    if (!authUserId) return [];
    return listCloudBackups(authUserId);
  }, [authUserId]);

  const restoreBackup = useCallback(
    async (backupId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!authUserId) {
        return { ok: false, error: 'กรุณาเข้าสู่ระบบก่อนกู้คืนข้อมูล' };
      }
      setCloudStatus('syncing');
      const restored = await restoreCloudBackup(authUserId, backupId);
      if (!restored) {
        setCloudStatus('error');
        return { ok: false, error: 'ไม่พบข้อมูลสำรองที่เลือก' };
      }
      const nowIso = new Date().toISOString();
      commitExternalState(authUserId, restored, nowIso);
      await enqueueWorkspacePush(authUserId, restored, nowIso);
      await enqueueAndFlushAllTransactions(authUserId, restored.transactions);
      setCloudStatus('synced');
      return { ok: true };
    },
    [
      authUserId,
      commitExternalState,
      enqueueWorkspacePush,
      enqueueAndFlushAllTransactions,
    ]
  );

  const switchProfile = useCallback((profileId: string) => {
    setState((prev) => ({
      ...prev,
      activeProfileId: profileId,
    }));
  }, []);

  const addProfile = useCallback(
    (name: string, baseCurrency = 'THB', subtitle?: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const id = `prof-${Date.now()}`;
      const newProfile: FinanceProfile = {
        id,
        name: trimmed,
        subtitle: subtitle?.trim() || undefined,
        baseCurrency,
        carryOverEnabled: true,
        language: activeProfile.language,
      };
      setState((prev) => ({
        ...prev,
        activeProfileId: id,
        profiles: [...prev.profiles, newProfile],
        accounts: [
          ...prev.accounts,
          {
            id: `acc-${Date.now()}`,
            profileId: id,
            name: `${trimmed} - กระเป๋าหลัก`,
            kind: 'bank',
            currency: baseCurrency,
            balance: 0,
            iconType: 'preset',
            iconValue: 'bank',
            accentColor: '#10B981',
          },
        ],
      }));
    },
    [activeProfile.language]
  );

  const updateProfile = useCallback(
    (profileId: string, patch: Partial<FinanceProfile>) => {
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === profileId ? { ...p, ...patch } : p
        ),
      }));
    },
    []
  );

  const deleteProfile = useCallback((profileId: string) => {
    setState((prev) => {
      if (prev.profiles.length <= 1) return prev;
      const remaining = prev.profiles.filter((p) => p.id !== profileId);
      const nextActive =
        prev.activeProfileId === profileId
          ? remaining[0].id
          : prev.activeProfileId;
      return {
        ...prev,
        activeProfileId: nextActive,
        profiles: remaining,
        accounts: prev.accounts.filter((a) => a.profileId !== profileId),
        transactions: prev.transactions.filter((t) => t.profileId !== profileId),
        budgets: prev.budgets.filter((b) => b.profileId !== profileId),
        overallBudgets: (prev.overallBudgets || []).filter(
          (o) => o.profileId !== profileId
        ),
        savingsPlans: (prev.savingsPlans || []).filter(
          (s) => s.profileId !== profileId
        ),
        debts: (prev.debts || []).filter((d) => d.profileId !== profileId),
        subscriptions: (prev.subscriptions || []).filter(
          (s) => s.profileId !== profileId
        ),
        sinkingFunds: (prev.sinkingFunds || []).filter(
          (s) => s.profileId !== profileId
        ),
        insurances: (prev.insurances || []).filter(
          (i) => i.profileId !== profileId
        ),
        estimates: prev.estimates.filter((e) => e.profileId !== profileId),
      };
    });
  }, []);

  const setLanguage = useCallback(
    (language: LanguageCode) => {
      try {
        localStorage.setItem(GUEST_LANG_KEY, language);
      } catch {
        // ignore
      }
      if (!authUserId) {
        setState(createGuestEmptyState(language));
        return;
      }
      updateProfile(activeProfile.id, { language });
    },
    [authUserId, activeProfile.id, updateProfile]
  );

  const setBaseCurrency = useCallback(
    (baseCurrency: string) => {
      setState((prev) => {
        const updatedProfiles = prev.profiles.map((p) =>
          p.id === activeProfile.id ? { ...p, baseCurrency } : p
        );
        const updatedTransactions = prev.transactions.map((tx) => {
          if (tx.profileId !== activeProfile.id) return tx;
          const nextBaseAmount = roundMoney2(
            convertCurrencyAmount(
              tx.amount,
              tx.currency,
              baseCurrency,
              prev.exchangeRatesToTHB
            )
          );
          return {
            ...tx,
            baseAmount: nextBaseAmount,
            exchangeRateToBase: tx.amount > 0 ? nextBaseAmount / tx.amount : 1,
          };
        });
        return {
          ...prev,
          profiles: updatedProfiles,
          transactions: updatedTransactions,
        };
      });
    },
    [activeProfile.id]
  );

  const setCarryOverEnabled = useCallback(
    (carryOverEnabled: boolean) => {
      updateProfile(activeProfile.id, { carryOverEnabled });
    },
    [activeProfile.id, updateProfile]
  );

  const setExchangeRate = useCallback(
    (currency: string, rateToTHB: number) => {
      if (!Number.isFinite(rateToTHB) || rateToTHB <= 0) return;
      const code = currency.trim().toUpperCase();
      if (!code) return;
      setState((prev) => ({
        ...prev,
        exchangeRatesToTHB: {
          ...prev.exchangeRatesToTHB,
          [code]: rateToTHB,
        },
      }));
    },
    []
  );

  const addAccount = useCallback(
    (account: Omit<FinanceAccount, 'id' | 'profileId'>) => {
      const newAcc: FinanceAccount = {
        ...account,
        id: `acc-${Date.now()}`,
        profileId: activeProfile.id,
      };
      setState((prev) => ({
        ...prev,
        accounts: [...prev.accounts, newAcc],
      }));
    },
    [activeProfile.id]
  );

  const updateAccount = useCallback(
    (accountId: string, patch: Partial<FinanceAccount>) => {
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, ...patch } : a
        ),
      }));
    },
    []
  );

  const deleteAccount = useCallback((accountId: string) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== accountId),
    }));
  }, []);

  const addCategory = useCallback(
    (
      category: Omit<FinanceCategory, 'id' | 'profileId'> & {
        profileId?: string;
      }
    ): FinanceCategory => {
      const targetProfileId = category.profileId || activeProfile.id;
      const newCat: FinanceCategory = {
        ...category,
        id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: targetProfileId,
        inUse: category.inUse ?? true,
        sortOrder:
          typeof category.sortOrder === 'number'
            ? category.sortOrder
            : Date.now(),
      };
      setState((prev) => ({
        ...prev,
        categories: [...prev.categories, newCat],
      }));
      return newCat;
    },
    [activeProfile.id]
  );

  const updateCategory = useCallback(
    (categoryId: string, patch: Partial<Omit<FinanceCategory, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, ...patch } : c
        ),
      }));
    },
    []
  );

  const deleteCategory = useCallback((categoryId: string) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== categoryId),
      subCategories: (prev.subCategories || []).filter(
        (sub) => sub.parentCategoryId !== categoryId
      ),
    }));
  }, []);

  const toggleCategoryInUse = useCallback(
    (categoryId: string, nextInUse?: boolean) => {
      setState((prev) => {
        const maxOrder = prev.categories.reduce(
          (max, item, idx) => Math.max(max, item.sortOrder ?? idx),
          0
        );
        return {
          ...prev,
          categories: prev.categories.map((c) => {
            if (c.id !== categoryId) return c;
            const currentlyInUse = c.inUse !== false;
            const targetState =
              typeof nextInUse === 'boolean' ? nextInUse : !currentlyInUse;
            return {
              ...c,
              inUse: targetState,
              sortOrder: targetState ? maxOrder + 1 : c.sortOrder,
            };
          }),
        };
      });
    },
    []
  );

  const activatePresetCategory = useCallback(
    (preset: PresetCategoryTemplate): string => {
      const generatedId = `cat-preset-${preset.presetKey}-${Date.now()}`;
      let resolvedId = generatedId;

      setState((prev) => {
        const maxOrder = prev.categories.reduce(
          (max, item, idx) => Math.max(max, item.sortOrder ?? idx),
          0
        );
        const existing = prev.categories.find(
          (c) =>
            (c.profileId === activeProfile.id || !c.profileId) &&
            (c.presetKey === preset.presetKey ||
              (c.type === preset.type &&
                (c.name.trim().toLowerCase() ===
                  preset.name.trim().toLowerCase() ||
                  (c.nameEn || '').trim().toLowerCase() ===
                    preset.nameEn.trim().toLowerCase())))
        );

        if (existing) {
          resolvedId = existing.id;
          return {
            ...prev,
            categories: prev.categories.map((c) =>
              c.id === existing.id
                ? {
                    ...c,
                    inUse: true,
                    presetKey: c.presetKey || preset.presetKey,
                    sortOrder: maxOrder + 1,
                  }
                : c
            ),
          };
        }

        const created: FinanceCategory = {
          id: generatedId,
          profileId: activeProfile.id,
          name: preset.name,
          nameEn: preset.nameEn,
          type: preset.type,
          iconType: 'preset',
          iconValue: preset.iconValue,
          color: preset.color,
          inUse: true,
          sortOrder: maxOrder + 1,
          presetKey: preset.presetKey,
        };

        return {
          ...prev,
          categories: [...prev.categories, created],
        };
      });

      return resolvedId;
    },
    [activeProfile.id]
  );

  const reorderCategories = useCallback(
    (orderedIds: string[], kindScope?: 'income' | 'expense') => {
      if (orderedIds.length === 0) return;
      const orderMap = new Map<string, number>();
      orderedIds.forEach((id, idx) => {
        orderMap.set(id, idx);
      });

      setState((prev) => {
        const updated = prev.categories.map((cat) => {
          if (!orderMap.has(cat.id)) return cat;
          if (kindScope && cat.type !== kindScope && cat.type !== 'both') {
            return cat;
          }
          return {
            ...cat,
            inUse: true,
            sortOrder: orderMap.get(cat.id),
          };
        });

        const sorted = [...updated].sort((a, b) => {
          const ao = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
          const bo = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
          return ao - bo;
        });

        return {
          ...prev,
          categories: sorted,
        };
      });
    },
    []
  );

  const deleteUnusedCategories = useCallback(
    (kindScope?: 'income' | 'expense') => {
      setState((prev) => {
        const removedIds = new Set<string>();
        const keptCategories = prev.categories.filter((cat) => {
          const belongsToProfile =
            cat.profileId === activeProfile.id || !cat.profileId;
          const isUnused = cat.inUse === false;
          const matchesKind =
            !kindScope || cat.type === kindScope || cat.type === 'both';

          if (belongsToProfile && isUnused && matchesKind) {
            removedIds.add(cat.id);
            return false;
          }
          return true;
        });

        if (removedIds.size === 0) return prev;

        return {
          ...prev,
          categories: keptCategories,
          subCategories: (prev.subCategories || []).filter(
            (sub) => !removedIds.has(sub.parentCategoryId)
          ),
        };
      });
    },
    [activeProfile.id]
  );

  const addSubCategory = useCallback(
    (
      sub: Omit<FinanceSubCategory, 'id' | 'profileId'> & {
        profileId?: string;
      }
    ): FinanceSubCategory => {
      const newSub: FinanceSubCategory = {
        ...sub,
        id: `subcat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: sub.profileId || activeProfile.id,
        sortOrder:
          typeof sub.sortOrder === 'number' ? sub.sortOrder : Date.now(),
      };
      setState((prev) => ({
        ...prev,
        subCategories: [...(prev.subCategories || []), newSub],
      }));
      return newSub;
    },
    [activeProfile.id]
  );

  const updateSubCategory = useCallback(
    (subId: string, patch: Partial<Omit<FinanceSubCategory, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        subCategories: (prev.subCategories || []).map((s) =>
          s.id === subId ? { ...s, ...patch } : s
        ),
      }));
    },
    []
  );

  const deleteSubCategory = useCallback((subId: string) => {
    setState((prev) => ({
      ...prev,
      subCategories: (prev.subCategories || []).filter((s) => s.id !== subId),
    }));
  }, []);

  const addTag = useCallback(
    (name: string, color = '#6366F1') => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newTag: BehaviorTag = {
        id: `tag-${Date.now()}`,
        profileId: activeProfile.id,
        name: trimmed,
        color,
      };
      setState((prev) => ({
        ...prev,
        tags: [...prev.tags, newTag],
      }));
    },
    [activeProfile.id]
  );

  const deleteTag = useCallback((tagId: string) => {
    setState((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t.id !== tagId),
      transactions: prev.transactions.map((tx) =>
        tx.tagIds.includes(tagId)
          ? { ...tx, tagIds: tx.tagIds.filter((id) => id !== tagId) }
          : tx
      ),
    }));
  }, []);

  const addTransaction = useCallback(
    (
      txInput: Omit<
        FinanceTransaction,
        'id' | 'profileId' | 'baseAmount' | 'exchangeRateToBase' | 'createdAt'
      > & {
        date?: string;
        exchangeRateToBase?: number;
        baseAmount?: number;
        createdAt?: string;
      }
    ) => {
      setState((prev) => {
        const baseCur = activeProfile.baseCurrency;
        const isForeign =
          txInput.currency.toUpperCase() !== baseCur.toUpperCase();

        const hasCustomRate =
          isForeign &&
          typeof txInput.exchangeRateToBase === 'number' &&
          Number.isFinite(txInput.exchangeRateToBase) &&
          txInput.exchangeRateToBase > 0;

        let baseAmount: number;
        let exchangeRateToBase: number;

        if (!isForeign) {
          exchangeRateToBase = 1;
          baseAmount = roundMoney2(txInput.amount);
        } else if (hasCustomRate) {
          exchangeRateToBase = txInput.exchangeRateToBase!;
          baseAmount =
            typeof txInput.baseAmount === 'number' &&
            Number.isFinite(txInput.baseAmount)
              ? roundMoney2(txInput.baseAmount)
              : roundMoney2(txInput.amount * exchangeRateToBase);
        } else {
          baseAmount = roundMoney2(
            convertCurrencyAmount(
              txInput.amount,
              txInput.currency,
              baseCur,
              prev.exchangeRatesToTHB
            )
          );
          exchangeRateToBase =
            txInput.amount > 0 ? baseAmount / txInput.amount : 1;
        }

        const newTx: FinanceTransaction = {
          ...txInput,
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          profileId: activeProfile.id,
          date: txInput.date || getTodayDateString(),
          baseAmount,
          exchangeRateToBase,
          createdAt: txInput.createdAt || new Date().toISOString(),
        };

        return {
          ...prev,
          accounts: applyAccountDelta(
            prev.accounts,
            newTx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          ),
          transactions: [newTx, ...prev.transactions],
        };
      });
    },
    [activeProfile.baseCurrency, activeProfile.id]
  );

  const updateTransaction = useCallback(
    (
      txId: string,
      patch: Partial<Omit<FinanceTransaction, 'id' | 'profileId'>>
    ) => {
      setState((prev) => {
        const existing = prev.transactions.find((t) => t.id === txId);
        if (!existing) return prev;

        const baseCur = activeProfile.baseCurrency;
        const revertedAccounts = applyAccountDelta(
          prev.accounts,
          existing,
          -1,
          baseCur,
          prev.exchangeRatesToTHB
        );

        const nextAmount = patch.amount ?? existing.amount;
        const nextCurrency = patch.currency ?? existing.currency;
        const isForeign =
          nextCurrency.toUpperCase() !== baseCur.toUpperCase();

        const hasPatchedRate =
          isForeign &&
          typeof patch.exchangeRateToBase === 'number' &&
          Number.isFinite(patch.exchangeRateToBase) &&
          patch.exchangeRateToBase > 0;

        let nextBaseAmount: number;
        let nextRate: number;

        if (!isForeign) {
          nextRate = 1;
          nextBaseAmount = roundMoney2(nextAmount);
        } else if (hasPatchedRate) {
          nextRate = patch.exchangeRateToBase!;
          nextBaseAmount =
            typeof patch.baseAmount === 'number' &&
            Number.isFinite(patch.baseAmount)
              ? roundMoney2(patch.baseAmount)
              : roundMoney2(nextAmount * nextRate);
        } else if (
          patch.currency === undefined &&
          existing.exchangeRateToBase > 0
        ) {
          nextRate = existing.exchangeRateToBase;
          nextBaseAmount = roundMoney2(nextAmount * nextRate);
        } else {
          nextBaseAmount = roundMoney2(
            convertCurrencyAmount(
              nextAmount,
              nextCurrency,
              baseCur,
              prev.exchangeRatesToTHB
            )
          );
          nextRate = nextAmount > 0 ? nextBaseAmount / nextAmount : 1;
        }

        const updatedTx: FinanceTransaction = {
          ...existing,
          ...patch,
          amount: nextAmount,
          currency: nextCurrency,
          baseAmount: nextBaseAmount,
          exchangeRateToBase: nextRate,
        };

        return {
          ...prev,
          accounts: applyAccountDelta(
            revertedAccounts,
            updatedTx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          ),
          transactions: prev.transactions.map((t) =>
            t.id === txId ? updatedTx : t
          ),
        };
      });
    },
    [activeProfile.baseCurrency]
  );

  const deleteTransaction = useCallback(
    (txId: string) => {
      setState((prev) => {
        const existing = prev.transactions.find((t) => t.id === txId);
        if (!existing) return prev;
        return {
          ...prev,
          accounts: applyAccountDelta(
            prev.accounts,
            existing,
            -1,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          ),
          transactions: prev.transactions.filter((t) => t.id !== txId),
        };
      });
    },
    [activeProfile.baseCurrency]
  );

  /* ==================== Budgets & Overall Budget ==================== */

  const setOverallBudget = useCallback(
    (kind: 'expense' | 'income', monthlyAmount: number) => {
      const safeMonthly = Math.max(0, roundMoney2(monthlyAmount));
      setState((prev) => {
        const currentList = prev.overallBudgets || [];
        const existingIdx = currentList.findIndex(
          (o) => o.profileId === activeProfile.id && o.kind === kind
        );

        const nextConfig: OverallBudgetConfig = {
          id:
            existingIdx >= 0
              ? currentList[existingIdx].id
              : `obud-${activeProfile.id}-${kind}-${Date.now()}`,
          profileId: activeProfile.id,
          kind,
          monthlyAmount: safeMonthly,
          updatedAt: new Date().toISOString(),
        };

        const nextList =
          existingIdx >= 0
            ? currentList.map((item, idx) =>
                idx === existingIdx ? nextConfig : item
              )
            : [...currentList, nextConfig];

        return {
          ...prev,
          overallBudgets: nextList,
        };
      });
    },
    [activeProfile.id]
  );

  const addBudget = useCallback(
    (budget: Omit<BudgetTarget, 'id' | 'profileId'>) => {
      const newBudget: BudgetTarget = {
        ...budget,
        id: `bud-${Date.now()}`,
        profileId: activeProfile.id,
      };
      setState((prev) => ({
        ...prev,
        budgets: [...prev.budgets, newBudget],
      }));
    },
    [activeProfile.id]
  );

  const upsertBudget = useCallback(
    (budget: Omit<BudgetTarget, 'id' | 'profileId'> & { id?: string }) => {
      setState((prev) => {
        const existing = prev.budgets.find(
          (b) =>
            (budget.id && b.id === budget.id) ||
            (b.profileId === activeProfile.id &&
              b.categoryId === budget.categoryId &&
              b.kind === budget.kind)
        );

        if (existing) {
          return {
            ...prev,
            budgets: prev.budgets.map((b) =>
              b.id === existing.id
                ? {
                    ...b,
                    ...budget,
                    id: existing.id,
                    profileId: activeProfile.id,
                  }
                : b
            ),
          };
        }

        const created: BudgetTarget = {
          ...budget,
          id: `bud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          profileId: activeProfile.id,
        };

        return {
          ...prev,
          budgets: [...prev.budgets, created],
        };
      });
    },
    [activeProfile.id]
  );

  const updateBudget = useCallback(
    (budgetId: string, patch: Partial<BudgetTarget>) => {
      setState((prev) => ({
        ...prev,
        budgets: prev.budgets.map((b) =>
          b.id === budgetId ? { ...b, ...patch } : b
        ),
      }));
    },
    []
  );

  const deleteBudget = useCallback((budgetId: string) => {
    setState((prev) => ({
      ...prev,
      budgets: prev.budgets.filter((b) => b.id !== budgetId),
    }));
  }, []);

  /* ==================== Savings Plans ==================== */

  const addSavingsPlan = useCallback(
    (
      planInput: Omit<
        SavingsPlanItem,
        'id' | 'profileId' | 'savedAmount' | 'status' | 'deposits' | 'createdAt'
      > & {
        savedAmount?: number;
        status?: SavingsPlanStatus;
        deposits?: SavingsPlanDeposit[];
      }
    ): SavingsPlanItem => {
      const initialSaved = roundMoney2(planInput.savedAmount ?? 0);
      const target = Math.max(0, roundMoney2(planInput.targetAmount));
      const newPlan: SavingsPlanItem = {
        ...planInput,
        id: `sav-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: activeProfile.id,
        targetAmount: target,
        savedAmount: initialSaved,
        status:
          planInput.status ||
          (target > 0 && initialSaved >= target ? 'completed' : 'active'),
        deposits: planInput.deposits || [],
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        savingsPlans: [newPlan, ...(prev.savingsPlans || [])],
      }));

      return newPlan;
    },
    [activeProfile.id]
  );

  const updateSavingsPlan = useCallback(
    (
      planId: string,
      patch: Partial<Omit<SavingsPlanItem, 'id' | 'profileId'>>
    ) => {
      setState((prev) => ({
        ...prev,
        savingsPlans: (prev.savingsPlans || []).map((plan) => {
          if (plan.id !== planId) return plan;
          const nextTarget = patch.targetAmount ?? plan.targetAmount;
          const nextSaved = patch.savedAmount ?? plan.savedAmount;
          const nextStatus: SavingsPlanStatus =
            patch.status ??
            (nextTarget > 0 && nextSaved >= nextTarget ? 'completed' : 'active');
          return {
            ...plan,
            ...patch,
            status: nextStatus,
          };
        }),
      }));
    },
    []
  );

  const deleteSavingsPlan = useCallback((planId: string) => {
    setState((prev) => ({
      ...prev,
      savingsPlans: (prev.savingsPlans || []).filter((p) => p.id !== planId),
    }));
  }, []);

  const recordSavingsDeposit = useCallback(
    (
      planId: string,
      input: {
        amount: number;
        date?: string;
        installmentIndex?: number;
        accountId?: string;
        note?: string;
      }
    ) => {
      const amt = roundMoney2(input.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;

      setState((prev) => {
        const targetPlan = (prev.savingsPlans || []).find(
          (p) => p.id === planId
        );
        if (!targetPlan) return prev;

        const resolvedAccountId =
          input.accountId !== undefined
            ? input.accountId || undefined
            : targetPlan.linkedAccountId || undefined;

        const deposit: SavingsPlanDeposit = {
          id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          amount: amt,
          date: input.date || getTodayDateString(),
          installmentIndex: input.installmentIndex,
          accountId: resolvedAccountId,
          note: input.note?.trim() || undefined,
          createdAt: new Date().toISOString(),
        };

        const nextSaved = roundMoney2(targetPlan.savedAmount + amt);
        const nextStatus: SavingsPlanStatus =
          targetPlan.targetAmount > 0 && nextSaved >= targetPlan.targetAmount
            ? 'completed'
            : 'active';

        const nextAccounts = applySavingsDepositToAccounts(
          prev.accounts,
          resolvedAccountId,
          amt,
          targetPlan.currency,
          1,
          prev.exchangeRatesToTHB
        );

        return {
          ...prev,
          accounts: nextAccounts,
          savingsPlans: (prev.savingsPlans || []).map((p) =>
            p.id === planId
              ? {
                  ...p,
                  savedAmount: nextSaved,
                  status: nextStatus,
                  deposits: [deposit, ...p.deposits],
                }
              : p
          ),
        };
      });
    },
    []
  );

  const toggleSavingsInstallment = useCallback(
    (
      planId: string,
      installmentIndex: number,
      amount: number,
      accountId?: string,
      date?: string
    ) => {
      setState((prev) => {
        const targetPlan = (prev.savingsPlans || []).find(
          (p) => p.id === planId
        );
        if (!targetPlan) return prev;

        const existingDeposit = targetPlan.deposits.find(
          (d) => d.installmentIndex === installmentIndex
        );

        if (existingDeposit) {
          const nextSaved = Math.max(
            0,
            roundMoney2(targetPlan.savedAmount - existingDeposit.amount)
          );
          const nextStatus: SavingsPlanStatus =
            targetPlan.targetAmount > 0 && nextSaved >= targetPlan.targetAmount
              ? 'completed'
              : 'active';

          const revertedAccounts = applySavingsDepositToAccounts(
            prev.accounts,
            existingDeposit.accountId,
            existingDeposit.amount,
            targetPlan.currency,
            -1,
            prev.exchangeRatesToTHB
          );

          return {
            ...prev,
            accounts: revertedAccounts,
            savingsPlans: (prev.savingsPlans || []).map((p) =>
              p.id === planId
                ? {
                    ...p,
                    savedAmount: nextSaved,
                    status: nextStatus,
                    deposits: p.deposits.filter(
                      (d) => d.id !== existingDeposit.id
                    ),
                  }
                : p
            ),
          };
        }

        const amt = roundMoney2(amount);
        if (!Number.isFinite(amt) || amt <= 0) return prev;

        const resolvedAccountId =
          accountId !== undefined
            ? accountId || undefined
            : targetPlan.linkedAccountId || undefined;

        const deposit: SavingsPlanDeposit = {
          id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          amount: amt,
          date: date || getTodayDateString(),
          installmentIndex,
          accountId: resolvedAccountId,
          createdAt: new Date().toISOString(),
        };

        const nextSaved = roundMoney2(targetPlan.savedAmount + amt);
        const nextStatus: SavingsPlanStatus =
          targetPlan.targetAmount > 0 && nextSaved >= targetPlan.targetAmount
            ? 'completed'
            : 'active';

        const nextAccounts = applySavingsDepositToAccounts(
          prev.accounts,
          resolvedAccountId,
          amt,
          targetPlan.currency,
          1,
          prev.exchangeRatesToTHB
        );

        return {
          ...prev,
          accounts: nextAccounts,
          savingsPlans: (prev.savingsPlans || []).map((p) =>
            p.id === planId
              ? {
                  ...p,
                  savedAmount: nextSaved,
                  status: nextStatus,
                  deposits: [deposit, ...p.deposits],
                }
              : p
          ),
        };
      });
    },
    []
  );

  /* ==================== 1. Debts & Installments ==================== */

  const addDebt = useCallback(
    (
      debtInput: Omit<DebtItem, 'id' | 'profileId' | 'createdAt'> & {
        createdAt?: string;
      }
    ) => {
      const created: DebtItem = {
        ...debtInput,
        id: `debt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: activeProfile.id,
        totalAmount: roundMoney2(debtInput.totalAmount),
        remainingAmount: roundMoney2(debtInput.remainingAmount),
        monthlyPayment: roundMoney2(debtInput.monthlyPayment),
        createdAt: debtInput.createdAt || new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        debts: [created, ...(prev.debts || [])],
      }));
    },
    [activeProfile.id]
  );

  const updateDebt = useCallback(
    (debtId: string, patch: Partial<Omit<DebtItem, 'id' | 'profileId'>>) => {
      setState((prev) => ({
        ...prev,
        debts: (prev.debts || []).map((d) =>
          d.id === debtId ? { ...d, ...patch } : d
        ),
      }));
    },
    []
  );

  const deleteDebt = useCallback((debtId: string) => {
    setState((prev) => ({
      ...prev,
      debts: (prev.debts || []).filter((d) => d.id !== debtId),
    }));
  }, []);

  const recordDebtPayment = useCallback(
    (
      debtId: string,
      arg2?:
        | number
        | {
            amount?: number;
            accountId?: string;
            categoryId?: string;
            date?: string;
            note?: string;
            createTransaction?: boolean;
          },
      arg3?: string,
      arg4?: string,
      arg5?: string
    ) => {
      const opts =
        typeof arg2 === 'number'
          ? {
              amount: arg2,
              accountId: arg3,
              date: arg4,
              note: arg5,
            }
          : arg2 || {};

      setState((prev) => {
        const target = (prev.debts || []).find((d) => d.id === debtId);
        if (!target) return prev;

        const rawPay =
          typeof opts.amount === 'number' && Number.isFinite(opts.amount)
            ? opts.amount
            : target.monthlyPayment > 0
              ? target.monthlyPayment
              : target.remainingAmount;
        const payAmt = Math.max(0, roundMoney2(rawPay));
        if (payAmt <= 0) return prev;

        const nextRemaining = Math.max(
          0,
          roundMoney2(target.remainingAmount - payAmt)
        );
        const nextPaidInstallments =
          typeof target.paidInstallments === 'number'
            ? target.paidInstallments + 1
            : 1;
        const nextDueDate = target.nextDueDate
          ? advanceIsoDateByCycle(target.nextDueDate, 'monthly')
          : undefined;
        const nextStatus = nextRemaining <= 0 ? 'paid_off' : target.status;

        const shouldCreateTx = opts.createTransaction !== false;
        const resolvedAccId =
          opts.accountId !== undefined
            ? opts.accountId || undefined
            : target.linkedAccountId || undefined;
        const fallbackExpCat =
          prev.categories.find(
            (c) =>
              (c.profileId === activeProfile.id || !c.profileId) &&
              c.type === 'expense'
          )?.id ||
          prev.categories[0]?.id ||
          'cat-bills';
        const resolvedCatId =
          opts.categoryId || target.linkedCategoryId || fallbackExpCat;

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (shouldCreateTx && resolvedAccId) {
          const baseCur = activeProfile.baseCurrency;
          const baseAmt =
            target.currency.toUpperCase() === baseCur.toUpperCase()
              ? payAmt
              : roundMoney2(
                  convertCurrencyAmount(
                    payAmt,
                    target.currency,
                    baseCur,
                    prev.exchangeRatesToTHB
                  )
                );

          const tx: FinanceTransaction = {
            id: `tx-debt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: payAmt,
            currency: target.currency,
            exchangeRateToBase: payAmt > 0 ? baseAmt / payAmt : 1,
            baseAmount: baseAmt,
            accountId: resolvedAccId,
            categoryId: resolvedCatId,
            tagIds: [],
            date: opts.date || getTodayDateString(),
            note: opts.note?.trim() || `${target.name}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(
            prev.accounts,
            tx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          );
          nextTransactions = [tx, ...prev.transactions];
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          debts: (prev.debts || []).map((d) =>
            d.id === debtId
              ? {
                  ...d,
                  remainingAmount: nextRemaining,
                  paidInstallments: nextPaidInstallments,
                  nextDueDate,
                  status: nextStatus,
                }
              : d
          ),
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency]
  );

  /* ==================== 2. Subscriptions ==================== */

  const addSubscription = useCallback(
    (
      subInput: Omit<SubscriptionItem, 'id' | 'profileId' | 'createdAt'> & {
        createdAt?: string;
      }
    ) => {
      const created: SubscriptionItem = {
        ...subInput,
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: activeProfile.id,
        amount: roundMoney2(subInput.amount),
        createdAt: subInput.createdAt || new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        subscriptions: [created, ...(prev.subscriptions || [])],
      }));
    },
    [activeProfile.id]
  );

  const updateSubscription = useCallback(
    (
      subId: string,
      patch: Partial<Omit<SubscriptionItem, 'id' | 'profileId'>>
    ) => {
      setState((prev) => ({
        ...prev,
        subscriptions: (prev.subscriptions || []).map((s) =>
          s.id === subId ? { ...s, ...patch } : s
        ),
      }));
    },
    []
  );

  const deleteSubscription = useCallback((subId: string) => {
    setState((prev) => ({
      ...prev,
      subscriptions: (prev.subscriptions || []).filter((s) => s.id !== subId),
    }));
  }, []);

  const recordSubscriptionPayment = useCallback(
    (
      subId: string,
      arg2?:
        | string
        | {
            amount?: number;
            accountId?: string;
            categoryId?: string;
            date?: string;
            note?: string;
            createTransaction?: boolean;
          },
      arg3?: string,
      arg4?: string
    ) => {
      const opts =
        typeof arg2 === 'string'
          ? { accountId: arg2, date: arg3, note: arg4 }
          : arg2 || {};

      setState((prev) => {
        const target = (prev.subscriptions || []).find((s) => s.id === subId);
        if (!target) return prev;

        const payAmt =
          typeof opts.amount === 'number' && Number.isFinite(opts.amount)
            ? roundMoney2(opts.amount)
            : roundMoney2(target.amount);
        const nextBillingDate = advanceIsoDateByCycle(
          target.nextBillingDate,
          target.cycle
        );

        const shouldCreateTx = opts.createTransaction !== false;
        const resolvedAccId =
          opts.accountId !== undefined
            ? opts.accountId || undefined
            : target.linkedAccountId || undefined;
        const fallbackExpCat =
          prev.categories.find(
            (c) =>
              (c.profileId === activeProfile.id || !c.profileId) &&
              c.type === 'expense'
          )?.id ||
          prev.categories[0]?.id ||
          'cat-bills';
        const resolvedCatId =
          opts.categoryId || target.linkedCategoryId || fallbackExpCat;

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (shouldCreateTx && resolvedAccId && payAmt > 0) {
          const baseCur = activeProfile.baseCurrency;
          const baseAmt =
            target.currency.toUpperCase() === baseCur.toUpperCase()
              ? payAmt
              : roundMoney2(
                  convertCurrencyAmount(
                    payAmt,
                    target.currency,
                    baseCur,
                    prev.exchangeRatesToTHB
                  )
                );

          const tx: FinanceTransaction = {
            id: `tx-sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: payAmt,
            currency: target.currency,
            exchangeRateToBase: payAmt > 0 ? baseAmt / payAmt : 1,
            baseAmount: baseAmt,
            accountId: resolvedAccId,
            categoryId: resolvedCatId,
            tagIds: [],
            date: opts.date || getTodayDateString(),
            note: opts.note?.trim() || `${target.name}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(
            prev.accounts,
            tx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          );
          nextTransactions = [tx, ...prev.transactions];
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          subscriptions: (prev.subscriptions || []).map((s) =>
            s.id === subId ? { ...s, nextBillingDate } : s
          ),
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency]
  );

  /* ==================== 3. Sinking Funds ==================== */

  const addSinkingFund = useCallback(
    (
      fundInput: Omit<SinkingFundItem, 'id' | 'profileId' | 'createdAt'> & {
        savedAmount?: number;
        status?: SinkingFundStatus;
        createdAt?: string;
      }
    ) => {
      const saved = roundMoney2(fundInput.savedAmount ?? 0);
      const target = roundMoney2(fundInput.targetAmount);
      const created: SinkingFundItem = {
        ...fundInput,
        id: `sf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: activeProfile.id,
        targetAmount: target,
        savedAmount: saved,
        status:
          fundInput.status ||
          (target > 0 && saved >= target ? 'completed' : 'active'),
        createdAt: fundInput.createdAt || new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        sinkingFunds: [created, ...(prev.sinkingFunds || [])],
      }));
    },
    [activeProfile.id]
  );

  const updateSinkingFund = useCallback(
    (
      fundId: string,
      patch: Partial<Omit<SinkingFundItem, 'id' | 'profileId'>>
    ) => {
      setState((prev) => ({
        ...prev,
        sinkingFunds: (prev.sinkingFunds || []).map((f) =>
          f.id === fundId ? { ...f, ...patch } : f
        ),
      }));
    },
    []
  );

  const deleteSinkingFund = useCallback((fundId: string) => {
    setState((prev) => ({
      ...prev,
      sinkingFunds: (prev.sinkingFunds || []).filter((f) => f.id !== fundId),
    }));
  }, []);

  const contributeSinkingFund = useCallback(
    (
      fundId: string,
      arg2:
        | number
        | {
            amount: number;
            fromAccountId?: string;
            toAccountId?: string;
            accountId?: string;
            createTransfer?: boolean;
            date?: string;
            note?: string;
          },
      arg3?: string,
      arg4?: string,
      arg5?: string
    ) => {
      const opts =
        typeof arg2 === 'number'
          ? {
              amount: arg2,
              fromAccountId: arg3,
              toAccountId: arg4,
              date: arg5,
            }
          : arg2;

      const amt = roundMoney2(opts.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;

      setState((prev) => {
        const target = (prev.sinkingFunds || []).find((f) => f.id === fundId);
        if (!target) return prev;

        const nextSaved = roundMoney2(target.savedAmount + amt);
        const nextStatus: SinkingFundStatus =
          target.targetAmount > 0 && nextSaved >= target.targetAmount
            ? 'completed'
            : target.status === 'paused'
              ? 'paused'
              : 'active';

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        const shouldTransfer = opts.createTransfer !== false;
        const fromAccId = opts.fromAccountId || opts.accountId;
        const toAccId = opts.toAccountId || target.linkedAccountId;

        if (shouldTransfer && fromAccId && toAccId && fromAccId !== toAccId) {
          const baseCur = activeProfile.baseCurrency;
          const baseAmt =
            target.currency.toUpperCase() === baseCur.toUpperCase()
              ? amt
              : roundMoney2(
                  convertCurrencyAmount(
                    amt,
                    target.currency,
                    baseCur,
                    prev.exchangeRatesToTHB
                  )
                );

          const tx: FinanceTransaction = {
            id: `tx-sf-in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            profileId: activeProfile.id,
            type: 'transfer',
            amount: amt,
            currency: target.currency,
            exchangeRateToBase: amt > 0 ? baseAmt / amt : 1,
            baseAmount: baseAmt,
            accountId: fromAccId,
            toAccountId: toAccId,
            categoryId: target.linkedCategoryId || 'cat-transfer',
            tagIds: [],
            date: opts.date || getTodayDateString(),
            note: opts.note?.trim() || `${target.name}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(
            prev.accounts,
            tx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          );
          nextTransactions = [tx, ...prev.transactions];
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          sinkingFunds: (prev.sinkingFunds || []).map((f) =>
            f.id === fundId
              ? { ...f, savedAmount: nextSaved, status: nextStatus }
              : f
          ),
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency]
  );

  const spendFromSinkingFund = useCallback(
    (
      fundId: string,
      arg2:
        | number
        | {
            amount: number;
            accountId?: string;
            categoryId?: string;
            date?: string;
            note?: string;
            createExpense?: boolean;
          },
      arg3?: string,
      arg4?: string,
      arg5?: string
    ) => {
      const opts =
        typeof arg2 === 'number'
          ? {
              amount: arg2,
              accountId: arg3,
              categoryId: arg4,
              date: arg5,
            }
          : arg2;

      const amt = roundMoney2(opts.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;

      setState((prev) => {
        const target = (prev.sinkingFunds || []).find((f) => f.id === fundId);
        if (!target) return prev;

        const nextSaved = Math.max(0, roundMoney2(target.savedAmount - amt));
        const shouldCreateExp = opts.createExpense !== false;
        const resolvedAccId =
          opts.accountId !== undefined
            ? opts.accountId || undefined
            : target.linkedAccountId || undefined;
        const fallbackExpCat =
          prev.categories.find(
            (c) =>
              (c.profileId === activeProfile.id || !c.profileId) &&
              c.type === 'expense'
          )?.id ||
          prev.categories[0]?.id ||
          'cat-shopping';
        const resolvedCatId =
          opts.categoryId || target.linkedCategoryId || fallbackExpCat;

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (shouldCreateExp && resolvedAccId) {
          const baseCur = activeProfile.baseCurrency;
          const baseAmt =
            target.currency.toUpperCase() === baseCur.toUpperCase()
              ? amt
              : roundMoney2(
                  convertCurrencyAmount(
                    amt,
                    target.currency,
                    baseCur,
                    prev.exchangeRatesToTHB
                  )
                );

          const tx: FinanceTransaction = {
            id: `tx-sf-out-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: amt,
            currency: target.currency,
            exchangeRateToBase: amt > 0 ? baseAmt / amt : 1,
            baseAmount: baseAmt,
            accountId: resolvedAccId,
            categoryId: resolvedCatId,
            tagIds: [],
            date: opts.date || getTodayDateString(),
            note: opts.note?.trim() || `${target.name}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(
            prev.accounts,
            tx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          );
          nextTransactions = [tx, ...prev.transactions];
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          sinkingFunds: (prev.sinkingFunds || []).map((f) =>
            f.id === fundId ? { ...f, savedAmount: nextSaved } : f
          ),
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency]
  );

  /* ==================== 4. Insurance ==================== */

  const addInsurance = useCallback(
    (
      insInput: Omit<InsuranceItem, 'id' | 'profileId' | 'createdAt'> & {
        createdAt?: string;
      }
    ) => {
      const created: InsuranceItem = {
        ...insInput,
        id: `ins-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        profileId: activeProfile.id,
        premiumAmount: roundMoney2(insInput.premiumAmount),
        createdAt: insInput.createdAt || new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        insurances: [created, ...(prev.insurances || [])],
      }));
    },
    [activeProfile.id]
  );

  const updateInsurance = useCallback(
    (
      insId: string,
      patch: Partial<Omit<InsuranceItem, 'id' | 'profileId'>>
    ) => {
      setState((prev) => ({
        ...prev,
        insurances: (prev.insurances || []).map((ins) =>
          ins.id === insId ? { ...ins, ...patch } : ins
        ),
      }));
    },
    []
  );

  const deleteInsurance = useCallback((insId: string) => {
    setState((prev) => ({
      ...prev,
      insurances: (prev.insurances || []).filter((ins) => ins.id !== insId),
    }));
  }, []);

  const recordInsurancePayment = useCallback(
    (
      insId: string,
      arg2?:
        | string
        | {
            amount?: number;
            accountId?: string;
            categoryId?: string;
            date?: string;
            cashValueIncrement?: number;
            note?: string;
            createTransaction?: boolean;
          },
      arg3?: string,
      arg4?: string
    ) => {
      const opts =
        typeof arg2 === 'string'
          ? { accountId: arg2, date: arg3, note: arg4 }
          : arg2 || {};

      setState((prev) => {
        const target = (prev.insurances || []).find((ins) => ins.id === insId);
        if (!target) return prev;

        const payAmt =
          typeof opts.amount === 'number' && Number.isFinite(opts.amount)
            ? roundMoney2(opts.amount)
            : roundMoney2(target.premiumAmount);
        const nextRenewalDate = advanceIsoDateByCycle(
          target.renewalDate,
          target.cycle
        );
        const nextCashValue =
          typeof opts.cashValueIncrement === 'number' &&
          Number.isFinite(opts.cashValueIncrement)
            ? roundMoney2((target.cashValue || 0) + opts.cashValueIncrement)
            : target.cashValue;

        const shouldCreateTx = opts.createTransaction !== false;
        const resolvedAccId =
          opts.accountId !== undefined
            ? opts.accountId || undefined
            : target.linkedAccountId || undefined;
        const fallbackExpCat =
          prev.categories.find(
            (c) =>
              (c.profileId === activeProfile.id || !c.profileId) &&
              c.type === 'expense'
          )?.id ||
          prev.categories[0]?.id ||
          'cat-bills';
        const resolvedCatId =
          opts.categoryId || target.linkedCategoryId || fallbackExpCat;

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (shouldCreateTx && resolvedAccId && payAmt > 0) {
          const baseCur = activeProfile.baseCurrency;
          const baseAmt =
            target.currency.toUpperCase() === baseCur.toUpperCase()
              ? payAmt
              : roundMoney2(
                  convertCurrencyAmount(
                    payAmt,
                    target.currency,
                    baseCur,
                    prev.exchangeRatesToTHB
                  )
                );

          const tx: FinanceTransaction = {
            id: `tx-ins-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: payAmt,
            currency: target.currency,
            exchangeRateToBase: payAmt > 0 ? baseAmt / payAmt : 1,
            baseAmount: baseAmt,
            accountId: resolvedAccId,
            categoryId: resolvedCatId,
            tagIds: [],
            date: opts.date || getTodayDateString(),
            note: opts.note?.trim() || `${target.name}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(
            prev.accounts,
            tx,
            1,
            baseCur,
            prev.exchangeRatesToTHB
          );
          nextTransactions = [tx, ...prev.transactions];
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTransactions,
          insurances: (prev.insurances || []).map((ins) =>
            ins.id === insId
              ? {
                  ...ins,
                  renewalDate: nextRenewalDate,
                  cashValue: nextCashValue,
                }
              : ins
          ),
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency]
  );

  /* ==================== Monthly Estimates ==================== */

  const addEstimateGroup = useCallback(
    (title: string, kind: 'income' | 'expense') => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newGroup: MonthlyEstimateGroup = {
        id: `est-${Date.now()}`,
        profileId: activeProfile.id,
        title: trimmed,
        kind,
        items: [],
      };
      setState((prev) => ({
        ...prev,
        estimates: [...prev.estimates, newGroup],
      }));
    },
    [activeProfile.id]
  );

  const deleteEstimateGroup = useCallback((groupId: string) => {
    setState((prev) => ({
      ...prev,
      estimates: prev.estimates.filter((g) => g.id !== groupId),
    }));
  }, []);

  const addEstimateItem = useCallback(
    (groupId: string, label: string, amount: number) => {
      const trimmed = label.trim();
      if (!trimmed || !Number.isFinite(amount)) return;
      setState((prev) => ({
        ...prev,
        estimates: prev.estimates.map((g) =>
          g.id === groupId
            ? {
                ...g,
                items: [
                  ...g.items,
                  { id: `est-item-${Date.now()}`, label: trimmed, amount },
                ],
              }
            : g
        ),
      }));
    },
    []
  );

  const updateEstimateItem = useCallback(
    (groupId: string, itemId: string, patch: Partial<EstimateSubItem>) => {
      setState((prev) => ({
        ...prev,
        estimates: prev.estimates.map((g) =>
          g.id === groupId
            ? {
                ...g,
                items: g.items.map((item) =>
                  item.id === itemId ? { ...item, ...patch } : item
                ),
              }
            : g
        ),
      }));
    },
    []
  );

  const deleteEstimateItem = useCallback((groupId: string, itemId: string) => {
    setState((prev) => ({
      ...prev,
      estimates: prev.estimates.map((g) =>
        g.id === groupId
          ? { ...g, items: g.items.filter((item) => item.id !== itemId) }
          : g
      ),
    }));
  }, []);

  const exportStateJson = useCallback(() => {
    const payloadWithColors = {
      ...state,
      syncedThemeColors: collectLocalThemeColors(state.profiles),
    };
    return JSON.stringify(payloadWithColors, null, 2);
  }, [state]);

  const importStateJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText) as FinanceState & {
          syncedThemeColors?: WorkspaceCloudPayload['syncedThemeColors'];
        };
        if (
          !parsed ||
          !Array.isArray(parsed.profiles) ||
          parsed.profiles.length === 0
        ) {
          return {
            ok: false,
            error: 'โครงสร้างไฟล์ JSON ไม่ถูกต้องหรือไม่พบโปรไฟล์',
          };
        }
        const { syncedThemeColors, ...pureFinanceState } = parsed;
        const hydrated = hydrateWithSubCategories({
          ...createSeedFinanceState(),
          ...pureFinanceState,
        });
        syncRemoteMediaToLocalStorage(hydrated.profiles);
        if (syncedThemeColors) {
          applyCloudThemeColors(syncedThemeColors);
        }
        setState(hydrated);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบรูปแบบไฟล์',
        };
      }
    },
    []
  );

  const resetDemoData = useCallback(() => {
    const fresh = hydrateWithSubCategories(createSeedFinanceState());
    setState(fresh);
    setSelectedYearMonth(getCurrentYearMonth());
  }, []);

  const value: FinanceContextValue = useMemo(
    () => ({
      state,
      activeProfile,
      authUserId,
      isAuthenticated,
      selectedYearMonth,
      setSelectedYearMonth,
      cloudStatus,
      cloudError,
      lastSyncAt,
      pendingSyncCount,
      syncNow,
      listBackups,
      restoreBackup,
      switchProfile,
      addProfile,
      updateProfile,
      deleteProfile,
      setLanguage,
      setBaseCurrency,
      setCarryOverEnabled,
      setExchangeRate,
      addAccount,
      updateAccount,
      deleteAccount,
      addCategory,
      updateCategory,
      deleteCategory,
      toggleCategoryInUse,
      activatePresetCategory,
      reorderCategories,
      deleteUnusedCategories,
      addSubCategory,
      updateSubCategory,
      deleteSubCategory,
      addTag,
      deleteTag,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      setOverallBudget,
      addBudget,
      upsertBudget,
      updateBudget,
      deleteBudget,
      addSavingsPlan,
      updateSavingsPlan,
      deleteSavingsPlan,
      recordSavingsDeposit,
      toggleSavingsInstallment,
      addDebt,
      updateDebt,
      deleteDebt,
      recordDebtPayment,
      addSubscription,
      updateSubscription,
      deleteSubscription,
      recordSubscriptionPayment,
      addSinkingFund,
      updateSinkingFund,
      deleteSinkingFund,
      contributeSinkingFund,
      spendFromSinkingFund,
      addInsurance,
      updateInsurance,
      deleteInsurance,
      recordInsurancePayment,
      addEstimateGroup,
      deleteEstimateGroup,
      addEstimateItem,
      updateEstimateItem,
      deleteEstimateItem,
      exportStateJson,
      importStateJson,
      resetDemoData,
    }),
    [
      state,
      activeProfile,
      authUserId,
      isAuthenticated,
      selectedYearMonth,
      cloudStatus,
      cloudError,
      lastSyncAt,
      pendingSyncCount,
      syncNow,
      listBackups,
      restoreBackup,
      switchProfile,
      addProfile,
      updateProfile,
      deleteProfile,
      setLanguage,
      setBaseCurrency,
      setCarryOverEnabled,
      setExchangeRate,
      addAccount,
      updateAccount,
      deleteAccount,
      addCategory,
      updateCategory,
      deleteCategory,
      toggleCategoryInUse,
      activatePresetCategory,
      reorderCategories,
      deleteUnusedCategories,
      addSubCategory,
      updateSubCategory,
      deleteSubCategory,
      addTag,
      deleteTag,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      setOverallBudget,
      addBudget,
      upsertBudget,
      updateBudget,
      deleteBudget,
      addSavingsPlan,
      updateSavingsPlan,
      deleteSavingsPlan,
      recordSavingsDeposit,
      toggleSavingsInstallment,
      addDebt,
      updateDebt,
      deleteDebt,
      recordDebtPayment,
      addSubscription,
      updateSubscription,
      deleteSubscription,
      recordSubscriptionPayment,
      addSinkingFund,
      updateSinkingFund,
      deleteSinkingFund,
      contributeSinkingFund,
      spendFromSinkingFund,
      addInsurance,
      updateInsurance,
      deleteInsurance,
      recordInsurancePayment,
      addEstimateGroup,
      deleteEstimateGroup,
      addEstimateItem,
      updateEstimateItem,
      deleteEstimateItem,
      exportStateJson,
      importStateJson,
      resetDemoData,
    ]
  );

  return (
    <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used within FinanceProvider');
  }
  return ctx;
}