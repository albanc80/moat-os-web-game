import { useId, type ReactNode } from 'react';

/**
 * Hover/focus tooltip for non-interactive content (wrap plain values, not buttons: it adds a tab stop). ponytail: CSS-only (group-hover / group-focus-within), no positioning library;
 * `align` keeps it on screen for items near the right edge.
 */
export default function Tip({ text, children, align = 'left' }: { text: ReactNode; children: ReactNode; align?: 'left' | 'right' }) {
  const id = useId();
  return (
    <span
      className="group relative inline-flex"
      tabIndex={0}
      role="group"
      aria-describedby={id}
      onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()} // WCAG 1.4.13: dismissable
    >
      {children}
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none absolute top-full z-50 mt-2 hidden w-64 rounded-lg border border-slate-600 bg-slate-950 p-2.5 text-left text-xs font-normal normal-case leading-snug tracking-normal text-slate-200 shadow-xl group-hover:block group-focus-within:block ${align === 'right' ? 'right-0' : 'left-0'}`}
      >
        {text}
      </span>
    </span>
  );
}
