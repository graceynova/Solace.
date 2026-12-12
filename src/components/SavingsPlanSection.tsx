import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { getTodayDateString } from '../store/seedData';
import {
  LanguageCode,
  SavingsFrequency,
  SavingsPlanItem,
  SavingsPlanType,
} from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { DropdownSelect } from './DropdownSelect';
import { MiniCalculatorModal } from './MiniCalculatorModal';
import { MinimalDatePicker } from './MinimalDatePicker';

const SAVINGS_PRESET_POOL_KEY = 'silkysolace_savings_icon_pool_v1';

export interface SavingsIconCategoryItem {
  id: string;
  labelTh: string;
  labelEn: string;
  iconValue: string; // Emoji หรือ Data URL รูปภาพ
}

const DEFAULT_SAVINGS_CATEGORIES: SavingsIconCategoryItem[] = [
  { id: 'sav-cat-piggy', labelTh: 'ออมทั่วไป', labelEn: 'General', iconValue: '🐷' },
  { id: 'sav-cat-travel', labelTh: 'ท่องเที่ยว', labelEn: 'Travel', iconValue: '✈️' },
  { id: 'sav-cat-home', labelTh: 'บ้าน / ที่พัก', labelEn: 'Home', iconValue: '🏠' },
  { id: 'sav-cat-car', labelTh: 'รถยนต์', labelEn: 'Car', iconValue: '🚗' },
  { id: 'sav-cat-tech', labelTh: 'คอม / ไอที', labelEn: 'Tech', iconValue: '💻' },
  { id: 'sav-cat-phone', labelTh: 'มือถือ', labelEn: 'Phone', iconValue: '📱' },
  { id: 'sav-cat-wedding', labelTh: 'แต่งงาน', labelEn: 'Wedding', iconValue: '💍' },
  { id: 'sav-cat-edu', labelTh: 'การศึกษา', labelEn: 'Education', iconValue: '🎓' },
  { id: 'sav-cat-health', labelTh: 'สุขภาพ', labelEn: 'Health', iconValue: '🏥' },
  { id: 'sav-cat-emergency', labelTh: 'ฉุกเฉิน', labelEn: 'Emergency', iconValue: '🛡️' },
  { id: 'sav-cat-gift', labelTh: 'ของขวัญ', labelEn: 'Gift', iconValue: '🎁' },
  { id: 'sav-cat-vacation', labelTh: 'พักผ่อน', labelEn: 'Holiday', iconValue: '🌴' },
];

function loadSavingsCategoryPool(): SavingsIconCategoryItem[] {
  try {
    const raw = localStorage.getItem(SAVINGS_PRESET_POOL_KEY);
    if (!raw) return DEFAULT_SAVINGS_CATEGORIES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as SavingsIconCategoryItem[];
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SAVINGS_CATEGORIES;
}

function saveSavingsCategoryPool(items: SavingsIconCategoryItem[]): void {
  try {
    localStorage.setItem(SAVINGS_PRESET_POOL_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

function isImageIcon(val?: string): boolean {
  if (!val || typeof val !== 'string') return false;
  return (
    val.startsWith('data:image/') ||
    val.startsWith('http://') ||
    val.startsWith('https://') ||
    val.startsWith('/')
  );
}

function roundMoney2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function addFrequencyStep(
  startIso: string,
  frequency: SavingsFrequency,
  steps: number
): string {
  const parts = (startIso || getTodayDateString()).split('-');
  if (parts.length !== 3) return startIso;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const baseDate = new Date(year, month, day);
  if (Number.isNaN(baseDate.getTime())) return startIso;

  if (frequency === 'daily') {
    baseDate.setDate(baseDate.getDate() + steps);
  } else if (frequency === 'weekly') {
    baseDate.setDate(baseDate.getDate() + steps * 7);
  } else {
    baseDate.setMonth(baseDate.getMonth() + steps);
  }

  const y = baseDate.getFullYear();
  const m = String(baseDate.getMonth() + 1).padStart(2, '0');
  const d = String(baseDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getFrequencyLabel(
  freq: SavingsFrequency | undefined,
  lang: LanguageCode
): string {
  if (freq === 'daily') return lang === 'th' ? 'รายวัน' : 'Daily';
  if (freq === 'weekly') return lang === 'th' ? 'รายสัปดาห์' : 'Weekly';
  return lang === 'th' ? 'รายเดือน' : 'Monthly';
}

function getPlanTypeBadge(
  planType: SavingsPlanType,
  lang: LanguageCode
): { label: string; badgeClass: string } {
  if (planType === 'fixed') {
    return {
      label: lang === 'th' ? 'Fixed · คงที่' : 'Fixed',
      badgeClass: 'bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10',
    };
  }
  if (planType === 'increment') {
    return {
      label: lang === 'th' ? 'Increment · ขั้นบันได' : 'Increment',
      badgeClass: 'bg-emerald-50 text-[#15803D] ring-1 ring-emerald-600/15',
    };
  }
  return {
    label: lang === 'th' ? 'Flexible · ยืดหยุ่น' : 'Flexible',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/15',
  };
}

interface ScheduleInstallment {
  index: number; // 1..N
  dueDate: string;
  amount: number;
}

function buildPlanInstallments(plan: SavingsPlanItem): ScheduleInstallment[] {
  if (plan.planType === 'flexible') return [];
  const count = Math.max(
    1,
    Math.min(365, Math.round(plan.totalInstallments || 1))
  );
  const freq: SavingsFrequency = plan.frequency || 'monthly';
  const items: ScheduleInstallment[] = [];

  if (plan.planType === 'fixed') {
    const perStep =
      plan.fixedInstallmentAmount && plan.fixedInstallmentAmount > 0
        ? plan.fixedInstallmentAmount
        : roundMoney2(plan.targetAmount / count);

    for (let i = 0; i < count; i += 1) {
      const isLast = i === count - 1;
      const amt = isLast
        ? Math.max(0, roundMoney2(plan.targetAmount - perStep * (count - 1)))
        : perStep;
      items.push({
        index: i + 1,
        dueDate: addFrequencyStep(plan.startDate, freq, i),
        amount: amt > 0 ? amt : perStep,
      });
    }
    return items;
  }

  const startAmt = Math.max(0, plan.initialAmount || 0);
  const stepAmt = Math.max(0, plan.incrementStep || 0);
  for (let i = 0; i < count; i += 1) {
    items.push({
      index: i + 1,
      dueDate: addFrequencyStep(plan.startDate, freq, i),
      amount: roundMoney2(startAmt + i * stepAmt),
    });
  }
  return items;
}

export const SavingsPlanSection: React.FC = () => {
  const {
    state,
    activeProfile,
    selectedYearMonth,
    setSelectedYearMonth,
    addSavingsPlan,
    updateSavingsPlan,
    deleteSavingsPlan,
    recordSavingsDeposit,
    toggleSavingsInstallment,
  } = useFinance();

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;
  const todayStr = getTodayDateString();

  // Period View: 'monthly' | 'yearly'
  const [periodMode, setPeriodMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<string>(
    selectedYearMonth.slice(0, 4) || todayStr.slice(0, 4)
  );

  // Customizable Savings Icon & Category Pool
  const [categoryPool, setCategoryPool] = useState<SavingsIconCategoryItem[]>(
    () => loadSavingsCategoryPool()
  );
  const [editingIconPlanId, setEditingIconPlanId] = useState<string | null>(
    null
  );
  const [customEmojiInput, setCustomEmojiInput] = useState<string>('');
  const [newPoolLabel, setNewPoolLabel] = useState<string>('');
  const [newPoolIcon, setNewPoolIcon] = useState<string>('✨');
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);

  // Inline Icon Manager inside New Savings Plan Modal
  const [createIconManagerOpen, setCreateIconManagerOpen] =
    useState<boolean>(false);
  const [createCustomEmoji, setCreateCustomEmoji] = useState<string>('');
  const [createCustomLabel, setCreateCustomLabel] = useState<string>('');

  const updatePool = (next: SavingsIconCategoryItem[]) => {
    setCategoryPool(next);
    saveSavingsCategoryPool(next);
  };

  const yearOptions = useMemo(() => {
    const currentYr = Number(todayStr.slice(0, 4)) || 2026;
    const set = new Set<string>([
      String(currentYr - 1),
      String(currentYr),
      String(currentYr + 1),
      selectedYear,
    ]);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayStr, selectedYear]);

  const periodPrefix =
    periodMode === 'monthly' ? `${selectedYearMonth}-` : `${selectedYear}-`;

  const periodLabel = useMemo(() => {
    if (periodMode === 'yearly') {
      return lang === 'th' ? `ปี ${selectedYear}` : `Year ${selectedYear}`;
    }
    const [yStr, mStr] = selectedYearMonth.split('-');
    const d = new Date(Number(yStr), (Number(mStr) || 1) - 1, 1);
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [periodMode, selectedYear, selectedYearMonth, lang, locale]);

  const profilePlans = useMemo(
    () =>
      (state.savingsPlans || []).filter(
        (p) => p.profileId === activeProfile.id
      ),
    [state.savingsPlans, activeProfile.id]
  );

  const profileAccounts = useMemo(
    () =>
      state.accounts.filter(
        (a) => a.profileId === activeProfile.id && !a.archived
      ),
    [state.accounts, activeProfile.id]
  );

  // คำนวณยอดออมในรอบ Monthly / Yearly ที่เลือก และยอดสะสมรวมทั้งหมด
  const summaryStats = useMemo(() => {
    let savedInPeriod = 0;
    let targetInPeriod = 0;
    let savedAllTime = 0;
    let targetAllTime = 0;

    for (const plan of profilePlans) {
      savedAllTime += Number(plan.savedAmount) || 0;
      targetAllTime += Number(plan.targetAmount) || 0;

      const periodDepSum = plan.deposits
        .filter((d) => d.date.startsWith(periodPrefix))
        .reduce((s, d) => s + (Number(d.amount) || 0), 0);
      savedInPeriod += periodDepSum;

      if (plan.planType === 'flexible') {
        targetInPeriod +=
          periodMode === 'yearly'
            ? Number(plan.targetAmount) || 0
            : roundMoney2((Number(plan.targetAmount) || 0) / 12);
      } else {
        const schedule = buildPlanInstallments(plan);
        const dueInPeriod = schedule
          .filter((inst) => inst.dueDate.startsWith(periodPrefix))
          .reduce((s, inst) => s + inst.amount, 0);
        targetInPeriod +=
          dueInPeriod > 0
            ? dueInPeriod
            : periodMode === 'yearly'
            ? Number(plan.targetAmount) || 0
            : roundMoney2((Number(plan.targetAmount) || 0) / 12);
      }
    }

    return {
      savedInPeriod: roundMoney2(savedInPeriod),
      targetInPeriod: roundMoney2(targetInPeriod),
      savedAllTime: roundMoney2(savedAllTime),
      targetAllTime: roundMoney2(targetAllTime),
    };
  }, [profilePlans, periodPrefix, periodMode]);

  const periodProgressPct =
    summaryStats.targetInPeriod > 0
      ? Math.min(
          100,
          Math.round(
            (summaryStats.savedInPeriod / summaryStats.targetInPeriod) * 100
          )
        )
      : 0;

  // Create Plan Modal States
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [createType, setCreateType] = useState<SavingsPlanType>('fixed');
  const [planName, setPlanName] = useState<string>('');
  const [planIcon, setPlanIcon] = useState<string>(
    categoryPool[0]?.iconValue || '🐷'
  );
  const [targetAmount, setTargetAmount] = useState<number>(0);
  const [frequency, setFrequency] = useState<SavingsFrequency>('monthly');
  const [installmentsStr, setInstallmentsStr] = useState<string>('12');
  const [initialAmount, setInitialAmount] = useState<number>(10);
  const [incrementStep, setIncrementStep] = useState<number>(10);
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [linkedAccountId, setLinkedAccountId] = useState<string>('');
  const [createError, setCreateError] = useState<string>('');

  const [createCalcField, setCreateCalcField] = useState<
    'target' | 'initial' | 'step' | null
  >(null);

  // Plan Detail & Installments Modal
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(
    null
  );

  // Custom Deposit Modal
  const [depositPlanId, setDepositPlanId] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [depositDate, setDepositDate] = useState<string>(todayStr);
  const [depositAccountId, setDepositAccountId] = useState<string>('');
  const [depositNote, setDepositNote] = useState<string>('');
  const [depositCalcOpen, setDepositCalcOpen] = useState<boolean>(false);

  const selectedPlan = useMemo(
    () => profilePlans.find((p) => p.id === selectedPlanId) || null,
    [profilePlans, selectedPlanId]
  );

  const depositPlan = useMemo(
    () => profilePlans.find((p) => p.id === depositPlanId) || null,
    [profilePlans, depositPlanId]
  );

  const editingIconPlan = useMemo(
    () => profilePlans.find((p) => p.id === editingIconPlanId) || null,
    [profilePlans, editingIconPlanId]
  );

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (createCalcField !== null || depositCalcOpen) return;
      if (editingIconPlanId) {
        setEditingIconPlanId(null);
        return;
      }
      if (depositPlanId) {
        setDepositPlanId(null);
        return;
      }
      if (selectedPlanId) {
        setSelectedPlanId(null);
        return;
      }
      if (createModalOpen) {
        setCreateModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    createCalcField,
    depositCalcOpen,
    editingIconPlanId,
    depositPlanId,
    selectedPlanId,
    createModalOpen,
  ]);

  const parsedInstallmentsCount = Math.max(
    1,
    Math.min(365, Math.round(Number(installmentsStr) || 1))
  );

  const computedFixedPerStep =
    targetAmount > 0 && parsedInstallmentsCount > 0
      ? roundMoney2(targetAmount / parsedInstallmentsCount)
      : 0;

  const computedIncrementTotal = useMemo(() => {
    const n = parsedInstallmentsCount;
    const a = Math.max(0, initialAmount);
    const d = Math.max(0, incrementStep);
    return roundMoney2((n / 2) * (2 * a + (n - 1) * d));
  }, [parsedInstallmentsCount, initialAmount, incrementStep]);

  const computedEndDate =
    createType === 'flexible'
      ? undefined
      : addFrequencyStep(
          startDate,
          frequency,
          Math.max(0, parsedInstallmentsCount - 1)
        );

  const openCreateModalForType = (type: SavingsPlanType) => {
    setCreateType(type);
    setPlanName('');
    setPlanIcon(
      type === 'increment'
        ? '📈'
        : type === 'flexible'
        ? '✨'
        : categoryPool[0]?.iconValue || '🐷'
    );
    setTargetAmount(0);
    setFrequency(type === 'increment' ? 'weekly' : 'monthly');
    setInstallmentsStr(type === 'increment' ? '52' : '12');
    setInitialAmount(10);
    setIncrementStep(10);
    setStartDate(todayStr);
    setLinkedAccountId('');
    setCreateError('');
    setCreateIconManagerOpen(false);
    setCreateCustomEmoji('');
    setCreateCustomLabel('');
    setCreateModalOpen(true);
  };

  const handleCreatePlanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = planName.trim();
    if (!cleanName) {
      setCreateError(
        lang === 'th' ? 'กรุณากรอกชื่อเป้าหมายการออม' : 'Please enter a plan name'
      );
      return;
    }

    const finalTarget =
      createType === 'increment' ? computedIncrementTotal : targetAmount;

    if (finalTarget <= 0) {
      setCreateError(
        lang === 'th'
          ? 'กรุณากำหนดยอดเป้าหมายการออมให้มากกว่า 0'
          : 'Target amount must be greater than 0'
      );
      return;
    }

    addSavingsPlan({
      name: cleanName,
      icon: planIcon || '🐷',
      planType: createType,
      currency,
      targetAmount: finalTarget,
      frequency: createType === 'flexible' ? undefined : frequency,
      totalInstallments:
        createType === 'flexible' ? undefined : parsedInstallmentsCount,
      initialAmount: createType === 'increment' ? initialAmount : undefined,
      incrementStep: createType === 'increment' ? incrementStep : undefined,
      fixedInstallmentAmount:
        createType === 'fixed' ? computedFixedPerStep : undefined,
      startDate: startDate || todayStr,
      endDate: computedEndDate,
      linkedAccountId: linkedAccountId || undefined,
    });

    setCreateModalOpen(false);
  };

  const openDepositModal = (plan: SavingsPlanItem) => {
    const schedule = buildPlanInstallments(plan);
    const paidSet = new Set(
      plan.deposits
        .map((d) => d.installmentIndex)
        .filter((idx): idx is number => typeof idx === 'number')
    );
    const nextInst = schedule.find((s) => !paidSet.has(s.index));
    const remaining = Math.max(
      0,
      roundMoney2(plan.targetAmount - plan.savedAmount)
    );

    setDepositPlanId(plan.id);
    setDepositAmount(
      nextInst
        ? nextInst.amount
        : remaining > 0
        ? remaining
        : plan.fixedInstallmentAmount || 0
    );
    setDepositDate(todayStr);
    setDepositAccountId(plan.linkedAccountId || '');
    setDepositNote('');
    setDepositCalcOpen(false);
  };

  const handleConfirmDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositPlan || depositAmount <= 0) return;

    recordSavingsDeposit(depositPlan.id, {
      amount: depositAmount,
      date: depositDate || todayStr,
      accountId: depositAccountId,
      note: depositNote,
    });
    setDepositPlanId(null);
  };

  // Long-press handlers for Plan Icon
  const startIconLongPress = (plan: SavingsPlanItem) => {
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setCustomEmojiInput(isImageIcon(plan.icon) ? '' : plan.icon);
      setNewPoolLabel('');
      setNewPoolIcon('✨');
      setEditingIconPlanId(plan.id);
    }, 450);
  };

  const cancelIconLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleUploadCustomImageForPlan = (file: File | undefined) => {
    if (!file || !editingIconPlan) return;
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSavingsPlan(editingIconPlan.id, { icon: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  // เพิ่มไอคอนใหม่ (Emoji หรือรูปภาพ) ในหน้า New Savings Plan
  const handleAddCustomIconInCreate = () => {
    const emoji = createCustomEmoji.trim();
    if (!emoji) return;
    const label = createCustomLabel.trim() || emoji;
    const created: SavingsIconCategoryItem = {
      id: `sav-cat-custom-${Date.now()}`,
      labelTh: label,
      labelEn: label,
      iconValue: emoji,
    };
    updatePool([created, ...categoryPool]);
    setPlanIcon(emoji);
    setCreateCustomEmoji('');
    setCreateCustomLabel('');
  };

  const handleUploadCustomIconInCreate = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        const label =
          createCustomLabel.trim() ||
          (lang === 'th' ? 'ไอคอนของฉัน' : 'Custom Icon');
        const created: SavingsIconCategoryItem = {
          id: `sav-cat-img-${Date.now()}`,
          labelTh: label,
          labelEn: label,
          iconValue: dataUrl,
        };
        updatePool([created, ...categoryPool]);
        setPlanIcon(dataUrl);
        setCreateCustomLabel('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddCategoryToPool = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPoolLabel.trim();
    const icon = newPoolIcon.trim() || '✨';
    if (!label) return;
    const created: SavingsIconCategoryItem = {
      id: `sav-cat-custom-${Date.now()}`,
      labelTh: label,
      labelEn: label,
      iconValue: icon,
    };
    updatePool([...categoryPool, created]);
    if (editingIconPlan) {
      updateSavingsPlan(editingIconPlan.id, { icon });
    }
    setNewPoolLabel('');
    setNewPoolIcon('✨');
  };

  const handleRemoveCategoryFromPool = (itemId: string) => {
    if (categoryPool.length <= 1) return;
    const nextPool = categoryPool.filter((c) => c.id !== itemId);
    const removed = categoryPool.find((c) => c.id === itemId);
    updatePool(nextPool);
    if (removed && planIcon === removed.iconValue && nextPool[0]) {
      setPlanIcon(nextPool[0].iconValue);
    }
  };

  const renderIconGraphic = (iconVal: string, sizeClass = 'text-2xl') => {
    if (isImageIcon(iconVal)) {
      return (
        <img
          src={iconVal}
          alt="Plan icon"
          className="h-full w-full object-cover"
        />
      );
    }
    return <span className={`${sizeClass} leading-none`}>{iconVal || '🐷'}</span>;
  };

  return (
    <div className="space-y-5">
      {/* 1. Period Filter Bar: Monthly / Yearly */}
      <div className="rounded-[26px] bg-white p-3.5 sm:px-5 sm:py-4 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 self-start">
          {(
            [
              { id: 'monthly', label: lang === 'th' ? 'รายเดือน' : 'Monthly' },
              { id: 'yearly', label: lang === 'th' ? 'รายปี' : 'Yearly' },
            ] as const
          ).map((pm) => (
            <button
              key={pm.id}
              type="button"
              onClick={() => setPeriodMode(pm.id)}
              className={`rounded-xl px-4 py-1.5 text-xs transition cursor-pointer ${
                periodMode === pm.id
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {pm.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {periodMode === 'monthly' ? (
            <div className="w-36">
              <MinimalDatePicker
                mode="month"
                value={selectedYearMonth}
                onChange={(ym) => {
                  if (ym) setSelectedYearMonth(ym);
                }}
                lang={lang}
              />
            </div>
          ) : (
            <div className="w-28">
              <DropdownSelect
                value={selectedYear}
                onChange={(yr) => setSelectedYear(yr)}
                ariaLabel="Year"
                options={yearOptions.map((y) => ({ value: y, label: y }))}
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. Savings Overview Hero Card + 3 Plan Type Launchers */}
      <section className="gf-frosted rounded-[28px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1 tabular-nums">
            <p className="text-xs text-[#71717A]">
              {lang === 'th'
                ? `ออมได้ใน${periodLabel}`
                : `Saved in ${periodLabel}`}
            </p>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="text-2xl sm:text-3xl text-[#18181B] tracking-tight">
                {formatMoney(summaryStats.savedInPeriod, currency, locale)}
              </h2>
              {summaryStats.targetInPeriod > 0 && (
                <span className="text-xs text-[#71717A]">
                  / {formatMoney(summaryStats.targetInPeriod, currency, locale)}{' '}
                  ({periodProgressPct}%)
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#52525B]">
              {lang === 'th' ? 'ยอดออมสะสมรวมทุกแผน:' : 'All-time saved:'}{' '}
              {formatMoney(summaryStats.savedAllTime, currency, locale)} /{' '}
              {formatMoney(summaryStats.targetAllTime, currency, locale)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => openCreateModalForType('fixed')}
            className="gf-tactile-dark rounded-2xl px-4 py-2.5 text-xs text-white cursor-pointer inline-flex items-center justify-center gap-1.5 self-start sm:self-auto"
          >
            <span>+</span>
            <span>
              {lang === 'th' ? 'สร้างแผนออมใหม่' : 'New Savings Plan'}
            </span>
          </button>
        </div>

        {/* Period Savings Progress Bar */}
        <div className="h-2.5 w-full rounded-full bg-[#18181B]/8 overflow-hidden">
          <div
            style={{ width: `${periodProgressPct}%` }}
            className="h-full rounded-full bg-[#16A34A] transition-all duration-500"
          />
        </div>

        {/* 3 Plan Type Quick Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => openCreateModalForType('fixed')}
            className="rounded-2xl bg-white/85 hover:bg-white p-3.5 ring-1 ring-[#18181B]/8 text-left transition cursor-pointer flex items-start justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-xs text-[#18181B]">
                {lang === 'th' ? 'Fixed · ออมคงที่' : 'Fixed Plan'}
              </p>
              <p className="text-[11px] text-[#71717A] mt-0.5 line-clamp-2">
                {lang === 'th'
                  ? 'หารเป้าหมายตามจำนวนงวด ออมเท่ากันทุกงวด'
                  : 'Equal deposits split across fixed periods'}
              </p>
            </div>
            <span className="h-7 w-7 rounded-full bg-[#F7F7F6] text-[#18181B] flex items-center justify-center text-sm shrink-0">
              +
            </span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModalForType('increment')}
            className="rounded-2xl bg-white/85 hover:bg-white p-3.5 ring-1 ring-[#18181B]/8 text-left transition cursor-pointer flex items-start justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-xs text-[#18181B]">
                {lang === 'th' ? 'Increment · ขั้นบันได' : 'Increment Plan'}
              </p>
              <p className="text-[11px] text-[#71717A] mt-0.5 line-clamp-2">
                {lang === 'th'
                  ? 'ออมเพิ่มขึ้นทีละสเต็ป พร้อมตารางเช็กทีละงวด'
                  : 'Step-up deposits with installment checklist'}
              </p>
            </div>
            <span className="h-7 w-7 rounded-full bg-[#F7F7F6] text-[#18181B] flex items-center justify-center text-sm shrink-0">
              +
            </span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModalForType('flexible')}
            className="rounded-2xl bg-white/85 hover:bg-white p-3.5 ring-1 ring-[#18181B]/8 text-left transition cursor-pointer flex items-start justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-xs text-[#18181B]">
                {lang === 'th' ? 'Flexible · ยืดหยุ่น' : 'Flexible Plan'}
              </p>
              <p className="text-[11px] text-[#71717A] mt-0.5 line-clamp-2">
                {lang === 'th'
                  ? 'ตั้งเป้ารวม แล้วทยอยออมเพิ่มเมื่อไหร่ก็ได้'
                  : 'Save any amount anytime toward your goal'}
              </p>
            </div>
            <span className="h-7 w-7 rounded-full bg-[#F7F7F6] text-[#18181B] flex items-center justify-center text-sm shrink-0">
              +
            </span>
          </button>
        </div>
      </section>

      {/* 3. Active & Completed Savings Plan Cards */}
      {profilePlans.length === 0 ? (
        <div className="rounded-[28px] bg-white p-8 ring-1 ring-[#18181B]/8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#F7F7F6] flex items-center justify-center text-2xl">
            🐷
          </div>
          <div className="space-y-1">
            <h3 className="text-sm text-[#18181B]">
              {lang === 'th' ? 'ยังไม่มีแผนออมเงิน' : 'No savings plans yet'}
            </h3>
            <p className="text-xs text-[#71717A] max-w-md mx-auto">
              {lang === 'th'
                ? 'เลือกสร้างแผนแบบ Fixed, Increment หรือ Flexible ด้านบน (กดค้างที่ไอคอนการ์ดเพื่อปรับแต่งไอคอนและหมวดได้)'
                : 'Choose Fixed, Increment, or Flexible above (long-press any plan icon to customize icons & categories).'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {profilePlans.map((plan) => {
            const pct =
              plan.targetAmount > 0
                ? Math.min(
                    100,
                    Math.round((plan.savedAmount / plan.targetAmount) * 100)
                  )
                : 0;
            const remaining = Math.max(
              0,
              roundMoney2(plan.targetAmount - plan.savedAmount)
            );
            const isCompleted =
              plan.status === 'completed' ||
              (plan.targetAmount > 0 && plan.savedAmount >= plan.targetAmount);
            const badge = getPlanTypeBadge(plan.planType, lang);
            const schedule = buildPlanInstallments(plan);
            const paidIndices = new Set(
              plan.deposits
                .map((d) => d.installmentIndex)
                .filter((idx): idx is number => typeof idx === 'number')
            );
            const nextStep = schedule.find((s) => !paidIndices.has(s.index));
            const linkedAcc = profileAccounts.find(
              (a) => a.id === plan.linkedAccountId
            );
            const savedThisPeriod = plan.deposits
              .filter((d) => d.date.startsWith(periodPrefix))
              .reduce((s, d) => s + (Number(d.amount) || 0), 0);

            return (
              <div
                key={plan.id}
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  setConfirmDeletePlanId(null);
                  setSelectedPlanId(plan.id);
                }}
                className="rounded-[28px] bg-white p-5 ring-1 ring-[#18181B]/8 hover:ring-[#18181B]/20 transition cursor-pointer flex flex-col justify-between gap-4"
              >
                {/* Card Top: Long-Pressable Icon + Name + Type Badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        startIconLongPress(plan);
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        cancelIconLongPress();
                      }}
                      onPointerLeave={cancelIconLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCustomEmojiInput(
                          isImageIcon(plan.icon) ? '' : plan.icon
                        );
                        setEditingIconPlanId(plan.id);
                      }}
                      title={
                        lang === 'th'
                          ? 'กดค้างที่ไอคอนเพื่อแก้ไขหรือเพิ่ม-ลดหมวด'
                          : 'Long-press icon to customize or manage categories'
                      }
                      className="h-12 w-12 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] border border-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer select-none transition active:scale-95"
                    >
                      {renderIconGraphic(plan.icon)}
                    </button>

                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base text-[#18181B] truncate">
                        {plan.name}
                      </h3>
                      <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                        {linkedAcc
                          ? `🏦 ${linkedAcc.name}`
                          : lang === 'th'
                          ? 'ไม่ผูกบัญชีส่วนตัว'
                          : 'Unbound account'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] shrink-0 ${badge.badgeClass}`}
                  >
                    {badge.label}
                  </span>
                </div>

                {/* Progress Bar & Amounts */}
                <div className="space-y-2 tabular-nums">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg text-[#18181B]">
                      {formatMoney(plan.savedAmount, plan.currency, locale)}
                    </span>
                    <span className="text-xs text-[#71717A]">
                      {pct}% ·{' '}
                      {formatMoney(plan.targetAmount, plan.currency, locale)}
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#F7F7F6] overflow-hidden ring-1 ring-[#18181B]/6">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${
                        isCompleted ? 'bg-[#16A34A]' : 'bg-[#18181B]'
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-0.5">
                    <span>
                      {periodMode === 'yearly'
                        ? lang === 'th'
                          ? `ปี ${selectedYear}: +${formatMoney(
                              savedThisPeriod,
                              plan.currency,
                              locale
                            )}`
                          : `${selectedYear}: +${formatMoney(
                              savedThisPeriod,
                              plan.currency,
                              locale
                            )}`
                        : lang === 'th'
                        ? `เดือนนี้: +${formatMoney(
                            savedThisPeriod,
                            plan.currency,
                            locale
                          )}`
                        : `This mo: +${formatMoney(
                            savedThisPeriod,
                            plan.currency,
                            locale
                          )}`}
                    </span>

                    {nextStep && !isCompleted ? (
                      <span className="text-[#18181B]">
                        {lang === 'th'
                          ? `งวด #${nextStep.index}: +${formatMoney(
                              nextStep.amount,
                              plan.currency,
                              locale
                            )}`
                          : `Next #${nextStep.index}: +${formatMoney(
                              nextStep.amount,
                              plan.currency,
                              locale
                            )}`}
                      </span>
                    ) : (
                      <span>
                        {isCompleted
                          ? lang === 'th'
                            ? '✓ ครบเป้าแล้ว'
                            : '✓ Done'
                          : `${lang === 'th' ? 'อีก' : 'Left'} ${formatMoney(
                              remaining,
                              plan.currency,
                              locale
                            )}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Bottom Action */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="pt-2 border-t border-[#18181B]/6 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeletePlanId(null);
                      setSelectedPlanId(plan.id);
                    }}
                    className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  >
                    {plan.planType === 'flexible'
                      ? lang === 'th'
                        ? `ประวัติ (${plan.deposits.length})`
                        : `History (${plan.deposits.length})`
                      : lang === 'th'
                      ? `ตารางงวด (${paidIndices.size}/${schedule.length})`
                      : `Schedule (${paidIndices.size}/${schedule.length})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => openDepositModal(plan)}
                    className="gf-tactile-dark rounded-2xl px-3.5 py-1.5 text-xs text-white cursor-pointer"
                  >
                    + {lang === 'th' ? 'ออมเพิ่ม' : 'Deposit'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== MODAL: LONG-PRESS ICON & CATEGORY CUSTOMIZER ==================== */}
      {editingIconPlan &&
        createPortal(
          <div
            onClick={() => setEditingIconPlanId(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[180] flex items-end md:items-center justify-center bg-black/40 backdrop-blur-xs p-0 md:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[88dvh] md:max-w-md rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base text-[#18181B]">
                    {lang === 'th'
                      ? 'แก้ไขไอคอน & หมวดแผนออม'
                      : 'Customize Icon & Categories'}
                  </h3>
                  <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                    {editingIconPlan.name}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setEditingIconPlanId(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {/* Current Icon + Custom Emoji / Image Upload */}
                <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/8 flex items-center gap-3">
                  <div className="h-14 w-14 rounded-2xl bg-white border border-[#18181B]/10 overflow-hidden flex items-center justify-center shrink-0">
                    {renderIconGraphic(editingIconPlan.icon, 'text-3xl')}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={4}
                        value={customEmojiInput}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCustomEmojiInput(v);
                          if (v.trim()) {
                            updateSavingsPlan(editingIconPlan.id, {
                              icon: v.trim(),
                            });
                          }
                        }}
                        placeholder={
                          lang === 'th' ? 'พิมพ์ Emoji เอง...' : 'Type Emoji...'
                        }
                        className="w-full rounded-xl bg-white px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:outline-none"
                      />
                    </div>

                    <label className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-[#FAFAFA] px-3 py-1.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                      <span>📷</span>
                      <span>
                        {lang === 'th'
                          ? 'อัปโหลดรูปไอคอนเอง'
                          : 'Upload custom image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          handleUploadCustomImageForPlan(e.target.files?.[0])
                        }
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Preset & Custom Category Grid */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'เลือกจากหมวดแผนออม (กด ✕ เพื่อลบหมวด)'
                        : 'Select category icon (tap ✕ to remove)'}
                    </label>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {categoryPool.map((item) => {
                      const isCurrent =
                        editingIconPlan.icon === item.iconValue;
                      return (
                        <div
                          key={item.id}
                          className="relative group flex flex-col items-center text-center"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              updateSavingsPlan(editingIconPlan.id, {
                                icon: item.iconValue,
                              });
                              setCustomEmojiInput(
                                isImageIcon(item.iconValue)
                                  ? ''
                                  : item.iconValue
                              );
                            }}
                            className={`h-12 w-12 rounded-2xl bg-[#F7F7F6] overflow-hidden flex items-center justify-center transition cursor-pointer ${
                              isCurrent
                                ? 'border-2 border-[#18181B] bg-white shadow-2xs'
                                : 'border border-[#18181B]/8'
                            }`}
                          >
                            {renderIconGraphic(item.iconValue, 'text-xl')}
                          </button>

                          {categoryPool.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveCategoryFromPool(item.id)
                              }
                              aria-label="Remove category"
                              className="absolute -top-1 right-1.5 h-4 w-4 rounded-full bg-[#18181B] text-white text-[9px] flex items-center justify-center opacity-80 hover:opacity-100 cursor-pointer"
                            >
                              ✕
                            </button>
                          )}

                          <span className="mt-1 w-full text-[10px] text-[#52525B] truncate px-0.5">
                            {lang === 'th' ? item.labelTh : item.labelEn}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Add New Category to Pool */}
                <form
                  onSubmit={handleAddCategoryToPool}
                  className="pt-2 border-t border-[#18181B]/8 space-y-2"
                >
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? '+ เพิ่มหมวดแผนออมใหม่'
                      : '+ Add New Category'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={newPoolIcon}
                      onChange={(e) => setNewPoolIcon(e.target.value)}
                      className="w-12 rounded-xl bg-[#F7F7F6] py-2 text-center text-sm ring-1 ring-[#18181B]/10"
                    />
                    <input
                      type="text"
                      value={newPoolLabel}
                      onChange={(e) => setNewPoolLabel(e.target.value)}
                      placeholder={
                        lang === 'th'
                          ? 'ชื่อหมวด (เช่น ลงทุน, ภาษี)...'
                          : 'Category name...'
                      }
                      className="flex-1 rounded-xl bg-[#F7F7F6] px-3 py-2 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="gf-tactile-dark rounded-xl px-3.5 py-2 text-xs text-white cursor-pointer shrink-0"
                    >
                      {lang === 'th' ? 'เพิ่ม' : 'Add'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="shrink-0 p-4 border-t border-[#18181B]/8 bg-white">
                <button
                  type="button"
                  onClick={() => setEditingIconPlanId(null)}
                  className="w-full gf-tactile-dark rounded-2xl py-2.5 text-xs text-white cursor-pointer"
                >
                  {lang === 'th' ? 'เสร็จสิ้น' : 'Done'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ==================== MODAL 1: CREATE SAVINGS PLAN ==================== */}
      {createModalOpen &&
        createPortal(
          <div
            onClick={() => setCreateModalOpen(false)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[165] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
          >
            <form
              onSubmit={handleCreatePlanSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full h-[92dvh] md:h-auto md:max-h-[88vh] md:max-w-lg rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[#18181B]/8 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base text-[#18181B]">
                    {lang === 'th' ? 'สร้างแผนออมเงิน' : 'New Savings Plan'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Plan Type Tabs */}
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F3F3F1] p-1">
                  {(
                    ['fixed', 'increment', 'flexible'] as SavingsPlanType[]
                  ).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        setCreateType(pt);
                        setCreateError('');
                      }}
                      className={`rounded-xl py-1.5 text-xs transition cursor-pointer ${
                        createType === pt
                          ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                          : 'text-[#71717A] hover:text-[#18181B]'
                      }`}
                    >
                      {pt === 'fixed'
                        ? 'Fixed'
                        : pt === 'increment'
                        ? 'Increment'
                        : 'Flexible'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Form Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {createError && (
                  <div className="rounded-2xl bg-rose-50 px-3.5 py-2 text-xs text-[#E11D48] ring-1 ring-rose-500/20">
                    {createError}
                  </div>
                )}

                {/* Category Icon Picker + Add / Remove / Customize Icons */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'หมวดไอคอนและชื่อเป้าหมาย'
                        : 'Icon & Plan Name'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setCreateIconManagerOpen((prev) => !prev)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                        createIconManagerOpen
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] ring-1 ring-[#18181B]/10'
                      }`}
                    >
                      {createIconManagerOpen
                        ? lang === 'th'
                          ? '✓ เสร็จสิ้น'
                          : '✓ Done'
                        : lang === 'th'
                          ? '✎ เพิ่ม / ลบ / เปลี่ยนไอคอน'
                          : '✎ Manage Icons'}
                    </button>
                  </div>

                  {/* แถบไอคอนเลื่อนแนวนอน (แสดงปุ่ม ✕ ลบเมื่อเปิดโหมดจัดการไอคอน + ปุ่ม + เพิ่มไอคอน) */}
                  <div className="flex items-center gap-2 overflow-x-auto py-1.5 px-0.5">
                    {categoryPool.map((item) => {
                      const isSelected = planIcon === item.iconValue;
                      return (
                        <div key={item.id} className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setPlanIcon(item.iconValue)}
                            title={lang === 'th' ? item.labelTh : item.labelEn}
                            className={`h-11 w-11 rounded-2xl bg-[#F7F7F6] overflow-hidden flex items-center justify-center cursor-pointer transition ${
                              isSelected
                                ? 'border-2 border-[#18181B] bg-white shadow-2xs'
                                : 'border border-[#18181B]/8'
                            }`}
                          >
                            {renderIconGraphic(item.iconValue, 'text-xl')}
                          </button>

                          {createIconManagerOpen && categoryPool.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveCategoryFromPool(item.id)
                              }
                              aria-label="Remove icon"
                              className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-[#18181B] text-white text-[9px] flex items-center justify-center shadow-xs cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setCreateIconManagerOpen((prev) => !prev)}
                      title={
                        lang === 'th'
                          ? 'เพิ่มหรือเปลี่ยนไอคอนเอง'
                          : 'Add or upload custom icon'
                      }
                      className="h-11 w-11 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] border border-dashed border-[#18181B]/25 text-[#52525B] flex items-center justify-center text-base shrink-0 cursor-pointer transition"
                    >
                      +
                    </button>
                  </div>

                  {/* แผงเพิ่ม Emoji / อัปโหลดรูปไอคอนเองในหน้า New Savings Plan */}
                  {createIconManagerOpen && (
                    <div className="rounded-2xl bg-[#F7F7F6] p-3 ring-1 ring-[#18181B]/8 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={4}
                          value={createCustomEmoji}
                          onChange={(e) => setCreateCustomEmoji(e.target.value)}
                          placeholder="😀"
                          aria-label="Custom Emoji"
                          className="w-12 rounded-xl bg-white py-1.5 text-center text-sm ring-1 ring-[#18181B]/10 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={createCustomLabel}
                          onChange={(e) => setCreateCustomLabel(e.target.value)}
                          placeholder={
                            lang === 'th'
                              ? 'ชื่อไอคอน (ไม่บังคับ)...'
                              : 'Icon label (optional)...'
                          }
                          className="flex-1 min-w-0 rounded-xl bg-white px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomIconInCreate}
                          disabled={!createCustomEmoji.trim()}
                          className="rounded-xl bg-[#18181B] text-white px-3 py-1.5 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          {lang === 'th' ? 'เพิ่ม' : 'Add'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-[#FAFAFA] px-3 py-1.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                          <span>📷</span>
                          <span>
                            {lang === 'th'
                              ? 'อัปโหลดรูปไอคอนเอง'
                              : 'Upload image icon'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              handleUploadCustomIconInCreate(
                                e.target.files?.[0]
                              );
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>

                        <span className="text-[10px] text-[#71717A]">
                          {lang === 'th'
                            ? 'แตะ ✕ ด้านบนไอคอนเพื่อลบ'
                            : 'Tap ✕ on any icon to remove'}
                        </span>
                      </div>
                    </div>
                  )}

                  <input
                    type="text"
                    value={planName}
                    onChange={(e) => {
                      setPlanName(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder={
                      lang === 'th'
                        ? 'เช่น เงินสำรองฉุกเฉิน, ทริปญี่ปุ่น, iPad ใหม่...'
                        : 'e.g. Emergency Fund, Japan Trip...'
                    }
                    className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Type-specific Amount Fields (ลดขนาดตัวอักษร Tap to enter target... ให้พอดีกรอบ) */}
                {createType !== 'increment' ? (
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'เป้าหมายยอดออมรวม'
                        : 'Target Savings Amount'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setCreateCalcField('target')}
                      className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-2.5 ring-1 ring-[#18181B]/10 flex items-center justify-between gap-2 cursor-pointer tabular-nums"
                    >
                      <span className="text-xs text-[#71717A]">{currency}</span>
                      <span
                        className={
                          targetAmount > 0
                            ? 'text-base font-medium text-[#18181B]'
                            : 'text-sm text-[#A1A1AA]'
                        }
                      >
                        {targetAmount > 0
                          ? formatMoney(targetAmount, currency, locale)
                          : lang === 'th'
                          ? 'แตะเพื่อกรอกตัวเลข...'
                          : 'Tap to enter target...'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ยอดงวดแรก' : 'Initial Deposit'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setCreateCalcField('initial')}
                        className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-2.5 ring-1 ring-[#18181B]/10 text-right text-sm text-[#18181B] tabular-nums cursor-pointer"
                      >
                        {formatMoney(initialAmount, currency, locale)}
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'เพิ่มทีละ (ต่อสเต็ป)' : 'Increment Step'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setCreateCalcField('step')}
                        className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-2.5 ring-1 ring-[#18181B]/10 text-right text-sm text-[#18181B] tabular-nums cursor-pointer"
                      >
                        +{formatMoney(incrementStep, currency, locale)}
                      </button>
                    </div>
                  </div>
                )}

                {/* Frequency & Installments */}
                {createType !== 'flexible' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th' ? 'ความถี่การออม' : 'Frequency'}
                      </label>
                      <DropdownSelect
                        value={frequency}
                        onChange={(v) => setFrequency(v as SavingsFrequency)}
                        ariaLabel="Frequency"
                        options={[
                          {
                            value: 'daily',
                            label: lang === 'th' ? 'รายวัน (Daily)' : 'Daily',
                          },
                          {
                            value: 'weekly',
                            label:
                              lang === 'th' ? 'รายสัปดาห์ (Weekly)' : 'Weekly',
                          },
                          {
                            value: 'monthly',
                            label:
                              lang === 'th' ? 'รายเดือน (Monthly)' : 'Monthly',
                          },
                        ]}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'จำนวนงวดทั้งหมด'
                          : 'Total Installments'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={installmentsStr}
                        onChange={(e) => setInstallmentsStr(e.target.value)}
                        className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-right text-[#18181B] tabular-nums ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Live Plan Calculation Preview */}
                {createType !== 'flexible' && (
                  <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/8 space-y-1.5 text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-[#71717A]">
                        {createType === 'fixed'
                          ? lang === 'th'
                            ? 'ยอดออมต่องวด'
                            : 'Per installment'
                          : lang === 'th'
                          ? 'เป้ารวมทั้งหมดอัตโนมัติ'
                          : 'Auto-calculated target'}
                      </span>
                      <span className="text-sm text-[#18181B]">
                        {formatMoney(
                          createType === 'fixed'
                            ? computedFixedPerStep
                            : computedIncrementTotal,
                          currency,
                          locale
                        )}
                      </span>
                    </div>

                    {computedEndDate && (
                      <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                        <span>
                          {lang === 'th' ? 'วันสิ้นสุดแผน' : 'Estimated end date'}
                        </span>
                        <span>{computedEndDate}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Start Date & Optional Linked Account */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'วันที่เริ่มต้น' : 'Start Date'}
                    </label>
                    <MinimalDatePicker
                      value={startDate}
                      onChange={(d) => {
                        if (d) setStartDate(d);
                      }}
                      lang={lang}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'บัญชีรับเงินออม (ไม่บังคับ)'
                        : 'Target Account (Optional)'}
                    </label>
                    <DropdownSelect
                      value={linkedAccountId}
                      onChange={(v) => setLinkedAccountId(v)}
                      ariaLabel="Linked Account"
                      options={[
                        {
                          value: '',
                          label:
                            lang === 'th'
                              ? 'ไม่ผูกกับบัญชีส่วนตัว'
                              : 'Unbound account',
                        },
                        ...profileAccounts.map((acc) => ({
                          value: acc.id,
                          label: `${acc.name} (${acc.currency})`,
                        })),
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="shrink-0 p-4 pt-3 border-t border-[#18181B]/8 bg-white grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="gf-tactile-light rounded-2xl py-2.5 text-xs text-[#52525B] cursor-pointer"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="gf-tactile-dark rounded-2xl py-2.5 text-xs text-white cursor-pointer"
                >
                  {lang === 'th' ? 'สร้างแผนออม' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Mini Calculator for Create Plan Modal */}
      <MiniCalculatorModal
        open={createCalcField !== null}
        title={
          createCalcField === 'initial'
            ? lang === 'th'
              ? 'ยอดออมงวดแรก'
              : 'Initial Deposit'
            : createCalcField === 'step'
            ? lang === 'th'
              ? 'ยอดเพิ่มทีละงวด'
              : 'Increment Step'
            : lang === 'th'
            ? 'เป้าหมายยอดออมรวม'
            : 'Target Savings Amount'
        }
        initialValue={
          createCalcField === 'initial'
            ? initialAmount
            : createCalcField === 'step'
            ? incrementStep
            : targetAmount
        }
        currency={currency}
        allowZero={createCalcField === 'step'}
        lang={lang}
        onConfirm={(val) => {
          if (createCalcField === 'initial') setInitialAmount(val);
          else if (createCalcField === 'step') setIncrementStep(val);
          else setTargetAmount(val);
          if (createError) setCreateError('');
        }}
        onClose={() => setCreateCalcField(null)}
      />

      {/* ==================== MODAL 2: PLAN DETAIL & INSTALLMENT CHECKLIST ==================== */}
      {selectedPlan &&
        createPortal(
          <div
            onClick={() => setSelectedPlanId(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[165] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full h-[90dvh] md:h-auto md:max-h-[86vh] md:max-w-lg rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-[#F7F7F6] overflow-hidden flex items-center justify-center shrink-0">
                    {renderIconGraphic(selectedPlan.icon, 'text-lg')}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base text-[#18181B] truncate">
                      {selectedPlan.name}
                    </h3>
                    <p className="text-[11px] text-[#71717A] tabular-nums">
                      {formatMoney(
                        selectedPlan.savedAmount,
                        selectedPlan.currency,
                        locale
                      )}{' '}
                      /{' '}
                      {formatMoney(
                        selectedPlan.targetAmount,
                        selectedPlan.currency,
                        locale
                      )}
                      {selectedPlan.frequency &&
                        ` · ${getFrequencyLabel(selectedPlan.frequency, lang)}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedPlanId(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              {/* Scrollable Schedule / Deposits */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {selectedPlan.planType !== 'flexible' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs text-[#71717A]">
                        {lang === 'th'
                          ? 'แตะที่งวดเพื่อเช็กออม / ยกเลิกออม'
                          : 'Tap an installment to check/uncheck'}
                      </h4>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 tabular-nums">
                      {buildPlanInstallments(selectedPlan).map((inst) => {
                        const isPaid = selectedPlan.deposits.some(
                          (d) => d.installmentIndex === inst.index
                        );
                        return (
                          <button
                            key={inst.index}
                            type="button"
                            onClick={() =>
                              toggleSavingsInstallment(
                                selectedPlan.id,
                                inst.index,
                                inst.amount,
                                selectedPlan.linkedAccountId,
                                todayStr
                              )
                            }
                            className={`rounded-2xl p-2.5 text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                              isPaid
                                ? 'bg-[#18181B] text-white shadow-2xs'
                                : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px]">
                              <span
                                className={
                                  isPaid ? 'text-white/75' : 'text-[#71717A]'
                                }
                              >
                                #{inst.index}
                              </span>
                              <span>{isPaid ? '✓' : '○'}</span>
                            </div>

                            <p className="text-xs truncate">
                              +
                              {formatMoney(
                                inst.amount,
                                selectedPlan.currency,
                                locale
                              )}
                            </p>

                            <p
                              className={`text-[9px] truncate ${
                                isPaid ? 'text-white/65' : 'text-[#A1A1AA]'
                              }`}
                            >
                              {inst.dueDate}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Deposit History */}
                <div className="space-y-2">
                  <h4 className="text-xs text-[#71717A]">
                    {lang === 'th'
                      ? `ประวัติการฝากออม (${selectedPlan.deposits.length})`
                      : `Deposit History (${selectedPlan.deposits.length})`}
                  </h4>

                  {selectedPlan.deposits.length === 0 ? (
                    <div className="rounded-2xl bg-[#F7F7F6] py-6 text-center text-xs text-[#71717A]">
                      {lang === 'th'
                        ? 'ยังไม่มีประวัติการออมในแผนนี้'
                        : 'No deposits recorded yet.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 tabular-nums">
                      {selectedPlan.deposits.map((dep) => {
                        const acc = profileAccounts.find(
                          (a) => a.id === dep.accountId
                        );
                        return (
                          <div
                            key={dep.id}
                            className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="text-[#18181B] truncate">
                                {dep.installmentIndex
                                  ? lang === 'th'
                                    ? `งวดที่ #${dep.installmentIndex}`
                                    : `Installment #${dep.installmentIndex}`
                                  : dep.note ||
                                    (lang === 'th' ? 'ออมเพิ่ม' : 'Deposit')}
                              </p>
                              <p className="text-[10px] text-[#71717A] truncate">
                                {dep.date}
                                {acc ? ` · ${acc.name}` : ''}
                              </p>
                            </div>
                            <span className="text-[#16A34A] shrink-0">
                              +
                              {formatMoney(
                                dep.amount,
                                selectedPlan.currency,
                                locale
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="shrink-0 px-5 py-3.5 border-t border-[#18181B]/8 bg-white flex items-center justify-between gap-2">
                {confirmDeletePlanId === selectedPlan.id ? (
                  <div className="flex items-center justify-between w-full gap-2">
                    <span className="text-xs text-[#E11D48]">
                      {lang === 'th' ? 'ยืนยันลบแผนออมนี้?' : 'Delete plan?'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePlanId(null)}
                        className="rounded-xl bg-[#F7F7F6] px-3 py-1.5 text-xs text-[#52525B] cursor-pointer"
                      >
                        {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteSavingsPlan(selectedPlan.id);
                          setSelectedPlanId(null);
                        }}
                        className="rounded-xl bg-[#E11D48] text-white px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        {lang === 'th' ? 'ลบเลย' : 'Delete'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePlanId(selectedPlan.id)}
                      className="text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                    >
                      {lang === 'th' ? 'ลบแผนออมนี้' : 'Delete plan'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedPlan;
                        setSelectedPlanId(null);
                        openDepositModal(target);
                      }}
                      className="gf-tactile-dark rounded-2xl px-4 py-2 text-xs text-white cursor-pointer"
                    >
                      + {lang === 'th' ? 'ออมเพิ่ม' : 'Deposit'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ==================== MODAL 3: DEPOSIT AMOUNT MODAL ==================== */}
      {depositPlan &&
        createPortal(
          <div
            onClick={() => setDepositPlanId(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[170] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
          >
            <form
              onSubmit={handleConfirmDeposit}
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-md rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl overflow-hidden"
            >
              <div className="px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base text-[#18181B]">
                    {lang === 'th'
                      ? `ออมเพิ่ม: ${depositPlan.name}`
                      : `Deposit: ${depositPlan.name}`}
                  </h3>
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    {lang === 'th'
                      ? 'แตะช่องจำนวนเงินเพื่อใช้เครื่องคิดเลข'
                      : 'Tap amount field to open mini calculator'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setDepositPlanId(null)}
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'จำนวนเงินที่ออม' : 'Deposit Amount'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setDepositCalcOpen(true)}
                    className="w-full rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-4 py-3 ring-1 ring-[#18181B]/10 flex items-center justify-between gap-2 cursor-pointer tabular-nums"
                  >
                    <span className="text-xs text-[#71717A]">
                      {depositPlan.currency}
                    </span>
                    <span
                      className={`text-xl ${
                        depositAmount > 0 ? 'text-[#18181B]' : 'text-[#A1A1AA]'
                      }`}
                    >
                      {depositAmount > 0
                        ? formatMoney(
                            depositAmount,
                            depositPlan.currency,
                            locale
                          )
                        : '0.00'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'วันที่ออม' : 'Date'}
                    </label>
                    <MinimalDatePicker
                      value={depositDate}
                      onChange={(d) => {
                        if (d) setDepositDate(d);
                      }}
                      lang={lang}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-[#71717A]">
                      {lang === 'th' ? 'บัญชีปลายทาง' : 'Account'}
                    </label>
                    <DropdownSelect
                      value={depositAccountId}
                      onChange={(v) => setDepositAccountId(v)}
                      ariaLabel="Deposit Account"
                      options={[
                        {
                          value: '',
                          label:
                            lang === 'th'
                              ? 'ไม่ผูกกับบัญชีส่วนตัว'
                              : 'Unbound account',
                        },
                        ...profileAccounts.map((acc) => ({
                          value: acc.id,
                          label: `${acc.name} (${acc.currency})`,
                        })),
                      ]}
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={depositNote}
                  onChange={(e) => setDepositNote(e.target.value)}
                  placeholder={
                    lang === 'th' ? 'โน้ตเพิ่มเติม (ไม่บังคับ)...' : 'Note...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setDepositPlanId(null)}
                    className="gf-tactile-light rounded-2xl py-2.5 text-xs text-[#52525B] cursor-pointer"
                  >
                    {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={depositAmount <= 0}
                    className="gf-tactile-dark rounded-2xl py-2.5 text-xs text-white cursor-pointer disabled:opacity-45"
                  >
                    {lang === 'th' ? 'ยืนยันออมเพิ่ม' : 'Confirm Deposit'}
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}

      <MiniCalculatorModal
        open={depositCalcOpen}
        title={
          depositPlan
            ? lang === 'th'
              ? `ออมเพิ่ม: ${depositPlan.name}`
              : `Deposit: ${depositPlan.name}`
            : undefined
        }
        initialValue={depositAmount}
        currency={depositPlan?.currency || currency}
        lang={lang}
        onConfirm={(val) => setDepositAmount(val)}
        onClose={() => setDepositCalcOpen(false)}
      />
    </div>
  );
};