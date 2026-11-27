import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sliders, X } from 'lucide-react';
import { useLanguage } from '@/core/i18n';

export function MobileStudioSettingsDrawer({
  id,
  open,
  title,
  anchorRef,
  scrollRef,
  onClose,
  disableEscapeClose = false,
  topContent,
  children,
}: {
  id: string;
  open: boolean;
  title: string;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  disableEscapeClose?: boolean;
  topContent?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useLanguage();
  const [topPx, setTopPx] = useState<number>(124);

  const updateTop = useCallback(() => {
    if (typeof window === 'undefined' || !anchorRef.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    if (rect.bottom > 0) {
      setTopPx(Math.round(rect.bottom));
    }
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) return;
    updateTop();
  }, [open, updateTop]);

  useEffect(() => {
    if (!open) return;
    const onViewportChange = () => updateTop();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableEscapeClose) {
        onClose();
      }
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, disableEscapeClose, onClose, updateTop]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id={id}
      role="region"
      aria-label={title}
      style={{ top: topPx }}
      className="fixed inset-x-0 bottom-16 md:bottom-0 z-[45] bg-[#0B0D10] border-t border-[#292929] flex flex-col animate-craftlab-fade-in"
    >
      <div className="shrink-0 bg-[#101010] border-b border-[#292929] px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F5F5]">
            <Sliders className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
            <span>{title}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(`Close ${title}`, `Tutup ${title}`)}
            className="min-h-[28px] inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[#292929] bg-[#141414] text-2xs text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('Back to 3D', 'Kembali ke 3D')}</span>
          </button>
        </div>
        {topContent}
      </div>
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 pb-8"
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
