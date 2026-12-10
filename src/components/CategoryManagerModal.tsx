import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CUSTOM_ICON_GROUPS,
  PRESET_CATEGORY_POOL,
  PresetCategoryTemplate,
} from '../data/presetCategories';
import { useFinance } from '../store/financeStore';
import {
  FinanceCategory,
  FinanceSubCategory,
  LanguageCode,
} from '../types/finance';

export interface CategoryManagerModalProps {
  open: boolean;
  initialSide?: 'expense' | 'income';
  onClose: () => void;
}

const MAX_ICON_BYTES = 2 * 1024 * 1024;
const GRID_COLS = 4;

type ActiveTabSide = 'expense' | 'income';
type ModalSubView =
  | 'list'
  | 'create-category'
  | 'edit-category'
  | 'create-subcategory'
  | 'edit-subcategory';

interface UnusedPoolEntry {
  kind: 'existing' | 'preset';
  key: string;
  name: string;
  nameEn?: string;
  iconValue: string;
  color?: string;
  category?: FinanceCategory;
  preset?: PresetCategoryTemplate;
}

function getCategoryDisplayName(
  item: { name: string; nameEn?: string; id?: string },
  lang: LanguageCode
): string {
  if (lang === 'en' && item.nameEn && item.nameEn.trim()) {
    return item.nameEn.trim();
  }
  return (item.name || '').trim() || item.id || 'Category';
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

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  open,
  initialSide = 'expense',
  onClose,
}) => {
  const {
    state,
    activeProfile,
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
  } = useFinance();

  const lang = activeProfile.language;
  const [activeSide, setActiveSide] = useState<ActiveTabSide>(initialSide);
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [deleteUnusedMode, setDeleteUnusedMode] = useState<boolean>(false);

  const [subView, setSubView] = useState<ModalSubView>('list');

  // Create / Edit main category form states
  const [editingCat, setEditingCat] = useState<FinanceCategory | null>(null);
  const [newCatSide, setNewCatSide] = useState<ActiveTabSide>(initialSide);
  const [newCatName, setNewCatName] = useState<string>('');
  const [newCatIconType, setNewCatIconType] = useState<'preset' | 'custom'>(
    'preset'
  );
  const [newCatIconValue, setNewCatIconValue] = useState<string>('🍽️');
  const [createError, setCreateError] = useState<string>('');
  const catFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create / Edit sub-category form states
  const [subParentCat, setSubParentCat] = useState<FinanceCategory | null>(
    null
  );
  const [editingSub, setEditingSub] = useState<FinanceSubCategory | null>(null);
  const [newSubName, setNewSubName] = useState<string>('');
  const [newSubIconType, setNewSubIconType] = useState<'preset' | 'custom'>(
    'preset'
  );
  const [newSubIconValue, setNewSubIconValue] = useState<string>('☕');
  const [subCreateError, setSubCreateError] = useState<string>('');
  const subFileInputRef = useRef<HTMLInputElement | null>(null);

  // Drag & Drop Reorder states (Desktop + Mobile Touch)
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const itemRefsObj = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!open) return;
    setActiveSide(initialSide);
    setNewCatSide(initialSide);
    setExpandedCatId(null);
    setDeleteUnusedMode(false);
    setSubView('list');
    setEditingCat(null);
    setEditingSub(null);
    setCreateError('');
    setSubCreateError('');
  }, [open, initialSide]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (subView !== 'list') {
          setSubView('list');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, subView, onClose]);

  const profileCategories = useMemo(() => {
    return (state.categories || [])
      .filter((c) => c.profileId === activeProfile.id || !c.profileId)
      .sort((a, b) => {
        const ao = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
        const bo = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
        return ao - bo;
      });
  }, [state.categories, activeProfile.id]);

  // หมวดหมู่ที่กำลังใช้งานอยู่ (In use) ของฝั่งที่เลือก
  const inUseCategories = useMemo(() => {
    return profileCategories.filter(
      (c) =>
        c.inUse !== false && (c.type === activeSide || c.type === 'both')
    );
  }, [profileCategories, activeSide]);

  // หมวดหมู่ย่อยจัดกลุ่มตาม parentCategoryId
  const subCategoriesByParent = useMemo(() => {
    const map: Record<string, FinanceSubCategory[]> = {};
    for (const sub of state.subCategories || []) {
      if (sub.profileId && sub.profileId !== activeProfile.id) continue;
      if (!map[sub.parentCategoryId]) {
        map[sub.parentCategoryId] = [];
      }
      map[sub.parentCategoryId].push(sub);
    }
    return map;
  }, [state.subCategories, activeProfile.id]);

  // หมวดหมู่ที่ไม่ได้ใช้งาน (Not used)
  const unusedEntries = useMemo<UnusedPoolEntry[]>(() => {
    const existingUnused = profileCategories.filter(
      (c) =>
        c.inUse === false && (c.type === activeSide || c.type === 'both')
    );

    const activePresetKeys: Record<string, boolean> = {};
    const activeNamesLower: Record<string, boolean> = {};

    for (const cat of profileCategories) {
      if (cat.type !== activeSide && cat.type !== 'both') continue;
      if (cat.presetKey) activePresetKeys[cat.presetKey] = true;
      if (cat.name) activeNamesLower[cat.name.trim().toLowerCase()] = true;
      if (cat.nameEn) activeNamesLower[cat.nameEn.trim().toLowerCase()] = true;
    }

    const result: UnusedPoolEntry[] = existingUnused.map((cat) => ({
      kind: 'existing',
      key: `existing-${cat.id}`,
      name: cat.name,
      nameEn: cat.nameEn,
      iconValue: cat.iconValue,
      color: cat.color,
      category: cat,
    }));

    for (const preset of PRESET_CATEGORY_POOL) {
      if (preset.type !== activeSide) continue;
      if (activePresetKeys[preset.presetKey]) continue;
      if (
        activeNamesLower[preset.name.trim().toLowerCase()] ||
        activeNamesLower[preset.nameEn.trim().toLowerCase()]
      ) {
        continue;
      }
      result.push({
        kind: 'preset',
        key: `preset-${preset.presetKey}`,
        name: preset.name,
        nameEn: preset.nameEn,
        iconValue: preset.iconValue,
        color: preset.color,
        preset,
      });
    }

    return result;
  }, [profileCategories, activeSide]);

  const inUseRows = useMemo(() => {
    const rows: FinanceCategory[][] = [];
    for (let i = 0; i < inUseCategories.length; i += GRID_COLS) {
      rows.push(inUseCategories.slice(i, i + GRID_COLS));
    }
    return rows;
  }, [inUseCategories]);

  if (!open) return null;

  const commitReorder = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const currentIds = inUseCategories.map((c) => c.id);
    const fromIdx = currentIds.indexOf(sourceId);
    const toIdx = currentIds.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    reorderCategories(nextIds, activeSide);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!draggingId) return;
    const touch = e.touches[0];
    if (!touch) return;

    const entries = Object.entries(itemRefsObj.current);
    for (let i = 0; i < entries.length; i += 1) {
      const [id, el] = entries[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (
        touch.clientX >= rect.left &&
        touch.clientX <= rect.right &&
        touch.clientY >= rect.top &&
        touch.clientY <= rect.bottom
      ) {
        if (id !== dragOverId) {
          setDragOverId(id);
        }
        break;
      }
    }
  };

  const handleTouchEnd = () => {
    if (draggingId && dragOverId && draggingId !== dragOverId) {
      commitReorder(draggingId, dragOverId);
    }
    setDraggingId(null);
    setDragOverId(null);
  };

  const handleImageFileSelect = (
    file: File | undefined,
    target: 'category' | 'subcategory'
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      const msg =
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WebP)'
          : 'Please choose a valid image file';
      if (target === 'category') setCreateError(msg);
      else setSubCreateError(msg);
      return;
    }
    if (file.size > MAX_ICON_BYTES) {
      const msg =
        lang === 'th'
          ? 'ขนาดรูปไอคอนต้องไม่เกิน 2MB'
          : 'Icon image must be under 2MB';
      if (target === 'category') setCreateError(msg);
      else setSubCreateError(msg);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'category') {
          setNewCatIconType('custom');
          setNewCatIconValue(reader.result);
          setCreateError('');
        } else {
          setNewSubIconType('custom');
          setNewSubIconValue(reader.result);
          setSubCreateError('');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleOpenCreateCategory = () => {
    setEditingCat(null);
    setNewCatSide(activeSide);
    setNewCatName('');
    setNewCatIconType('preset');
    setNewCatIconValue(activeSide === 'income' ? '💼' : '🍽️');
    setCreateError('');
    setSubView('create-category');
  };

  const handleOpenEditCategory = (cat: FinanceCategory) => {
    setEditingCat(cat);
    setNewCatSide(cat.type === 'income' ? 'income' : 'expense');
    setNewCatName(getCategoryDisplayName(cat, lang));
    setNewCatIconType(isImageIcon(cat.iconValue) ? 'custom' : 'preset');
    setNewCatIconValue(cat.iconValue || '🍽️');
    setCreateError('');
    setSubView('edit-category');
  };

  const handleSaveCategoryForm = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) {
      setCreateError(
        lang === 'th' ? 'กรุณากรอกชื่อหมวดหมู่' : 'Please enter a category name'
      );
      return;
    }

    if (subView === 'edit-category' && editingCat) {
      updateCategory(editingCat.id, {
        name: clean,
        nameEn: clean,
        type: newCatSide,
        iconType: newCatIconType,
        iconValue: newCatIconValue || '•',
      });
      setActiveSide(newCatSide);
      setEditingCat(null);
      setSubView('list');
      return;
    }

    addCategory({
      name: clean,
      nameEn: clean,
      type: newCatSide,
      iconType: newCatIconType,
      iconValue: newCatIconValue || '•',
      color: newCatSide === 'income' ? '#10B981' : '#18181B',
      inUse: true,
    });

    setActiveSide(newCatSide);
    setSubView('list');
  };

  const handleOpenCreateSubCategory = (parentCat: FinanceCategory) => {
    setSubParentCat(parentCat);
    setEditingSub(null);
    setNewSubName('');
    setNewSubIconType('preset');
    setNewSubIconValue(
      !isImageIcon(parentCat.iconValue) && parentCat.iconValue
        ? parentCat.iconValue
        : '✨'
    );
    setSubCreateError('');
    setSubView('create-subcategory');
  };

  const handleOpenEditSubCategory = (
    parentCat: FinanceCategory,
    sub: FinanceSubCategory
  ) => {
    setSubParentCat(parentCat);
    setEditingSub(sub);
    setNewSubName(getCategoryDisplayName(sub, lang));
    const iconVal = sub.iconValue || parentCat.iconValue || '✨';
    setNewSubIconType(isImageIcon(iconVal) ? 'custom' : 'preset');
    setNewSubIconValue(iconVal);
    setSubCreateError('');
    setSubView('edit-subcategory');
  };

  const handleSaveSubCategoryForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subParentCat) return;
    const clean = newSubName.trim();
    if (!clean) {
      setSubCreateError(
        lang === 'th'
          ? 'กรุณากรอกชื่อหมวดหมู่ย่อย'
          : 'Please enter a subcategory name'
      );
      return;
    }

    if (subView === 'edit-subcategory' && editingSub) {
      updateSubCategory(editingSub.id, {
        name: clean,
        nameEn: clean,
        iconType: newSubIconType,
        iconValue: newSubIconValue || '•',
      });
      setEditingSub(null);
      setExpandedCatId(subParentCat.id);
      setSubView('list');
      return;
    }

    addSubCategory({
      parentCategoryId: subParentCat.id,
      name: clean,
      nameEn: clean,
      iconType: newSubIconType,
      iconValue: newSubIconValue || '•',
      color: subParentCat.color || '#18181B',
    });

    setExpandedCatId(subParentCat.id);
    setSubView('list');
  };

  const renderIconGraphic = (
    iconValue: string | undefined,
    label: string,
    sizeClass = 'h-7 w-7 text-xl'
  ) => {
    if (isImageIcon(iconValue)) {
      return (
        <img
          src={iconValue}
          alt={label}
          className="h-full w-full object-cover"
        />
      );
    }
    return (
      <span
        className={`${sizeClass} flex items-center justify-center leading-none`}
      >
        {iconValue && iconValue.trim() ? iconValue : '•'}
      </span>
    );
  };

  const isCategoryFormView =
    subView === 'create-category' || subView === 'edit-category';
  const isSubCategoryFormView =
    subView === 'create-subcategory' || subView === 'edit-subcategory';

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'th' ? 'จัดการหมวดหมู่' : 'Manage Categories'}
      className="fixed inset-0 z-[170] flex items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] md:h-auto md:max-h-[88vh] md:max-w-lg rounded-none md:rounded-[30px] bg-[#F7F7F6] md:ring-1 md:ring-[#18181B]/10 md:shadow-2xl flex flex-col overflow-hidden"
      >
        {/* ==================== SUB-VIEW 1: MAIN CATEGORY LIST ==================== */}
        {subView === 'list' && (
          <>
            {/* Top Navigation Bar */}
            <div className="shrink-0 bg-white/95 backdrop-blur-md px-4 sm:px-5 pt-4 pb-3 border-b border-[#18181B]/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Back"
                  className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-base cursor-pointer transition"
                >
                  ‹
                </button>

                <h2 className="text-base sm:text-lg text-[#18181B] tracking-tight">
                  {lang === 'th' ? 'หมวดหมู่' : 'Category'}
                </h2>

                <button
                  type="button"
                  onClick={handleOpenCreateCategory}
                  aria-label="Create custom category"
                  title={
                    lang === 'th' ? 'สร้างหมวดหมู่ใหม่' : 'Create custom category'
                  }
                  className="h-9 w-9 rounded-full gf-tactile-dark text-white flex items-center justify-center text-lg leading-none cursor-pointer"
                >
                  +
                </button>
              </div>

              {/* Segmented Tab: Expenses | Income */}
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F3F3F1] p-1 ring-1 ring-[#18181B]/6">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('expense');
                    setExpandedCatId(null);
                    setDeleteUnusedMode(false);
                  }}
                  className={`rounded-xl py-2 text-xs transition cursor-pointer ${
                    activeSide === 'expense'
                      ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('income');
                    setExpandedCatId(null);
                    setDeleteUnusedMode(false);
                  }}
                  className={`rounded-xl py-2 text-xs transition cursor-pointer ${
                    activeSide === 'income'
                      ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </button>
              </div>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
              {/* Section 1: In use */}
              <div className="rounded-3xl bg-white p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm text-[#18181B]">
                      {lang === 'th' ? 'ใช้งานอยู่' : 'In use'}
                    </h3>
                    <p className="text-[11px] text-[#71717A] mt-0.5">
                      {lang === 'th'
                        ? 'แตะไอคอนเพื่อแก้ไขชื่อ/ไอคอนหรือจัดการหมวดย่อย • ลากเพื่อเรียงลำดับ'
                        : 'Tap icon to edit name/icon or manage subcategories • Drag to reorder'}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#F7F7F6] px-2.5 py-0.5 text-[11px] text-[#71717A] ring-1 ring-[#18181B]/8 tabular-nums shrink-0">
                    {inUseCategories.length}
                  </span>
                </div>

                {inUseRows.length === 0 ? (
                  <div className="rounded-2xl bg-[#F7F7F6] py-8 px-4 text-center text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'ยังไม่มีหมวดหมู่ที่ใช้งาน กดปุ่ม + ด้านล่างเพื่อเลือกใช้งาน'
                      : 'No active categories. Tap + below to add from unused pool.'}
                  </div>
                ) : (
                  <div
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    className="space-y-3"
                  >
                    {inUseRows.map((rowCats, rowIdx) => {
                      const expandedInThisRow = rowCats.find(
                        (c) => c.id === expandedCatId
                      );
                      const rowSubCategories = expandedInThisRow
                        ? subCategoriesByParent[expandedInThisRow.id] || []
                        : [];

                      return (
                        <div key={`row-${rowIdx}`} className="space-y-2.5">
                          <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                            {rowCats.map((cat) => {
                              const label = getCategoryDisplayName(cat, lang);
                              const isExpanded = expandedCatId === cat.id;
                              const isDragging = draggingId === cat.id;
                              const isDragTarget =
                                dragOverId === cat.id && draggingId !== cat.id;
                              const subCount = (
                                subCategoriesByParent[cat.id] || []
                              ).length;

                              return (
                                <div
                                  key={cat.id}
                                  ref={(el) => {
                                    itemRefsObj.current[cat.id] = el;
                                  }}
                                  draggable
                                  onDragStart={() => setDraggingId(cat.id)}
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    if (dragOverId !== cat.id) {
                                      setDragOverId(cat.id);
                                    }
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    if (draggingId) {
                                      commitReorder(draggingId, cat.id);
                                    }
                                    setDraggingId(null);
                                    setDragOverId(null);
                                  }}
                                  onDragEnd={() => {
                                    setDraggingId(null);
                                    setDragOverId(null);
                                  }}
                                  onTouchStart={() => setDraggingId(cat.id)}
                                  className={`flex flex-col items-center text-center select-none transition ${
                                    isDragging ? 'opacity-45 scale-95' : ''
                                  }`}
                                >
                                  <div className="relative">
                                    {/* ปุ่ม - มุมซ้ายบน เพื่อย้ายไป Not used */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (expandedCatId === cat.id) {
                                          setExpandedCatId(null);
                                        }
                                        toggleCategoryInUse(cat.id, false);
                                      }}
                                      aria-label={`Move ${label} to unused`}
                                      title={
                                        lang === 'th'
                                          ? 'ย้ายไปไม่ได้ใช้งาน'
                                          : 'Move to unused'
                                      }
                                      className="absolute -top-1.5 -left-1.5 z-10 h-5 w-5 rounded-full bg-white text-[#E11D48] ring-1 ring-[#18181B]/15 shadow-xs hover:bg-rose-50 flex items-center justify-center text-xs leading-none cursor-pointer"
                                    >
                                      −
                                    </button>

                                    {/* ตัวนับหมวดย่อย (ถ้ามี) */}
                                    {subCount > 0 && (
                                      <span className="absolute -bottom-1 -right-1 z-10 h-4 min-w-[16px] px-1 rounded-full bg-[#18181B] text-white text-[9px] flex items-center justify-center ring-2 ring-white tabular-nums">
                                        {subCount}
                                      </span>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedCatId((prev) =>
                                          prev === cat.id ? null : cat.id
                                        )
                                      }
                                      className={`h-14 w-14 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] overflow-hidden flex items-center justify-center transition cursor-pointer ${
                                        isExpanded
                                          ? 'border-2 border-[#18181B] bg-white shadow-xs'
                                          : isDragTarget
                                            ? 'border-2 border-dashed border-[#18181B]/60'
                                            : 'border border-[#18181B]/8'
                                      }`}
                                    >
                                      {renderIconGraphic(cat.iconValue, label)}
                                    </button>
                                  </div>

                                  <span className="mt-1.5 w-full px-1 text-[11px] leading-tight text-[#18181B] line-clamp-2">
                                    {label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {/* กล่องกางออกใต้แถวทันที: แก้ไขหมวดหมู่หลัก + จัดการ/แก้ไขหมวดหมู่ย่อย */}
                          {expandedInThisRow && (
                            <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/10 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] text-[#52525B] truncate">
                                  {getCategoryDisplayName(
                                    expandedInThisRow,
                                    lang
                                  )}
                                </span>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenEditCategory(expandedInThisRow)
                                    }
                                    className="rounded-full gf-tactile-light px-3 py-1 text-[11px] text-[#18181B] cursor-pointer whitespace-nowrap"
                                  >
                                    ✎{' '}
                                    {lang === 'th'
                                      ? 'แก้ไขหมวดนี้'
                                      : 'Edit Category'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setExpandedCatId(null)}
                                    className="text-[11px] text-[#71717A] hover:text-[#18181B] px-1.5 py-0.5 cursor-pointer"
                                  >
                                    {lang === 'th' ? 'ปิด' : 'Close'}
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-start gap-3 overflow-x-auto pb-1 pt-1">
                                {/* ตัวที่ 1: ไอคอนหมวดหลัก (แตะเพื่อแก้ไขชื่อ/ไอคอนได้เช่นกัน) */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenEditCategory(expandedInThisRow)
                                  }
                                  title={
                                    lang === 'th'
                                      ? 'แตะเพื่อแก้ไขชื่อหรือไอคอน'
                                      : 'Tap to edit name or icon'
                                  }
                                  className="flex flex-col items-center text-center w-14 shrink-0 cursor-pointer group"
                                >
                                  <div className="relative h-12 w-12 rounded-2xl bg-white border-2 border-[#18181B] overflow-hidden flex items-center justify-center">
                                    {renderIconGraphic(
                                      expandedInThisRow.iconValue,
                                      getCategoryDisplayName(
                                        expandedInThisRow,
                                        lang
                                      ),
                                      'h-6 w-6 text-lg'
                                    )}
                                    <span className="absolute bottom-0 right-0 h-4 w-4 rounded-tl-lg bg-[#18181B] text-white text-[9px] flex items-center justify-center">
                                      ✎
                                    </span>
                                  </div>
                                  <span className="mt-1 w-full text-[10px] leading-tight text-[#18181B] truncate">
                                    {getCategoryDisplayName(
                                      expandedInThisRow,
                                      lang
                                    )}
                                  </span>
                                </button>

                                {/* รายการ Subcategories (แตะไอคอนเพื่อแก้ไขชื่อ/ไอคอน, กด − เพื่อลบ) */}
                                {rowSubCategories.map((sub) => {
                                  const subLabel = getCategoryDisplayName(
                                    sub,
                                    lang
                                  );
                                  return (
                                    <div
                                      key={sub.id}
                                      className="flex flex-col items-center text-center w-14 shrink-0"
                                    >
                                      <div className="relative">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            deleteSubCategory(sub.id)
                                          }
                                          aria-label={`Delete ${subLabel}`}
                                          className="absolute -top-1.5 -left-1.5 z-10 h-4.5 w-4.5 rounded-full bg-white text-[#E11D48] ring-1 ring-[#18181B]/15 shadow-xs hover:bg-rose-50 flex items-center justify-center text-[11px] leading-none cursor-pointer"
                                        >
                                          −
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenEditSubCategory(
                                              expandedInThisRow,
                                              sub
                                            )
                                          }
                                          title={
                                            lang === 'th'
                                              ? 'แตะเพื่อแก้ไขหมวดย่อยนี้'
                                              : 'Tap to edit subcategory'
                                          }
                                          className="h-12 w-12 rounded-2xl bg-white hover:bg-[#EFEFEE] border border-[#18181B]/10 overflow-hidden flex items-center justify-center cursor-pointer transition"
                                        >
                                          {renderIconGraphic(
                                            sub.iconValue ||
                                              expandedInThisRow.iconValue,
                                            subLabel,
                                            'h-6 w-6 text-lg'
                                          )}
                                        </button>
                                      </div>
                                      <span className="mt-1 w-full text-[10px] leading-tight text-[#52525B] line-clamp-2">
                                        {subLabel}
                                      </span>
                                    </div>
                                  );
                                })}

                                {/* ปุ่ม + Subcategory */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenCreateSubCategory(
                                      expandedInThisRow
                                    )
                                  }
                                  className="flex flex-col items-center text-center w-14 shrink-0 group cursor-pointer"
                                >
                                  <div className="h-12 w-12 rounded-2xl bg-white group-hover:bg-[#EFEFEE] border border-dashed border-[#18181B]/25 flex items-center justify-center text-lg text-[#18181B] transition">
                                    +
                                  </div>
                                  <span className="mt-1 w-full text-[10px] leading-tight text-[#71717A] group-hover:text-[#18181B]">
                                    {lang === 'th' ? 'หมวดย่อย' : 'Subcategory'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 2: Not used */}
              <div className="rounded-3xl bg-white p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm text-[#18181B]">
                      {lang === 'th' ? 'ไม่ได้ใช้งาน' : 'Not used'}
                    </h3>
                    <p className="text-[11px] text-[#71717A] mt-0.5">
                      {lang === 'th'
                        ? 'กด + เพื่อเพิ่มขึ้นไปใช้งานในหน้าบันทึกรายการ'
                        : 'Tap + to move up into active categories'}
                    </p>
                  </div>

                  {unusedEntries.some((u) => u.kind === 'existing') && (
                    <button
                      type="button"
                      onClick={() => setDeleteUnusedMode((prev) => !prev)}
                      className={`rounded-full px-3 py-1 text-[11px] transition cursor-pointer whitespace-nowrap shrink-0 ${
                        deleteUnusedMode
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F7F7F6] hover:bg-rose-50 text-[#E11D48] ring-1 ring-[#18181B]/8'
                      }`}
                    >
                      {deleteUnusedMode
                        ? lang === 'th'
                          ? 'เสร็จสิ้น'
                          : 'Done'
                        : lang === 'th'
                          ? 'ลบหมวดที่ไม่ได้ใช้'
                          : 'Delete unused'}
                    </button>
                  )}
                </div>

                {unusedEntries.length === 0 ? (
                  <div className="rounded-2xl bg-[#F7F7F6] py-6 px-4 text-center text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'เลือกใช้งานหมวดหมู่ทั้งหมดแล้ว'
                      : 'All preset categories are currently in use.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                    {unusedEntries.map((entry) => {
                      const label = getCategoryDisplayName(entry, lang);
                      return (
                        <div
                          key={entry.key}
                          className="flex flex-col items-center text-center select-none"
                        >
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  entry.kind === 'existing' &&
                                  entry.category
                                ) {
                                  toggleCategoryInUse(entry.category.id, true);
                                } else if (entry.preset) {
                                  activatePresetCategory(entry.preset);
                                }
                              }}
                              aria-label={`Activate ${label}`}
                              className="absolute -top-1.5 -left-1.5 z-10 h-5 w-5 rounded-full bg-white text-[#16A34A] ring-1 ring-[#18181B]/15 shadow-xs hover:bg-emerald-50 flex items-center justify-center text-xs leading-none cursor-pointer"
                            >
                              +
                            </button>

                            {deleteUnusedMode &&
                              entry.kind === 'existing' &&
                              entry.category && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    deleteCategory(entry.category!.id)
                                  }
                                  aria-label={`Delete ${label} permanently`}
                                  className="absolute -top-1.5 -right-1.5 z-10 h-5 w-5 rounded-full bg-[#E11D48] text-white shadow-xs flex items-center justify-center text-[10px] leading-none cursor-pointer"
                                >
                                  ✕
                                </button>
                              )}

                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  entry.kind === 'existing' &&
                                  entry.category
                                ) {
                                  toggleCategoryInUse(entry.category.id, true);
                                } else if (entry.preset) {
                                  activatePresetCategory(entry.preset);
                                }
                              }}
                              className="h-14 w-14 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] border border-[#18181B]/8 overflow-hidden flex items-center justify-center opacity-80 hover:opacity-100 transition cursor-pointer"
                            >
                              {renderIconGraphic(entry.iconValue, label)}
                            </button>
                          </div>

                          <span className="mt-1.5 w-full px-1 text-[11px] leading-tight text-[#52525B] line-clamp-2">
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {deleteUnusedMode &&
                  unusedEntries.some((u) => u.kind === 'existing') && (
                    <div className="pt-2 border-t border-[#18181B]/8 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          deleteUnusedCategories(activeSide);
                          setDeleteUnusedMode(false);
                        }}
                        className="rounded-xl bg-rose-50 hover:bg-rose-100 text-[#E11D48] px-3 py-1.5 text-xs cursor-pointer transition"
                      >
                        {lang === 'th'
                          ? 'ลบหมวดหมู่ที่ไม่ได้ใช้ทั้งหมดในแท็บนี้'
                          : 'Delete all unused in this tab'}
                      </button>
                    </div>
                  )}
              </div>
            </div>
          </>
        )}

        {/* ==================== SUB-VIEW 2: CREATE / EDIT MAIN CATEGORY ==================== */}
        {isCategoryFormView && (
          <form
            onSubmit={handleSaveCategoryForm}
            className="flex-1 min-h-0 flex flex-col"
          >
            {/* Header */}
            <div className="shrink-0 bg-white px-4 sm:px-5 pt-4 pb-3 border-b border-[#18181B]/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSubView('list')}
                  className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-base cursor-pointer"
                >
                  ‹
                </button>
                <h2 className="text-base sm:text-lg text-[#18181B]">
                  {subView === 'edit-category'
                    ? lang === 'th'
                      ? 'แก้ไขหมวดหมู่'
                      : 'Edit Category'
                    : lang === 'th'
                      ? 'สร้างหมวดหมู่ใหม่'
                      : 'Custom Category'}
                </h2>
                <button
                  type="submit"
                  className="rounded-full gf-tactile-dark text-white px-4 py-1.5 text-xs cursor-pointer whitespace-nowrap"
                >
                  {lang === 'th' ? 'บันทึก' : 'Save'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F3F3F1] p-1">
                <button
                  type="button"
                  onClick={() => setNewCatSide('expense')}
                  className={`rounded-xl py-1.5 text-xs transition cursor-pointer ${
                    newCatSide === 'expense'
                      ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                      : 'text-[#71717A]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
                </button>
                <button
                  type="button"
                  onClick={() => setNewCatSide('income')}
                  className={`rounded-xl py-1.5 text-xs transition cursor-pointer ${
                    newCatSide === 'income'
                      ? 'bg-white text-[#18181B] shadow-xs ring-1 ring-[#18181B]/8'
                      : 'text-[#71717A]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Income'}
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Preview & Name Input Card */}
              <div className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col items-center gap-3.5">
                <div className="h-16 w-16 rounded-2xl bg-[#F7F7F6] border-2 border-[#18181B] overflow-hidden flex items-center justify-center">
                  {renderIconGraphic(
                    newCatIconValue,
                    newCatName || 'Icon',
                    'h-8 w-8 text-2xl'
                  )}
                </div>

                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => {
                    setNewCatName(e.target.value);
                    if (createError) setCreateError('');
                  }}
                  placeholder={
                    lang === 'th'
                      ? 'กรอกชื่อหมวดหมู่ (เช่น คาเฟ่, ค่าส่งของ)...'
                      : 'Enter category name...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-center text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />

                <div>
                  <input
                    ref={catFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      handleImageFileSelect(e.target.files?.[0], 'category');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => catFileInputRef.current?.click()}
                    className="rounded-full gf-tactile-light px-4 py-1.5 text-xs text-[#18181B] cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'th'
                      ? '+ อัปโหลดรูปไอคอนเอง'
                      : '+ Upload Custom Icon'}
                  </button>
                </div>

                {createError && (
                  <p className="text-xs text-[#E11D48]">{createError}</p>
                )}
              </div>

              {/* Icon Picker Groups */}
              <div className="rounded-3xl bg-white p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4">
                {CUSTOM_ICON_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <p className="text-xs text-[#71717A]">
                      {lang === 'th' ? group.labelTh : group.labelEn}
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {group.icons.map((ic) => {
                        const selected =
                          newCatIconType === 'preset' && newCatIconValue === ic;
                        return (
                          <button
                            key={ic}
                            type="button"
                            onClick={() => {
                              setNewCatIconType('preset');
                              setNewCatIconValue(ic);
                            }}
                            className={`h-11 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] flex items-center justify-center text-lg transition cursor-pointer ${
                              selected
                                ? 'border-2 border-[#18181B] bg-white'
                                : 'border border-[#18181B]/8'
                            }`}
                          >
                            {ic}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}

        {/* ==================== SUB-VIEW 3: CREATE / EDIT SUB-CATEGORY ==================== */}
        {isSubCategoryFormView && subParentCat && (
          <form
            onSubmit={handleSaveSubCategoryForm}
            className="flex-1 min-h-0 flex flex-col"
          >
            {/* Header */}
            <div className="shrink-0 bg-white px-4 sm:px-5 py-4 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-base cursor-pointer"
              >
                ‹
              </button>
              <div className="text-center min-w-0">
                <h2 className="text-base text-[#18181B] truncate">
                  {subView === 'edit-subcategory'
                    ? lang === 'th'
                      ? 'แก้ไขหมวดหมู่ย่อย'
                      : 'Edit Subcategory'
                    : lang === 'th'
                      ? 'เพิ่มหมวดหมู่ย่อย'
                      : 'New Subcategory'}
                </h2>
                <p className="text-[11px] text-[#71717A] truncate">
                  {getCategoryDisplayName(subParentCat, lang)}
                </p>
              </div>
              <button
                type="submit"
                className="rounded-full gf-tactile-dark text-white px-4 py-1.5 text-xs cursor-pointer whitespace-nowrap"
              >
                {lang === 'th' ? 'บันทึก' : 'Save'}
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div className="rounded-3xl bg-white p-5 ring-1 ring-[#18181B]/8 flex flex-col items-center gap-3.5">
                <div className="h-16 w-16 rounded-2xl bg-[#F7F7F6] border-2 border-[#18181B] overflow-hidden flex items-center justify-center">
                  {renderIconGraphic(
                    newSubIconValue,
                    newSubName || 'Subcategory',
                    'h-8 w-8 text-2xl'
                  )}
                </div>

                <input
                  type="text"
                  value={newSubName}
                  onChange={(e) => {
                    setNewSubName(e.target.value);
                    if (subCreateError) setSubCreateError('');
                  }}
                  placeholder={
                    lang === 'th'
                      ? 'ชื่อหมวดหมู่ย่อย (เช่น กาแฟเช้า, ชานม)...'
                      : 'Enter subcategory name...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-4 py-2.5 text-sm text-center text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />

                <div>
                  <input
                    ref={subFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      handleImageFileSelect(e.target.files?.[0], 'subcategory');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => subFileInputRef.current?.click()}
                    className="rounded-full gf-tactile-light px-4 py-1.5 text-xs text-[#18181B] cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'th'
                      ? '+ อัปโหลดรูปไอคอนเอง'
                      : '+ Upload Custom Icon'}
                  </button>
                </div>

                {subCreateError && (
                  <p className="text-xs text-[#E11D48]">{subCreateError}</p>
                )}
              </div>

              <div className="rounded-3xl bg-white p-4 sm:p-5 ring-1 ring-[#18181B]/8 space-y-4">
                {CUSTOM_ICON_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <p className="text-xs text-[#71717A]">
                      {lang === 'th' ? group.labelTh : group.labelEn}
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {group.icons.map((ic) => {
                        const selected =
                          newSubIconType === 'preset' && newSubIconValue === ic;
                        return (
                          <button
                            key={ic}
                            type="button"
                            onClick={() => {
                              setNewSubIconType('preset');
                              setNewSubIconValue(ic);
                            }}
                            className={`h-11 rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] flex items-center justify-center text-lg transition cursor-pointer ${
                              selected
                                ? 'border-2 border-[#18181B] bg-white'
                                : 'border border-[#18181B]/8'
                            }`}
                          >
                            {ic}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};