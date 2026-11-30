import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fullScreen?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  fullScreen = false,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 md:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div
        className={`relative z-10 flex w-full flex-col bg-white shadow-xl ${
          fullScreen
            ? 'h-[100dvh] md:h-[90vh] md:max-w-xl md:rounded-2xl'
            : 'max-h-[90dvh] rounded-t-2xl md:max-w-lg md:rounded-2xl'
        }`}
      >
        {!fullScreen && (
          <div className="flex justify-center pt-2.5 pb-1 md:hidden">
            <span className="h-1 w-10 rounded-full bg-slate-300" />
          </div>
        )}

        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 safe-top">
          <div className="min-w-0 pr-2">
            <h2 className="truncate text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>

        {footer && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 safe-bottom">{footer}</div>
        )}
      </div>
    </div>
  );
};
