import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  BehaviorTag,
  BudgetTarget,
  DebtItem,
  EstimateSubItem,
  FinanceAccount,
  FinanceCategory,
  FinanceProfile,
  FinanceState,
  FinanceTransaction,
  InsuranceItem,
  LanguageCode,
  MonthlyEstimateGroup,
  SinkingFundItem,
  SubscriptionItem,
} from '../types/finance';
import {
  advanceDateByCycle,
  convertCurrencyAmount,
  resolveLinkedParentAccount,
} from '../utils/financeCalc';
import {
  createSeedFinanceState,
  getCurrentYearMonth,
  getTodayDateString,
} from './seedData';

const LEGACY_STORAGE_KEY = 'grace_finance_state_v1';
const GUEST_LANG_KEY = 'grace_finance_guest_lang_v1';

function getUserStorageKey(userId: string): string {
  return `grace_finance_state_user_${userId}`;
}

function loadGuestLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(GUEST_LANG_KEY);
    return saved === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

function normalizeStateArrays(rawState: FinanceState): FinanceState {
  return {
    ...rawState,
    debts: Array.isArray(rawState.debts) ? rawState.debts : [],
    subscriptions: Array.isArray(rawState.subscriptions)
      ? rawState.subscriptions
      : [],
    sinkingFunds: Array.isArray(rawState.sinkingFunds)
      ? rawState.sinkingFunds
      : [],
    insurances: Array.isArray(rawState.insurances) ? rawState.insurances : [],
  };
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
    tags: [],
    transactions: [],
    budgets: [],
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

function loadUserStateFromLocal(userId: string): FinanceState {
  try {
    const userKey = getUserStorageKey(userId);
    const rawUser = localStorage.getItem(userKey);
    if (rawUser) {
      const parsed = JSON.parse(rawUser) as FinanceState;
      if (
        parsed &&
        Array.isArray(parsed.profiles) &&
        parsed.profiles.length > 0
      ) {
        return normalizeStateArrays({
          ...createSeedFinanceState(),
          ...parsed,
        });
      }
    }

    // ถ้าเพิ่งล็อกอินครั้งแรกและเคยมีข้อมูลเดิมในเครื่อง ให้ดึงมาใช้ต่อโดยไม่หาย
    const rawLegacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawLegacy) {
      const parsedLegacy = JSON.parse(rawLegacy) as FinanceState;
      if (
        parsedLegacy &&
        Array.isArray(parsedLegacy.profiles) &&
        parsedLegacy.profiles.length > 0
      ) {
        return normalizeStateArrays({
          ...createSeedFinanceState(),
          ...parsedLegacy,
        });
      }
    }
  } catch {
    // ignore storage errors
  }
  return normalizeStateArrays(createSeedFinanceState());
}

function resolveDeltaAccountId(
  accounts: FinanceAccount[],
  accountId: string | undefined
): string {
  if (!accountId) return '';
  const target = accounts.find((a) => a.id === accountId);
  if (!target) return accountId;
  const parent = resolveLinkedParentAccount(target, accounts);
  return parent ? parent.id : target.id;
}

function applyAccountDelta(
  accounts: FinanceAccount[],
  tx: FinanceTransaction,
  direction: 1 | -1
): FinanceAccount[] {
  const effectiveFromId = resolveDeltaAccountId(accounts, tx.accountId);
  const effectiveToId = resolveDeltaAccountId(accounts, tx.toAccountId);

  return accounts.map((acc) => {
    if (tx.type === 'income' && effectiveFromId && acc.id === effectiveFromId) {
      const nextBal =
        acc.kind === 'credit_card'
          ? acc.balance - direction * tx.amount
          : acc.balance + direction * tx.amount;
      return { ...acc, balance: nextBal };
    }
    if (
      tx.type === 'expense' &&
      effectiveFromId &&
      acc.id === effectiveFromId
    ) {
      const nextBal =
        acc.kind === 'credit_card'
          ? acc.balance + direction * tx.amount
          : acc.balance - direction * tx.amount;
      return { ...acc, balance: nextBal };
    }
    if (tx.type === 'transfer') {
      if (effectiveFromId && acc.id === effectiveFromId) {
        return { ...acc, balance: acc.balance - direction * tx.amount };
      }
      if (effectiveToId && acc.id === effectiveToId) {
        return { ...acc, balance: acc.balance + direction * tx.amount };
      }
    }
    return acc;
  });
}

export interface DebtPaymentOptions {
  amount: number;
  date?: string;
  accountId?: string;
  categoryId?: string;
  note?: string;
  createTransaction?: boolean;
}

export interface RecurringPaymentOptions {
  date?: string;
  accountId?: string;
  categoryId?: string;
  note?: string;
  createTransaction?: boolean;
}

export interface SinkingFundContributeOptions {
  amount: number;
  date?: string;
  fromAccountId?: string;
  toAccountId?: string;
  note?: string;
  createTransfer?: boolean;
}

export interface SinkingFundSpendOptions {
  amount: number;
  date?: string;
  accountId?: string;
  categoryId?: string;
  note?: string;
  createExpense?: boolean;
}

interface FinanceProviderProps {
  authUserId?: string | null;
  children: React.ReactNode;
}

interface FinanceContextValue {
  state: FinanceState;
  activeProfile: FinanceProfile;
  isAuthenticated: boolean;
  selectedYearMonth: string;
  setSelectedYearMonth: (ym: string) => void;
  cloudStatus: 'local' | 'syncing' | 'synced' | 'error';
  lastSyncAt: string | null;
  syncNow: () => Promise<void>;

  // Profile actions
  switchProfile: (profileId: string) => void;
  addProfile: (name: string, baseCurrency?: string, subtitle?: string) => void;
  updateProfile: (profileId: string, patch: Partial<FinanceProfile>) => void;
  deleteProfile: (profileId: string) => void;
  setLanguage: (lang: LanguageCode) => void;
  setBaseCurrency: (currency: string) => void;
  setCarryOverEnabled: (enabled: boolean) => void;
  setExchangeRate: (currency: string, rateToTHB: number) => void;
  updateExchangeRate: (currency: string, rateToTHB: number) => void;

  // Account & card actions
  addAccount: (account: Omit<FinanceAccount, 'id' | 'profileId'>) => void;
  updateAccount: (accountId: string, patch: Partial<FinanceAccount>) => void;
  deleteAccount: (accountId: string) => void;

  // Category & tag actions
  addCategory: (
    category: Omit<FinanceCategory, 'id' | 'profileId'> & {
      profileId?: string;
    }
  ) => void;
  updateCategory: (
    categoryId: string,
    patch: Partial<Omit<FinanceCategory, 'id'>>
  ) => void;
  deleteCategory: (categoryId: string) => void;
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
      createdAt?: string;
    }
  ) => void;
  updateTransaction: (
    txId: string,
    patch: Partial<Omit<FinanceTransaction, 'id' | 'profileId'>>
  ) => void;
  deleteTransaction: (txId: string) => void;

  // Budget & target actions
  addBudget: (budget: Omit<BudgetTarget, 'id' | 'profileId'>) => void;
  updateBudget: (budgetId: string, patch: Partial<BudgetTarget>) => void;
  deleteBudget: (budgetId: string) => void;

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

  // 1. Debt & Installments actions
  addDebt: (
    debt: Omit<DebtItem, 'id' | 'profileId' | 'createdAt'>
  ) => void;
  updateDebt: (debtId: string, patch: Partial<DebtItem>) => void;
  deleteDebt: (debtId: string) => void;
  recordDebtPayment: (debtId: string, options: DebtPaymentOptions) => void;

  // 2. Subscriptions actions
  addSubscription: (
    sub: Omit<SubscriptionItem, 'id' | 'profileId' | 'createdAt'>
  ) => void;
  updateSubscription: (
    subId: string,
    patch: Partial<SubscriptionItem>
  ) => void;
  deleteSubscription: (subId: string) => void;
  recordSubscriptionPayment: (
    subId: string,
    options?: RecurringPaymentOptions
  ) => void;

  // 3. Sinking Funds actions
  addSinkingFund: (
    fund: Omit<SinkingFundItem, 'id' | 'profileId' | 'createdAt'>
  ) => void;
  updateSinkingFund: (
    fundId: string,
    patch: Partial<SinkingFundItem>
  ) => void;
  deleteSinkingFund: (fundId: string) => void;
  contributeSinkingFund: (
    fundId: string,
    options: SinkingFundContributeOptions
  ) => void;
  spendFromSinkingFund: (
    fundId: string,
    options: SinkingFundSpendOptions
  ) => void;

  // 4. Insurance actions
  addInsurance: (
    ins: Omit<InsuranceItem, 'id' | 'profileId' | 'createdAt'>
  ) => void;
  updateInsurance: (insId: string, patch: Partial<InsuranceItem>) => void;
  deleteInsurance: (insId: string) => void;
  recordInsurancePayment: (
    insId: string,
    options?: RecurringPaymentOptions
  ) => void;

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
      ? loadUserStateFromLocal(authUserId)
      : createGuestEmptyState()
  );
  const [selectedYearMonth, setSelectedYearMonth] =
    useState<string>(getCurrentYearMonth);
  const [cloudStatus, setCloudStatus] = useState<
    'local' | 'syncing' | 'synced' | 'error'
  >('local');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const hydratedCloudUserRef = useRef<string | null>(null);
  const skipNextAutoSaveRef = useRef<boolean>(false);

  // สลับข้อมูลทันทีเมื่อ Login หรือ Logout
  useEffect(() => {
    if (!authUserId) {
      hydratedCloudUserRef.current = null;
      setCloudStatus('local');
      setLastSyncAt(null);
      setState(createGuestEmptyState(loadGuestLanguage()));
      return;
    }

    const localState = loadUserStateFromLocal(authUserId);
    skipNextAutoSaveRef.current = true;
    setState(localState);

    if (!isSupabaseConfigured || !supabase) {
      setCloudStatus('local');
      return;
    }

    let active = true;
    setCloudStatus('syncing');

    supabase
      .from('grace_finance_states')
      .select('payload, updated_at')
      .eq('user_id', authUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setCloudStatus('error');
          return;
        }
        hydratedCloudUserRef.current = authUserId;
        if (
          data?.payload &&
          Array.isArray((data.payload as FinanceState).profiles) &&
          (data.payload as FinanceState).profiles.length > 0
        ) {
          skipNextAutoSaveRef.current = true;
          setState(
            normalizeStateArrays({
              ...createSeedFinanceState(),
              ...(data.payload as FinanceState),
            })
          );
          setLastSyncAt(data.updated_at || new Date().toISOString());
          setCloudStatus('synced');
        } else {
          setCloudStatus('synced');
        }
      });

    return () => {
      active = false;
    };
  }, [authUserId]);

  // บันทึกลง localStorage เฉพาะตอนที่เข้าสู่ระบบแล้วเท่านั้น
  useEffect(() => {
    if (!authUserId) return;
    try {
      const serialized = JSON.stringify(state);
      localStorage.setItem(getUserStorageKey(authUserId), serialized);
      localStorage.setItem(LEGACY_STORAGE_KEY, serialized);
    } catch {
      // ignore storage quota errors
    }
  }, [state, authUserId]);

  // ซิงก์ขึ้น Supabase อัตโนมัติ (Debounce 800ms)
  useEffect(() => {
    if (!authUserId || !isSupabaseConfigured || !supabase) return;
    if (hydratedCloudUserRef.current !== authUserId) return;

    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      setCloudStatus('syncing');
      const nowIso = new Date().toISOString();
      supabase
        ?.from('grace_finance_states')
        .upsert(
          {
            user_id: authUserId,
            payload: state,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        )
        .then(({ error }) => {
          if (error) {
            setCloudStatus('error');
          } else {
            setLastSyncAt(nowIso);
            setCloudStatus('synced');
          }
        });
    }, 800);

    return () => window.clearTimeout(timer);
  }, [state, authUserId]);

  const activeProfile = useMemo(() => {
    return (
      state.profiles.find((p) => p.id === state.activeProfileId) ??
      state.profiles[0]
    );
  }, [state.profiles, state.activeProfileId]);

  const mutateWithTimestamp = useCallback(
    (updater: (prev: FinanceState) => FinanceState) => {
      setState((prev) => normalizeStateArrays(updater(prev)));
    },
    []
  );

  const syncNow = useCallback(async () => {
    if (!authUserId || !isSupabaseConfigured || !supabase) {
      setCloudStatus('local');
      return;
    }
    setCloudStatus('syncing');
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from('grace_finance_states').upsert(
        {
          user_id: authUserId,
          payload: state,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (error) {
        setCloudStatus('error');
        return;
      }
      setLastSyncAt(nowIso);
      setCloudStatus('synced');
    } catch {
      setCloudStatus('error');
    }
  }, [authUserId, state]);

  /* ==================== Profile Actions ==================== */

  const switchProfile = useCallback((profileId: string) => {
    setState((prev) => ({
      ...prev,
      activeProfileId: profileId,
    }));
  }, []);

  const addProfile = useCallback(
    (name: string, baseCurrency = 'THB', subtitle = '') => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newId = `prof-${Date.now()}`;
      const newProfile: FinanceProfile = {
        id: newId,
        name: trimmed,
        subtitle: subtitle.trim() || undefined,
        baseCurrency: baseCurrency.toUpperCase() || 'THB',
        language: activeProfile.language,
        carryOverEnabled: false,
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        activeProfileId: newId,
        profiles: [...prev.profiles, newProfile],
      }));
    },
    [activeProfile.language, mutateWithTimestamp]
  );

  const updateProfile = useCallback(
    (profileId: string, patch: Partial<FinanceProfile>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === profileId ? { ...p, ...patch } : p
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteProfile = useCallback(
    (profileId: string) => {
      mutateWithTimestamp((prev) => {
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
          categories: prev.categories.filter((c) => c.profileId !== profileId),
          tags: prev.tags.filter((t) => t.profileId !== profileId),
          transactions: prev.transactions.filter(
            (tx) => tx.profileId !== profileId
          ),
          budgets: prev.budgets.filter((b) => b.profileId !== profileId),
          estimates: prev.estimates.filter((e) => e.profileId !== profileId),
          debts: (prev.debts || []).filter((d) => d.profileId !== profileId),
          subscriptions: (prev.subscriptions || []).filter(
            (s) => s.profileId !== profileId
          ),
          sinkingFunds: (prev.sinkingFunds || []).filter(
            (f) => f.profileId !== profileId
          ),
          insurances: (prev.insurances || []).filter(
            (ins) => ins.profileId !== profileId
          ),
        };
      });
    },
    [mutateWithTimestamp]
  );

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      try {
        localStorage.setItem(GUEST_LANG_KEY, lang);
      } catch {
        // ignore
      }
      mutateWithTimestamp((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === prev.activeProfileId ? { ...p, language: lang } : p
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const setBaseCurrency = useCallback(
    (currency: string) => {
      const clean = currency.trim().toUpperCase();
      if (!clean) return;
      mutateWithTimestamp((prev) => {
        const nextTransactions = prev.transactions.map((tx) => {
          if (tx.profileId !== prev.activeProfileId) return tx;
          const nextBaseAmount = convertCurrencyAmount(
            tx.amount,
            tx.currency,
            clean,
            prev.exchangeRatesToTHB
          );
          const rate = tx.amount > 0 ? nextBaseAmount / tx.amount : 1;
          return {
            ...tx,
            exchangeRateToBase: rate,
            baseAmount: nextBaseAmount,
          };
        });

        return {
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === prev.activeProfileId ? { ...p, baseCurrency: clean } : p
          ),
          transactions: nextTransactions,
        };
      });
    },
    [mutateWithTimestamp]
  );

  const setCarryOverEnabled = useCallback(
    (enabled: boolean) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === prev.activeProfileId
            ? { ...p, carryOverEnabled: enabled }
            : p
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const setExchangeRate = useCallback(
    (currency: string, rateToTHB: number) => {
      const clean = currency.trim().toUpperCase();
      if (!clean || !Number.isFinite(rateToTHB) || rateToTHB <= 0) return;
      mutateWithTimestamp((prev) => {
        const nextRates = {
          ...prev.exchangeRatesToTHB,
          [clean]: rateToTHB,
        };
        const activeProf =
          prev.profiles.find((p) => p.id === prev.activeProfileId) ??
          prev.profiles[0];
        const nextTransactions = prev.transactions.map((tx) => {
          if (tx.profileId !== activeProf.id) return tx;
          const nextBaseAmount = convertCurrencyAmount(
            tx.amount,
            tx.currency,
            activeProf.baseCurrency,
            nextRates
          );
          const rate = tx.amount > 0 ? nextBaseAmount / tx.amount : 1;
          return {
            ...tx,
            exchangeRateToBase: rate,
            baseAmount: nextBaseAmount,
          };
        });

        return {
          ...prev,
          exchangeRatesToTHB: nextRates,
          transactions: nextTransactions,
        };
      });
    },
    [mutateWithTimestamp]
  );

  /* ==================== Account & Card Actions ==================== */

  const addAccount = useCallback(
    (account: Omit<FinanceAccount, 'id' | 'profileId'>) => {
      const newAcc: FinanceAccount = {
        ...account,
        id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        accounts: [...prev.accounts, newAcc],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateAccount = useCallback(
    (accountId: string, patch: Partial<FinanceAccount>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, ...patch } : a
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteAccount = useCallback(
    (accountId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
      }));
    },
    [mutateWithTimestamp]
  );

  /* ==================== Category & Tag Actions ==================== */

  const addCategory = useCallback(
    (
      category: Omit<FinanceCategory, 'id' | 'profileId'> & {
        profileId?: string;
      }
    ) => {
      const newCat: FinanceCategory = {
        ...category,
        id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: category.profileId || activeProfile.id,
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        categories: [...prev.categories, newCat],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateCategory = useCallback(
    (categoryId: string, patch: Partial<Omit<FinanceCategory, 'id'>>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, ...patch } : c
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
      }));
    },
    [mutateWithTimestamp]
  );

  const addTag = useCallback(
    (name: string, color?: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newTag: BehaviorTag = {
        id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        name: trimmed,
        color,
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        tags: [...prev.tags, newTag],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const deleteTag = useCallback(
    (tagId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        tags: prev.tags.filter((t) => t.id !== tagId),
        transactions: prev.transactions.map((tx) => ({
          ...tx,
          tagIds: (tx.tagIds || []).filter((id) => id !== tagId),
        })),
      }));
    },
    [mutateWithTimestamp]
  );

  /* ==================== Transaction Actions ==================== */

  const addTransaction = useCallback(
    (
      tx: Omit<
        FinanceTransaction,
        'id' | 'profileId' | 'baseAmount' | 'exchangeRateToBase' | 'createdAt'
      > & {
        date?: string;
        exchangeRateToBase?: number;
        createdAt?: string;
      }
    ) => {
      mutateWithTimestamp((prev) => {
        const txCurrency = tx.currency || activeProfile.baseCurrency;
        const baseAmount = convertCurrencyAmount(
          tx.amount,
          txCurrency,
          activeProfile.baseCurrency,
          prev.exchangeRatesToTHB
        );
        const computedRate =
          typeof tx.exchangeRateToBase === 'number' &&
          Number.isFinite(tx.exchangeRateToBase) &&
          tx.exchangeRateToBase > 0
            ? tx.exchangeRateToBase
            : tx.amount > 0
              ? baseAmount / tx.amount
              : 1;

        const newTx: FinanceTransaction = {
          ...tx,
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          profileId: activeProfile.id,
          currency: txCurrency,
          exchangeRateToBase: computedRate,
          baseAmount,
          date: tx.date || getTodayDateString(),
          tagIds: Array.isArray(tx.tagIds) ? tx.tagIds : [],
          createdAt: tx.createdAt || new Date().toISOString(),
        };

        return {
          ...prev,
          accounts: applyAccountDelta(prev.accounts, newTx, 1),
          transactions: [newTx, ...prev.transactions],
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  const updateTransaction = useCallback(
    (
      txId: string,
      patch: Partial<Omit<FinanceTransaction, 'id' | 'profileId'>>
    ) => {
      mutateWithTimestamp((prev) => {
        const existing = prev.transactions.find((t) => t.id === txId);
        if (!existing) return prev;

        const revertedAccounts = applyAccountDelta(prev.accounts, existing, -1);
        const nextAmount = patch.amount ?? existing.amount;
        const nextCurrency = patch.currency ?? existing.currency;
        const nextBaseAmount = convertCurrencyAmount(
          nextAmount,
          nextCurrency,
          activeProfile.baseCurrency,
          prev.exchangeRatesToTHB
        );
        const nextRate = nextAmount > 0 ? nextBaseAmount / nextAmount : 1;

        const updatedTx: FinanceTransaction = {
          ...existing,
          ...patch,
          amount: nextAmount,
          currency: nextCurrency,
          exchangeRateToBase: nextRate,
          baseAmount: nextBaseAmount,
        };

        return {
          ...prev,
          accounts: applyAccountDelta(revertedAccounts, updatedTx, 1),
          transactions: prev.transactions.map((t) =>
            t.id === txId ? updatedTx : t
          ),
        };
      });
    },
    [activeProfile.baseCurrency, mutateWithTimestamp]
  );

  const deleteTransaction = useCallback(
    (txId: string) => {
      mutateWithTimestamp((prev) => {
        const existing = prev.transactions.find((t) => t.id === txId);
        if (!existing) return prev;
        return {
          ...prev,
          accounts: applyAccountDelta(prev.accounts, existing, -1),
          transactions: prev.transactions.filter((t) => t.id !== txId),
        };
      });
    },
    [mutateWithTimestamp]
  );

  /* ==================== Budget & Estimate Actions ==================== */

  const addBudget = useCallback(
    (budget: Omit<BudgetTarget, 'id' | 'profileId'>) => {
      const newBudget: BudgetTarget = {
        ...budget,
        id: `bud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        budgets: [...prev.budgets, newBudget],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateBudget = useCallback(
    (budgetId: string, patch: Partial<BudgetTarget>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        budgets: prev.budgets.map((b) =>
          b.id === budgetId ? { ...b, ...patch } : b
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteBudget = useCallback(
    (budgetId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== budgetId),
      }));
    },
    [mutateWithTimestamp]
  );

  const addEstimateGroup = useCallback(
    (title: string, kind: 'income' | 'expense') => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newGroup: MonthlyEstimateGroup = {
        id: `est-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        title: trimmed,
        kind,
        items: [],
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        estimates: [...prev.estimates, newGroup],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const deleteEstimateGroup = useCallback(
    (groupId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        estimates: prev.estimates.filter((g) => g.id !== groupId),
      }));
    },
    [mutateWithTimestamp]
  );

  const addEstimateItem = useCallback(
    (groupId: string, label: string, amount: number) => {
      const trimmed = label.trim();
      if (!trimmed || !Number.isFinite(amount)) return;
      mutateWithTimestamp((prev) => ({
        ...prev,
        estimates: prev.estimates.map((g) =>
          g.id === groupId
            ? {
                ...g,
                items: [
                  ...g.items,
                  {
                    id: `est-item-${Date.now()}-${Math.random()
                      .toString(36)
                      .slice(2, 5)}`,
                    label: trimmed,
                    amount,
                  },
                ],
              }
            : g
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const updateEstimateItem = useCallback(
    (groupId: string, itemId: string, patch: Partial<EstimateSubItem>) => {
      mutateWithTimestamp((prev) => ({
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
    [mutateWithTimestamp]
  );

  const deleteEstimateItem = useCallback(
    (groupId: string, itemId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        estimates: prev.estimates.map((g) =>
          g.id === groupId
            ? { ...g, items: g.items.filter((item) => item.id !== itemId) }
            : g
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  /* ==================== 1. Debt & Installments Actions ==================== */

  const addDebt = useCallback(
    (debt: Omit<DebtItem, 'id' | 'profileId' | 'createdAt'>) => {
      const newDebt: DebtItem = {
        ...debt,
        id: `debt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        remainingAmount: Math.max(0, debt.remainingAmount),
        totalAmount: Math.max(0, debt.totalAmount),
        monthlyPayment: Math.max(0, debt.monthlyPayment),
        createdAt: new Date().toISOString(),
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        debts: [newDebt, ...(prev.debts || [])],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateDebt = useCallback(
    (debtId: string, patch: Partial<DebtItem>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        debts: (prev.debts || []).map((d) =>
          d.id === debtId ? { ...d, ...patch } : d
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteDebt = useCallback(
    (debtId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        debts: (prev.debts || []).filter((d) => d.id !== debtId),
      }));
    },
    [mutateWithTimestamp]
  );

  const recordDebtPayment = useCallback(
    (debtId: string, options: DebtPaymentOptions) => {
      const payAmt = Number(options.amount);
      if (!Number.isFinite(payAmt) || payAmt <= 0) return;

      mutateWithTimestamp((prev) => {
        const list = prev.debts || [];
        const target = list.find((d) => d.id === debtId);
        if (!target) return prev;

        const nextRemaining = Math.max(0, target.remainingAmount - payAmt);
        const nextPaidInstallments =
          typeof target.paidInstallments === 'number'
            ? target.paidInstallments + 1
            : undefined;
        const isPaidOff =
          nextRemaining <= 0.01 ||
          (typeof target.totalInstallments === 'number' &&
            typeof nextPaidInstallments === 'number' &&
            nextPaidInstallments >= target.totalInstallments);

        const nextDueDate = target.nextDueDate
          ? advanceDateByCycle(target.nextDueDate, 'monthly')
          : undefined;

        const updatedDebts = list.map((d) =>
          d.id === debtId
            ? {
                ...d,
                remainingAmount: isPaidOff ? 0 : nextRemaining,
                paidInstallments: nextPaidInstallments,
                nextDueDate,
                status: isPaidOff ? ('paid_off' as const) : d.status,
              }
            : d
        );

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (options.createTransaction !== false) {
          const txDate = options.date || getTodayDateString();
          const txAccountId = options.accountId ?? target.linkedAccountId ?? '';
          const txCategoryId =
            options.categoryId ?? target.linkedCategoryId ?? 'uncategorized';
          const baseAmount = convertCurrencyAmount(
            payAmt,
            target.currency,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          );
          const installmentText =
            typeof nextPaidInstallments === 'number' &&
            typeof target.totalInstallments === 'number'
              ? ` (${nextPaidInstallments}/${target.totalInstallments})`
              : '';

          const newTx: FinanceTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: payAmt,
            currency: target.currency,
            exchangeRateToBase: payAmt > 0 ? baseAmount / payAmt : 1,
            baseAmount,
            accountId: txAccountId,
            categoryId: txCategoryId,
            tagIds: [],
            date: txDate,
            note: options.note?.trim() || `${target.name}${installmentText}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(prev.accounts, newTx, 1);
          nextTransactions = [newTx, ...prev.transactions];
        }

        return {
          ...prev,
          debts: updatedDebts,
          accounts: nextAccounts,
          transactions: nextTransactions,
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  /* ==================== 2. Subscriptions Actions ==================== */

  const addSubscription = useCallback(
    (sub: Omit<SubscriptionItem, 'id' | 'profileId' | 'createdAt'>) => {
      const newSub: SubscriptionItem = {
        ...sub,
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        amount: Math.max(0, sub.amount),
        createdAt: new Date().toISOString(),
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        subscriptions: [newSub, ...(prev.subscriptions || [])],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateSubscription = useCallback(
    (subId: string, patch: Partial<SubscriptionItem>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        subscriptions: (prev.subscriptions || []).map((s) =>
          s.id === subId ? { ...s, ...patch } : s
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteSubscription = useCallback(
    (subId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        subscriptions: (prev.subscriptions || []).filter((s) => s.id !== subId),
      }));
    },
    [mutateWithTimestamp]
  );

  const recordSubscriptionPayment = useCallback(
    (subId: string, options: RecurringPaymentOptions = {}) => {
      mutateWithTimestamp((prev) => {
        const list = prev.subscriptions || [];
        const target = list.find((s) => s.id === subId);
        if (!target) return prev;

        const nextDate = advanceDateByCycle(
          target.nextBillingDate || getTodayDateString(),
          target.cycle
        );

        const updatedSubs = list.map((s) =>
          s.id === subId ? { ...s, nextBillingDate: nextDate } : s
        );

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (options.createTransaction !== false && target.amount > 0) {
          const txDate = options.date || getTodayDateString();
          const txAccountId = options.accountId ?? target.linkedAccountId ?? '';
          const txCategoryId =
            options.categoryId ?? target.linkedCategoryId ?? 'uncategorized';
          const baseAmount = convertCurrencyAmount(
            target.amount,
            target.currency,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          );

          const newTx: FinanceTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: target.amount,
            currency: target.currency,
            exchangeRateToBase:
              target.amount > 0 ? baseAmount / target.amount : 1,
            baseAmount,
            accountId: txAccountId,
            categoryId: txCategoryId,
            tagIds: [],
            date: txDate,
            note: options.note?.trim() || `${target.name} (Subscription)`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(prev.accounts, newTx, 1);
          nextTransactions = [newTx, ...prev.transactions];
        }

        return {
          ...prev,
          subscriptions: updatedSubs,
          accounts: nextAccounts,
          transactions: nextTransactions,
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  /* ==================== 3. Sinking Funds Actions ==================== */

  const addSinkingFund = useCallback(
    (fund: Omit<SinkingFundItem, 'id' | 'profileId' | 'createdAt'>) => {
      const newFund: SinkingFundItem = {
        ...fund,
        id: `fund-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        targetAmount: Math.max(0, fund.targetAmount),
        savedAmount: Math.max(0, fund.savedAmount),
        createdAt: new Date().toISOString(),
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        sinkingFunds: [newFund, ...(prev.sinkingFunds || [])],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateSinkingFund = useCallback(
    (fundId: string, patch: Partial<SinkingFundItem>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        sinkingFunds: (prev.sinkingFunds || []).map((f) =>
          f.id === fundId ? { ...f, ...patch } : f
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteSinkingFund = useCallback(
    (fundId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        sinkingFunds: (prev.sinkingFunds || []).filter((f) => f.id !== fundId),
      }));
    },
    [mutateWithTimestamp]
  );

  const contributeSinkingFund = useCallback(
    (fundId: string, options: SinkingFundContributeOptions) => {
      const amt = Number(options.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;

      mutateWithTimestamp((prev) => {
        const list = prev.sinkingFunds || [];
        const target = list.find((f) => f.id === fundId);
        if (!target) return prev;

        const nextSaved = target.savedAmount + amt;
        const isComplete =
          target.targetAmount > 0 && nextSaved >= target.targetAmount;

        const updatedFunds = list.map((f) =>
          f.id === fundId
            ? {
                ...f,
                savedAmount: nextSaved,
                status: isComplete ? ('completed' as const) : f.status,
              }
            : f
        );

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        // การเติมกระปุกไม่ใช่รายจ่าย — สร้างเป็น Transfer เฉพาะเมื่อเลือกโอนระหว่าง 2 บัญชีจริง
        if (
          options.createTransfer &&
          options.fromAccountId &&
          options.toAccountId &&
          options.fromAccountId !== options.toAccountId
        ) {
          const baseAmount = convertCurrencyAmount(
            amt,
            target.currency,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          );
          const transferTx: FinanceTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            profileId: activeProfile.id,
            type: 'transfer',
            amount: amt,
            currency: target.currency,
            exchangeRateToBase: amt > 0 ? baseAmount / amt : 1,
            baseAmount,
            accountId: options.fromAccountId,
            toAccountId: options.toAccountId,
            categoryId: '',
            tagIds: [],
            date: options.date || getTodayDateString(),
            note: options.note?.trim() || `Sinking Fund: ${target.name}`,
            createdAt: new Date().toISOString(),
          };
          nextAccounts = applyAccountDelta(prev.accounts, transferTx, 1);
          nextTransactions = [transferTx, ...prev.transactions];
        }

        return {
          ...prev,
          sinkingFunds: updatedFunds,
          accounts: nextAccounts,
          transactions: nextTransactions,
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  const spendFromSinkingFund = useCallback(
    (fundId: string, options: SinkingFundSpendOptions) => {
      const amt = Number(options.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;

      mutateWithTimestamp((prev) => {
        const list = prev.sinkingFunds || [];
        const target = list.find((f) => f.id === fundId);
        if (!target) return prev;

        const nextSaved = Math.max(0, target.savedAmount - amt);
        const updatedFunds = list.map((f) =>
          f.id === fundId
            ? {
                ...f,
                savedAmount: nextSaved,
                status:
                  f.status === 'completed' && nextSaved < f.targetAmount
                    ? ('active' as const)
                    : f.status,
              }
            : f
        );

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (options.createExpense !== false) {
          const txAccountId = options.accountId ?? target.linkedAccountId ?? '';
          const txCategoryId =
            options.categoryId ?? target.linkedCategoryId ?? 'uncategorized';
          const baseAmount = convertCurrencyAmount(
            amt,
            target.currency,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          );

          const expenseTx: FinanceTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: amt,
            currency: target.currency,
            exchangeRateToBase: amt > 0 ? baseAmount / amt : 1,
            baseAmount,
            accountId: txAccountId,
            categoryId: txCategoryId,
            tagIds: [],
            date: options.date || getTodayDateString(),
            note: options.note?.trim() || `${target.name} (Sinking Fund)`,
            createdAt: new Date().toISOString(),
          };
          nextAccounts = applyAccountDelta(prev.accounts, expenseTx, 1);
          nextTransactions = [expenseTx, ...prev.transactions];
        }

        return {
          ...prev,
          sinkingFunds: updatedFunds,
          accounts: nextAccounts,
          transactions: nextTransactions,
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  /* ==================== 4. Insurance Actions ==================== */

  const addInsurance = useCallback(
    (ins: Omit<InsuranceItem, 'id' | 'profileId' | 'createdAt'>) => {
      const newIns: InsuranceItem = {
        ...ins,
        id: `ins-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        profileId: activeProfile.id,
        premiumAmount: Math.max(0, ins.premiumAmount),
        createdAt: new Date().toISOString(),
      };
      mutateWithTimestamp((prev) => ({
        ...prev,
        insurances: [newIns, ...(prev.insurances || [])],
      }));
    },
    [activeProfile.id, mutateWithTimestamp]
  );

  const updateInsurance = useCallback(
    (insId: string, patch: Partial<InsuranceItem>) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        insurances: (prev.insurances || []).map((ins) =>
          ins.id === insId ? { ...ins, ...patch } : ins
        ),
      }));
    },
    [mutateWithTimestamp]
  );

  const deleteInsurance = useCallback(
    (insId: string) => {
      mutateWithTimestamp((prev) => ({
        ...prev,
        insurances: (prev.insurances || []).filter((ins) => ins.id !== insId),
      }));
    },
    [mutateWithTimestamp]
  );

  const recordInsurancePayment = useCallback(
    (insId: string, options: RecurringPaymentOptions = {}) => {
      mutateWithTimestamp((prev) => {
        const list = prev.insurances || [];
        const target = list.find((ins) => ins.id === insId);
        if (!target) return prev;

        const nextRenewal = advanceDateByCycle(
          target.renewalDate || getTodayDateString(),
          target.cycle
        );

        const updatedIns = list.map((ins) =>
          ins.id === insId ? { ...ins, renewalDate: nextRenewal } : ins
        );

        let nextAccounts = prev.accounts;
        let nextTransactions = prev.transactions;

        if (options.createTransaction !== false && target.premiumAmount > 0) {
          const txDate = options.date || getTodayDateString();
          const txAccountId = options.accountId ?? target.linkedAccountId ?? '';
          const txCategoryId =
            options.categoryId ?? target.linkedCategoryId ?? 'uncategorized';
          const baseAmount = convertCurrencyAmount(
            target.premiumAmount,
            target.currency,
            activeProfile.baseCurrency,
            prev.exchangeRatesToTHB
          );

          const newTx: FinanceTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            profileId: activeProfile.id,
            type: 'expense',
            amount: target.premiumAmount,
            currency: target.currency,
            exchangeRateToBase:
              target.premiumAmount > 0 ? baseAmount / target.premiumAmount : 1,
            baseAmount,
            accountId: txAccountId,
            categoryId: txCategoryId,
            tagIds: [],
            date: txDate,
            note:
              options.note?.trim() ||
              `${target.name}${target.provider ? ` · ${target.provider}` : ''}`,
            createdAt: new Date().toISOString(),
          };

          nextAccounts = applyAccountDelta(prev.accounts, newTx, 1);
          nextTransactions = [newTx, ...prev.transactions];
        }

        return {
          ...prev,
          insurances: updatedIns,
          accounts: nextAccounts,
          transactions: nextTransactions,
        };
      });
    },
    [activeProfile.id, activeProfile.baseCurrency, mutateWithTimestamp]
  );

  /* ==================== Export / Import / Reset ==================== */

  const exportStateJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importStateJson = useCallback((jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as FinanceState;
      if (
        !parsed ||
        !Array.isArray(parsed.profiles) ||
        parsed.profiles.length === 0
      ) {
        return { ok: false, error: 'Invalid backup format' };
      }
      setState(
        normalizeStateArrays({
          ...createSeedFinanceState(),
          ...parsed,
        })
      );
      return { ok: true };
    } catch {
      return { ok: false, error: 'Invalid JSON syntax' };
    }
  }, []);

  const resetDemoData = useCallback(() => {
    setState(normalizeStateArrays(createSeedFinanceState()));
  }, []);

  const contextValue = useMemo<FinanceContextValue>(
    () => ({
      state,
      activeProfile,
      isAuthenticated,
      selectedYearMonth,
      setSelectedYearMonth,
      cloudStatus,
      lastSyncAt,
      syncNow,
      switchProfile,
      addProfile,
      updateProfile,
      deleteProfile,
      setLanguage,
      setBaseCurrency,
      setCarryOverEnabled,
      setExchangeRate,
      updateExchangeRate: setExchangeRate,
      addAccount,
      updateAccount,
      deleteAccount,
      addCategory,
      updateCategory,
      deleteCategory,
      addTag,
      deleteTag,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addBudget,
      updateBudget,
      deleteBudget,
      addEstimateGroup,
      deleteEstimateGroup,
      addEstimateItem,
      updateEstimateItem,
      deleteEstimateItem,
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
      exportStateJson,
      importStateJson,
      resetDemoData,
    }),
    [
      state,
      activeProfile,
      isAuthenticated,
      selectedYearMonth,
      cloudStatus,
      lastSyncAt,
      syncNow,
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
      addTag,
      deleteTag,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addBudget,
      updateBudget,
      deleteBudget,
      addEstimateGroup,
      deleteEstimateGroup,
      addEstimateItem,
      updateEstimateItem,
      deleteEstimateItem,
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
      exportStateJson,
      importStateJson,
      resetDemoData,
    ]
  );

  return (
    <FinanceContext.Provider value={contextValue}>
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}