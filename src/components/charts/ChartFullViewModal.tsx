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

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 3.0;

function clampZoom(val: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(val.toFixed(3))));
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
  const [isInteracting, setIsInteracting] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    origPanX: number;
    origPanY: number;
  }>({
    active: false,
    startDist: 0,
    startZoom: 1,
    startMidX: 0,
    startMidY: 0,
    origPanX: 0,
    origPanY: 0,
  });

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };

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

  // 2-Finger Pinch-to-Zoom (Touch) + 2-Finger Trackpad Zoom (Wheel / Safari Gesture)
  useEffect(() => {
    if (!open) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        dragRef.current.active = false;
        const [t1, t2] = [e.touches[0], e.touches[1]];
        pinchRef.current = {
          active: true,
          startDist: Math.max(10, getTouchDist(t1, t2)),
          startZoom: zoomRef.current,
          startMidX: (t1.clientX + t2.clientX) / 2,
          startMidY: (t1.clientY + t2.clientY) / 2,
          origPanX: panRef.current.x,
          origPanY: panRef.current.y,
        };
        setIsInteracting(true);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchRef.current.active) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = getTouchDist(t1, t2);
        const ratio = dist / pinchRef.current.startDist;
        const nextZoom = clampZoom(pinchRef.current.startZoom * ratio);

        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const dx = midX - pinchRef.current.startMidX;
        const dy = midY - pinchRef.current.startMidY;

        setZoom(nextZoom);
        setPan({
          x: pinchRef.current.origPanX + dx,
          y: pinchRef.current.origPanY + dy,
        });
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchRef.current.active) {
        pinchRef.current.active = false;
        setIsInteracting(false);
      }
    };

    // Trackpad 2-Finger Pinch (ctrlKey=true) & Wheel Zoom on Desktop
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey) {
        // Trackpad 2-finger pinch on Mac/Windows
        const deltaScale = -e.deltaY * 0.012;
        setZoom((z) => clampZoom(z * (1 + deltaScale)));
      } else if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        // Trackpad 2-finger vertical zoom or mouse wheel zoom
        const deltaScale = -e.deltaY * 0.0028;
        setZoom((z) => clampZoom(z * (1 + deltaScale)));
      } else {
        // Trackpad 2-finger horizontal pan
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y,
        }));
      }
    };

    // Safari Desktop Trackpad Gesture Events fallback
    let gestureStartZoom = 1;
    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = zoomRef.current;
      setIsInteracting(true);
    };
    const handleGestureChange = (e: Event) => {
      e.preventDefault();
      const scale = (e as unknown as { scale?: number }).scale;
      if (typeof scale === 'number' && Number.isFinite(scale)) {
        setZoom(clampZoom(gestureStartZoom * scale));
      }
    };
    const handleGestureEnd = () => {
      setIsInteracting(false);
    };

    stageEl.addEventListener('touchstart', handleTouchStart, {
      passive: false,
    });
    stageEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    stageEl.addEventListener('touchend', handleTouchEnd);
    stageEl.addEventListener('touchcancel', handleTouchEnd);
    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    stageEl.addEventListener('gesturestart', handleGestureStart, {
      passive: false,
    } as AddEventListenerOptions);
    stageEl.addEventListener('gesturechange', handleGestureChange, {
      passive: false,
    } as AddEventListenerOptions);
    stageEl.addEventListener('gestureend', handleGestureEnd);

    return () => {
      stageEl.removeEventListener('touchstart', handleTouchStart);
      stageEl.removeEventListener('touchmove', handleTouchMove);
      stageEl.removeEventListener('touchend', handleTouchEnd);
      stageEl.removeEventListener('touchcancel', handleTouchEnd);
      stageEl.removeEventListener('wheel', handleWheel);
      stageEl.removeEventListener('gesturestart', handleGestureStart);
      stageEl.removeEventListener('gesturechange', handleGestureChange);
      stageEl.removeEventListener('gestureend', handleGestureEnd);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    onSelectInspectId?.(null);
  };

  // 1 นิ้วแตะพื้นที่ว่างเพื่อเลื่อนตำแหน่งหน้าจอ (ถ้า 3D Pie รับการแตะโดนตัวพายไปแล้ว จะ stopPropagation ไม่เข้ามาที่นี่)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current.active) return;
    if ((e.target as HTMLElement).closest('button, input, label, select')) {
      return;
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setIsInteracting(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current.active) return;
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) {
      return;
    }
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    dragRef.current.pointerId = null;
    if (!pinchRef.current.active) {
      setIsInteracting(false);
    }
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
        className="w-full h-[100dvh] sm:h-[90dvh] sm:max-w-4xl rounded-none sm:rounded-[30px] bg-white sm:bg-[#F7F7F6] sm:ring-1 sm:ring-[#18181B]/12 sm:shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Bar: Title + Zoom % + Reset + Close */}
        <div className="shrink-0 bg-white px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base text-[#18181B] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-[#71717A] truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="rounded-full bg-[#F7F7F6] px-2.5 py-1 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 tabular-nums whitespace-nowrap">
              {Math.round(zoom * 100)}%
            </span>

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

        {/* Interactive Pinch-Zoom & Pan Stage (ไม่มีกรอบ Card ซ้อนบนมือถือ) */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex-1 min-h-0 overflow-hidden relative flex items-center justify-center p-0 sm:p-5 bg-white sm:bg-[#F7F7F6] touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isInteracting
                ? 'none'
                : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="w-full max-w-3xl px-2 sm:px-0"
          >
            {children}
          </div>
        </div>

        {/* Bottom Tap-to-Inspect Bar */}
        {inspectItems.length > 0 && (
          <div className="shrink-0 bg-white border-t border-[#18181B]/8 px-4 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] space-y-2.5">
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
                  ? 'ใช้ 2 นิ้วซูม · ลากพื้นที่ว่างเพื่อเลื่อนดู · แตะเพื่อดูรายละเอียด'
                  : 'Pinch with 2 fingers to zoom · Drag empty space to pan · Tap to inspect'}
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