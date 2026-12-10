import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LanguageCode } from '../../types/finance';

export interface ChartInspectItem {
  id: string;
  label: string;
  valueText: string;
  subText?: string;
  color?: string;
}

export interface ChartFullViewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  lang: LanguageCode;
  inspectItems?: ChartInspectItem[];
  selectedInspectId?: string | null;
  onSelectInspectId?: (id: string | null) => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const ChartFullViewModal: React.FC<ChartFullViewModalProps> = ({
  open,
  title,
  subtitle,
  lang,
  inspectItems = [],
  selectedInspectId = null,
  onSelectInspectId,
  onClose,
  children,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
  });

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const stepZoom = (delta: number) => {
    setZoom((z) => {
      const next = Math.max(0.75, Math.min(2.6, Number((z + delta).toFixed(2))));
      if (next <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    onSelectInspectId?.(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, label, select')) {
      return;
    }
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) {
      dragRef.current.moved = true;
    }
    setPan({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const activeInspect =
    inspectItems.find((item) => item.id === selectedInspectId) || null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[9990] bg-black/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] sm:h-[90dvh] sm:max-w-4xl rounded-none sm:rounded-[30px] bg-[#F7F7F6] ring-1 ring-[#18181B]/12 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Bar: Title + Zoom Controls + Reset + Close */}
        <div className="shrink-0 bg-white px-4 py-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base text-[#18181B] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-[#71717A] truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Zoom Controls */}
            <div className="inline-flex items-center rounded-2xl bg-[#F7F7F6] p-0.5 ring-1 ring-[#18181B]/10 tabular-nums">
              <button
                type="button"
                onClick={() => stepZoom(-0.25)}
                aria-label="Zoom out"
                className="h-7 w-7 rounded-xl hover:bg-white text-xs text-[#18181B] flex items-center justify-center cursor-pointer transition"
              >
                −
              </button>
              <span className="px-2 text-[11px] text-[#18181B] whitespace-nowrap">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => stepZoom(0.25)}
                aria-label="Zoom in"
                className="h-7 w-7 rounded-xl hover:bg-white text-xs text-[#18181B] flex items-center justify-center cursor-pointer transition"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={resetView}
              className="rounded-2xl bg-[#F7F7F6] hover:bg-[#EFEFEE] px-2.5 py-1.5 text-[11px] text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer whitespace-nowrap"
            >
              {lang === 'th' ? 'รีเซ็ต' : 'Reset'}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close full view"
              className="h-8 w-8 rounded-full bg-[#18181B] text-white text-xs flex items-center justify-center cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Interactive Zoom & Pan Stage */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex-1 min-h-0 overflow-hidden relative flex items-center justify-center p-3 sm:p-5 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: dragRef.current.active
                ? 'none'
                : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="w-full max-w-3xl"
          >
            {children}
          </div>
        </div>

        {/* Bottom Tap-to-Inspect Drawer / Pills for Mobile & iPad */}
        {inspectItems.length > 0 && (
          <div className="shrink-0 bg-white border-t border-[#18181B]/8 px-4 py-3 space-y-2.5">
            {activeInspect ? (
              <div className="rounded-2xl bg-[#F7F7F6] px-4 py-2.5 ring-1 ring-[#18181B]/10 flex items-center justify-between gap-3 tabular-nums">
                <div className="flex items-center gap-2.5 min-w-0">
                  {activeInspect.color && (
                    <span
                      style={{ backgroundColor: activeInspect.color }}
                      className="h-3 w-3 rounded-full shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs text-[#18181B] truncate">
                      {activeInspect.label}
                    </p>
                    {activeInspect.subText && (
                      <p className="text-[11px] text-[#71717A] truncate">
                        {activeInspect.subText}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-sm text-[#18181B]">
                    {activeInspect.valueText}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectInspectId?.(null)}
                    className="h-6 w-6 rounded-full bg-white text-[10px] text-[#71717A] hover:text-[#18181B] flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#71717A]">
                {lang === 'th'
                  ? 'แตะชิ้นส่วน/จุดข้อมูลบนกราฟ หรือเลือกด้านล่างเพื่อดูรายละเอียด'
                  : 'Tap a chart element or pick below to inspect details'}
              </p>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar tabular-nums">
              {inspectItems.map((it) => {
                const isSel = selectedInspectId === it.id;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() =>
                      onSelectInspectId?.(isSel ? null : it.id)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] transition cursor-pointer shrink-0 whitespace-nowrap ${
                      isSel
                        ? 'bg-[#18181B] text-white'
                        : 'bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[#18181B] ring-1 ring-[#18181B]/8'
                    }`}
                  >
                    {it.color && (
                      <span
                        style={{ backgroundColor: it.color }}
                        className="h-2 w-2 rounded-full shrink-0"
                      />
                    )}
                    <span className="truncate max-w-[110px]">{it.label}</span>
                    <span className={isSel ? 'text-white/80' : 'text-[#71717A]'}>
                      {it.valueText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};