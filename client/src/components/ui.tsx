import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-zinc-400">
      <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
      {label && <div className="text-sm">{label}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mx-4 my-8 p-5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-200 flex items-start gap-3">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="flex-1">
        <div className="text-sm">{message}</div>
        {onRetry && (
          <button onClick={onRetry} className="mt-3 text-sm font-semibold text-red-100 underline">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm transition active:scale-[0.97] disabled:opacity-50',
  secondary:
    'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white font-medium text-sm transition active:scale-[0.97] disabled:opacity-50',
  icon: 'inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 text-white transition active:scale-95 disabled:opacity-50',
  ghost: 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:text-white hover:bg-white/[0.06] transition',
};

export const input =
  'w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/20 text-[16px] sm:text-sm';

export function Row({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = () => {
    const el = scroller.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [children]);

  const scrollBy = (dir: number) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  return (
    <section className="mt-7">
      <div className="flex items-center justify-between px-4 lg:px-8 mb-3">
        <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>
        <div className="flex items-center gap-2">
          {action}
          <div className="hidden md:flex gap-1">
            <button onClick={() => scrollBy(-1)} disabled={!canLeft} className="p-1.5 rounded-full text-zinc-400 hover:text-white disabled:opacity-25" aria-label="Scroll left">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button onClick={() => scrollBy(1)} disabled={!canRight} className="p-1.5 rounded-full text-zinc-400 hover:text-white disabled:opacity-25" aria-label="Scroll right">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
      <div
        ref={scroller}
        onScroll={update}
        className="flex gap-3 overflow-x-auto no-scrollbar px-4 lg:px-8 snap-x scroll-px-4 lg:scroll-px-8 pb-1"
      >
        {children}
      </div>
    </section>
  );
}

export function RowItem({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`shrink-0 snap-start ${wide ? 'w-64 sm:w-72' : 'w-32 sm:w-40'}`}>{children}</div>;
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`h-1 rounded-full bg-white/15 overflow-hidden ${className}`}>
      <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

// Small popover menu (used for "..." actions on cards and episodes)
export function Menu({
  trigger,
  items,
  align = 'right',
}: {
  trigger: React.ReactNode;
  items: { label: string; icon?: React.ReactNode; onClick: () => void; danger?: boolean }[];
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
        aria-label="More actions"
      >
        {trigger}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setOpen(false); }} />
          <div
            className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} mt-1 min-w-56 rounded-xl bg-[#1a1f2b] border border-white/10 shadow-2xl py-1.5 z-50`}
          >
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  it.onClick();
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-left hover:bg-white/[0.06] ${
                  it.danger ? 'text-red-300' : 'text-zinc-200'
                }`}
              >
                {it.icon}
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);
  return (
    <div className="fixed bottom-24 lg:bottom-8 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full bg-zinc-800 border border-white/10 text-sm text-white shadow-xl">
      {message}
    </div>
  );
}
