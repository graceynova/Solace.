import React, { useMemo } from 'react';
import { useFinance } from '../store/financeStore';
import { TransactionType } from '../types/finance';
import { t } from '../utils/i18n';
import { DropdownSelect } from './DropdownSelect';

export interface FilterBarValue {
  query: string;
  type: 'all' | TransactionType;
  accountId: string;
  categoryId: string;
  tagId: string;
}

interface TransactionFilterBarProps {
  value: FilterBarValue;
  onChange: (next: FilterBarValue) => void;
  onReset: () => void;
  embedded?: boolean;
}

export const TransactionFilterBar: React.FC<TransactionFilterBarProps> = ({
  value,
  onChange,
  onReset,
  embedded = false,
}) => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;

  const profileAccounts = useMemo(
    () =>
      (state.accounts || []).filter(
        (a) => a.profileId === activeProfile.id && !a.archived
      ),
    [state.accounts, activeProfile.id]
  );

  // กรองหมวดหมู่ตาม Type ที่เลือก (expense -> เฉพาะ expense/both, income -> เฉพาะ income/both)
  const visibleCategories = useMemo(() => {
    const baseList = (state.categories || []).filter(
      (cat) => !cat.profileId || cat.profileId === activeProfile.id
    );

    if (value.type === 'expense') {
      return baseList.filter(
        (cat) => cat.type === 'expense' || cat.type === 'both'
      );
    }

    if (value.type === 'income') {
      return baseList.filter(
        (cat) => cat.type === 'income' || cat.type === 'both'
      );
    }

    if (value.type === 'transfer') {
      return [];
    }

    return baseList;
  }, [state.categories, activeProfile.id, value.type]);

  const handleTypeChange = (nextType: FilterBarValue['type']) => {
    if (nextType === 'transfer') {
      onChange({ ...value, type: nextType, categoryId: 'all' });
      return;
    }

    if (value.categoryId !== 'all') {
      const allowedIds = new Set(
        (state.categories || [])
          .filter(
            (cat) =>
              (!cat.profileId || cat.profileId === activeProfile.id) &&
              (nextType === 'all' ||
                cat.type === nextType ||
                cat.type === 'both')
          )
          .map((cat) => cat.id)
      );

      if (!allowedIds.has(value.categoryId)) {
        onChange({ ...value, type: nextType, categoryId: 'all' });
        return;
      }
    }

    onChange({ ...value, type: nextType });
  };

  const hasActiveFilter =
    value.query.trim().length > 0 ||
    value.type !== 'all' ||
    value.accountId !== 'all' ||
    value.categoryId !== 'all' ||
    value.tagId !== 'all';

  return (
    <div
      className={
        embedded ? 'space-y-3' : 'rounded-3xl bg-white p-4 ring-1 ring-[#18181B]/8 space-y-3'
      }
    >
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={value.query}
          onChange={(e) => onChange({ ...value, query: e.target.value })}
          placeholder={t(lang, 'searchPlaceholder')}
          className="flex-1 rounded-2xl bg-white/90 px-4 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 placeholder:text-[#71717A] focus:bg-white focus:outline-none"
        />

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            className="rounded-2xl bg-[#18181B] text-white px-4 py-2.5 text-xs hover:opacity-90 transition shrink-0 cursor-pointer"
          >
            {t(lang, 'resetFilters')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <DropdownSelect
          value={value.type}
          onChange={(nextVal) =>
            handleTypeChange(nextVal as FilterBarValue['type'])
          }
          ariaLabel={t(lang, 'allTypes')}
          options={[
            { value: 'all', label: t(lang, 'allTypes') },
            { value: 'expense', label: t(lang, 'expense') },
            { value: 'income', label: t(lang, 'income') },
            { value: 'transfer', label: t(lang, 'transfer') },
          ]}
        />

        <DropdownSelect
          value={value.accountId}
          onChange={(nextVal) => onChange({ ...value, accountId: nextVal })}
          ariaLabel={t(lang, 'allAccounts')}
          options={[
            { value: 'all', label: t(lang, 'allAccounts') },
            ...profileAccounts.map((acc) => ({
              value: acc.id,
              label: acc.name,
            })),
          ]}
        />

        <DropdownSelect
          value={value.categoryId}
          onChange={(nextVal) => onChange({ ...value, categoryId: nextVal })}
          ariaLabel={t(lang, 'allCategories')}
          options={[
            { value: 'all', label: t(lang, 'allCategories') },
            ...visibleCategories.map((cat) => ({
              value: cat.id,
              label: lang === 'en' && cat.nameEn ? cat.nameEn : cat.name,
            })),
          ]}
        />

        <DropdownSelect
          value={value.tagId}
          onChange={(nextVal) => onChange({ ...value, tagId: nextVal })}
          ariaLabel={t(lang, 'allTags')}
          options={[
            { value: 'all', label: t(lang, 'allTags') },
            ...(state.tags || []).map((tag) => ({
              value: tag.id,
              label: `#${tag.name}`,
            })),
          ]}
        />
      </div>
    </div>
  );
};