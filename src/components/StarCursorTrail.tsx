import React, { useEffect, useRef, useState } from 'react';

interface TrailParticle {
  id: number;
  kind: 'star' | 'heart';
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  size: number;
  rotation: number;
  vRot: number;
  candidates: string[];
  fallbackColor: string;
  opacity: number;
  createdAt: number;
  lifeMs: number;
}

interface ClickRipple {
  id: number;
  x: number;
  y: number;
  createdAt: number;
  lifeMs: number;
}

const STAR_ASSETS: Array<{ candidates: string[]; color: string }> = [
  {
    candidates: [
      '/cursor-fx/yellow-star.png',
      '/cursor-fx/yellow-star.PNG',
      '/cursor-fx/yellow-star.jpg',
    ],
    color: '#FDE047',
  },
  {
    candidates: [
      '/cursor-fx/light-blue-star.png',
      '/cursor-fx/light-blue-star.PNG',
      '/cursor-fx/light-blue-star.jpg',
    ],
    color: '#7DD3FC',
  },
  {
    candidates: [
      '/cursor-fx/purple-star.png',
      '/cursor-fx/purple-star.PNG',
      '/cursor-fx/purple-star.jpg',
    ],
    color: '#C084FC',
  },
];

const HEART_ASSETS: Array<{ candidates: string[]; color: string }> = [
  {
    candidates: [
      '/cursor-fx/pink-heart.png',
      '/cursor-fx/pink-heart.PNG',
      '/cursor-fx/pink-heart.jpg',
    ],
    color: '#F472B6',
  },
  {
    candidates: [
      '/cursor-fx/blue-heart.png',
      '/cursor-fx/blue-heart.PNG',
      '/cursor-fx/blue-heart.jpg',
    ],
    color: '#60A5FA',
  },
];

const ParticleImage: React.FC<{ particle: TrailParticle }> = ({ particle }) => {
  const [candidateIdx, setCandidateIdx] = useState<number>(0);
  const [exhausted, setExhausted] = useState<boolean>(false);

  const currentSrc = particle.candidates[candidateIdx];

  const handleError = () => {
    if (candidateIdx + 1 < particle.candidates.length) {
      setCandidateIdx((prev) => prev + 1);
    } else {
      setExhausted(true);
    }
  };

  if (exhausted || !currentSrc) {
    return (
      <span
        style={{ backgroundColor: particle.fallbackColor }}
        className="w-full h-full rounded-full flex items-center justify-center text-xs text-white shadow-xs"
      >
        {particle.kind === 'star' ? '★' : '♥'}
      </span>
    );
  }

  return (
    <img
      src={currentSrc}
      alt=""
      draggable={false}
      onError={handleError}
      className="w-full h-full object-contain drop-shadow-[0_6px_12px_rgba(24,24,27,0.16)]"
    />
  );
};

export const StarCursorTrail: React.FC = () => {
  const [enabled, setEnabled] = useState<boolean>(false);
  const [visible, setVisible] = useState<boolean>(false);
  const [isPointer, setIsPointer] = useState<boolean>(false);
  const [isDown, setIsDown] = useState<boolean>(false);
  const [particles, setParticles] = useState<TrailParticle[]>([]);
  const [ripples, setRipples] = useState<ClickRipple[]>([]);

  const cursorRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef<{ x: number; y: number }>({ x: -100, y: -100 });
  const isPointerRef = useRef<boolean>(false);
  const isDownRef = useRef<boolean>(false);
  const particlesRef = useRef<TrailParticle[]>([]);
  const ripplesRef = useRef<ClickRipple[]>([]);
  const nextIdRef = useRef<number>(1);
  const lastSpawnTimeRef = useRef<number>(0);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer =
      window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    const reducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setEnabled(Boolean(finePointer && !reducedMotion));
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-custom-cursor-hide', 'true');
    styleEl.textContent = `
      html, body, *, *::before, *::after {
        cursor: none !important;
      }
    `;
    document.head.appendChild(styleEl);

    const applyCursorTransform = () => {
      if (!cursorRef.current) return;
      const { x, y } = posRef.current;
      const scale = isDownRef.current ? 0.88 : isPointerRef.current ? 1.08 : 1;
      cursorRef.current.style.transform = `translate3d(${x.toFixed(
        1
      )}px, ${y.toFixed(1)}px, 0) scale(${scale})`;
    };

    const spawnStar = (x: number, y: number) => {
      const asset =
        STAR_ASSETS[Math.floor(Math.random() * STAR_ASSETS.length)];
      const id = nextIdRef.current++;
      particlesRef.current.push({
        id,
        kind: 'star',
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 0.85,
        vy: 0.5 + Math.random() * 0.75,
        gravity: 0.048,
        size: 16 + Math.random() * 8,
        rotation: (Math.random() - 0.5) * 32,
        vRot: (Math.random() - 0.5) * 2.4,
        candidates: asset.candidates,
        fallbackColor: asset.color,
        opacity: 0.98,
        createdAt: performance.now(),
        lifeMs: 860 + Math.random() * 220,
      });
      if (particlesRef.current.length > 90) {
        particlesRef.current = particlesRef.current.slice(-90);
      }
    };

    const spawnRippleOnClick = (x: number, y: number) => {
      const now = performance.now();
      const id = nextIdRef.current++;
      ripplesRef.current.push({
        id,
        x,
        y,
        createdAt: now,
        lifeMs: 380,
      });
      if (ripplesRef.current.length > 24) {
        ripplesRef.current = ripplesRef.current.slice(-24);
      }
    };

    const spawnHeartsOnClick = (x: number, y: number) => {
      const burstCount = 4;
      for (let i = 0; i < burstCount; i++) {
        const asset = HEART_ASSETS[i % HEART_ASSETS.length];
        const angle = -Math.PI * 0.85 + (i / (burstCount - 1)) * Math.PI * 0.7;
        const speed = 2.6 + Math.random() * 1.9;
        const id = nextIdRef.current++;

        const baseHeartSize = (28 + Math.random() * 12) * 1.5;

        particlesRef.current.push({
          id,
          kind: 'heart',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.4,
          gravity: 0.14,
          size: baseHeartSize,
          rotation: (Math.random() - 0.5) * 24,
          vRot: (Math.random() - 0.5) * 4,
          candidates: asset.candidates,
          fallbackColor: asset.color,
          opacity: 1,
          createdAt: performance.now(),
          lifeMs: 850 + Math.random() * 200,
        });
      }
    };

    const updateCursorFromPointer = (
      clientX: number,
      clientY: number,
      rawTarget: EventTarget | null,
      withTrail: boolean
    ) => {
      if (clientX < 0 || clientY < 0) return;
      posRef.current = { x: clientX, y: clientY };
      setVisible(true);

      const target = rawTarget instanceof HTMLElement ? rawTarget : null;
      const clickable = Boolean(
        target &&
          target.closest(
            'button, a, [role="button"], input, select, textarea, label, [data-clickable="true"]'
          )
      );
      if (clickable !== isPointerRef.current) {
        isPointerRef.current = clickable;
        setIsPointer(clickable);
      }
      applyCursorTransform();

      if (!withTrail) return;
      const now = performance.now();
      const prev = lastPosRef.current;
      const dist = prev ? Math.hypot(clientX - prev.x, clientY - prev.y) : 999;

      if (dist > 16 && now - lastSpawnTimeRef.current > 40) {
        lastSpawnTimeRef.current = now;
        lastPosRef.current = { x: clientX, y: clientY };
        spawnStar(clientX, clientY);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      updateCursorFromPointer(e.clientX, e.clientY, e.target, true);
    };

    const handlePointerMove = (e: PointerEvent) => {
      updateCursorFromPointer(e.clientX, e.clientY, e.target, false);
    };

    const handleMouseDown = (e: MouseEvent) => {
      updateCursorFromPointer(e.clientX, e.clientY, e.target, false);
      isDownRef.current = true;
      setIsDown(true);
      applyCursorTransform();
      spawnRippleOnClick(e.clientX, e.clientY);
      spawnHeartsOnClick(e.clientX, e.clientY);
    };

    const handleMouseUp = (e: MouseEvent) => {
      updateCursorFromPointer(e.clientX, e.clientY, e.target, false);
      isDownRef.current = false;
      setIsDown(false);
      applyCursorTransform();
    };

    const handleMouseEnter = (e: MouseEvent) => {
      updateCursorFromPointer(e.clientX, e.clientY, e.target, false);
    };

    const handleMouseLeave = () => {
      setVisible(false);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('pointermove', handlePointerMove, {
      passive: true,
    });
    window.addEventListener('mousedown', handleMouseDown, { passive: true });
    window.addEventListener('mouseup', handleMouseUp, { passive: true });
    document.addEventListener('mouseenter', handleMouseEnter);
    document.addEventListener('mouseleave', handleMouseLeave);

    const tick = (now: number) => {
      const aliveParticles: TrailParticle[] = [];
      for (const p of particlesRef.current) {
        const elapsed = now - p.createdAt;
        if (elapsed >= p.lifeMs) continue;

        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.rotation += p.vRot;

        const progress = elapsed / p.lifeMs;
        p.opacity = Math.max(0, 1 - Math.pow(progress, 1.35));
        aliveParticles.push(p);
      }

      const aliveRipples: ClickRipple[] = [];
      for (const r of ripplesRef.current) {
        const elapsed = now - r.createdAt;
        if (elapsed >= r.lifeMs) continue;
        aliveRipples.push(r);
      }

      particlesRef.current = aliveParticles;
      ripplesRef.current = aliveRipples;
      setParticles([...aliveParticles]);
      setRipples([...aliveRipples]);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mouseenter', handleMouseEnter);
      document.removeEventListener('mouseleave', handleMouseLeave);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
    };
  }, [enabled]);

  if (!enabled) return null;

  const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;

  return (
    <div
      style={{ zIndex: 2147483647 }}
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {ripples.map((r) => {
        const progress = Math.min(
          1,
          Math.max(0, (nowPerf - r.createdAt) / r.lifeMs)
        );
        const easeOut = 1 - Math.pow(1 - progress, 2.6);
        const scale = 0.25 + easeOut * 2.55;
        const opacity = Math.max(0, 1 - Math.pow(progress, 1.5));
        const fillAlpha = Math.max(0, 0.9 - progress * 1.4);
        const borderWidth = Math.max(1.2, 5.5 * (1 - progress * 0.78));
        const rippleSize = 36;

        return (
          <div
            key={r.id}
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              width: `${rippleSize}px`,
              height: `${rippleSize}px`,
              borderRadius: '9999px',
              backgroundColor: `rgba(227, 239, 38, ${fillAlpha.toFixed(3)})`,
              border: `${borderWidth.toFixed(2)}px solid #E3EF26`,
              opacity,
              transform: `translate3d(${(r.x - rippleSize / 2).toFixed(
                1
              )}px, ${(r.y - rippleSize / 2).toFixed(1)}px, 0) scale(${scale.toFixed(
                3
              )})`,
              willChange: 'transform, opacity',
            }}
          />
        );
      })}

      {particles.map((p) => (
        <div
          key={p.id}
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            width: `${p.size}px`,
            height: `${p.size}px`,
            opacity: p.opacity,
            transform: `translate3d(${(p.x - p.size / 2).toFixed(1)}px, ${(
              p.y - p.size / 2
            ).toFixed(1)}px, 0) rotate(${p.rotation.toFixed(1)}deg) scale(${
              p.kind === 'heart'
                ? (0.9 + (1 - p.opacity) * 0.2).toFixed(2)
                : '1'
            })`,
            willChange: 'transform, opacity',
          }}
        >
          <ParticleImage particle={p} />
        </div>
      ))}

      <div
        ref={cursorRef}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          opacity: visible ? 1 : 0,
          transform: 'translate3d(-100px, -100px, 0) scale(1)',
          willChange: 'transform',
        }}
      >
        {isPointer ? (
          <svg
            width="24"
            height="26"
            viewBox="0 0 24 26"
            className="-translate-x-1.5 -translate-y-0.5 drop-shadow-[0_4px_10px_rgba(24,24,27,0.22)]"
          >
            <path
              d="M8.5 2C7.4 2 6.5 2.9 6.5 4V13.2L4.6 11.4C3.8 10.6 2.5 10.6 1.7 11.4C0.9 12.2 0.9 13.5 1.7 14.3L7.4 20.4C8.5 21.6 10.1 22.3 11.8 22.3H15.5C18.5 22.3 21 19.8 21 16.8V10.5C21 9.4 20.1 8.5 19 8.5C18.4 8.5 17.9 8.8 17.5 9.2C17.2 8.2 16.3 7.5 15.2 7.5C14.6 7.5 14 7.8 13.6 8.2C13.2 7.3 12.3 6.8 11.3 6.8C10.9 6.8 10.7 6.9 10.5 7V4C10.5 2.9 9.6 2 8.5 2Z"
              fill="#18181B"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg
            width="22"
            height="24"
            viewBox="0 0 22 24"
            className="-translate-x-0.5 -translate-y-0.5 drop-shadow-[0_4px_10px_rgba(24,24,27,0.2)]"
          >
            <path
              d="M3 2.5L18.5 13.2L11.5 14.8L15.2 21.2L12.2 22.8L8.5 16.2L3 20.5V2.5Z"
              fill="#18181B"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
};