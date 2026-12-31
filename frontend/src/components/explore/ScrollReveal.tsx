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
 * Progressive-enhancement scroll-reveal wrapper using IntersectionObserver.
 * - Elements already visible on load stay immediately visible (no flicker or LCP delay).
 * - Elements below the fold fade in & glide upward (~22px, 620ms) once when entering viewport.
 * - Never stays hidden if JS or IntersectionObserver is unavailable, and honors prefers-reduced-motion.
 */
export function ScrollReveal({
  children,
  className = '',
  staggerIndex = 0,
  staggerStepMs = 80,
  delayMs,
}: ScrollRevealProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'visible' | 'pending' | 'revealed'>('visible');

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
    const isAlreadyInView = rect.top < window.innerHeight * 0.94 && rect.bottom > 0;

    if (isAlreadyInView) {
      setPhase('visible');
      return;
    }

    setPhase('pending');

    const observer = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setPhase('revealed');
            observer.unobserve(el);
            break;
          }
        }
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -32px 0px',
      },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const computedDelay =
    delayMs !== undefined ? delayMs : computeStaggerDelayMs(staggerIndex, staggerStepMs, 400);

  const stateClass =
    phase === 'pending'
      ? 'scroll-reveal scroll-reveal-pending'
      : phase === 'revealed'
        ? 'scroll-reveal scroll-reveal-visible'
        : 'scroll-reveal-visible';

  return (
    <div
      ref={containerRef}
      data-scroll-reveal={phase}
      className={`${stateClass} ${className}`.trim()}
      style={phase === 'revealed' && computedDelay > 0 ? { transitionDelay: `${computedDelay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
