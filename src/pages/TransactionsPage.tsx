import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryIconBadge } from '../components/CategoryIconBadge';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { ReceiptPrinterModal } from '../components/ReceiptPrinterModal';
import {
  FilterBarValue,
  TransactionFilterBar,
} from '../components/TransactionFilterBar';
import { TransactionRowActionModal } from '../components/TransactionRowActionModal';
import { useFinance } from '../store/financeStore';
import { FinanceTransaction, LanguageCode } from '../types/finance';
import { formatMoney } from '../utils/financeCalc';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';
import { ReceiptBillType } from '../utils/receiptBuilder';

interface TransactionsPageProps {
  onOpenAddModal: () => void;
  onEditTransaction: (tx: FinanceTransaction) => void;
}

const INITIAL_FILTER: FilterBarValue = {
  query: '',
  type: 'all',
  accountId: 'all',
  categoryId: 'all',
  tagId: 'all',
};

function formatGroupDateHeading(isoDate: string, lang: LanguageCode): string {
  const parts = (isoDate || '').split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  onOpenAddModal,
  onEditTransaction,
}) => {
  const { state, activeProfile, selectedYearMonth, deleteTransaction } =
    useFinance();
  const [filter, setFilter] = useState<FilterBarValue>(INITIAL_FILTER);
  const [selectedDetailTx, setSelectedDetailTx] =
    useState<FinanceTransaction | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState<boolean>(false);

  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const currency = activeProfile.baseCurrency;

  const acrylicCardRef = useRef<HTMLDivElement | null>(null);
  const glareLayerRef = useRef<HTMLDivElement | null>(null);
  const cardBoundsRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const acrylicRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (acrylicRafRef.current !== null) {
        window.cancelAnimationFrame(acrylicRafRef.current);
      }
    };
  }, []);

  const handleAcrylicMouseEnter = () => {
    const el = acrylicCardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    cardBoundsRef.current = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (glareLayerRef.current) {
      glareLayerRef.current.style.opacity = '0.85';
    }
  };

  const handleAcrylicMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const glareEl = glareLayerRef.current;
    if (!glareEl) return;

    let bounds = cardBoundsRef.current;
    if (!bounds && acrylicCardRef.current) {
      const rect = acrylicCardRef.current.getBoundingClientRect();
      bounds = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      cardBoundsRef.current = bounds;
    }
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;

    const relX = e.clientX - bounds.left;
    const relY = e.clientY - bounds.top;

    if (acrylicRafRef.current !== null) {
      window.cancelAnimationFrame(acrylicRafRef.current);
    }

    acrylicRafRef.current = window.requestAnimationFrame(() => {
      if (!glareLayerRef.current) return;
      glareLayerRef.current.style.transform = `translate3d(${relX.toFixed(
        1
      )}px, ${relY.toFixed(1)}px, 0)`;
    });
  };

  const handleAcrylicMouseLeave = () => {
    if (acrylicRafRef.current !== null) {
      window.cancelAnimationFrame(acrylicRafRef.current);
      acrylicRafRef.current = null;
    }
    cardBoundsRef.current = null;
    if (glareLayerRef.current) {
      glareLayerRef.current.style.opacity = '0';
    }
  };

  const accountMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of state.accounts) {
      map.set(acc.id, acc.name);
    }
    return map;
  }, [state.accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map<
      string,
      { name: string; color?: string; iconValue?: string }
    >();
    for (const cat of state.categories) {
      const display =
        lang === 'en' && cat.nameEn && cat.nameEn.trim()
          ? cat.nameEn.trim()
          : (cat.name || '').trim() || cat.id;
      map.set(cat.id, {
        name: display,
        color: cat.color,
        iconValue: (cat as any).iconValue,
      });
    }
    return map;
  }, [state.categories, lang]);

  const tagMap = useMemo(() => {
    const map = new Map<string, { name: string; color?: string }>();
    for (const tg of state.tags) {
      map.set(tg.id, { name: tg.name, color: tg.color });
    }
    return map;
  }, [state.tags]);

  const filteredTransactions = useMemo(() => {
    const q = filter.query.trim().toLowerCase();

    return state.transactions
      .filter((tx) => {
        if (tx.profileId !== activeProfile.id) return false;
        if (filter.type !== 'all' && tx.type !== filter.type) return false;
        if (filter.accountId !== 'all' && tx.accountId !== filter.accountId) {
          return false;
        }
        if (
          filter.categoryId !== 'all' &&
          tx.categoryId !== filter.categoryId
        ) {
          return false;
        }
        if (
          filter.tagId !== 'all' &&
          !(tx.tagIds || []).includes(filter.tagId)
        ) {
          return false;
        }

        if (q) {
          const noteText = (tx.note || '').toLowerCase();
          const catText = (
            categoryMap.get(tx.categoryId)?.name || ''
          ).toLowerCase();
          const accText = (accountMap.get(tx.accountId) || '').toLowerCase();
          const tagText = (tx.tagIds || [])
            .map((id) => tagMap.get(id)?.name || '')
            .join(' ')
            .toLowerCase();

          if (
            !noteText.includes(q) &&
            !catText.includes(q) &&
            !accText.includes(q) &&
            !tagText.includes(q) &&
            !tx.date.includes(q)
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        const timeA = a.time || '';
        const timeB = b.time || '';
        if (timeA !== timeB) return timeB.localeCompare(timeA);
        return b.id.localeCompare(a.id);
      });
  }, [
    state.transactions,
    activeProfile.id,
    filter,
    categoryMap,
    accountMap,
    tagMap,
  ]);

  // จัดกลุ่มรายการตามวันที่
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      date: string;
      income: number;
      expense: number;
      items: FinanceTransaction[];
    }> = [];
    const indexByDate = new Map<string, number>();

    for (const tx of filteredTransactions) {
      let idx = indexByDate.get(tx.date);
      if (idx === undefined) {
        idx = groups.length;
        indexByDate.set(tx.date, idx);
        groups.push({ date: tx.date, income: 0, expense: 0, items: [] });
      }
      const grp = groups[idx];
      if (tx.type === 'income') grp.income += tx.baseAmount;
      else if (tx.type === 'expense') grp.expense += tx.baseAmount;
      grp.items.push(tx);
    }

    return groups;
  }, [filteredTransactions]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'income') income += tx.baseAmount;
      if (tx.type === 'expense') expense += tx.baseAmount;
    }
    return { income, expense };
  }, [filteredTransactions]);

  const selectedDetailMeta = useMemo(() => {
    if (!selectedDetailTx) {
      return {
        categoryName: '',
        categoryIcon: undefined,
        categoryColor: undefined,
        accountName: '',
      };
    }
    const catInfo = categoryMap.get(selectedDetailTx.categoryId);
    const categoryName =
      selectedDetailTx.type === 'transfer'
        ? t(lang, 'transfer')
        : catInfo?.name ||
          (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized');
    const fromAcc = accountMap.get(selectedDetailTx.accountId) || '';
    const toAcc = selectedDetailTx.toAccountId
      ? accountMap.get(selectedDetailTx.toAccountId) || ''
      : '';
    const accountName =
      selectedDetailTx.type === 'transfer'
        ? `${fromAcc} → ${toAcc}`
        : fromAcc;

    return {
      categoryName,
      categoryIcon: catInfo?.iconValue,
      categoryColor: catInfo?.color,
      accountName,
    };
  }, [selectedDetailTx, categoryMap, accountMap, lang]);

  const initialReceiptBillType: ReceiptBillType =
    filter.type === 'expense' || filter.type === 'income'
      ? filter.type
      : 'all';

  const frostedAcrylicCardStyle: React.CSSProperties = {
    background: `
      radial-gradient(80% 70% at 12% 15%, rgba(224, 242, 254, 0.52) 0%, transparent 60%),
      radial-gradient(80% 70% at 88% 88%, rgba(252, 231, 243, 0.42) 0%, transparent 60%),
      rgba(255, 255, 255, 0.84)
    `,
    backdropFilter: 'blur(14px) saturate(135%)',
    WebkitBackdropFilter: 'blur(14px) saturate(135%)',
    boxShadow: `
      0 0 0 1px rgba(24, 24, 27, 0.06),
      0 18px 38px -14px rgba(24, 24, 27, 0.14),
      0 4px 0 0 rgba(255, 255, 255, 0.85),
      inset 0 2px 1.5px rgba(255, 255, 255, 0.98),
      inset 1.5px 0 1px rgba(255, 255, 255, 0.85),
      inset 0 -3px 5px rgba(24, 24, 27, 0.04)
    `,
  };

  return (
    <div className="space-y-6 pb-28 lg:pb-8">
      {/* Header + Print Receipt & Add Transaction Buttons */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:px-6 sm:py-5 ring-1 ring-[#18181B]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B]">
              {t(lang, 'transactions')}
            </h1>
            <p className="text-xs text-[#71717A] mt-0.5">
              {t(lang, 'transactionsSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setReceiptModalOpen(true)}
              className="rounded-2xl gf-tactile-light px-4 py-2.5 text-xs text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>🧾</span>
              <span>{lang === 'th' ? 'ปริ้นท์ใบเสร็จ' : 'Print Receipt'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddModal}
              className="rounded-2xl gf-tactile-dark px-4 py-2.5 text-xs cursor-pointer whitespace-nowrap"
            >
              + {t(lang, 'addTransaction')}
            </button>
          </div>
        </div>
      </SmoothReveal>

      {/* Unified 3D Frosted Acrylic Card: Search + Filters + Filtered Totals */}
      <SmoothReveal delayMs={getStaggerDelay(1)} immediate>
        <div
          ref={acrylicCardRef}
          onMouseEnter={handleAcrylicMouseEnter}
          onMouseMove={handleAcrylicMouseMove}
          onMouseLeave={handleAcrylicMouseLeave}
          style={frostedAcrylicCardStyle}
          className="relative rounded-[30px] border border-white/95 p-5 sm:p-6 space-y-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[30px]"
          >
            <div
              ref={glareLayerRef}
              style={{
                position: 'absolute',
                left: '-180px',
                top: '-180px',
                width: '360px',
                height: '360px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0.18) 45%, transparent 72%)',
                opacity: 0,
                transition: 'opacity 220ms ease',
                willChange: 'transform, opacity',
              }}
            />
          </div>

          <div className="relative z-10 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                {lang === 'th' ? 'ตัวกรอง & สรุปยอด' : 'FILTER & SUMMARY'}
              </span>
              <span className="rounded-full bg-white/85 px-3 py-0.5 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] tabular-nums">
                {filteredTransactions.length}{' '}
                {lang === 'th' ? 'รายการที่พบ' : 'items'}
              </span>
            </div>

            <TransactionFilterBar
              value={filter}
              onChange={setFilter}
              onReset={() => setFilter(INITIAL_FILTER)}
              embedded
            />

            <div className="border-t border-[#18181B]/8" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 tabular-nums">
              <div
                style={{
                  boxShadow:
                    'inset 0 1.5px 1px rgba(255,255,255,0.95), 0 6px 16px -8px rgba(24,24,27,0.08)',
                }}
                className="rounded-2xl bg-white/80 p-4 ring-1 ring-white/90 flex items-center justify-between"
              >
                <div>
                  <p className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'รายรับ (ตามตัวกรอง)' : 'Filtered Income'}
                  </p>
                  <p className="text-2xl text-[#16A34A] mt-1">
                    +{formatMoney(summary.income, currency, locale)}
                  </p>
                </div>
                <span className="h-3 w-3 rounded-full bg-[#22C55E] ring-4 ring-[#22C55E]/15" />
              </div>

              <div
                style={{
                  boxShadow:
                    'inset 0 1.5px 1px rgba(255,255,255,0.95), 0 6px 16px -8px rgba(24,24,27,0.08)',
                }}
                className="rounded-2xl bg-white/80 p-4 ring-1 ring-white/90 flex items-center justify-between"
              >
                <div>
                  <p className="text-xs text-[#71717A]">
                    {lang === 'th' ? 'รายจ่าย (ตามตัวกรอง)' : 'Filtered Expense'}
                  </p>
                  <p className="text-2xl text-[#E11D48] mt-1">
                    -{formatMoney(summary.expense, currency, locale)}
                  </p>
                </div>
                <span className="h-3 w-3 rounded-full bg-[#F43F5E] ring-4 ring-[#F43F5E]/15" />
              </div>
            </div>
          </div>
        </div>
      </SmoothReveal>

      {/* Clean Unified Transactions List */}
      <SmoothReveal delayMs={getStaggerDelay(2)}>
        <div className="rounded-3xl bg-white p-4 sm:p-6 ring-1 ring-[#18181B]/8">
          {groupedByDate.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#71717A]">
              {t(lang, 'noMatchingTransactions')}
            </div>
          ) : (
            <div className="space-y-5">
              {groupedByDate.map((group) => (
                <div key={group.date} className="space-y-1">
                  {/* Date Group Header: ตัวเลขสรุปสีดำ + เครื่องหมาย +/- สีเขียว/แดง */}
                  <div className="flex items-center justify-between gap-2 px-2 pb-1.5 border-b border-[#18181B]/8 text-[11px] text-[#71717A] tabular-nums">
                    <span className="font-medium text-[#52525B]">
                      {formatGroupDateHeading(group.date, lang)}
                    </span>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {group.income > 0 && (
                        <span className="text-[#18181B]">
                          <span className="text-[#16A34A] font-medium">+</span>
                          {formatMoney(group.income, currency, locale)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span className="text-[#18181B]">
                          <span className="text-[#E11D48] font-medium">-</span>
                          {formatMoney(group.expense, currency, locale)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Clean Divided Rows */}
                  <div className="divide-y divide-[#18181B]/6 tabular-nums">
                    {group.items.map((tx) => {
                      const catInfo = categoryMap.get(tx.categoryId);
                      const catName =
                        tx.type === 'transfer'
                          ? t(lang, 'transfer')
                          : catInfo?.name ||
                            (lang === 'th'
                              ? 'ไม่ระบุหมวดหมู่'
                              : 'Uncategorized');
                      const accName =
                        accountMap.get(tx.accountId) ||
                        (lang === 'th'
                          ? 'ไม่ผูกบัญชีส่วนตัว'
                          : 'Unbound account');
                      const toAccName = tx.toAccountId
                        ? accountMap.get(tx.toAccountId) ||
                          (lang === 'th' ? 'บัญชีภายนอก' : 'External account')
                        : '';

                      const primaryTitle = tx.note?.trim()
                        ? tx.note.trim()
                        : catName;

                      const subParts: string[] = [];
                      if (tx.type === 'transfer') {
                        subParts.push(`${accName} → ${toAccName}`);
                      } else {
                        if (tx.note?.trim()) subParts.push(catName);
                        subParts.push(accName);
                      }

                      const tagNames = (tx.tagIds || [])
                        .map((id) => tagMap.get(id)?.name)
                        .filter((n): n is string => Boolean(n))
                        .slice(0, 2);
                      if (tagNames.length > 0) {
                        subParts.push(tagNames.map((n) => `#${n}`).join(' '));
                      }

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => setSelectedDetailTx(tx)}
                          className="w-full py-3 px-2 rounded-2xl hover:bg-[#F7F7F6] transition cursor-pointer flex items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <CategoryIconBadge
                              iconValue={
                                tx.type === 'transfer'
                                  ? '⇄'
                                  : catInfo?.iconValue
                              }
                              color={
                                tx.type === 'transfer'
                                  ? '#1D4ED8'
                                  : catInfo?.color
                              }
                              label={catName}
                              size="sm"
                            />

                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-[#18181B] truncate leading-snug">
                                {primaryTitle}
                              </p>
                              <p className="text-xs text-[#71717A] truncate mt-0.5">
                                {subParts.join(' · ')}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`text-sm font-medium ${
                                tx.type === 'income'
                                  ? 'text-[#16A34A]'
                                  : tx.type === 'expense'
                                    ? 'text-[#E11D48]'
                                    : 'text-[#1D4ED8]'
                              }`}
                            >
                              {tx.type === 'income'
                                ? '+'
                                : tx.type === 'expense'
                                  ? '-'
                                  : ''}
                              {formatMoney(tx.amount, tx.currency, locale)}
                            </p>
                            {tx.currency.toUpperCase() !==
                            currency.toUpperCase() ? (
                              <p className="text-[10px] text-[#71717A] mt-0.5">
                                ≈ {formatMoney(tx.baseAmount, currency, locale)}
                              </p>
                            ) : tx.time ? (
                              <p className="text-[10px] text-[#71717A] mt-0.5">
                                {tx.time.slice(0, 5)}
                              </p>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SmoothReveal>

      {/* Bill Details Screen */}
      <TransactionRowActionModal
        tx={selectedDetailTx}
        lang={lang}
        currency={currency}
        categoryName={selectedDetailMeta.categoryName}
        categoryIcon={selectedDetailMeta.categoryIcon}
        categoryColor={selectedDetailMeta.categoryColor}
        accountName={selectedDetailMeta.accountName}
        onClose={() => setSelectedDetailTx(null)}
        onEdit={(targetTx) => onEditTransaction(targetTx)}
        onDelete={deleteTransaction}
      />

      {/* Thermal Print Receipt Pop-up */}
      <ReceiptPrinterModal
        open={receiptModalOpen}
        initialBillType={initialReceiptBillType}
        initialAccountId={filter.accountId !== 'all' ? filter.accountId : ''}
        initialCategoryId={filter.categoryId !== 'all' ? filter.categoryId : ''}
        initialYearMonth={selectedYearMonth}
        onClose={() => setReceiptModalOpen(false)}
      />
    </div>
  );
};