import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LanguageCode } from '../types/finance';
import { ParsedSubcategoryEntry } from '../utils/excelTransactions';
import { DropdownSelect } from './DropdownSelect';

export interface CategoryMappingChoice {
  action: 'create' | 'map';
  targetCategoryId: string;
  customName: string;
}

export interface SubcategoryMappingChoice {
  action: 'create' | 'map';
  targetSubcategoryId: string;
  parentCategoryName: string;
  customName: string;
}

export interface AccountMappingChoice {
  action: 'create' | 'map' | 'unbound';
  targetAccountId: string;
  customName: string;
}

interface ExistingSubcategoryOption {
  id: string;
  name: string;
  parentCategoryName?: string;
}

interface ImportReconcileModalProps {
  open: boolean;
  lang: LanguageCode;
  unmatchedCategories: string[];
  unmatchedSubcategories: ParsedSubcategoryEntry[];
  unmatchedAccounts: string[];
  existingCategories: Array<{ id: string; name: string; nameEn?: string }>;
  existingSubcategories: ExistingSubcategoryOption[];
  existingAccounts: Array<{ id: string; name: string; last4?: string }>;
  onClose: () => void;
  onConfirmReconcile: (result: {
    categoryMappings: Record<string, CategoryMappingChoice>;
    subcategoryMappings: Record<string, SubcategoryMappingChoice>;
    accountMappings: Record<string, AccountMappingChoice>;
  }) => void;
}

export const ImportReconcileModal: React.FC<ImportReconcileModalProps> = ({
  open,
  lang,
  unmatchedCategories,
  unmatchedSubcategories,
  unmatchedAccounts,
  existingCategories,
  existingSubcategories,
  existingAccounts,
  onClose,
  onConfirmReconcile,
}) => {
  const [catChoices, setCatChoices] = useState<
    Record<string, CategoryMappingChoice>
  >({});
  const [subcatChoices, setSubcatChoices] = useState<
    Record<string, SubcategoryMappingChoice>
  >({});
  const [accChoices, setAccChoices] = useState<
    Record<string, AccountMappingChoice>
  >({});

  // ป้องกันไม่ให้ useEffect รีเซ็ตข้อความที่ผู้ใช้พิมพ์ไว้ตอน parent รีเรนเดอร์
  const wasOpenRef = useRef<boolean>(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const initialCats: Record<string, CategoryMappingChoice> = {};
    unmatchedCategories.forEach((rawName) => {
      initialCats[rawName] = {
        action: 'create',
        targetCategoryId: existingCategories[0]?.id || '',
        customName: rawName,
      };
    });
    setCatChoices(initialCats);

    const initialSubcats: Record<string, SubcategoryMappingChoice> = {};
    unmatchedSubcategories.forEach((entry) => {
      initialSubcats[entry.name] = {
        action: 'create',
        targetSubcategoryId: existingSubcategories[0]?.id || '',
        parentCategoryName:
          entry.parentCategoryName || existingCategories[0]?.name || '',
        customName: entry.name,
      };
    });
    setSubcatChoices(initialSubcats);

    const initialAccs: Record<string, AccountMappingChoice> = {};
    unmatchedAccounts.forEach((rawName) => {
      initialAccs[rawName] = {
        action: 'create',
        targetAccountId: existingAccounts[0]?.id || '',
        customName: rawName,
      };
    });
    setAccChoices(initialAccs);
  }, [
    open,
    unmatchedCategories,
    unmatchedSubcategories,
    unmatchedAccounts,
    existingCategories,
    existingSubcategories,
    existingAccounts,
  ]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const focusRenameInput = (inputKey: string) => {
    window.setTimeout(() => {
      const el = inputRefs.current[inputKey];
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
  };

  const updateCatChoice = (
    rawName: string,
    patch: Partial<CategoryMappingChoice>
  ) => {
    setCatChoices((prev) => {
      const base: CategoryMappingChoice = prev[rawName] || {
        action: 'create',
        targetCategoryId: existingCategories[0]?.id || '',
        customName: rawName,
      };
      return {
        ...prev,
        [rawName]: {
          ...base,
          ...patch,
        },
      };
    });
  };

  const updateSubcatChoice = (
    entry: ParsedSubcategoryEntry,
    patch: Partial<SubcategoryMappingChoice>
  ) => {
    const rawName = entry.name;
    setSubcatChoices((prev) => {
      const base: SubcategoryMappingChoice = prev[rawName] || {
        action: 'create',
        targetSubcategoryId: existingSubcategories[0]?.id || '',
        parentCategoryName:
          entry.parentCategoryName || existingCategories[0]?.name || '',
        customName: rawName,
      };
      return {
        ...prev,
        [rawName]: {
          ...base,
          ...patch,
        },
      };
    });
  };

  const updateAccChoice = (
    rawName: string,
    patch: Partial<AccountMappingChoice>
  ) => {
    setAccChoices((prev) => {
      const base: AccountMappingChoice = prev[rawName] || {
        action: 'create',
        targetAccountId: existingAccounts[0]?.id || '',
        customName: rawName,
      };
      return {
        ...prev,
        [rawName]: {
          ...base,
          ...patch,
        },
      };
    });
  };

  const handleConfirm = () => {
    const finalCats: Record<string, CategoryMappingChoice> = {};
    unmatchedCategories.forEach((rawName) => {
      const cur = catChoices[rawName] || {
        action: 'create' as const,
        targetCategoryId: existingCategories[0]?.id || '',
        customName: rawName,
      };
      finalCats[rawName] = {
        ...cur,
        customName: (cur.customName || '').trim() || rawName,
      };
    });

    const finalSubcats: Record<string, SubcategoryMappingChoice> = {};
    unmatchedSubcategories.forEach((entry) => {
      const cur = subcatChoices[entry.name] || {
        action: 'create' as const,
        targetSubcategoryId: existingSubcategories[0]?.id || '',
        parentCategoryName:
          entry.parentCategoryName || existingCategories[0]?.name || '',
        customName: entry.name,
      };
      finalSubcats[entry.name] = {
        ...cur,
        customName: (cur.customName || '').trim() || entry.name,
      };
    });

    const finalAccs: Record<string, AccountMappingChoice> = {};
    unmatchedAccounts.forEach((rawName) => {
      const cur = accChoices[rawName] || {
        action: 'create' as const,
        targetAccountId: existingAccounts[0]?.id || '',
        customName: rawName,
      };
      finalAccs[rawName] = {
        ...cur,
        customName: (cur.customName || '').trim() || rawName,
      };
    });

    onConfirmReconcile({
      categoryMappings: finalCats,
      subcategoryMappings: finalSubcats,
      accountMappings: finalAccs,
    });
  };

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[180] flex items-center justify-center bg-black/45 backdrop-blur-xs p-0 md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation:
            'reconcilePop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full h-[100dvh] md:h-auto md:max-h-[88vh] md:max-w-2xl rounded-none md:rounded-3xl bg-white md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="shrink-0 bg-white px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3.5 border-b border-[#18181B]/8 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
              CSV / EXCEL RECONCILE
            </span>
            <h3 className="text-base sm:text-xl text-[#18181B] mt-0.5 leading-snug">
              {lang === 'th'
                ? 'พบหมวดหมู่ หมวดย่อย หรือบัตรที่ชื่อไม่ตรงกับข้อมูลเดิม'
                : 'Unmatched Categories, Sub-categories & Cards'}
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'เลือกแทนที่เข้าข้อมูลเดิม หรือแตะช่องด้านล่างเพื่อเปลี่ยนชื่อแล้วเพิ่มใหม่ได้ทันที'
                : 'Map to existing items or edit the name below to add as new'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body (ไม่มีพื้นที่ว่างเกะกะ) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
          {/* ส่วนที่ 1: หมวดหมู่หลัก (Categories) */}
          {unmatchedCategories.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-sm text-[#18181B]">
                {lang === 'th'
                  ? `หมวดหมู่หลักที่ไม่ตรงกัน (${unmatchedCategories.length} รายการ)`
                  : `Unmatched Categories (${unmatchedCategories.length})`}
              </h4>

              <div className="space-y-2.5">
                {unmatchedCategories.map((rawName) => {
                  const choice = catChoices[rawName] || {
                    action: 'create',
                    targetCategoryId: existingCategories[0]?.id || '',
                    customName: rawName,
                  };
                  const inputKey = `cat-${rawName}`;

                  return (
                    <div
                      key={rawName}
                      className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/6 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#18181B] break-words">
                          <span className="text-[#71717A]">
                            {lang === 'th'
                              ? 'หมวดหลักในไฟล์:'
                              : 'Category in file:'}{' '}
                          </span>
                          <strong>{rawName}</strong>
                        </span>

                        <div className="inline-flex rounded-xl bg-white p-0.5 ring-1 ring-[#18181B]/10 text-[11px] shrink-0">
                          {existingCategories.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateCatChoice(rawName, { action: 'map' })
                              }
                              className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                                choice.action === 'map'
                                  ? 'bg-[#18181B] text-white'
                                  : 'text-[#52525B] hover:text-[#18181B]'
                              }`}
                            >
                              {lang === 'th'
                                ? 'แทนที่หมวดเดิม'
                                : 'Replace Existing'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              updateCatChoice(rawName, { action: 'create' });
                              focusRenameInput(inputKey);
                            }}
                            className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                              choice.action === 'create'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#52525B] hover:text-[#18181B]'
                            }`}
                          >
                            {lang === 'th'
                              ? 'เพิ่มใหม่ / แก้ชื่อ'
                              : 'Add New / Rename'}
                          </button>
                        </div>
                      </div>

                      {choice.action === 'map' &&
                      existingCategories.length > 0 ? (
                        <DropdownSelect
                          value={choice.targetCategoryId}
                          onChange={(val) =>
                            updateCatChoice(rawName, { targetCategoryId: val })
                          }
                          ariaLabel={`Map category ${rawName}`}
                          options={existingCategories.map((c) => ({
                            value: c.id,
                            label:
                              (lang === 'en' && c.nameEn ? c.nameEn : c.name) ||
                              c.id,
                          }))}
                        />
                      ) : (
                        <input
                          ref={(el) => {
                            inputRefs.current[inputKey] = el;
                          }}
                          type="text"
                          value={choice.customName}
                          onChange={(e) =>
                            updateCatChoice(rawName, {
                              customName: e.target.value,
                            })
                          }
                          placeholder={
                            lang === 'th'
                              ? 'ตั้งชื่อหมวดหมู่หลักที่จะสร้าง...'
                              : 'Category name to create...'
                          }
                          className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/12 focus:ring-2 focus:ring-[#18181B] focus:outline-none"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ส่วนที่ 2: หมวดหมู่ย่อย (Sub-categories) */}
          {unmatchedSubcategories.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-sm text-[#18181B]">
                {lang === 'th'
                  ? `หมวดหมู่ย่อยที่ไม่ตรงกัน (${unmatchedSubcategories.length} รายการ)`
                  : `Unmatched Sub-categories (${unmatchedSubcategories.length})`}
              </h4>

              <div className="space-y-2.5">
                {unmatchedSubcategories.map((entry) => {
                  const rawName = entry.name;
                  const choice = subcatChoices[rawName] || {
                    action: 'create',
                    targetSubcategoryId: existingSubcategories[0]?.id || '',
                    parentCategoryName: entry.parentCategoryName || '',
                    customName: rawName,
                  };
                  const inputKey = `sub-${rawName}`;

                  return (
                    <div
                      key={rawName}
                      className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/6 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-[#18181B] break-words">
                          <span className="text-[#71717A]">
                            {lang === 'th'
                              ? 'หมวดย่อยในไฟล์:'
                              : 'Sub-category:'}{' '}
                          </span>
                          <strong>{rawName}</strong>
                          {entry.parentCategoryName && (
                            <span className="text-[#71717A] ml-1.5">
                              ({entry.parentCategoryName})
                            </span>
                          )}
                        </div>

                        <div className="inline-flex rounded-xl bg-white p-0.5 ring-1 ring-[#18181B]/10 text-[11px] shrink-0">
                          {existingSubcategories.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateSubcatChoice(entry, { action: 'map' })
                              }
                              className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                                choice.action === 'map'
                                  ? 'bg-[#18181B] text-white'
                                  : 'text-[#52525B] hover:text-[#18181B]'
                              }`}
                            >
                              {lang === 'th'
                                ? 'แทนที่หมวดย่อยเดิม'
                                : 'Replace Existing'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              updateSubcatChoice(entry, { action: 'create' });
                              focusRenameInput(inputKey);
                            }}
                            className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                              choice.action === 'create'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#52525B] hover:text-[#18181B]'
                            }`}
                          >
                            {lang === 'th'
                              ? 'เพิ่มใหม่ / แก้ชื่อ'
                              : 'Add New / Rename'}
                          </button>
                        </div>
                      </div>

                      {choice.action === 'map' &&
                      existingSubcategories.length > 0 ? (
                        <DropdownSelect
                          value={choice.targetSubcategoryId}
                          onChange={(val) =>
                            updateSubcatChoice(entry, {
                              targetSubcategoryId: val,
                            })
                          }
                          ariaLabel={`Map sub-category ${rawName}`}
                          options={existingSubcategories.map((sc) => ({
                            value: sc.id,
                            label: sc.parentCategoryName
                              ? `${sc.name} (${sc.parentCategoryName})`
                              : sc.name,
                          }))}
                        />
                      ) : (
                        <input
                          ref={(el) => {
                            inputRefs.current[inputKey] = el;
                          }}
                          type="text"
                          value={choice.customName}
                          onChange={(e) =>
                            updateSubcatChoice(entry, {
                              customName: e.target.value,
                            })
                          }
                          placeholder={
                            lang === 'th'
                              ? 'ตั้งชื่อหมวดหมู่ย่อยที่จะสร้าง...'
                              : 'Sub-category name to create...'
                          }
                          className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/12 focus:ring-2 focus:ring-[#18181B] focus:outline-none"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ส่วนที่ 3: บัตร / บัญชี */}
          {unmatchedAccounts.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-sm text-[#18181B]">
                {lang === 'th'
                  ? `บัตร / บัญชีที่ไม่ตรงกัน (${unmatchedAccounts.length} รายการ)`
                  : `Unmatched Cards / Accounts (${unmatchedAccounts.length})`}
              </h4>

              <div className="space-y-2.5">
                {unmatchedAccounts.map((rawName) => {
                  const choice = accChoices[rawName] || {
                    action: 'create',
                    targetAccountId: existingAccounts[0]?.id || '',
                    customName: rawName,
                  };
                  const inputKey = `acc-${rawName}`;

                  return (
                    <div
                      key={rawName}
                      className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/6 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#18181B] break-words">
                          <span className="text-[#71717A]">
                            {lang === 'th' ? 'บัตร/บัญชีในไฟล์:' : 'In file:'}{' '}
                          </span>
                          <strong>{rawName}</strong>
                        </span>

                        <div className="inline-flex flex-wrap rounded-xl bg-white p-0.5 ring-1 ring-[#18181B]/10 text-[11px] shrink-0">
                          {existingAccounts.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateAccChoice(rawName, { action: 'map' })
                              }
                              className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                                choice.action === 'map'
                                  ? 'bg-[#18181B] text-white'
                                  : 'text-[#52525B] hover:text-[#18181B]'
                              }`}
                            >
                              {lang === 'th' ? 'ใช้บัตรเดิม' : 'Same Card'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              updateAccChoice(rawName, { action: 'create' });
                              focusRenameInput(inputKey);
                            }}
                            className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                              choice.action === 'create'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#52525B] hover:text-[#18181B]'
                            }`}
                          >
                            {lang === 'th' ? 'เพิ่มบัตรใหม่' : 'Add New Card'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateAccChoice(rawName, { action: 'unbound' })
                            }
                            className={`rounded-lg px-2.5 py-1 transition cursor-pointer whitespace-nowrap ${
                              choice.action === 'unbound'
                                ? 'bg-[#18181B] text-white'
                                : 'text-[#52525B] hover:text-[#18181B]'
                            }`}
                          >
                            {lang === 'th' ? 'ไม่ผูกบัตร' : 'Unbound'}
                          </button>
                        </div>
                      </div>

                      {choice.action === 'map' &&
                      existingAccounts.length > 0 ? (
                        <DropdownSelect
                          value={choice.targetAccountId}
                          onChange={(val) =>
                            updateAccChoice(rawName, { targetAccountId: val })
                          }
                          ariaLabel={`Map account ${rawName}`}
                          options={existingAccounts.map((a) => ({
                            value: a.id,
                            label: a.last4 ? `${a.name} (*${a.last4})` : a.name,
                          }))}
                        />
                      ) : choice.action === 'create' ? (
                        <input
                          ref={(el) => {
                            inputRefs.current[inputKey] = el;
                          }}
                          type="text"
                          value={choice.customName}
                          onChange={(e) =>
                            updateAccChoice(rawName, {
                              customName: e.target.value,
                            })
                          }
                          placeholder={
                            lang === 'th'
                              ? 'ตั้งชื่อบัตร/บัญชีที่จะสร้าง...'
                              : 'Card or account name...'
                          }
                          className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/12 focus:ring-2 focus:ring-[#18181B] focus:outline-none"
                        />
                      ) : (
                        <p className="text-[11px] text-[#71717A]">
                          {lang === 'th'
                            ? 'รายการที่ใช้ชื่อนี้จะถูกคำนวณยอดรวมตามปกติโดยไม่ผูกกับบัตรใด'
                            : 'Rows with this label will be counted in totals without binding to any card'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="shrink-0 bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-[#18181B]/8 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] px-4 py-2.5 text-xs cursor-pointer"
          >
            {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="rounded-2xl gf-tactile-dark px-5 py-2.5 text-xs cursor-pointer"
          >
            {lang === 'th'
              ? 'ยืนยันการจับคู่และนำเข้าข้อมูล'
              : 'Confirm & Import'}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes reconcilePop {
          0% {
            opacity: 0;
            transform: translate3d(0, 12px, 0) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </div>,
    document.body
  );
};