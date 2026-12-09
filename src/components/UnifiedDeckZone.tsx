import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFinance } from '../store/financeStore';
import { CategoryKind, LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';
import { DropdownSelect } from './DropdownSelect';
import { TagBadgePill } from './TagBadgePill';

const MAX_ICON_BYTES = 8 * 1024 * 1024;
const SUBCAT_STORAGE_KEY = 'grace_finance_subcategories_v1';
const DECK_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

interface SubCategoryItem {
  id: string;
  parentCategoryId: string;
  profileId: string;
  name: string;
  iconValue?: string;
}

type DeckKey = 'categories' | 'tags' | 'exchange';

function loadSubCategories(): SubCategoryItem[] {
  try {
    const raw = localStorage.getItem(SUBCAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSubCategories(items: SubCategoryItem[]): void {
  try {
    localStorage.setItem(SUBCAT_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function isImageIcon(iconValue: string | undefined): boolean {
  return (
    typeof iconValue === 'string' &&
    (iconValue.startsWith('data:image/') ||
      iconValue.startsWith('http://') ||
      iconValue.startsWith('https://') ||
      iconValue.startsWith('/'))
  );
}

/**
 * ครอปรูปภาพที่อัปโหลดเป็นสี่เหลี่ยมจัตุรัส 1:1 อัตโนมัติ (256x256px)
 * เพื่อให้แสดงเต็มพื้นที่กรอบไอคอนโดยไม่บิดเบี้ยวและประหยัดพื้นที่จัดเก็บ
 */
function cropSquareIconDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        const minSide = Math.min(naturalW, naturalH);
        const sx = Math.max(0, (naturalW - minSide) / 2);
        const sy = Math.max(0, (naturalH - minSide) / 2);

        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unavailable'));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let output = canvas.toDataURL('image/webp', 0.88);
        if (!output.startsWith('data:image/webp')) {
          output = canvas.toDataURL('image/png');
        }

        URL.revokeObjectURL(objectUrl);
        resolve(output);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = objectUrl;
  });
}

function renderIconBadge(
  iconValue: string | undefined,
  label: string,
  sizeClass = 'h-8 w-8 rounded-xl'
) {
  const hasImage = isImageIcon(iconValue);

  return (
    <span
      className={`${sizeClass} inline-flex items-center justify-center bg-[#F7F7F6] text-[#18181B] shrink-0 overflow-hidden ring-1 ring-black/10`}
    >
      {hasImage ? (
        <img
          src={iconValue}
          alt={label}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-xs leading-none">{iconValue || '•'}</span>
      )}
    </span>
  );
}

function renderCategoryKindBadge(
  kind: CategoryKind | string | undefined,
  lang: LanguageCode
) {
  const normalized = kind || 'expense';
  if (normalized === 'income') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-50/90 text-[#15803D] ring-1 ring-emerald-600/15 px-2.5 py-0.5 text-[11px] shrink-0">
        {t(lang, 'income')}
      </span>
    );
  }
  if (normalized === 'both') {
    return (
      <span className="inline-flex items-center rounded-full bg-white/90 text-[#111113] ring-1 ring-[#111113]/12 px-2.5 py-0.5 text-[11px] shrink-0">
        {lang === 'th' ? 'รายรับ & รายจ่าย' : 'Both'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-50/90 text-[#E11D48] ring-1 ring-rose-600/15 px-2.5 py-0.5 text-[11px] shrink-0">
      {t(lang, 'expense')}
    </span>
  );
}

function getRelativeDeckSlot(
  idx: number,
  activeIdx: number,
  total: number
): -1 | 0 | 1 {
  const diff = (idx - activeIdx + total) % total;
  if (diff === 0) return 0;
  if (diff === 1) return 1;
  return -1;
}

export const UnifiedDeckZone: React.FC = () => {
  const financeContext = useFinance() as any;
  const {
    state,
    activeProfile,
    addCategory,
    deleteCategory,
    addTag,
    deleteTag,
  } = financeContext;

  const updateExchangeRateFn:
    | ((code: string, rate: number) => void)
    | undefined =
    financeContext.updateExchangeRate || financeContext.setExchangeRate;

  const updateCategoryFn: ((id: string, patch: any) => void) | undefined =
    financeContext.updateCategory;

  const lang: LanguageCode = activeProfile.language;

  const deckOrder: DeckKey[] = ['categories', 'tags', 'exchange'];
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [liftedDeck, setLiftedDeck] = useState<DeckKey | null>(null);

  // Horizontal drag/swipe + 2-phase deck motion (swingOut -> tuckBack) + Hover 3D Tilt
  const dragStartXRef = useRef<number | null>(null);
  const [dragDeltaX, setDragDeltaX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const didSwipeRef = useRef<boolean>(false);

  const [hoverTilt, setHoverTilt] = useState<{
    rx: number;
    ry: number;
    px: number;
    py: number;
    active: boolean;
  }>({ rx: 0, ry: 0, px: 50, py: 50, active: false });

  const [deckMotion, setDeckMotion] = useState<{
    fromIdx: number;
    toIdx: number;
    direction: 1 | -1;
    phase: 'swingOut' | 'tuckBack';
  } | null>(null);

  const swingTimerRef = useRef<number | null>(null);
  const tuckTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (swingTimerRef.current !== null) {
        window.clearTimeout(swingTimerRef.current);
      }
      if (tuckTimerRef.current !== null) {
        window.clearTimeout(tuckTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!liftedDeck) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLiftedDeck(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [liftedDeck]);

  // Icon Presets & Category Fields (ไม่มีระบบสีพื้นหลังแล้ว)
  const [iconPresets, setIconPresets] = useState<string[]>([]);
  const [pendingIconDataUrl, setPendingIconDataUrl] = useState<string>('');
  const [pendingIconLabel, setPendingIconLabel] = useState<string>('');
  const [catName, setCatName] = useState<string>('');
  const [catType, setCatType] = useState<CategoryKind>('expense');
  const [catIconValue, setCatIconValue] = useState<string>('');

  // Edit category inside lift popup
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState<string>('');
  const [editCatType, setEditCatType] = useState<CategoryKind>('expense');
  const [editCatIconValue, setEditCatIconValue] = useState<string>('');

  // Sub-categories
  const [subCategories, setSubCategories] = useState<SubCategoryItem[]>(() =>
    loadSubCategories()
  );
  const [selectedParentCatId, setSelectedParentCatId] = useState<string>('');
  const [newSubCatName, setNewSubCatName] = useState<string>('');
  const [subIconValue, setSubIconValue] = useState<string>('');

  // Behavior Tags (ไม่มีสีแท็กแล้ว)
  const [newTagName, setNewTagName] = useState<string>('');

  // Exchange rates
  const currencies = useMemo(() => {
    const keys = Object.keys(state.exchangeRatesToTHB);
    return keys.includes(activeProfile.baseCurrency)
      ? keys
      : [activeProfile.baseCurrency, ...keys];
  }, [state.exchangeRatesToTHB, activeProfile.baseCurrency]);

  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const [code, rate] of Object.entries(state.exchangeRatesToTHB)) {
      initial[code] = String(rate);
    }
    return initial;
  });

  const [statusNote, setStatusNote] = useState<string>('');

  const profileCategories = useMemo(() => {
    return (state.categories || []).filter(
      (c: any) => !c.profileId || c.profileId === activeProfile.id
    );
  }, [state.categories, activeProfile.id]);

  const activeParentId = useMemo(() => {
    if (
      selectedParentCatId &&
      profileCategories.some((c: any) => c.id === selectedParentCatId)
    ) {
      return selectedParentCatId;
    }
    return profileCategories[0]?.id || '';
  }, [selectedParentCatId, profileCategories]);

  const goToDeck = (idx: number, explicitDirection?: 1 | -1) => {
    const total = deckOrder.length;
    const normalized = ((idx % total) + total) % total;
    setStatusNote('');

    if (normalized === activeIndex) return;

    if (liftedDeck !== null) {
      setActiveIndex(normalized);
      setLiftedDeck(deckOrder[normalized]);
      return;
    }

    if (swingTimerRef.current !== null) {
      window.clearTimeout(swingTimerRef.current);
    }
    if (tuckTimerRef.current !== null) {
      window.clearTimeout(tuckTimerRef.current);
    }

    const rel = getRelativeDeckSlot(normalized, activeIndex, total);
    const direction: 1 | -1 = explicitDirection ?? (rel === -1 ? -1 : 1);
    const fromIdx = activeIndex;

    setDragDeltaX(0);
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
    setDeckMotion({
      fromIdx,
      toIdx: normalized,
      direction,
      phase: 'swingOut',
    });

    swingTimerRef.current = window.setTimeout(() => {
      setActiveIndex(normalized);
      setDeckMotion({
        fromIdx,
        toIdx: normalized,
        direction,
        phase: 'tuckBack',
      });
    }, 260);

    tuckTimerRef.current = window.setTimeout(() => {
      setDeckMotion(null);
    }, 780);
  };

  const openLiftForDeck = (idx: number) => {
    const total = deckOrder.length;
    const normalized = ((idx % total) + total) % total;
    setActiveIndex(normalized);
    setStatusNote('');
    setLiftedDeck(deckOrder[normalized]);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (deckMotion !== null) return;
    dragStartXRef.current = e.clientX;
    didSwipeRef.current = false;
    setIsDragging(true);
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartXRef.current === null) return;
    const delta = e.clientX - dragStartXRef.current;
    if (Math.abs(delta) > 8) {
      didSwipeRef.current = true;
    }
    setDragDeltaX(Math.max(-190, Math.min(190, delta)));
  };

  const handleStagePointerEnd = () => {
    if (!isDragging) return;
    const threshold = 44;
    const currentDelta = dragDeltaX;
    setIsDragging(false);
    setDragDeltaX(0);
    dragStartXRef.current = null;

    if (currentDelta <= -threshold) {
      goToDeck(activeIndex + 1, 1);
    } else if (currentDelta >= threshold) {
      goToDeck(activeIndex - 1, -1);
    }

    window.setTimeout(() => {
      didSwipeRef.current = false;
    }, 0);
  };

  const handleFrontCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || deckMotion !== null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ratioX = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / rect.width)
    );
    const ratioY = Math.max(
      0,
      Math.min(1, (e.clientY - rect.top) / rect.height)
    );
    setHoverTilt({
      rx: Number((-(ratioY - 0.5) * 9).toFixed(2)),
      ry: Number(((ratioX - 0.5) * 11).toFixed(2)),
      px: Math.round(ratioX * 100),
      py: Math.round(ratioY * 100),
      active: true,
    });
  };

  const handleFrontCardMouseLeave = () => {
    setHoverTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const processSquareIconFile = async (
    file: File,
    onSuccess: (dataUrl: string, name: string) => void
  ) => {
    if (!file.type.startsWith('image/')) {
      setStatusNote(
        lang === 'th'
          ? 'กรุณาเลือกไฟล์รูปภาพเท่านั้นครับ'
          : 'Please select an image file.'
      );
      return;
    }
    if (file.size > MAX_ICON_BYTES) {
      setStatusNote(
        lang === 'th'
          ? 'ขนาดไฟล์เกิน 8 MB ครับ'
          : 'File exceeds 8 MB limit.'
      );
      return;
    }
    try {
      const squareDataUrl = await cropSquareIconDataUrl(file);
      onSuccess(squareDataUrl, file.name);
    } catch {
      setStatusNote(
        lang === 'th'
          ? 'ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ครับ'
          : 'Could not process this image file.'
      );
    }
  };

  const handleSelectCatIcon = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processSquareIconFile(file, (dataUrl, fileName) => {
      setPendingIconDataUrl(dataUrl);
      setPendingIconLabel(fileName);
      setCatIconValue(dataUrl);
    });
  };

  const handleAddIconPreset = () => {
    if (!pendingIconDataUrl) return;
    setIconPresets((prev) =>
      prev.includes(pendingIconDataUrl) ? prev : [...prev, pendingIconDataUrl]
    );
    setCatIconValue(pendingIconDataUrl);
    setStatusNote(
      lang === 'th' ? 'เพิ่มไอคอนลง Preset แล้วครับ' : 'Icon added to preset.'
    );
  };

  const handleDeleteIconPreset = (url: string) => {
    setIconPresets((prev) => prev.filter((item) => item !== url));
    if (catIconValue === url) setCatIconValue('');
    if (pendingIconDataUrl === url) {
      setPendingIconDataUrl('');
      setPendingIconLabel('');
    }
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = catName.trim();
    if (!clean) return;
    addCategory({
      profileId: activeProfile.id,
      name: clean,
      type: catType,
      iconType: isImageIcon(catIconValue) ? 'custom' : 'preset',
      iconValue: catIconValue || '•',
    });
    setCatName('');
    setCatIconValue('');
    setPendingIconDataUrl('');
    setPendingIconLabel('');
    setStatusNote(
      lang === 'th' ? 'บันทึกหมวดหมู่เรียบร้อยแล้วครับ' : 'Category saved.'
    );
  };

  const startEditCat = (cat: any) => {
    setEditingCatId(cat.id);
    setEditCatName(cat.name || '');
    setEditCatType(cat.type || 'expense');
    setEditCatIconValue(cat.iconValue || '');
  };

  const handleSaveEditCat = (catId: string) => {
    const trimmed = editCatName.trim();
    if (!trimmed) return;
    if (typeof updateCategoryFn === 'function') {
      updateCategoryFn(catId, {
        name: trimmed,
        type: editCatType,
        iconType: isImageIcon(editCatIconValue) ? 'custom' : 'preset',
        iconValue: editCatIconValue || '•',
      });
    } else {
      deleteCategory(catId);
      addCategory({
        profileId: activeProfile.id,
        name: trimmed,
        type: editCatType,
        iconType: isImageIcon(editCatIconValue) ? 'custom' : 'preset',
        iconValue: editCatIconValue || '•',
      });
    }
    setEditingCatId(null);
    setStatusNote(
      lang === 'th' ? 'อัปเดตหมวดหมู่แล้วครับ' : 'Category updated.'
    );
  };

  const handleAddSubCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubCatName.trim();
    if (!trimmed || !activeParentId) return;
    const item: SubCategoryItem = {
      id: `subcat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      parentCategoryId: activeParentId,
      profileId: activeProfile.id,
      name: trimmed,
      iconValue: subIconValue || undefined,
    };
    const next = [...subCategories, item];
    setSubCategories(next);
    saveSubCategories(next);
    setNewSubCatName('');
    setSubIconValue('');
    setStatusNote(
      lang === 'th'
        ? `เพิ่มหมวดหมู่ย่อย "${trimmed}" และเชื่อมยอดคำนวณเข้าหมวดหมู่หลักแล้วครับ`
        : `Added sub-category "${trimmed}" linked to parent.`
    );
  };

  const handleDeleteSubCategory = (id: string) => {
    const next = subCategories.filter((s) => s.id !== id);
    setSubCategories(next);
    saveSubCategories(next);
  };

  const handleDeleteCategory = (id: string) => {
    deleteCategory(id);
    const next = subCategories.filter((s) => s.parentCategoryId !== id);
    setSubCategories(next);
    saveSubCategories(next);
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean) return;
    addTag(clean);
    setNewTagName('');
    setStatusNote(
      lang === 'th'
        ? `เพิ่ม Behavior Tag "#${clean}" แล้วครับ`
        : `Added behavior tag "#${clean}".`
    );
  };

  const handleSaveExchangeRate = (code: string) => {
    const val = Number(rateDrafts[code]);
    if (!Number.isFinite(val) || val <= 0) return;
    if (typeof updateExchangeRateFn === 'function') {
      updateExchangeRateFn(code, val);
    }
    setStatusNote(
      lang === 'th'
        ? `บันทึกอัตราแลกเปลี่ยน ${code} = ${val} THB แล้วครับ`
        : `Saved ${code} rate = ${val} THB.`
    );
  };

  const deckMeta: Record<
    DeckKey,
    {
      title: string;
      subtitle: string;
      summary: string;
      acrylicBg: string;
      edgeTint: string;
      frontShadow: string;
      sideShadow: string;
    }
  > = {
    categories: {
      title: 'Categories & Sub Categories',
      subtitle:
        lang === 'th'
          ? 'หมวดหมู่หลัก หมวดหมู่ย่อย อัปโหลดไอคอน 1:1 และ Preset'
          : 'Categories, sub-categories, 1:1 square icons & presets',
      summary: `${profileCategories.length} ${
        lang === 'th' ? 'หมวดหมู่' : 'categories'
      } • ${subCategories.length} ${lang === 'th' ? 'หมวดหมู่ย่อย' : 'sub'}`,
      acrylicBg:
        'radial-gradient(125% 115% at 86% 84%, rgba(167, 224, 214, 0.56) 0%, rgba(215, 241, 236, 0.42) 42%, rgba(255, 255, 255, 0.80) 100%)',
      edgeTint: 'rgba(154, 215, 205, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.78), 0 5px 0 0 rgba(125, 184, 176, 0.22), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(96, 158, 150, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.96), inset 1.5px 0 1px rgba(255, 255, 255, 0.78), inset 0 -4px 8px rgba(125, 184, 176, 0.16)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.68), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.92), inset 0 -3px 6px rgba(125, 184, 176, 0.12)',
    },
    tags: {
      title: 'Behavior Tags',
      subtitle:
        lang === 'th'
          ? 'แท็กพฤติกรรมการใช้จ่าย เช่น ซื้อแบบ Impulse หรือจำเป็น'
          : 'Spending behavior & context tags',
      summary: `${state.tags.length} ${lang === 'th' ? 'แท็ก' : 'tags'}`,
      acrylicBg:
        'radial-gradient(125% 115% at 84% 78%, rgba(246, 198, 204, 0.56) 0%, rgba(251, 226, 229, 0.44) 44%, rgba(255, 255, 255, 0.80) 100%)',
      edgeTint: 'rgba(235, 178, 186, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.78), 0 5px 0 0 rgba(214, 152, 162, 0.24), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(196, 128, 138, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.96), inset 1.5px 0 1px rgba(255, 255, 255, 0.78), inset 0 -4px 8px rgba(214, 152, 162, 0.16)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.68), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.92), inset 0 -3px 6px rgba(214, 152, 162, 0.12)',
    },
    exchange: {
      title: 'Exchange Rates',
      subtitle:
        lang === 'th'
          ? 'อัตราแลกเปลี่ยนสกุลเงินเทียบกับบาท (1 หน่วย = X THB)'
          : 'Currency exchange rates to THB (1 unit = X THB)',
      summary: `${currencies.length} ${lang === 'th' ? 'สกุลเงิน' : 'currencies'}`,
      acrylicBg:
        'radial-gradient(125% 115% at 85% 22%, rgba(208, 224, 240, 0.52) 0%, rgba(236, 242, 248, 0.46) 44%, rgba(255, 255, 255, 0.84) 100%)',
      edgeTint: 'rgba(182, 202, 222, 0.48)',
      frontShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.06), 0 4px 0 -1px rgba(255, 255, 255, 0.80), 0 5px 0 0 rgba(148, 168, 192, 0.22), 0 24px 44px -16px rgba(17, 17, 19, 0.16), 0 10px 20px -10px rgba(120, 144, 172, 0.15), inset 0 1.5px 1px rgba(255, 255, 255, 0.98), inset 1.5px 0 1px rgba(255, 255, 255, 0.82), inset 0 -4px 8px rgba(148, 168, 192, 0.15)',
      sideShadow:
        '0 0 0 1px rgba(17, 17, 19, 0.05), 0 3px 0 -1px rgba(255, 255, 255, 0.70), 0 14px 26px -14px rgba(17, 17, 19, 0.11), inset 0 1px 1px rgba(255, 255, 255, 0.94), inset 0 -3px 6px rgba(148, 168, 192, 0.12)',
    },
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#111113]/8 space-y-5">
      {/* Top Bar: Zone Title + Deck Switcher Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg text-[#111113]">
            Categories, Behavior Tags & Exchange Rates
          </h2>
          <p className="text-xs text-[#71717A]">
            {lang === 'th'
              ? 'ปัดซ้าย-ขวาหรือเลือกการ์ด แล้วแตะหรือกด + เพื่อขยาย Lift up pop up'
              : 'Swipe or select a card, then tap or press + to lift up'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {deckOrder.map((key, idx) => (
            <button
              key={key}
              type="button"
              onClick={() => goToDeck(idx)}
              className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
                activeIndex === idx
                  ? 'gf-tactile-dark'
                  : 'gf-tactile-light text-[#71717A] hover:text-[#111113]'
              }`}
            >
              {key === 'categories'
                ? 'Categories'
                : key === 'tags'
                  ? 'Behavior Tags'
                  : 'Exchange Rates'}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Thick Frosted Acrylic Card Deck */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        className="relative h-76 sm:h-80 rounded-2xl bg-[#F8F7F4]/80 ring-1 ring-[#111113]/5 flex items-center justify-center overflow-hidden select-none touch-pan-y"
      >
        {deckOrder.map((deckKey, idx) => {
          const slot = getRelativeDeckSlot(idx, activeIndex, deckOrder.length);
          const isCenter = slot === 0;
          const isSwingingOut =
            deckMotion?.phase === 'swingOut' && deckMotion.fromIdx === idx;
          const isIncomingNext =
            deckMotion?.phase === 'swingOut' && deckMotion.toIdx === idx;
          const isTuckingBack =
            deckMotion?.phase === 'tuckBack' && deckMotion.fromIdx === idx;

          const dragRatio = dragDeltaX / 190;

          let tx = `${slot * 195 + dragDeltaX * (isCenter ? 0.68 : 0.42)}px`;
          let ty = isCenter ? 0 : 8;
          let rotX = 0;
          let rotY = 0;
          let rotZ = slot * 3.2 + dragRatio * 2.4;
          let scale = isCenter
            ? 1 - Math.min(0.08, Math.abs(dragRatio) * 0.06)
            : 0.87 + Math.max(0, (slot === 1 ? -dragRatio : dragRatio) * 0.08);
          let zIndex = isCenter ? 30 : 14;
          let opacity = isCenter ? 1 : 0.9;

          if (isSwingingOut && deckMotion) {
            const d = deckMotion.direction;
            tx = `${-255 * d}px`;
            ty = -6;
            rotY = 8 * d;
            rotZ = -4.5 * d;
            scale = 0.95;
            zIndex = 42;
            opacity = 1;
          } else if (isIncomingNext && deckMotion) {
            const d = deckMotion.direction;
            tx = `${56 * d}px`;
            ty = 2;
            rotZ = 1.4 * d;
            scale = 0.97;
            zIndex = 34;
            opacity = 1;
          } else if (isCenter && !isDragging && !deckMotion) {
            tx = '0px';
            ty = hoverTilt.active ? -4 : 0;
            rotX = hoverTilt.active ? hoverTilt.rx : 0;
            rotY = hoverTilt.active ? hoverTilt.ry : 0;
            rotZ = 0;
            scale = hoverTilt.active ? 1.018 : 1;
            zIndex = 30;
            opacity = 1;
          } else if (isTuckingBack) {
            zIndex = 12;
          }

          const durationMs = isSwingingOut
            ? 280
            : isCenter && hoverTilt.active && !deckMotion
              ? 180
              : 540;

          const meta = deckMeta[deckKey];

          return (
            <div
              key={deckKey}
              onMouseMove={isCenter ? handleFrontCardMouseMove : undefined}
              onMouseLeave={isCenter ? handleFrontCardMouseLeave : undefined}
              onClick={() => {
                if (didSwipeRef.current) return;
                if (isCenter) {
                  openLiftForDeck(idx);
                } else {
                  goToDeck(idx, slot === -1 ? -1 : 1);
                }
              }}
              style={{
                background: meta.acrylicBg,
                backdropFilter: 'blur(22px) saturate(138%)',
                WebkitBackdropFilter: 'blur(22px) saturate(138%)',
                boxShadow:
                  isCenter || isSwingingOut
                    ? meta.frontShadow
                    : meta.sideShadow,
                transform: `perspective(1100px) translate3d(${tx}, ${ty}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale})`,
                opacity,
                zIndex,
                transition: isDragging
                  ? 'none'
                  : `transform ${durationMs}ms ${DECK_EASING}, opacity 420ms ${DECK_EASING}, box-shadow 420ms ${DECK_EASING}`,
                willChange: 'transform, opacity',
              }}
              className="absolute w-[84%] max-w-md h-64 rounded-[26px] p-5 sm:p-6 flex flex-col justify-between cursor-pointer overflow-hidden"
            >
              {/* ขอบสันอะคริลิคใสชั้นใน */}
              <div
                aria-hidden="true"
                style={{
                  borderColor: meta.edgeTint,
                  boxShadow:
                    'inset 0 1px 0 rgba(255,255,255,0.92), inset 0 -1px 0 rgba(255,255,255,0.55)',
                }}
                className="pointer-events-none absolute inset-[3px] rounded-[23px] border z-0"
              />

              {/* แสงสะท้อนใสตามมุม Tilt ของแผ่นอะคริลิคตอน Hover */}
              {isCenter && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: hoverTilt.active && !deckMotion ? 1 : 0,
                    background: `radial-gradient(circle 220px at ${hoverTilt.px}% ${hoverTilt.py}%, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.18) 48%, transparent 78%)`,
                    transition: `opacity 260ms ${DECK_EASING}`,
                  }}
                  className="pointer-events-none absolute inset-0 rounded-[26px] z-0"
                />
              )}

              {/* แถบแสงสันขอบด้านบนของแผ่นอะคริลิค */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white to-transparent opacity-95 z-0"
              />

              <div className="relative z-10 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#52525B]">{meta.summary}</span>
                  <span className="rounded-full bg-white/75 backdrop-blur-xs px-2.5 py-0.5 text-xs text-[#111113] ring-1 ring-white/90 shadow-2xs">
                    {isCenter
                      ? lang === 'th'
                        ? 'แตะเพื่อขยายกรอกข้อมูล'
                        : 'Tap to lift & edit'
                      : lang === 'th'
                        ? 'แตะเพื่อเลื่อนดู'
                        : 'Tap to focus'}
                  </span>
                </div>
                <h3 className="text-xl text-[#111113] pt-1">{meta.title}</h3>
                <p className="text-xs text-[#52525B] line-clamp-1">
                  {meta.subtitle}
                </p>
              </div>

              <div className="relative z-10 my-2 overflow-hidden">
                {deckKey === 'categories' && (
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-hidden">
                    {profileCategories.slice(0, 4).map((c: any) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/78 backdrop-blur-xs px-2.5 py-1 text-xs text-[#111113] ring-1 ring-white/90 shadow-2xs"
                      >
                        {renderIconBadge(
                          c.iconValue,
                          c.name,
                          'h-5 w-5 rounded-md'
                        )}
                        <span>{c.name}</span>
                        {renderCategoryKindBadge(c.type, lang)}
                      </span>
                    ))}
                  </div>
                )}

                {deckKey === 'tags' && (
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-hidden">
                    {state.tags.slice(0, 5).map((tg: any) => (
                      <TagBadgePill key={tg.id} name={tg.name} compact />
                    ))}
                  </div>
                )}

                {deckKey === 'exchange' && (
                  <div className="grid grid-cols-2 gap-2 tabular-nums">
                    {currencies.slice(0, 4).map((code) => (
                      <div
                        key={code}
                        className="rounded-2xl bg-white/72 backdrop-blur-xs px-3 py-1.5 flex items-center justify-between text-xs ring-1 ring-white/90 shadow-2xs"
                      >
                        <span className="text-[#111113]">
                          {code === 'THB' ? '฿ (THB)' : code}
                        </span>
                        <span className="text-[#52525B]">
                          {state.exchangeRatesToTHB[code] ?? 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* แถบล่าง: ปุ่ม + มุมขวาล่าง */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative z-10 flex items-center justify-end pt-1"
              >
                <button
                  type="button"
                  onClick={() => openLiftForDeck(idx)}
                  aria-label="Open lift up form"
                  className="h-10 w-10 rounded-2xl gf-tactile-dark text-lg flex items-center justify-center cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Dots */}
      <div className="flex items-center justify-center gap-2">
        {deckOrder.map((key, idx) => (
          <button
            key={key}
            type="button"
            onClick={() => goToDeck(idx)}
            aria-label={`Select ${key}`}
            style={{
              transition: `all 420ms ${DECK_EASING}`,
            }}
            className={`h-2 rounded-full cursor-pointer ${
              activeIndex === idx
                ? 'w-6 bg-[#111113]'
                : 'w-2 bg-[#111113]/20 hover:bg-[#111113]/40'
            }`}
          />
        ))}
      </div>

      {/* Lift Up Pop Up Modal */}
      {liftedDeck !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLiftedDeck(null)}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[140] flex items-center justify-center bg-[#111113]/45 backdrop-blur-xs p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                animation:
                  'liftCardUp 340ms cubic-bezier(0.16, 1, 0.3, 1) both',
              }}
              className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#111113]/12 shadow-[0_24px_64px_-16px_rgba(17,17,19,0.32)] space-y-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#111113]/8 pb-3.5">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    {deckMeta[liftedDeck].summary}
                  </span>
                  <h3 className="text-lg sm:text-xl text-[#111113] mt-0.5">
                    {deckMeta[liftedDeck].title}
                  </h3>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    {deckMeta[liftedDeck].subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setLiftedDeck(null)}
                  aria-label="Close"
                  className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#111113] flex items-center justify-center cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              {statusNote && (
                <div className="rounded-2xl bg-[#F4F8D3] px-4 py-2 text-xs text-[#111113]">
                  {statusNote}
                </div>
              )}

              {/* 1. Categories + Sub Categories (อัปโหลดรูปไอคอนเต็มกรอบ 1:1 ไม่มีสีพื้นหลัง) */}
              {liftedDeck === 'categories' && (
                <div className="space-y-4">
                  <form onSubmit={handleCreateCategory} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        placeholder={
                          lang === 'th' ? 'ชื่อหมวดหมู่' : 'Category name'
                        }
                        className="rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#111113] ring-1 ring-[#111113]/10 focus:bg-white focus:outline-none"
                      />
                      <DropdownSelect
                        value={catType}
                        onChange={(val) => setCatType(val as CategoryKind)}
                        ariaLabel="Category Type"
                        options={[
                          { value: 'expense', label: t(lang, 'expense') },
                          { value: 'income', label: t(lang, 'income') },
                          {
                            value: 'both',
                            label:
                              lang === 'th' ? 'ทั้งรายรับและรายจ่าย' : 'Both',
                          },
                        ]}
                      />
                    </div>

                    {/* โซนอัปโหลดไอคอน 1:1 เต็มพื้นที่ + Icon Presets */}
                    <div className="rounded-2xl bg-[#F7F7F6] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {renderIconBadge(
                            catIconValue || pendingIconDataUrl,
                            catName || 'Icon',
                            'h-10 w-10 rounded-xl'
                          )}
                          <div className="min-w-0">
                            <p className="text-xs text-[#111113] truncate">
                              {pendingIconLabel ||
                                (lang === 'th'
                                  ? 'ไอคอนหมวดหมู่ (ครอป 1:1 เต็มกรอบ)'
                                  : 'Category Icon (Auto 1:1 square crop)')}
                            </p>
                            <p className="text-[11px] text-[#71717A] truncate">
                              {lang === 'th'
                                ? 'อัปโหลดรูปภาพ ระบบจะจัดเต็มพื้นที่กรอบให้อัตโนมัติ'
                                : 'Upload an image to fill the icon slot'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center rounded-xl gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer">
                            {lang === 'th' ? 'อัปโหลดไอคอน' : 'Choose Icon'}
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleSelectCatIcon}
                              className="hidden"
                            />
                          </label>
                          {pendingIconDataUrl && (
                            <button
                              type="button"
                              onClick={handleAddIconPreset}
                              className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                            >
                              + Preset
                            </button>
                          )}
                        </div>
                      </div>

                      {iconPresets.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1 border-t border-[#111113]/6">
                          {iconPresets.map((url, idx) => (
                            <div
                              key={`${url.slice(0, 20)}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-[#111113]/8"
                            >
                              <button
                                type="button"
                                onClick={() => setCatIconValue(url)}
                                className={`h-8 w-8 rounded-lg overflow-hidden flex items-center justify-center cursor-pointer ${
                                  catIconValue === url
                                    ? 'ring-2 ring-[#111113]'
                                    : ''
                                }`}
                              >
                                <img
                                  src={url}
                                  alt="preset"
                                  className="h-full w-full object-cover"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteIconPreset(url)}
                                className="text-xs text-[#71717A] hover:text-[#E11D48] px-1 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end pt-0.5">
                      <button
                        type="submit"
                        className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer"
                      >
                        + {lang === 'th' ? 'บันทึกหมวดหมู่' : 'Save Category'}
                      </button>
                    </div>
                  </form>

                  {/* รายการหมวดหมู่ */}
                  <div className="space-y-2.5 pt-2 border-t border-[#111113]/8">
                    {profileCategories.map((cat: any) => {
                      const subs = subCategories.filter(
                        (s) => s.parentCategoryId === cat.id
                      );
                      const isEd = editingCatId === cat.id;
                      return (
                        <div
                          key={cat.id}
                          className="rounded-2xl bg-[#F7F7F6] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {renderIconBadge(
                                isEd ? editCatIconValue : cat.iconValue,
                                cat.name,
                                'h-9 w-9 rounded-xl'
                              )}
                              <span className="text-xs text-[#111113] truncate">
                                {cat.name}
                              </span>
                              {renderCategoryKindBadge(
                                isEd ? editCatType : cat.type,
                                lang
                              )}
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  isEd ? setEditingCatId(null) : startEditCat(cat)
                                }
                                className="rounded-lg gf-tactile-light px-3 py-1 text-xs cursor-pointer"
                              >
                                {isEd
                                  ? lang === 'th'
                                    ? 'ยกเลิก'
                                    : 'Cancel'
                                  : lang === 'th'
                                    ? 'แก้ไข'
                                    : 'Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat.id)}
                                className="text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          {isEd && (
                            <div className="rounded-xl bg-white p-3 ring-1 ring-[#111113]/10 space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={editCatName}
                                  onChange={(e) => setEditCatName(e.target.value)}
                                  className="rounded-xl bg-[#F7F7F6] px-3 py-1.5 text-xs text-[#111113]"
                                />
                                <DropdownSelect
                                  value={editCatType}
                                  onChange={(v) =>
                                    setEditCatType(v as CategoryKind)
                                  }
                                  ariaLabel="Edit Type"
                                  options={[
                                    { value: 'expense', label: t(lang, 'expense') },
                                    { value: 'income', label: t(lang, 'income') },
                                    {
                                      value: 'both',
                                      label:
                                        lang === 'th'
                                          ? 'ทั้งรายรับและรายจ่าย'
                                          : 'Both',
                                    },
                                  ]}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <label className="inline-flex items-center rounded-lg gf-tactile-light px-3 py-1 text-xs cursor-pointer">
                                  {lang === 'th'
                                    ? 'อัปโหลดไอคอนใหม่'
                                    : 'Change Icon'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = '';
                                      if (f) {
                                        void processSquareIconFile(f, (url) =>
                                          setEditCatIconValue(url)
                                        );
                                      }
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditCat(cat.id)}
                                  className="rounded-xl gf-tactile-dark px-3.5 py-1 text-xs cursor-pointer"
                                >
                                  {t(lang, 'saveBtn')}
                                </button>
                              </div>
                            </div>
                          )}

                          {subs.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pl-11">
                              {subs.map((s) => (
                                <span
                                  key={s.id}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2 py-1 text-xs text-[#111113] ring-1 ring-[#111113]/8"
                                >
                                  {renderIconBadge(
                                    s.iconValue,
                                    s.name,
                                    'h-5 w-5 rounded-md'
                                  )}
                                  <span>{s.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSubCategory(s.id)}
                                    className="text-xs text-[#71717A] hover:text-[#E11D48] cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* เพิ่ม Sub Category (อัปโหลดไอคอนย่อยเต็มพื้นที่ ไม่มีสีพื้นหลัง) */}
                  <form
                    onSubmit={handleAddSubCategory}
                    className="rounded-2xl bg-[#F7F7F6] p-3 space-y-2.5"
                  >
                    <p className="text-xs text-[#111113]">
                      {lang === 'th'
                        ? 'เพิ่ม Sub Category (เชื่อมยอดคำนวณเข้าหมวดหมู่หลัก)'
                        : 'Add Sub Category (Linked to Parent)'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <DropdownSelect
                        value={activeParentId}
                        onChange={(v) => setSelectedParentCatId(v)}
                        ariaLabel="Parent Category"
                        options={profileCategories.map((c: any) => ({
                          value: c.id,
                          label: c.name,
                        }))}
                      />
                      <input
                        type="text"
                        value={newSubCatName}
                        onChange={(e) => setNewSubCatName(e.target.value)}
                        placeholder={
                          lang === 'th'
                            ? 'ชื่อหมวดหมู่ย่อย'
                            : 'Sub-category name'
                        }
                        className="rounded-xl bg-white px-3 py-1.5 text-xs text-[#111113] ring-1 ring-[#111113]/10"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {renderIconBadge(
                          subIconValue,
                          newSubCatName || 'Sub',
                          'h-8 w-8 rounded-lg'
                        )}
                        <label className="inline-flex items-center rounded-xl gf-tactile-light px-3 py-1 text-xs cursor-pointer">
                          {lang === 'th' ? 'อัปโหลดไอคอนย่อย' : 'Sub Icon'}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) {
                                void processSquareIconFile(f, (url) =>
                                  setSubIconValue(url)
                                );
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <button
                        type="submit"
                        className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        + Sub Category
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 2. Behavior Tags Form & List (ไม่มีสีแท็กและไม่มีไอคอนรูปแท็กข้างใน) */}
              {liftedDeck === 'tags' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddTag} className="flex items-center gap-2.5">
                    <input
                      type="text"
                      required
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      placeholder={
                        lang === 'th'
                          ? 'ชื่อ Behavior tag เช่น Impulse'
                          : 'Behavior tag name e.g. Impulse'
                      }
                      className="flex-1 rounded-2xl bg-[#F7F7F6] px-3.5 py-2 text-xs text-[#111113] ring-1 ring-[#111113]/10 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer shrink-0"
                    >
                      + Save Tag
                    </button>
                  </form>

                  <div className="flex flex-wrap gap-2">
                    {state.tags.map((tg: any) => (
                      <TagBadgePill
                        key={tg.id}
                        name={tg.name}
                        onRemove={() => deleteTag(tg.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Exchange Rates Form */}
              {liftedDeck === 'exchange' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                  {currencies.map((code) => (
                    <div
                      key={code}
                      className="rounded-2xl bg-[#F7F7F6] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#111113]">
                          {code === 'THB' ? '฿ (THB)' : code}
                        </span>
                        <span className="text-[#71717A]">THB</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="number"
                          step="any"
                          min="0.0001"
                          disabled={code === 'THB'}
                          value={
                            rateDrafts[code] ??
                            String(state.exchangeRatesToTHB[code] ?? 1)
                          }
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [code]: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl bg-white px-2.5 py-1.5 text-xs text-[#111113] ring-1 ring-[#111113]/10 disabled:opacity-60"
                        />
                        {code !== 'THB' && (
                          <button
                            type="button"
                            onClick={() => handleSaveExchangeRate(code)}
                            className="rounded-xl gf-tactile-dark px-3.5 py-1.5 text-xs cursor-pointer shrink-0"
                          >
                            {t(lang, 'saveBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      <style>{`
        @keyframes liftCardUp {
          0% {
            opacity: 0;
            transform: translate3d(0, 28px, 0) scale(0.94);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </section>
  );
};