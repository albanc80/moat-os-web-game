import type { ReactNode } from 'react';

/** Blocking dialog for required decisions (no dismiss-on-backdrop by design). */
export default function Modal({ labelledBy, children, wide }: { labelledBy: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
      >
        {children}
      </div>
    </div>
  );
}
