import React from 'react';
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

  const profileAccounts = state.accounts.filter(
    (a) => a.profileId === activeProfile.id && !a.archived
  );

  const hasActiveFilter =
    value.query.trim().length > 0 ||
    value.type !== 'all' ||
    value.accountId !== 'all' ||
    value.categoryId !== 'all' ||
    value.tagId !== 'all';

  const content = (
    <>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[#71717A]"
          >
            ⌕
          </span>
          <input
            type="text"
            value={value.query}
            onChange={(e) => onChange({ ...value, query: e.target.value })}
            placeholder={t(lang, 'searchPlaceholder')}
            className="w-full rounded-2xl bg-white/80 hover:bg-white/95 focus:bg-white pl-9 pr-4 py-2.5 text-sm text-[#18181B] placeholder:text-[#8E8E93] ring-1 ring-[#18181B]/8 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)] focus:outline-none transition"
          />
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            className="rounded-2xl gf-tactile-dark px-4 py-2.5 text-xs shrink-0 cursor-pointer"
          >
            {t(lang, 'resetFilters')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <DropdownSelect
          value={value.type}
          onChange={(nextVal) =>
            onChange({
              ...value,
              type: nextVal as FilterBarValue['type'],
            })
          }
          ariaLabel={t(lang, 'allTypes')}
          options={[
            { value: 'all', label: t(lang, 'allTypes') },
            { value: 'income', label: t(lang, 'income') },
            { value: 'expense', label: t(lang, 'expense') },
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
            ...state.categories.map((cat) => ({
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
            ...state.tags.map((tag) => ({
              value: tag.id,
              label: `#${tag.name}`,
            })),
          ]}
        />
      </div>
    </>
  );

  if (embedded) {
    return <div className="space-y-3">{content}</div>;
  }

  return (
    <div className="rounded-3xl gf-frosted p-4 space-y-3">{content}</div>
  );
};