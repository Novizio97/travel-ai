import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { computeStaggerDelayMs, shouldBypassScrollReveal } from '../../utils/motion';

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  /** Optional stagger index for adjacent cards in a grid (80ms step). */
  staggerIndex?: number;
  /** Optional explicit stagger step in ms (default 80ms). */
  staggerStepMs?: number;
  /** Optional explicit delay override in ms. */
  delayMs?: number;
}

/**
 * Bidirectional scroll-reveal wrapper using IntersectionObserver.
 * - Smoothly fades & glides IN when entering the viewport (scrolling down OR scrolling up).
 * - Smoothly fades & glides OUT when leaving the viewport (above or below).
 * - Honors prefers-reduced-motion and stays visible if IntersectionObserver is unavailable.
 */
export function ScrollReveal({
  children,
  className = '',
  staggerIndex = 0,
  staggerStepMs = 70,
  delayMs,
}: ScrollRevealProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'visible' | 'below' | 'above'>('visible');

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const hasObserver = typeof window.IntersectionObserver === 'function';
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (shouldBypassScrollReveal(hasObserver, prefersReduced)) {
      setPhase('visible');
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top >= window.innerHeight * 0.96) {
      setPhase('below');
    } else if (rect.bottom <= 0) {
      setPhase('above');
    } else {
      setPhase('visible');
    }

    const observer = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setPhase('visible');
          } else {
            setPhase(entry.boundingClientRect.top > 0 ? 'below' : 'above');
          }
        }
      },
      {
        threshold: 0.06,
        rootMargin: '-20px 0px -20px 0px',
      },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const computedDelay =
    delayMs !== undefined ? delayMs : computeStaggerDelayMs(staggerIndex, staggerStepMs, 320);

  const stateClass =
    phase === 'below'
      ? 'scroll-reveal scroll-reveal-pending'
      : phase === 'above'
        ? 'scroll-reveal scroll-reveal-above'
        : 'scroll-reveal scroll-reveal-visible';

  return (
    <div
      ref={containerRef}
      data-scroll-reveal={phase}
      className={`${stateClass} ${className}`.trim()}
      style={phase === 'visible' && computedDelay > 0 ? { transitionDelay: `${computedDelay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
