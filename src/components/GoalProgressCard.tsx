import React from 'react';
import { useFinance } from '../store/financeStore';
import { BudgetProgressSummary, formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';

interface GoalProgressCardProps {
  item: BudgetProgressSummary;
  onEdit?: () => void;
  onDelete?: () => void;
}

export const GoalProgressCard: React.FC<GoalProgressCardProps> = ({
  item,
  onEdit,
  onDelete,
}) => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;

  const category = state.categories.find((c) => c.id === item.budget.categoryId);
  const categoryLabel =
    lang === 'en' && category?.nameEn
      ? category.nameEn
      : category?.name || t(lang, 'categoryFieldLabel');

  const isExpense = item.budget.kind === 'expense';
  const clampedPct = Math.min(
    100,
    Math.max(0, Math.round(item.progressRatio * 100))
  );
  const isOver = isExpense && item.actualMonthly > item.budget.monthlyAmount;
  const barColor = isOver
    ? '#F0467A'
    : isExpense
    ? '#F27824'
    : '#2FB350';

  return (
    <div className="rounded-3xl gf-frosted p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="h-3.5 w-3.5 rounded-full shrink-0 ring-1 ring-white/70"
            style={{ backgroundColor: category?.color || barColor }}
          />
          <div className="min-w-0">
            <div className="font-bold text-[#111113] truncate">
              {categoryLabel}
            </div>
            <div className="text-xs text-[#8E8E93]">
              {isExpense ? t(lang, 'expense') : t(lang, 'income')}
              {item.budget.note ? ` • ${item.budget.note}` : ''}
            </div>
          </div>
        </div>

        {(onEdit || onDelete) && (
          <div className="flex items-center gap-1.5 shrink-0">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="rounded-xl px-2.5 py-1 text-xs font-semibold text-[#6E6E73] hover:bg-white/70 hover:text-[#111113] transition cursor-pointer"
              >
                {t(lang, 'editBtn')}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="rounded-xl px-2.5 py-1 text-xs font-semibold text-[#8E8E93] hover:bg-white/70 hover:text-[#111113] transition cursor-pointer"
              >
                {t(lang, 'deleteBtn')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs tabular-nums">
          <span className="text-[#8E8E93]">
            {isExpense ? t(lang, 'spentAmount') : t(lang, 'earnedAmount')}{' '}
            <strong className="text-[#111113]">
              {formatMoney(item.actualMonthly, currency, locale)}
            </strong>{' '}
            / {formatMoney(item.budget.monthlyAmount, currency, locale)}
          </span>
          <span
            className={`font-bold ${
              isOver ? 'text-[#F0467A]' : 'text-[#111113]'
            }`}
          >
            {clampedPct}%
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-white/65 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${clampedPct}%`,
              backgroundColor: barColor,
            }}
          />
        </div>
      </div>

      <div className="pt-2.5 border-t border-[#111113]/8 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        {isExpense ? (
          <div>
            <span className="text-[#8E8E93]">
              {t(lang, 'remainingBudget')}:{' '}
            </span>
            <strong
              className={
                item.remaining < 0 ? 'text-[#F0467A]' : 'text-[#2FB350]'
              }
            >
              {formatMoney(item.remaining, currency, locale)}
            </strong>
          </div>
        ) : (
          <div>
            <span className="text-[#8E8E93]">
              {t(lang, 'earnedAmount')}:{' '}
            </span>
            <strong className="text-[#2FB350]">
              {formatMoney(item.actualMonthly, currency, locale)}
            </strong>
          </div>
        )}

        {item.toTargetRemaining !== null && (
          <div>
            <span className="text-[#8E8E93]">{t(lang, 'toTarget')}: </span>
            <strong className="text-[#111113]">
              {formatMoney(item.toTargetRemaining, currency, locale)}
            </strong>
          </div>
        )}
      </div>
    </div>
  );
};