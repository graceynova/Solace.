import React, { useEffect, useRef, useState } from 'react';
import { FinanceAccount, LanguageCode, TransactionType } from '../../types/finance';
import {
  AnalyticsCategoryLike,
  AnalyticsFilterState,
  AnalyticsRangePreset,
  DateRangeWindow,
  getCategoryDisplayName,
} from '../../utils/analyticsCalc';
import { t } from '../../utils/i18n';
import { DropdownSelect } from '../DropdownSelect';
import { MinimalDatePicker } from '../MinimalDatePicker';

export interface AnalyticsFilterDeckProps {
  profileName: string;
  lang: LanguageCode;
  filter: AnalyticsFilterState;
  onChangeFilter: (next: AnalyticsFilterState) => void;
  onResetFilter: () => void;
  windowInfo: DateRangeWindow;
  categories: AnalyticsCategoryLike[];
  accounts: FinanceAccount[];
  tags: Array<{ id: string; name: string; color?: string }>;
  comparisonMode: boolean;
  onToggleComparisonMode: () => void;
}

export const AnalyticsFilterDeck: React.FC<AnalyticsFilterDeckProps> = ({
  profileName,
  lang,
  filter,
  onChangeFilter,
  onResetFilter,
  windowInfo,
  categories,
  accounts,
  tags,
  comparisonMode,
  onToggleComparisonMode,
}) => {
  const [showCategoryPicker, setShowCategoryPicker] = useState<boolean>(false);

  // Refs สำหรับแสงสะท้อน Frosted Acrylic แบบ GPU-only (นิ่งลื่น ไม่กระตุก)
  const deckRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleMouseEnter = () => {
    const el = deckRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    boundsRef.current = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (glareRef.current) {
      glareRef.current.style.opacity = '0.78';
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!glareRef.current) return;
    let bounds = boundsRef.current;
    if (!bounds && deckRef.current) {
      const rect = deckRef.current.getBoundingClientRect();
      bounds = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      boundsRef.current = bounds;
    }
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;

    const relX = e.clientX - bounds.left;
    const relY = e.clientY - bounds.top;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = window.requestAnimationFrame(() => {
      if (!glareRef.current) return;
      glareRef.current.style.transform = `translate3d(${relX.toFixed(
        1
      )}px, ${relY.toFixed(1)}px, 0)`;
    });
  };

  const handleMouseLeave = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    boundsRef.current = null;
    if (glareRef.current) {
      glareRef.current.style.opacity = '0';
    }
  };

  const rangeOptions: Array<{ id: AnalyticsRangePreset; label: string }> = [
    {
      id: 'this_month',
      label: lang === 'th' ? 'เดือนนี้' : 'This Month',
    },
    {
      id: 'last_month',
      label: lang === 'th' ? 'เดือนที่แล้ว' : 'Last Month',
    },
    {
      id: 'last_3_months',
      label: lang === 'th' ? '3 เดือนล่าสุด' : '3 Months',
    },
    {
      id: 'this_year',
      label: lang === 'th' ? 'ปีนี้' : 'This Year',
    },
    {
      id: 'custom',
      label: lang === 'th' ? 'กำหนดเอง' : 'Custom',
    },
  ];

  const typeOptions: Array<{ id: 'all' | TransactionType; label: string }> = [
    { id: 'all', label: lang === 'th' ? 'ทั้งหมด' : 'All' },
    { id: 'expense', label: t(lang, 'expense') },
    { id: 'income', label: t(lang, 'income') },
    { id: 'transfer', label: t(lang, 'transfer') },
  ];

  const toggleCategorySelection = (catId: string) => {
    const exists = filter.categoryIds.includes(catId);
    const nextIds = exists
      ? filter.categoryIds.filter((id) => id !== catId)
      : [...filter.categoryIds, catId];
    onChangeFilter({
      ...filter,
      categoryIds: nextIds,
    });
  };

  const hasDimensionFilter =
    filter.type !== 'all' ||
    filter.categoryIds.length > 0 ||
    filter.accountId !== 'all' ||
    filter.tagId !== 'all';

  const frostedDeckStyle: React.CSSProperties = {
    background: `
      radial-gradient(85% 70% at 10% 14%, rgba(215, 242, 238, 0.52) 0%, transparent 58%),
      radial-gradient(85% 70% at 90% 86%, rgba(248, 226, 230, 0.44) 0%, transparent 58%),
      rgba(255, 255, 255, 0.84)
    `,
    backdropFilter: 'blur(14px) saturate(135%)',
    WebkitBackdropFilter: 'blur(14px) saturate(135%)',
    boxShadow: `
      0 0 0 1px rgba(24, 24, 27, 0.06),
      0 18px 38px -14px rgba(24, 24, 27, 0.14),
      0 4px 0 0 rgba(255, 255, 255, 0.88),
      inset 0 2px 1.5px rgba(255, 255, 255, 0.98),
      inset 1.5px 0 1px rgba(255, 255, 255, 0.85),
      inset 0 -3px 5px rgba(24, 24, 27, 0.04)
    `,
  };

  return (
    <section
      ref={deckRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={frostedDeckStyle}
      className="relative rounded-[30px] border border-white/95 p-5 sm:p-6 space-y-4"
    >
      {/* แสงสะท้อนอะคริลิคผ่าน GPU */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[30px]"
      >
        <div
          ref={glareRef}
          style={{
            position: 'absolute',
            left: '-190px',
            top: '-190px',
            width: '380px',
            height: '380px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 45%, transparent 72%)',
            opacity: 0,
            transition: 'opacity 220ms ease',
            willChange: 'transform, opacity',
          }}
        />
      </div>

      <div className="relative z-10 space-y-4">
        {/* แถวบน: ชื่อหน้า + ป้ายช่วงวันที่ + ปุ่ม Comparison Mode (Analyze 2 Columns) */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                {profileName}
              </span>
              <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 tabular-nums">
                {windowInfo.rangeLabel}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B]">
              {t(lang, 'analytics')}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* ปุ่มลัดช่วงเวลา (Date Range Presets) */}
            <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-white/75 p-1 ring-1 ring-[#18181B]/8">
              {rangeOptions.map((opt) => {
                const isActive = filter.rangePreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeFilter({
                        ...filter,
                        rangePreset: opt.id,
                      })
                    }
                    className={`rounded-xl px-3 py-1.5 text-xs transition cursor-pointer ${
                      isActive
                        ? 'bg-[#18181B] text-white shadow-2xs'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* ปุ่มเปิด/ปิด Comparison Mode (Analyze 2 Columns) */}
            <button
              type="button"
              onClick={onToggleComparisonMode}
              className={`rounded-2xl px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer ${
                comparisonMode ? 'gf-tactile-dark' : 'gf-tactile-light'
              }`}
            >
              <span>⇄</span>
              <span>
                {comparisonMode
                  ? lang === 'th'
                    ? 'ปิดโหมดเปรียบเทียบ'
                    : 'Exit Compare'
                  : lang === 'th'
                    ? 'เปรียบเทียบ 2 คอลัมน์'
                    : 'Comparison Mode'}
              </span>
            </button>
          </div>
        </div>

        {/* แถวเลือกวันที่กำหนดเอง (แสดงเมื่อกด Custom) */}
        {filter.rangePreset === 'custom' && (
          <div className="rounded-2xl bg-white/75 p-3 ring-1 ring-white/90 flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#52525B]">
              {lang === 'th' ? 'ช่วงวันที่กำหนดเอง:' : 'Custom Range:'}
            </span>
            <div className="w-40">
              <MinimalDatePicker
                value={filter.customStartDate}
                onChange={(val) => {
                  if (val) {
                    onChangeFilter({ ...filter, customStartDate: val });
                  }
                }}
                mode="date"
                lang={lang}
                align="left"
                ariaLabel="Start date"
                buttonClassName="bg-white"
              />
            </div>
            <span className="text-xs text-[#71717A]">→</span>
            <div className="w-40">
              <MinimalDatePicker
                value={filter.customEndDate}
                onChange={(val) => {
                  if (val) {
                    onChangeFilter({ ...filter, customEndDate: val });
                  }
                }}
                mode="date"
                lang={lang}
                align="left"
                ariaLabel="End date"
                buttonClassName="bg-white"
              />
            </div>
          </div>
        )}

        {/* เส้นคั่นโปร่งแสง */}
        <div className="border-t border-[#18181B]/8" />

        {/* แถวตัวกรอง 4 มิติ: ประเภทธุรกรรม + บัญชี/กระเป๋าเงิน + แท็ก + ปุ่มเลือกหลายหมวดหมู่ */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          {/* 1. ประเภทธุรกรรม */}
          <div className="md:col-span-4 inline-flex rounded-2xl bg-white/75 p-1 ring-1 ring-[#18181B]/8 text-xs">
            {typeOptions.map((tp) => {
              const active = filter.type === tp.id;
              return (
                <button
                  key={tp.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, type: tp.id })}
                  className={`flex-1 rounded-xl py-1.5 text-center transition cursor-pointer truncate px-1.5 ${
                    active
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {tp.label}
                </button>
              );
            })}
          </div>

          {/* 2. ช่องทางการจ่ายเงิน (Accounts / Wallets) */}
          <div className="md:col-span-3">
            <DropdownSelect
              value={filter.accountId}
              onChange={(val) => onChangeFilter({ ...filter, accountId: val })}
              ariaLabel={t(lang, 'allAccounts')}
              options={[
                {
                  value: 'all',
                  label:
                    lang === 'th' ? 'ทุกบัญชี / บัตร' : 'All Accounts & Cards',
                },
                ...accounts.map((acc) => ({
                  value: acc.id,
                  label: acc.name,
                })),
              ]}
            />
          </div>

          {/* 3. แท็กพฤติกรรม (Tags) */}
          <div className="md:col-span-2">
            <DropdownSelect
              value={filter.tagId}
              onChange={(val) => onChangeFilter({ ...filter, tagId: val })}
              ariaLabel={t(lang, 'allTags')}
              options={[
                { value: 'all', label: t(lang, 'allTags') },
                ...tags.map((tg) => ({
                  value: tg.id,
                  label: `#${tg.name}`,
                })),
              ]}
            />
          </div>

          {/* 4. ปุ่มเปิดเลือกหมวดหมู่ (รองรับเลือกเทียบ 2-3 หมวด) + ปุ่มล้างตัวกรอง */}
          <div className="md:col-span-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCategoryPicker((prev) => !prev)}
              className={`flex-1 rounded-2xl px-3.5 py-2 text-xs flex items-center justify-between gap-2 ring-1 transition cursor-pointer ${
                filter.categoryIds.length > 0
                  ? 'bg-[#18181B] text-white ring-[#18181B]'
                  : 'bg-white/85 hover:bg-white text-[#18181B] ring-[#18181B]/10'
              }`}
            >
              <span className="truncate">
                {filter.categoryIds.length === 0
                  ? lang === 'th'
                    ? 'ทุกหมวดหมู่ (เลือกเทียบได้)'
                    : 'All Categories (Multi)'
                  : lang === 'th'
                    ? `เลือกอยู่ ${filter.categoryIds.length} หมวด`
                    : `${filter.categoryIds.length} Selected`}
              </span>
              <span className="text-[10px]">
                {showCategoryPicker ? '▲' : '▼'}
              </span>
            </button>

            {hasDimensionFilter && (
              <button
                type="button"
                onClick={onResetFilter}
                title={t(lang, 'resetFilters')}
                className="rounded-2xl gf-tactile-light px-3 py-2 text-xs cursor-pointer shrink-0"
              >
                {lang === 'th' ? 'ล้าง' : 'Reset'}
              </button>
            )}
          </div>
        </div>

        {/* แผงเลือกหมวดหมู่หลายรายการ (Multi-Select Category Chips) */}
        {showCategoryPicker && (
          <div className="rounded-2xl bg-white/80 p-3.5 ring-1 ring-white/95 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#71717A]">
              <span>
                {lang === 'th'
                  ? 'คลิกเลือก 1 หรือหลายหมวดหมู่เพื่อวิเคราะห์เฉพาะกลุ่มที่สนใจ'
                  : 'Click one or multiple categories to focus your analysis'}
              </span>
              {filter.categoryIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilter({ ...filter, categoryIds: [] })
                  }
                  className="text-[#18181B] hover:underline cursor-pointer"
                >
                  {lang === 'th' ? 'เลือกทั้งหมด' : 'Select All'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => {
                const isSelected = filter.categoryIds.includes(cat.id);
                const label = getCategoryDisplayName(cat, cat.id, lang);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategorySelection(cat.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#18181B] text-white ring-[#18181B]'
                        : 'bg-white text-[#18181B] ring-[#18181B]/10 hover:bg-[#F7F7F6]'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: cat.color || '#18181B' }}
                      className="h-2 w-2 rounded-full shrink-0"
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};