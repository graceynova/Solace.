import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SolaceLogo } from './SolaceLogo';

const WELCOME_SESSION_KEY = 'silkysolace_welcome_shown_session_v1';

const ENTER_DELAY_MS = 40;
const EXIT_START_MS = 3050; // เริ่มค่อยๆ จางออกที่วินาทีที่ 3.05
const TOTAL_DURATION_MS = 3800; // จบและเข้าหน้าเว็บหลักที่ 3.8 วินาทีพอดี
const SKIP_FADE_MS = 520;

export const WelcomeSplashModal: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return !window.sessionStorage.getItem(WELCOME_SESSION_KEY);
    } catch {
      return true;
    }
  });

  const [phase, setPhase] = useState<'enter' | 'show' | 'exit'>('enter');
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    if (!visible) return;

    try {
      window.sessionStorage.setItem(WELCOME_SESSION_KEY, '1');
    } catch {
      // ignore sessionStorage errors
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const showTimer = window.setTimeout(() => {
      setPhase('show');
    }, ENTER_DELAY_MS);

    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, EXIT_START_MS);

    const unmountTimer = window.setTimeout(() => {
      setVisible(false);
    }, TOTAL_DURATION_MS);

    timersRef.current = [showTimer, exitTimer, unmountTimer];

    return () => {
      document.body.style.overflow = prevOverflow;
      clearAllTimers();
    };
  }, [visible]);

  const handleSkipNow = () => {
    if (phase === 'exit') return;
    clearAllTimers();
    setPhase('exit');
    const skipTimer = window.setTimeout(() => {
      setVisible(false);
    }, SKIP_FADE_MS);
    timersRef.current = [skipTimer];
  };

  if (!visible || typeof document === 'undefined') return null;

  const isEntering = phase === 'enter';
  const isExiting = phase === 'exit';

  return createPortal(
    <div
      onClick={handleSkipNow}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to silkysolace."
      style={{
        opacity: isEntering ? 0 : isExiting ? 0 : 1,
        transition: isExiting
          ? 'opacity 750ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'opacity 700ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#F3F3F1]/84 backdrop-blur-xl p-6 cursor-pointer select-none"
    >
      <div
        style={{
          opacity: isEntering ? 0 : isExiting ? 0 : 1,
          transform: isEntering
            ? 'translate3d(0, 22px, 0) scale(0.95)'
            : isExiting
              ? 'translate3d(0, -10px, 0) scale(1.025)'
              : 'translate3d(0, 0, 0) scale(1)',
          filter: isExiting ? 'blur(4px)' : 'blur(0px)',
          transition: isExiting
            ? 'transform 750ms cubic-bezier(0.22, 1, 0.36, 1), opacity 700ms cubic-bezier(0.22, 1, 0.36, 1), filter 700ms ease'
            : 'transform 900ms cubic-bezier(0.16, 1, 0.3, 1), opacity 820ms cubic-bezier(0.16, 1, 0.3, 1), filter 700ms ease',
        }}
        className="w-full max-w-sm rounded-[36px] bg-white/86 backdrop-blur-2xl ring-1 ring-[#18181B]/10 shadow-[0_28px_70px_-20px_rgba(24,24,27,0.22)] px-8 py-11 flex flex-col items-center text-center gap-5"
      >
        {/* Single S Calligraphic Monogram Icon */}
        <div
          style={{
            opacity: isEntering ? 0 : 1,
            transform: isEntering ? 'translate3d(0, 10px, 0) scale(0.88)' : 'translate3d(0, 0, 0) scale(1)',
            transition:
              'transform 960ms cubic-bezier(0.16, 1, 0.3, 1), opacity 860ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="text-[#18181B]"
        >
          <div
            style={{
              animation:
                phase === 'show'
                  ? 'ssMonogramBreathe 3.2s ease-in-out infinite'
                  : 'none',
            }}
          >
            <SolaceLogo variant="monogram" size="xl" />
          </div>
        </div>

        {/* Welcome to silkysolace. in PP Editorial New */}
        <div
          style={{
            opacity: isEntering ? 0 : 1,
            transform: isEntering ? 'translate3d(0, 14px, 0)' : 'translate3d(0, 0, 0)',
            transition:
              'transform 920ms cubic-bezier(0.16, 1, 0.3, 1) 160ms, opacity 860ms cubic-bezier(0.16, 1, 0.3, 1) 160ms',
          }}
          className="space-y-1.5"
        >
          <p
            style={{
              fontFamily:
                '"PP Editorial New", "PPEditorialNew-Ultralight", Georgia, serif',
              fontWeight: 200,
            }}
            className="text-xl sm:text-2xl tracking-[-0.01em] text-[#52525B] leading-tight"
          >
            Welcome to
          </p>
          <h1
            style={{
              fontFamily:
                '"PP Editorial New", "PPEditorialNew-Italic", Georgia, serif',
              fontStyle: 'italic',
              fontWeight: 400,
            }}
            className="text-4xl sm:text-[42px] tracking-[-0.02em] text-[#18181B] leading-none"
          >
            silkysolace.
          </h1>
        </div>

        {/* Minimal Silky Loading Progress Hairline */}
        <div
          style={{
            opacity: isEntering ? 0 : 1,
            transition: 'opacity 700ms ease 260ms',
          }}
          className="w-24 h-[2px] rounded-full bg-[#18181B]/10 overflow-hidden mt-1"
        >
          <div
            style={{
              animation:
                'ssWelcomeProgress 3.05s cubic-bezier(0.25, 0.8, 0.25, 1) forwards',
            }}
            className="h-full bg-[#18181B] rounded-full"
          />
        </div>
      </div>

      <style>{`
        @font-face {
          font-family: "PP Editorial New";
          src: url("/fonts/editorial-new/PPEditorialNew-Ultralight.otf") format("opentype");
          font-weight: 200;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: "PP Editorial New";
          src: url("/fonts/editorial-new/PPEditorialNew-UltralightItalic.otf") format("opentype");
          font-weight: 200;
          font-style: italic;
          font-display: swap;
        }
        @font-face {
          font-family: "PP Editorial New";
          src: url("/fonts/editorial-new/PPEditorialNew-Regular.otf") format("opentype");
          font-weight: 400;
          font-style: normal;
          font-display: swap;
        }
        @font-face {
          font-family: "PP Editorial New";
          src: url("/fonts/editorial-new/PPEditorialNew-Italic.otf") format("opentype");
          font-weight: 400;
          font-style: italic;
          font-display: swap;
        }

        @keyframes ssWelcomeProgress {
          0% {
            width: 0%;
          }
          100% {
            width: 100%;
          }
        }

        @keyframes ssMonogramBreathe {
          0%, 100% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          50% {
            transform: translate3d(0, -3px, 0) scale(1.02);
          }
        }
      `}</style>
    </div>,
    document.body
  );
};