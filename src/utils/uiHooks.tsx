import React, { useEffect, useRef, useState } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Detects when the Android/iOS software keyboard is open using VisualViewport
 * so fixed bottom bars do not overlap inputs while typing.
 */
export function useKeyboardOpen(): boolean {
  const [kbOpen, setKbOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let baselineHeight = Math.max(window.innerHeight, vv.height);

    const check = () => {
      if (vv.height > baselineHeight) baselineHeight = vv.height;
      const ratio = vv.height / baselineHeight;
      const activeTag = document.activeElement?.tagName;
      const isTextInput =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      setKbOpen(ratio < 0.76 && isTextInput);
    };

    vv.addEventListener('resize', check);
    window.addEventListener('focusin', check);
    window.addEventListener('focusout', () => setTimeout(check, 80));
    return () => {
      vv.removeEventListener('resize', check);
      window.removeEventListener('focusin', check);
    };
  }, []);

  return kbOpen;
}

/**
 * Smooth, short number-counting animation for dashboard KPIs.
 * Respects prefers-reduced-motion and settles cleanly to the exact target value.
 */
export function useCountUp(target: number, durationMs = 420): number {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<number>(target);
  const prevRef = useRef<number>(0);

  useEffect(() => {
    if (reduced || !Number.isFinite(target)) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }
    const startVal = prevRef.current;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.01) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + diff * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
        setDisplay(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, reduced]);

  return display;
}

// Single shared IntersectionObserver for lightweight once-only scroll reveals
type RevealCallback = () => void;
const revealListeners = new WeakMap<Element, RevealCallback>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = revealListeners.get(entry.target);
            if (cb) {
              cb();
              revealListeners.delete(entry.target);
            }
            sharedObserver?.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -24px 0px', threshold: 0.05 }
    );
  }
  return sharedObserver;
}

export const ScrollReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}> = ({ children, className = '', delayMs = 0 }) => {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => reduced);

  useEffect(() => {
    if (reduced || visible) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    const obs = getSharedObserver();
    if (!el || !obs) {
      setVisible(true);
      return;
    }
    revealListeners.set(el, () => setVisible(true));
    obs.observe(el);
    return () => {
      revealListeners.delete(el);
      obs.unobserve(el);
    };
  }, [reduced, visible]);

  return (
    <div
      ref={ref}
      style={
        reduced
          ? undefined
          : {
              transition: `opacity 220ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`,
              opacity: visible ? 1 : 0,
              transform: visible ? 'translate3d(0, 0, 0)' : 'translate3d(0, 10px, 0)',
            }
      }
      className={className}
    >
      {children}
    </div>
  );
};
