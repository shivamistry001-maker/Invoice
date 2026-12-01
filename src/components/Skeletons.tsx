import React from 'react';
import { Loader2 } from 'lucide-react';

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <div className="h-3 w-36 rounded-md bg-slate-200" />
        <div className="h-6 w-48 rounded-lg bg-slate-200" />
      </div>
      <div className="h-11 w-11 rounded-xl bg-slate-200" />
    </div>
    <div className="h-14 w-full rounded-2xl bg-sky-100" />
    <div className="grid grid-cols-2 gap-3">
      <div className="h-22 rounded-2xl bg-slate-100" />
      <div className="h-22 rounded-2xl bg-slate-100" />
      <div className="h-22 rounded-2xl bg-slate-100" />
      <div className="h-22 rounded-2xl bg-slate-100" />
    </div>
    <div className="space-y-2.5 pt-1">
      <div className="h-4 w-36 rounded bg-slate-200" />
      <div className="h-18 rounded-2xl bg-slate-100" />
      <div className="h-18 rounded-2xl bg-slate-100" />
    </div>
  </div>
);

export const InvoiceListSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-2.5 animate-pulse">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="h-4 w-44 rounded bg-slate-200" />
          </div>
          <div className="h-8 w-8 rounded-lg bg-slate-100" />
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
          <div className="h-5 w-20 rounded bg-slate-200" />
          <div className="h-8 w-28 rounded-xl bg-slate-100" />
        </div>
      </div>
    ))}
  </div>
);

export const ActionBusyBanner: React.FC<{ message: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="anim-pop fixed right-4 bottom-24 left-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3 text-slate-900 shadow-lg md:bottom-6"
    >
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-sky-600" />
      <span className="text-sm font-semibold">{message}</span>
    </div>
  );
};
