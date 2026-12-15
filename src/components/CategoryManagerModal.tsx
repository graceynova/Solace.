import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CUSTOM_ICON_GROUPS,
  PRESET_CATEGORY_POOL,
  PresetCategoryTemplate,
} from '../data/presetCategories';
import { uploadCompressedMediaFile } from '../lib/cloudStorage';
import { useFinance } from '../store/financeStore';
import {
  CategoryKind,
  FinanceCategory,
  FinanceSubCategory,
} from '../types/finance';

export interface CategoryManagerModalProps {
  open: boolean;
  onClose: () => void;
  initialSide?: 'expense' | 'income';
  initialTab?: 'expense' | 'income';
}

type ModalSubView =
  | 'list'
  | 'create-category'
  | 'edit-category'
  | 'create-subcategory';

type UnusedPoolEntry =
  | {
      kind: 'existing';
      key: string;
      presetKey?: string;
      name: string;
      nameEn?: string;
      iconValue?: string;
      color?: string;
      category: FinanceCategory;
    }
  | {
      kind: 'preset';
      key: string;
      presetKey: string;
      name: string;
      nameEn: string;
      iconValue: string;
      color: string;
      preset: PresetCategoryTemplate;
    };

const GRID_COLS = 4;
const MAX_RAW_ICON_BYTES = 10 * 1024 * 1024; // รับไฟล์ต้นฉบับสูงสุด 10 MB แล้วบีบอัดเหลือ ~5-15 KB
const HIDDEN_PRESETS_STORAGE_PREFIX =
  'grace_finance_hidden_preset_categories_v1_';

function loadHiddenPresetKeys(profileId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(
      `${HIDDEN_PRESETS_STORAGE_PREFIX}${profileId}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function saveHiddenPresetKeys(profileId: string, keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${HIDDEN_PRESETS_STORAGE_PREFIX}${profileId}`,
      JSON.stringify(Array.from(new Set(keys)))
    );
  } catch {
    // ignore storage quota errors
  }
}

function isImageIcon(val: string | undefined): boolean {
  if (!val) return false;
  return (
    val.startsWith('data:image/') ||
    val.startsWith('http://') ||
    val.startsWith('https://') ||
    val.startsWith('/')
  );
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  open,
  onClose,
  initialSide,
  initialTab,
}) => {
  const {
    state,
    activeProfile,
    authUserId,
    addCategory,
    updateCategory,
    deleteCategory,
    toggleCategoryInUse,
    activatePresetCategory,
    reorderCategories,
    addSubCategory,
    updateSubCategory,
    deleteSubCategory,
  } = useFinance();

  const lang = activeProfile.language;
  const defaultSide: 'expense' | 'income' =
    initialSide || initialTab || 'expense';

  const [activeSide, setActiveSide] = useState<'expense' | 'income'>(
    defaultSide
  );
  const [subView, setSubView] = useState<ModalSubView>('list');
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [isUploadingIcon, setIsUploadingIcon] = useState<boolean>(false);

  // รายการ Preset Key ที่ผู้ใช้กดลบออกในโปรไฟล์นี้
  const [hiddenPresetKeys, setHiddenPresetKeys] = useState<string[]>(() =>
    loadHiddenPresetKeys(activeProfile.id)
  );

  // โหมดติ๊กเลือกหลายหมวดหมู่ในโซน Not used เพื่อลบพร้อมกัน
  const [selectUnusedMode, setSelectUnusedMode] = useState<boolean>(false);
  const [selectedUnusedKeys, setSelectedUnusedKeys] = useState<string[]>([]);

  // Drag & Drop Reorder State (สำหรับ In use)
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const itemRefsObj = useRef<Record<string, HTMLDivElement | null>>({});

  // Create Category Form State
  const [newCatSide, setNewCatSide] = useState<'expense' | 'income'>('expense');
  const [newCatName, setNewCatName] = useState<string>('');
  const [newCatIconType, setNewCatIconType] = useState<'preset' | 'custom'>(
    'preset'
  );
  const [newCatIconValue, setNewCatIconValue] = useState<string>('🍽️');
  const [newCatColor, setNewCatColor] = useState<string>('#18181B');
  const [createError, setCreateError] = useState<string>('');

  // Edit Category Form State
  const [editingCat, setEditingCat] = useState<FinanceCategory | null>(null);
  const [editCatName, setEditCatName] = useState<string>('');
  const [editCatIconType, setEditCatIconType] = useState<'preset' | 'custom'>(
    'preset'
  );
  const [editCatIconValue, setEditCatIconValue] = useState<string>('🍽️');
  const [editCatColor, setEditCatColor] = useState<string>('#18181B');
  const [editError, setEditError] = useState<string>('');

  // Create Sub-category Form State
  const [subParentCat, setSubParentCat] = useState<FinanceCategory | null>(
    null
  );
  const [newSubName, setNewSubName] = useState<string>('');
  const [newSubIconType, setNewSubIconType] = useState<'preset' | 'custom'>(
    'preset'
  );
  const [newSubIconValue, setNewSubIconValue] = useState<string>('✨');
  const [subCreateError, setSubCreateError] = useState<string>('');

  // Inline Sub-category Rename State
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubName, setEditingSubName] = useState<string>('');

  useEffect(() => {
    setHiddenPresetKeys(loadHiddenPresetKeys(activeProfile.id));
  }, [activeProfile.id]);

  useEffect(() => {
    if (!open) return;
    setActiveSide(initialSide || initialTab || 'expense');
    setSubView('list');
    setExpandedCatId(null);
    setSelectUnusedMode(false);
    setSelectedUnusedKeys([]);
    setDraggingId(null);
    setDragOverId(null);
    setHiddenPresetKeys(loadHiddenPresetKeys(activeProfile.id));
  }, [open, initialSide, initialTab, activeProfile.id]);

  useEffect(() => {
    setSelectUnusedMode(false);
    setSelectedUnusedKeys([]);
    setExpandedCatId(null);
  }, [activeSide]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (subView !== 'list') {
          setSubView('list');
        } else if (selectUnusedMode) {
          setSelectUnusedMode(false);
          setSelectedUnusedKeys([]);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, subView, selectUnusedMode, onClose]);

  const profileCategories = useMemo(() => {
    return (state.categories || [])
      .filter((c) => c.profileId === activeProfile.id || !c.profileId)
      .sort((a, b) => {
        const ao = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
        const bo = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
        return ao - bo;
      });
  }, [state.categories, activeProfile.id]);

  // หมวดหมู่ที่กำลังใช้งานอยู่ (In use)
  const inUseCategories = useMemo(() => {
    return profileCategories.filter(
      (c) => c.inUse !== false && (c.type === activeSide || c.type === 'both')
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

  const hiddenSet = useMemo(
    () => new Set(hiddenPresetKeys),
    [hiddenPresetKeys]
  );

  // หมวดหมู่ที่ไม่ได้ใช้งาน (Not used) = หมวดที่เอาออก (inUse === false) + คลัง Preset ที่ยังไม่ถูกลบ
  const unusedEntries = useMemo<UnusedPoolEntry[]>(() => {
    const existingUnused = profileCategories.filter(
      (c) => c.inUse === false && (c.type === activeSide || c.type === 'both')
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
      presetKey: cat.presetKey,
      name: cat.name,
      nameEn: cat.nameEn,
      iconValue: cat.iconValue,
      color: cat.color,
      category: cat,
    }));

    for (const preset of PRESET_CATEGORY_POOL) {
      if (preset.type !== activeSide) continue;
      if (hiddenSet.has(preset.presetKey)) continue;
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
        presetKey: preset.presetKey,
        name: preset.name,
        nameEn: preset.nameEn,
        iconValue: preset.iconValue,
        color: preset.color,
        preset,
      });
    }

    return result;
  }, [profileCategories, activeSide, hiddenSet]);

  const hiddenCountForActiveSide = useMemo(() => {
    return PRESET_CATEGORY_POOL.filter(
      (p) => p.type === activeSide && hiddenSet.has(p.presetKey)
    ).length;
  }, [activeSide, hiddenSet]);

  const inUseRows = useMemo(() => {
    const rows: FinanceCategory[][] = [];
    for (let i = 0; i < inUseCategories.length; i += GRID_COLS) {
      rows.push(inUseCategories.slice(i, i + GRID_COLS));
    }
    return rows;
  }, [inUseCategories]);

  if (!open || typeof document === 'undefined') return null;

  const getCategoryDisplayName = (item: {
    name: string;
    nameEn?: string;
  }): string => {
    if (lang === 'en' && item.nameEn && item.nameEn.trim()) {
      return item.nameEn.trim();
    }
    return item.name;
  };

  // ลบหมวดหมู่พรีเซตหรือหมวดใน Not used (รองรับทั้งลบเดี่ยวและลบหลายรายการ)
  const deleteUnusedItems = (entriesToRemove: UnusedPoolEntry[]) => {
    if (entriesToRemove.length === 0) return;

    const nextHidden = [...hiddenPresetKeys];
    for (const entry of entriesToRemove) {
      if (entry.kind === 'existing') {
        deleteCategory(entry.category.id);
        if (entry.category.presetKey) {
          nextHidden.push(entry.category.presetKey);
        }
      } else {
        nextHidden.push(entry.preset.presetKey);
      }
    }

    const dedupedHidden = Array.from(new Set(nextHidden));
    setHiddenPresetKeys(dedupedHidden);
    saveHiddenPresetKeys(activeProfile.id, dedupedHidden);

    const removedKeySet = new Set(entriesToRemove.map((e) => e.key));
    setSelectedUnusedKeys((prev) =>
      prev.filter((k) => !removedKeySet.has(k))
    );
  };

  const handleRestoreHiddenPresets = () => {
    const keysToRestore = new Set(
      PRESET_CATEGORY_POOL.filter((p) => p.type === activeSide).map(
        (p) => p.presetKey
      )
    );
    const nextHidden = hiddenPresetKeys.filter((k) => !keysToRestore.has(k));
    setHiddenPresetKeys(nextHidden);
    saveHiddenPresetKeys(activeProfile.id, nextHidden);
    setSelectUnusedMode(false);
    setSelectedUnusedKeys([]);
  };

  const toggleSelectUnusedKey = (key: string) => {
    setSelectedUnusedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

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

  // บีบอัดไอคอนเหลือ 160×160 px (คงพื้นหลังใส) แล้วอัปโหลดขึ้น Supabase Storage
  const handleImageFileSelect = async (
    file: File | undefined,
    target: 'category' | 'edit-category' | 'subcategory'
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      const msg =
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WebP)'
          : 'Please choose a valid image file';
      if (target === 'category') setCreateError(msg);
      else if (target === 'edit-category') setEditError(msg);
      else setSubCreateError(msg);
      return;
    }
    if (file.size > MAX_RAW_ICON_BYTES) {
      const msg =
        lang === 'th'
          ? 'ขนาดไฟล์ต้นฉบับเกิน 10 MB กรุณาเลือกรูปที่เล็กลง'
          : 'Original image must be under 10 MB';
      if (target === 'category') setCreateError(msg);
      else if (target === 'edit-category') setEditError(msg);
      else setSubCreateError(msg);
      return;
    }

    setIsUploadingIcon(true);
    try {
      const uploaded = await uploadCompressedMediaFile({
        userId: authUserId,
        file,
        folder: 'icons',
        preset: 'icon',
      });

      if (target === 'category') {
        setNewCatIconType('custom');
        setNewCatIconValue(uploaded.url);
        setCreateError('');
      } else if (target === 'edit-category') {
        setEditCatIconType('custom');
        setEditCatIconValue(uploaded.url);
        setEditError('');
      } else {
        setNewSubIconType('custom');
        setNewSubIconValue(uploaded.url);
        setSubCreateError('');
      }
    } catch {
      const msg =
        lang === 'th'
          ? 'ไม่สามารถอัปโหลดรูปไอคอนได้ กรุณาลองอีกครั้ง'
          : 'Could not upload icon image. Please try again.';
      if (target === 'category') setCreateError(msg);
      else if (target === 'edit-category') setEditError(msg);
      else setSubCreateError(msg);
    } finally {
      setIsUploadingIcon(false);
    }
  };

  const handleOpenCreateCategory = () => {
    setNewCatSide(activeSide);
    setNewCatName('');
    setNewCatIconType('preset');
    setNewCatIconValue(activeSide === 'income' ? '💼' : '🍽️');
    setNewCatColor(activeSide === 'income' ? '#10B981' : '#18181B');
    setCreateError('');
    setSubView('create-category');
  };

  const handleSaveNewCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) {
      setCreateError(
        lang === 'th' ? 'กรุณากรอกชื่อหมวดหมู่' : 'Please enter a category name'
      );
      return;
    }

    addCategory({
      name: clean,
      type: newCatSide as CategoryKind,
      iconType: newCatIconType,
      iconValue: newCatIconValue || '•',
      color: newCatColor || '#18181B',
      inUse: true,
    });

    setActiveSide(newCatSide);
    setSubView('list');
  };

  const handleOpenEditCategory = (cat: FinanceCategory) => {
    setEditingCat(cat);
    setEditCatName(cat.name || '');
    setEditCatIconType(isImageIcon(cat.iconValue) ? 'custom' : 'preset');
    setEditCatIconValue(cat.iconValue || '🍽️');
    setEditCatColor(cat.color || '#18181B');
    setEditError('');
    setSubView('edit-category');
  };

  const handleSaveEditCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat) return;
    const clean = editCatName.trim();
    if (!clean) {
      setEditError(
        lang === 'th' ? 'กรุณากรอกชื่อหมวดหมู่' : 'Please enter a category name'
      );
      return;
    }

    updateCategory(editingCat.id, {
      name: clean,
      iconType: editCatIconType,
      iconValue: editCatIconValue || '•',
      color: editCatColor || '#18181B',
    });

    setEditingCat(null);
    setSubView('list');
  };

  const handleOpenCreateSubCategory = (parentCat: FinanceCategory) => {
    setSubParentCat(parentCat);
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

  const handleSaveNewSubCategory = (e: React.FormEvent) => {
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

    addSubCategory({
      parentCategoryId: subParentCat.id,
      name: clean,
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
    sizeClass = 'h-7 w-7 text-2xl'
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

  const headerTitle =
    subView === 'create-category'
      ? lang === 'th'
        ? 'สร้างหมวดหมู่ใหม่'
        : 'New Category'
      : subView === 'edit-category'
        ? lang === 'th'
          ? 'แก้ไขหมวดหมู่'
          : 'Edit Category'
        : subView === 'create-subcategory'
          ? lang === 'th'
            ? 'สร้างหมวดหมู่ย่อย'
            : 'New Subcategory'
          : 'Category';

  return createPortal(
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Category Manager"
      className="fixed inset-0 z-[170] flex items-center justify-center bg-black/40 backdrop-blur-xs p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          animation: 'catModalPop 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
        }}
        className="w-full max-w-[540px] max-h-[88dvh] rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Header */}
        <div className="shrink-0 px-5 pt-5 pb-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (subView !== 'list') {
                setSubView('list');
              } else {
                onClose();
              }
            }}
            aria-label="Back"
            className="h-9 w-9 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] flex items-center justify-center text-sm transition cursor-pointer shrink-0"
          >
            ‹
          </button>

          <h2 className="text-base sm:text-lg font-medium text-[#18181B] truncate">
            {headerTitle}
          </h2>

          {subView === 'list' ? (
            <button
              type="button"
              onClick={handleOpenCreateCategory}
              aria-label="Create new category"
              title={lang === 'th' ? 'สร้างหมวดหมู่ใหม่' : 'New Category'}
              className="h-9 w-9 rounded-full gf-tactile-dark text-white flex items-center justify-center text-base cursor-pointer shrink-0"
            >
              +
            </button>
          ) : (
            <div className="h-9 w-9 shrink-0" />
          )}
        </div>

        {/* ==================== SUB-VIEW 1: MAIN LIST ==================== */}
        {subView === 'list' && (
          <>
            {/* Segmented Tabs: Expenses | Income */}
            <div className="shrink-0 px-5 pb-3">
              <div className="grid grid-cols-2 rounded-2xl bg-[#F3F3F1] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveSide('expense')}
                  className={`rounded-xl py-2.5 font-medium transition cursor-pointer ${
                    activeSide === 'expense'
                      ? 'bg-white text-[#18181B] shadow-2xs'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  Expenses
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSide('income')}
                  className={`rounded-xl py-2.5 font-medium transition cursor-pointer ${
                    activeSide === 'income'
                      ? 'bg-white text-[#18181B] shadow-2xs'
                      : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  Income
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 space-y-6">
              {/* ---------- SECTION A: IN USE ---------- */}
              {inUseCategories.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">
                        In use
                      </h3>
                      <p className="text-[11px] text-[#71717A]">
                        {lang === 'th'
                          ? 'แตะไอคอนเพื่อจัดการหมวดย่อย · ลากเพื่อเรียงลำดับ · กด - เพื่อเก็บลงคลัง'
                          : 'Tap icon for subcategories · Drag to reorder · Tap - to move to Not used'}
                      </p>
                    </div>
                  </div>

                  <div
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    className="space-y-3"
                  >
                    {inUseRows.map((row, rowIdx) => {
                      const expandedInThisRow =
                        row.find((c) => c.id === expandedCatId) || null;

                      return (
                        <div key={`row-${rowIdx}`} className="space-y-2.5">
                          <div className="grid grid-cols-4 gap-3 pt-1.5">
                            {row.map((cat) => {
                              const label = getCategoryDisplayName(cat);
                              const subs = subCategoriesByParent[cat.id] || [];
                              const isExpanded = expandedCatId === cat.id;
                              const isDragOver = dragOverId === cat.id;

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
                                  className={`relative flex flex-col items-center text-center group transition ${
                                    isDragOver ? 'scale-105' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (expandedCatId === cat.id) {
                                        setExpandedCatId(null);
                                      }
                                      toggleCategoryInUse(cat.id, false);
                                    }}
                                    aria-label={`Remove ${label} from In use`}
                                    title={
                                      lang === 'th'
                                        ? 'ย้ายลง Not used'
                                        : 'Move to Not used'
                                    }
                                    className="absolute -top-1.5 left-1 sm:left-2 z-10 h-5 w-5 rounded-full bg-white text-[#18181B] ring-1 ring-[#18181B]/12 shadow-2xs flex items-center justify-center text-xs leading-none hover:bg-[#F7F7F6] cursor-pointer"
                                  >
                                    −
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenEditCategory(cat);
                                    }}
                                    aria-label={`Edit ${label}`}
                                    title={
                                      lang === 'th'
                                        ? 'แก้ไขหมวดหมู่'
                                        : 'Edit category'
                                    }
                                    className="absolute -top-1.5 right-1 sm:right-2 z-10 h-5 w-5 rounded-full bg-white text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/12 shadow-2xs flex items-center justify-center text-[10px] leading-none hover:bg-[#F7F7F6] cursor-pointer"
                                  >
                                    ✎
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCatId((prev) =>
                                        prev === cat.id ? null : cat.id
                                      )
                                    }
                                    className={`relative h-14 w-14 rounded-2xl bg-[#F7F7F6] flex items-center justify-center overflow-hidden transition cursor-pointer ${
                                      isExpanded
                                        ? 'ring-2 ring-[#18181B] bg-white shadow-xs'
                                        : 'ring-1 ring-[#18181B]/6 hover:bg-[#EFEFEE]'
                                    }`}
                                  >
                                    {renderIconGraphic(cat.iconValue, label)}

                                    {subs.length > 0 && (
                                      <span className="absolute bottom-1 right-1 rounded-full bg-[#18181B] text-white px-1.5 text-[9px] leading-tight tabular-nums">
                                        {subs.length}
                                      </span>
                                    )}
                                  </button>

                                  <span className="mt-1.5 text-[11px] text-[#18181B] leading-tight line-clamp-2 max-w-[78px]">
                                    {label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {expandedInThisRow && (
                            <div className="rounded-2xl bg-[#F7F7F6] p-3.5 ring-1 ring-[#18181B]/8 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#18181B] truncate">
                                  {getCategoryDisplayName(expandedInThisRow)} ·{' '}
                                  {lang === 'th'
                                    ? 'หมวดหมู่ย่อย'
                                    : 'Subcategories'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenCreateSubCategory(
                                      expandedInThisRow
                                    )
                                  }
                                  className="rounded-full gf-tactile-dark px-3 py-1 text-[11px] text-white cursor-pointer shrink-0"
                                >
                                  +{' '}
                                  {lang === 'th'
                                    ? 'เพิ่มหมวดย่อย'
                                    : 'Add Subcategory'}
                                </button>
                              </div>

                              {(
                                subCategoriesByParent[expandedInThisRow.id] ||
                                []
                              ).length === 0 ? (
                                <p className="text-[11px] text-[#71717A] py-1">
                                  {lang === 'th'
                                    ? 'ยังไม่มีหมวดหมู่ย่อย กดปุ่ม "+ เพิ่มหมวดย่อย" ด้านขวา'
                                    : 'No subcategories yet. Tap "+ Add Subcategory" to create one.'}
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {(
                                    subCategoriesByParent[
                                      expandedInThisRow.id
                                    ] || []
                                  ).map((sub) => (
                                    <div
                                      key={sub.id}
                                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs ring-1 ring-[#18181B]/10"
                                    >
                                      <span className="h-4 w-4 rounded-full overflow-hidden flex items-center justify-center text-xs shrink-0">
                                        {renderIconGraphic(
                                          sub.iconValue,
                                          sub.name,
                                          'h-4 w-4 text-xs'
                                        )}
                                      </span>

                                      {editingSubId === sub.id ? (
                                        <input
                                          type="text"
                                          value={editingSubName}
                                          autoFocus
                                          onChange={(e) =>
                                            setEditingSubName(e.target.value)
                                          }
                                          onBlur={() => {
                                            if (editingSubName.trim()) {
                                              updateSubCategory(sub.id, {
                                                name: editingSubName.trim(),
                                              });
                                            }
                                            setEditingSubId(null);
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              if (editingSubName.trim()) {
                                                updateSubCategory(sub.id, {
                                                  name: editingSubName.trim(),
                                                });
                                              }
                                              setEditingSubId(null);
                                            }
                                          }}
                                          className="w-24 bg-[#F7F7F6] rounded px-1.5 py-0.5 text-xs focus:outline-none"
                                        />
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingSubId(sub.id);
                                            setEditingSubName(sub.name);
                                          }}
                                          className="text-[#18181B] hover:underline cursor-pointer"
                                        >
                                          {sub.name}
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() =>
                                          deleteSubCategory(sub.id)
                                        }
                                        aria-label={`Delete ${sub.name}`}
                                        className="text-[10px] text-[#71717A] hover:text-[#E11D48] pl-0.5 cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ---------- SECTION B: NOT USED ---------- */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Not used
                    </h3>
                    <p className="text-[11px] text-[#71717A] mt-0.5">
                      {selectUnusedMode
                        ? lang === 'th'
                          ? 'แตะเลือกหมวดหมู่พรีเซตที่ต้องการลบ'
                          : 'Tap preset categories to select for deletion'
                        : lang === 'th'
                          ? 'Tap + to move up into active categories · กด ✕ เพื่อลบพรีเซต'
                          : 'Tap + to move up into active categories · Tap ✕ to delete'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {hiddenCountForActiveSide > 0 && !selectUnusedMode && (
                      <button
                        type="button"
                        onClick={handleRestoreHiddenPresets}
                        className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#52525B] hover:text-[#18181B] ring-1 ring-[#18181B]/10 px-2.5 py-1 text-[11px] transition cursor-pointer whitespace-nowrap"
                      >
                        {lang === 'th'
                          ? `กู้คืน (${hiddenCountForActiveSide})`
                          : `Restore (${hiddenCountForActiveSide})`}
                      </button>
                    )}

                    {unusedEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectUnusedMode((prev) => !prev);
                          setSelectedUnusedKeys([]);
                        }}
                        className={`rounded-full px-3 py-1 text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                          selectUnusedMode
                            ? 'bg-[#18181B] text-white'
                            : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                        }`}
                      >
                        {selectUnusedMode
                          ? lang === 'th'
                            ? 'ยกเลิก'
                            : 'Cancel'
                          : lang === 'th'
                            ? 'เลือก'
                            : 'Select'}
                      </button>
                    )}
                  </div>
                </div>

                {selectUnusedMode && unusedEntries.length > 0 && (
                  <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 ring-1 ring-[#18181B]/8 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          selectedUnusedKeys.length === unusedEntries.length
                        ) {
                          setSelectedUnusedKeys([]);
                        } else {
                          setSelectedUnusedKeys(unusedEntries.map((e) => e.key));
                        }
                      }}
                      className="text-[#18181B] hover:underline cursor-pointer"
                    >
                      {selectedUnusedKeys.length === unusedEntries.length
                        ? lang === 'th'
                          ? 'ล้างที่เลือกทั้งหมด'
                          : 'Deselect All'
                        : lang === 'th'
                          ? `เลือกทั้งหมด (${unusedEntries.length})`
                          : `Select All (${unusedEntries.length})`}
                    </button>

                    <button
                      type="button"
                      disabled={selectedUnusedKeys.length === 0}
                      onClick={() => {
                        const targetEntries = unusedEntries.filter((e) =>
                          selectedUnusedKeys.includes(e.key)
                        );
                        deleteUnusedItems(targetEntries);
                        setSelectUnusedMode(false);
                      }}
                      className="rounded-full bg-[#E11D48] hover:bg-[#BE123C] text-white px-3.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition"
                    >
                      {lang === 'th'
                        ? `ลบที่เลือก (${selectedUnusedKeys.length})`
                        : `Delete Selected (${selectedUnusedKeys.length})`}
                    </button>
                  </div>
                )}

                {unusedEntries.length === 0 ? (
                  <div className="rounded-2xl bg-[#F7F7F6] p-5 text-center text-xs text-[#71717A] space-y-2">
                    <p>
                      {lang === 'th'
                        ? 'ไม่มีหมวดหมู่พรีเซตในคลังนี้แล้ว'
                        : 'No unused preset categories remaining'}
                    </p>
                    {hiddenCountForActiveSide > 0 && (
                      <button
                        type="button"
                        onClick={handleRestoreHiddenPresets}
                        className="rounded-full bg-white hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10 px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        {lang === 'th'
                          ? `กู้คืนหมวดหมู่พรีเซต (${hiddenCountForActiveSide})`
                          : `Restore Preset Categories (${hiddenCountForActiveSide})`}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-3 pt-1.5">
                    {unusedEntries.map((entry) => {
                      const label = getCategoryDisplayName(entry);
                      const isChecked = selectedUnusedKeys.includes(entry.key);

                      return (
                        <div
                          key={entry.key}
                          className="relative flex flex-col items-center text-center group"
                        >
                          {!selectUnusedMode ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (entry.kind === 'existing') {
                                    toggleCategoryInUse(
                                      entry.category.id,
                                      true
                                    );
                                  } else {
                                    activatePresetCategory(entry.preset);
                                  }
                                }}
                                aria-label={`Add ${label} to active categories`}
                                title={
                                  lang === 'th'
                                    ? 'เพิ่มขึ้นไปใช้งาน'
                                    : 'Move up to In use'
                                }
                                className="absolute -top-1.5 left-1 sm:left-2 z-10 h-5 w-5 rounded-full bg-white text-[#18181B] ring-1 ring-[#18181B]/12 shadow-2xs flex items-center justify-center text-xs leading-none hover:bg-[#F7F7F6] cursor-pointer"
                              >
                                +
                              </button>

                              <button
                                type="button"
                                onClick={() => deleteUnusedItems([entry])}
                                aria-label={`Delete ${label} preset`}
                                title={
                                  lang === 'th'
                                    ? 'ลบหมวดหมู่พรีเซตนี้'
                                    : 'Delete this preset'
                                }
                                className="absolute -top-1.5 right-1 sm:right-2 z-10 h-5 w-5 rounded-full bg-white text-[#71717A] hover:text-[#E11D48] hover:bg-rose-50 ring-1 ring-[#18181B]/12 shadow-2xs flex items-center justify-center text-[10px] leading-none cursor-pointer transition"
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <span
                              className={`pointer-events-none absolute -top-1.5 right-1 sm:right-2 z-10 h-5 w-5 rounded-full text-[10px] flex items-center justify-center shadow-2xs transition ${
                                isChecked
                                  ? 'bg-[#18181B] text-white'
                                  : 'bg-white text-transparent ring-1 ring-[#18181B]/20'
                              }`}
                            >
                              ✓
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (selectUnusedMode) {
                                toggleSelectUnusedKey(entry.key);
                              } else if (entry.kind === 'existing') {
                                toggleCategoryInUse(entry.category.id, true);
                              } else {
                                activatePresetCategory(entry.preset);
                              }
                            }}
                            className={`h-14 w-14 rounded-2xl flex items-center justify-center overflow-hidden transition cursor-pointer ${
                              selectUnusedMode && isChecked
                                ? 'bg-white ring-2 ring-[#18181B] shadow-xs'
                                : 'bg-[#F7F7F6] ring-1 ring-[#18181B]/6 hover:bg-[#EFEFEE]'
                            }`}
                          >
                            {renderIconGraphic(entry.iconValue, label)}
                          </button>

                          <span className="mt-1.5 text-[11px] text-[#18181B] leading-tight line-clamp-2 max-w-[78px]">
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* ==================== SUB-VIEW 2: CREATE CATEGORY ==================== */}
        {subView === 'create-category' && (
          <form
            onSubmit={handleSaveNewCategory}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 space-y-4"
          >
            <div className="grid grid-cols-2 rounded-2xl bg-[#F3F3F1] p-1 text-xs">
              <button
                type="button"
                onClick={() => setNewCatSide('expense')}
                className={`rounded-xl py-2 font-medium transition cursor-pointer ${
                  newCatSide === 'expense'
                    ? 'bg-white text-[#18181B] shadow-2xs'
                    : 'text-[#71717A]'
                }`}
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => setNewCatSide('income')}
                className={`rounded-xl py-2 font-medium transition cursor-pointer ${
                  newCatSide === 'income'
                    ? 'bg-white text-[#18181B] shadow-2xs'
                    : 'text-[#71717A]'
                }`}
              >
                Income
              </button>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="h-16 w-16 rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/10 flex items-center justify-center overflow-hidden shrink-0">
                {renderIconGraphic(
                  newCatIconValue,
                  newCatName || 'Preview',
                  'h-9 w-9 text-3xl'
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => {
                    setNewCatName(e.target.value);
                    setCreateError('');
                  }}
                  placeholder={
                    lang === 'th' ? 'ชื่อหมวดหมู่...' : 'Category name...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
                {createError && (
                  <p className="text-[11px] text-[#E11D48]">{createError}</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                <span>🖼</span>
                <span>
                  {isUploadingIcon
                    ? lang === 'th'
                      ? 'กำลังบีบอัดรูป...'
                      : 'Compressing...'
                    : lang === 'th'
                      ? 'อัปโหลดรูปไอคอนเอง'
                      : 'Upload Custom Icon'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingIcon}
                  onChange={(e) =>
                    void handleImageFileSelect(e.target.files?.[0], 'category')
                  }
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] px-3 py-1 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                <span
                  style={{ backgroundColor: newCatColor }}
                  className="relative h-4 w-4 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                >
                  <input
                    type="color"
                    value={newCatColor}
                    onChange={(e) => setNewCatColor(e.target.value)}
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </span>
                <span>{lang === 'th' ? 'สีป้าย' : 'Color'}</span>
              </label>
            </div>

            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {CUSTOM_ICON_GROUPS.map((grp) => (
                <div key={grp.id} className="space-y-1.5">
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th' ? grp.labelTh : grp.labelEn}
                  </p>
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                    {grp.icons.map((ico) => {
                      const active =
                        newCatIconType === 'preset' && newCatIconValue === ico;
                      return (
                        <button
                          key={ico}
                          type="button"
                          onClick={() => {
                            setNewCatIconType('preset');
                            setNewCatIconValue(ico);
                          }}
                          className={`h-9 w-9 rounded-xl flex items-center justify-center text-lg cursor-pointer transition ${
                            active
                              ? 'bg-white ring-2 ring-[#18181B] shadow-2xs'
                              : 'bg-[#F7F7F6] hover:bg-[#EFEFEE]'
                          }`}
                        >
                          {ico}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isUploadingIcon}
              className="w-full rounded-2xl gf-tactile-dark py-3 text-xs sm:text-sm text-white cursor-pointer disabled:opacity-60"
            >
              {lang === 'th' ? 'บันทึกหมวดหมู่' : 'Save Category'}
            </button>
          </form>
        )}

        {/* ==================== SUB-VIEW 3: EDIT CATEGORY ==================== */}
        {subView === 'edit-category' && editingCat && (
          <form
            onSubmit={handleSaveEditCategory}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 space-y-4"
          >
            <div className="flex items-center gap-3.5">
              <div className="h-16 w-16 rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/10 flex items-center justify-center overflow-hidden shrink-0">
                {renderIconGraphic(
                  editCatIconValue,
                  editCatName || 'Preview',
                  'h-9 w-9 text-3xl'
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="text"
                  value={editCatName}
                  onChange={(e) => {
                    setEditCatName(e.target.value);
                    setEditError('');
                  }}
                  placeholder={
                    lang === 'th' ? 'ชื่อหมวดหมู่...' : 'Category name...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
                {editError && (
                  <p className="text-[11px] text-[#E11D48]">{editError}</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                <span>🖼</span>
                <span>
                  {isUploadingIcon
                    ? lang === 'th'
                      ? 'กำลังบีบอัดรูป...'
                      : 'Compressing...'
                    : lang === 'th'
                      ? 'เปลี่ยนรูปไอคอนเอง'
                      : 'Upload Custom Icon'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingIcon}
                  onChange={(e) =>
                    void handleImageFileSelect(
                      e.target.files?.[0],
                      'edit-category'
                    )
                  }
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] px-3 py-1 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                <span
                  style={{ backgroundColor: editCatColor }}
                  className="relative h-4 w-4 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                >
                  <input
                    type="color"
                    value={editCatColor}
                    onChange={(e) => setEditCatColor(e.target.value)}
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </span>
                <span>{lang === 'th' ? 'สีป้าย' : 'Color'}</span>
              </label>
            </div>

            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {CUSTOM_ICON_GROUPS.map((grp) => (
                <div key={grp.id} className="space-y-1.5">
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th' ? grp.labelTh : grp.labelEn}
                  </p>
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                    {grp.icons.map((ico) => {
                      const active =
                        editCatIconType === 'preset' &&
                        editCatIconValue === ico;
                      return (
                        <button
                          key={ico}
                          type="button"
                          onClick={() => {
                            setEditCatIconType('preset');
                            setEditCatIconValue(ico);
                          }}
                          className={`h-9 w-9 rounded-xl flex items-center justify-center text-lg cursor-pointer transition ${
                            active
                              ? 'bg-white ring-2 ring-[#18181B] shadow-2xs'
                              : 'bg-[#F7F7F6] hover:bg-[#EFEFEE]'
                          }`}
                        >
                          {ico}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isUploadingIcon}
              className="w-full rounded-2xl gf-tactile-dark py-3 text-xs sm:text-sm text-white cursor-pointer disabled:opacity-60"
            >
              {lang === 'th' ? 'บันทึกการแก้ไข' : 'Save Changes'}
            </button>
          </form>
        )}

        {/* ==================== SUB-VIEW 4: CREATE SUBCATEGORY ==================== */}
        {subView === 'create-subcategory' && subParentCat && (
          <form
            onSubmit={handleSaveNewSubCategory}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 space-y-4"
          >
            <div className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#52525B]">
              {lang === 'th' ? 'หมวดหมู่หลัก:' : 'Parent category:'}{' '}
              <strong className="text-[#18181B]">
                {getCategoryDisplayName(subParentCat)}
              </strong>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="h-16 w-16 rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/10 flex items-center justify-center overflow-hidden shrink-0">
                {renderIconGraphic(
                  newSubIconValue,
                  newSubName || 'Subcategory',
                  'h-9 w-9 text-3xl'
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="text"
                  value={newSubName}
                  onChange={(e) => {
                    setNewSubName(e.target.value);
                    setSubCreateError('');
                  }}
                  placeholder={
                    lang === 'th'
                      ? 'ชื่อหมวดหมู่ย่อย...'
                      : 'Subcategory name...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
                {subCreateError && (
                  <p className="text-[11px] text-[#E11D48]">{subCreateError}</p>
                )}
              </div>
            </div>

            <div>
              <label className="inline-flex items-center gap-2 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer">
                <span>🖼</span>
                <span>
                  {isUploadingIcon
                    ? lang === 'th'
                      ? 'กำลังบีบอัดรูป...'
                      : 'Compressing...'
                    : lang === 'th'
                      ? 'อัปโหลดรูปไอคอนเอง'
                      : 'Upload Custom Icon'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingIcon}
                  onChange={(e) =>
                    void handleImageFileSelect(
                      e.target.files?.[0],
                      'subcategory'
                    )
                  }
                  className="hidden"
                />
              </label>
            </div>

            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {CUSTOM_ICON_GROUPS.map((grp) => (
                <div key={grp.id} className="space-y-1.5">
                  <p className="text-[11px] text-[#71717A]">
                    {lang === 'th' ? grp.labelTh : grp.labelEn}
                  </p>
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                    {grp.icons.map((ico) => {
                      const active =
                        newSubIconType === 'preset' && newSubIconValue === ico;
                      return (
                        <button
                          key={ico}
                          type="button"
                          onClick={() => {
                            setNewSubIconType('preset');
                            setNewSubIconValue(ico);
                          }}
                          className={`h-9 w-9 rounded-xl flex items-center justify-center text-lg cursor-pointer transition ${
                            active
                              ? 'bg-white ring-2 ring-[#18181B] shadow-2xs'
                              : 'bg-[#F7F7F6] hover:bg-[#EFEFEE]'
                          }`}
                        >
                          {ico}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isUploadingIcon}
              className="w-full rounded-2xl gf-tactile-dark py-3 text-xs sm:text-sm text-white cursor-pointer disabled:opacity-60"
            >
              {lang === 'th' ? 'บันทึกหมวดหมู่ย่อย' : 'Save Subcategory'}
            </button>
          </form>
        )}
      </div>

      <style>{`
        @keyframes catModalPop {
          0% {
            opacity: 0;
            transform: translate3d(0, 12px, 0) scale(0.98);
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