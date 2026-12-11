import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BehaviorTag, LanguageCode } from '../types/finance';

export interface TransactionTagPickerModalProps {
  open: boolean;
  tags: BehaviorTag[];
  selectedTagIds: string[];
  lang: LanguageCode;
  onToggleTag: (tagId: string) => void;
  onClearTags?: () => void;
  onAddTag: (name: string) => void;
  onClose: () => void;
}

export const TransactionTagPickerModal: React.FC<
  TransactionTagPickerModalProps
> = ({
  open,
  tags,
  selectedTagIds,
  lang,
  onToggleTag,
  onClearTags,
  onAddTag,
  onClose,
}) => {
  const [addPopupOpen, setAddPopupOpen] = useState<boolean>(false);
  const [newTagName, setNewTagName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setAddPopupOpen(false);
    setNewTagName('');
    setErrorMsg('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addPopupOpen) {
          setAddPopupOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, addPopupOpen, onClose]);

  if (!open) return null;

  const handleSubmitNewTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean) {
      setErrorMsg(
        lang === 'th' ? 'กรุณากรอกชื่อแท็ก' : 'Please enter a tag name'
      );
      return;
    }

    const exists = tags.some(
      (t) => t.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (exists) {
      setErrorMsg(
        lang === 'th' ? 'มีแท็กนี้อยู่แล้ว' : 'This tag already exists'
      );
      return;
    }

    onAddTag(clean);
    setNewTagName('');
    setErrorMsg('');
    setAddPopupOpen(false);
  };

  return createPortal(
    <>
      <div
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'th' ? 'เลือกแท็กพฤติกรรม' : 'Select Tags'}
        className="fixed inset-0 z-[170] flex items-end md:items-center justify-center bg-black/35 backdrop-blur-xs p-0 md:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            animation:
              'tagPickerSlideUp 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          className="w-full max-h-[82dvh] md:max-w-md rounded-t-[30px] md:rounded-[30px] bg-white ring-1 ring-[#18181B]/10 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-xs text-[#18181B] flex items-center justify-center cursor-pointer shrink-0 transition"
            >
              ✕
            </button>

            <div className="text-center min-w-0">
              <h3 className="text-base text-[#18181B] tracking-tight truncate">
                {lang === 'th' ? 'แท็กพฤติกรรม' : 'Tags'}
              </h3>
              <p className="text-[11px] text-[#71717A] tabular-nums">
                {selectedTagIds.length > 0
                  ? lang === 'th'
                    ? `เลือกแล้ว ${selectedTagIds.length} แท็ก`
                    : `${selectedTagIds.length} selected`
                  : lang === 'th'
                    ? 'เลือกได้มากกว่า 1 แท็ก'
                    : 'Select one or more tags'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setNewTagName('');
                setErrorMsg('');
                setAddPopupOpen(true);
              }}
              aria-label={lang === 'th' ? 'เพิ่มแท็กใหม่' : 'Add a tag'}
              title={lang === 'th' ? 'เพิ่มแท็กใหม่' : 'Add a tag'}
              className="h-8 w-8 rounded-full bg-[#18181B] hover:opacity-90 text-white flex items-center justify-center text-base leading-none cursor-pointer shrink-0 transition"
            >
              +
            </button>
          </div>

          {/* Tag List */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
            {tags.length === 0 ? (
              <div className="rounded-2xl bg-[#F7F7F6] py-8 px-4 text-center space-y-2.5">
                <p className="text-xs text-[#71717A]">
                  {lang === 'th'
                    ? 'ยังไม่มีแท็กพฤติกรรมในโปรไฟล์นี้'
                    : 'No tags in this profile yet'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNewTagName('');
                    setErrorMsg('');
                    setAddPopupOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#18181B] text-white px-3.5 py-1.5 text-xs cursor-pointer hover:opacity-90 transition"
                >
                  <span>+</span>
                  <span>
                    {lang === 'th' ? 'เพิ่มแท็กแรก' : 'Add first tag'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {tags.map((tg) => {
                  const isSelected = selectedTagIds.includes(tg.id);
                  return (
                    <button
                      key={tg.id}
                      type="button"
                      onClick={() => onToggleTag(tg.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs transition cursor-pointer select-none ${
                        isSelected
                          ? 'bg-[#18181B] text-white shadow-2xs'
                          : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/10'
                      }`}
                    >
                      <span>#{tg.name}</span>
                      {isSelected && (
                        <span className="text-[10px] leading-none">✓</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 p-4 pt-2.5 border-t border-[#18181B]/8 bg-white flex items-center justify-between gap-2">
            {selectedTagIds.length > 0 && onClearTags ? (
              <button
                type="button"
                onClick={onClearTags}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3.5 py-2.5 text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer transition"
              >
                {lang === 'th' ? 'ล้างที่เลือก' : 'Clear'}
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-[#18181B] hover:opacity-90 text-white px-5 py-2.5 text-xs cursor-pointer transition"
            >
              {lang === 'th' ? 'เสร็จสิ้น' : 'Done'}
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Popup: Add a tag */}
      {addPopupOpen && (
        <div
          onClick={() => setAddPopupOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'th' ? 'เพิ่มแท็กใหม่' : 'Add a tag'}
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
        >
          <form
            onSubmit={handleSubmitNewTag}
            onClick={(e) => e.stopPropagation()}
            style={{
              animation:
                'tagPickerSlideUp 180ms cubic-bezier(0.22, 1, 0.36, 1) both',
            }}
            className="w-full max-w-xs rounded-[28px] bg-white p-5 ring-1 ring-[#18181B]/10 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm text-[#18181B]">
                {lang === 'th' ? 'เพิ่มแท็กใหม่' : 'Add a tag'}
              </h4>
              <button
                type="button"
                onClick={() => setAddPopupOpen(false)}
                aria-label="Close"
                className="h-7 w-7 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[11px] text-[#18181B] flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[#71717A]">
                  #
                </span>
                <input
                  type="text"
                  autoFocus
                  value={newTagName}
                  onChange={(e) => {
                    setNewTagName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={
                    lang === 'th'
                      ? 'เช่น Impulse, จำเป็น, ท่องเที่ยว...'
                      : 'e.g. Impulse, Essential...'
                  }
                  className="w-full rounded-2xl bg-[#F7F7F6] pl-7 pr-3.5 py-2.5 text-sm text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p className="text-[11px] text-[#E11D48] px-1">{errorMsg}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddPopupOpen(false)}
                className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] py-2.5 text-xs text-[#52525B] cursor-pointer transition"
              >
                {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="rounded-2xl bg-[#18181B] hover:opacity-90 text-white py-2.5 text-xs cursor-pointer transition"
              >
                {lang === 'th' ? 'บันทึก' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      <style>{`
        @keyframes tagPickerSlideUp {
          0% {
            opacity: 0;
            transform: translate3d(0, 14px, 0) scale(0.98);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
          }
        }
      `}</style>
    </>,
    document.body
  );
};

export default TransactionTagPickerModal;