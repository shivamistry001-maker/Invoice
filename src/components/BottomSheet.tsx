import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useKeyboardOpen, usePrefersReducedMotion } from '../utils/uiHooks';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fullScreen?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

// Reference-counted body scroll lock so stacked modals never prematurely unlock scroll
let openSheetCount = 0;
let savedBodyOverflow = '';

function lockBodyScroll() {
  if (openSheetCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openSheetCount += 1;
}

function unlockBodyScroll() {
  openSheetCount = Math.max(0, openSheetCount - 1);
  if (openSheetCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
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
  const reduced = usePrefersReducedMotion();
  const keyboardOpen = useKeyboardOpen();
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      if (reduced) {
        setRendered(false);
        setClosing(false);
      } else {
        setClosing(true);
        const t = setTimeout(() => {
          setRendered(false);
          setClosing(false);
        }, 180);
        return () => clearTimeout(t);
      }
    }
  }, [open, rendered, reduced]);

  useEffect(() => {
    if (!rendered) return;
    lockBodyScroll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unlockBodyScroll();
    };
  }, [rendered, onClose]);

  if (!rendered) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`fixed inset-0 bg-slate-900/45 ${
          closing ? 'anim-backdrop-out' : 'anim-backdrop-in'
        }`}
        onClick={onClose}
      />

      <div
        className={`relative z-10 flex min-h-0 w-full flex-col bg-white shadow-xl ${
          closing ? 'anim-sheet-out' : 'anim-sheet-in'
        } ${
          fullScreen
            ? 'h-[100dvh] md:h-[90dvh] md:max-w-xl md:rounded-2xl'
            : 'max-h-[90dvh] rounded-t-2xl md:max-w-lg md:rounded-2xl'
        }`}
      >
        {!fullScreen && (
          <div className="flex shrink-0 justify-center pt-2.5 pb-1 md:hidden">
            <span className="h-1 w-10 rounded-full bg-slate-300" />
          </div>
        )}

        <div
          className={`flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 ${
            fullScreen ? 'safe-top' : ''
          }`}
        >
          <div className="min-w-0 pr-2">
            <h2 className="truncate text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* min-h-0 ensures flex child shrinks cleanly when keyboard opens on Android */}
        <div className="scroll-touch min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {children}
        </div>

        {footer && !keyboardOpen && (
          <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 safe-bottom">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
