import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { useLanguage } from '@/core/i18n';

const BARE_ICON_BTN_BASE =
  'w-8 h-8 rounded-full inline-flex items-center justify-center border-0 bg-transparent cursor-pointer transition-[color,transform] duration-150 ease-out active:scale-95 [&_svg]:drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0284C7]';

function getBareIconColorClass(
  active?: boolean,
  activeTone: 'cyan' | 'emerald' | 'amber' = 'cyan'
): string {
  if (!active) return 'text-[#1E293B] hover:text-[#0284C7]';
  if (activeTone === 'emerald') return 'text-[#059669] hover:text-[#047857]';
  if (activeTone === 'amber') return 'text-[#EA580C] hover:text-[#C2410C]';
  return 'text-[#0284C7] hover:text-[#0369A1]';
}

function computeAnchoredPopupPos(
  triggerEl: HTMLElement | null,
  preferredWidth: number,
  estimatedHeight: number,
  placement: 'left' | 'right' = 'left'
): { left: number; top?: number; bottom?: number; width: number; listMaxHeight: number } | null {
  if (typeof window === 'undefined' || !triggerEl) return null;
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  const gap = 6;

  if (rect.bottom < -4 || rect.top > vh + 4) return null;

  const mobileNav = document.querySelector('nav[aria-label="Mobile Primary Navigation"], nav[aria-label="Navigasi Utama Mobile"]');
  const navRect = mobileNav?.getBoundingClientRect();
  const safeBottom =
    navRect && navRect.height > 0 && navRect.top < vh
      ? Math.min(vh - margin, navRect.top - margin)
      : vh - margin;

  const width = Math.min(vw - margin * 2, preferredWidth);
  const rawLeft =
    placement === 'left'
      ? rect.left - width - gap >= margin
        ? rect.left - width - gap
        : rect.right - width
      : rect.right + gap + width <= vw - margin
        ? rect.right + gap
        : rect.left;
  const left = Math.max(margin, Math.min(rawLeft, vw - margin - width));

  const spaceBelow = safeBottom - rect.top;
  const spaceAbove = rect.bottom - margin;
  const openUpward = spaceBelow < Math.min(estimatedHeight, 175) && spaceAbove > spaceBelow;
  const availVertical = Math.max(120, openUpward ? spaceAbove : spaceBelow);
  const listMaxHeight = Math.max(96, Math.min(240, availVertical - 48));

  return openUpward
    ? { left, width, bottom: Math.max(margin, vh - rect.bottom), listMaxHeight }
    : { left, width, top: Math.max(margin, Math.min(rect.top, safeBottom - 120)), listMaxHeight };
}

export function ViewportIconToggle({
  icon,
  ariaLabel,
  title,
  active,
  activeTone = 'cyan',
  onClick,
  dataTestId,
  className = '',
}: {
  icon: React.ReactNode;
  ariaLabel: string;
  title?: string;
  active?: boolean;
  activeTone?: 'cyan' | 'emerald' | 'amber';
  onClick: () => void;
  dataTestId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-testid={dataTestId}
      onClick={onClick}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      aria-pressed={active}
      className={`${BARE_ICON_BTN_BASE} ${getBareIconColorClass(active, activeTone)} ${className}`}
    >
      {icon}
    </button>
  );
}

export interface ViewportIconMenuOption<T extends string | number> {
  value: T;
  label: string;
  badge?: string;
  keywords?: string[];
}

export function ViewportIconMenu<T extends string | number>({
  icon,
  ariaLabel,
  buttonAriaLabel,
  headerLabel,
  value,
  options,
  onChange,
  active = false,
  activeTone = 'cyan',
  searchable = false,
  searchPlaceholder,
  extraContent,
  placement = 'left',
  popupWidth = 200,
  dataTestId,
  className = '',
}: {
  icon: React.ReactNode;
  ariaLabel: string;
  buttonAriaLabel?: string;
  headerLabel?: string;
  value: T;
  options: Array<ViewportIconMenuOption<T>>;
  onChange: (val: T) => void;
  active?: boolean;
  activeTone?: 'cyan' | 'emerald' | 'amber';
  searchable?: boolean;
  searchPlaceholder?: string;
  extraContent?: React.ReactNode;
  placement?: 'left' | 'right';
  popupWidth?: number;
  dataTestId?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [menuStyle, setMenuStyle] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    listMaxHeight: number;
  } | null>(null);

  const recomputePosition = useCallback(() => {
    const pos = computeAnchoredPopupPos(
      triggerRef.current,
      searchable ? Math.max(popupWidth, 232) : popupWidth,
      Math.min(260, options.length * 32 + 48),
      placement
    );
    if (!pos) {
      setOpen(false);
      return;
    }
    setMenuStyle(pos);
  }, [options.length, placement, popupWidth, searchable]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }
    recomputePosition();
  }, [open, recomputePosition, query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    if (
      searchable &&
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      window.innerWidth >= 768
    ) {
      searchInputRef.current?.focus({ preventScroll: true });
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onViewportChange = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      recomputePosition();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, recomputePosition, searchable]);

  const filteredOptions = useMemo(() => {
    if (!searchable) return options;
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const hay = [opt.label, opt.badge ?? '', String(opt.value), ...(opt.keywords ?? [])]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [options, query, searchable]);

  const menuContent =
    open && menuStyle ? (
      <div
        ref={menuRef}
        role="listbox"
        aria-label={ariaLabel}
        style={{
          position: 'fixed',
          left: menuStyle.left,
          width: menuStyle.width,
          top: menuStyle.top,
          bottom: menuStyle.bottom,
        }}
        className="z-[80] bg-[#111111] border border-[#00D9FF]/50 rounded-[4px] shadow-2xl overflow-hidden"
      >
        {(headerLabel || extraContent) && (
          <div className="px-2.5 py-1.5 border-b border-[#292929] bg-[#0B0D10] flex items-center justify-between gap-2">
            {headerLabel && (
              <span className="text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {headerLabel}
              </span>
            )}
            {extraContent}
          </div>
        )}
        {searchable && (
          <div className="p-1.5 border-b border-[#292929] bg-[#0B0D10]">
            <div className="relative flex items-center">
              <Search
                className="w-3 h-3 text-[#A1A1AA] absolute left-2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                aria-label={t(`Search ${ariaLabel}`, `Cari ${ariaLabel}`)}
                placeholder={searchPlaceholder ?? t('Search...', 'Cari...')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-[#141414] border border-[#292929] pl-6 pr-6 py-1 text-caption text-[#F5F5F5] rounded-[2px] placeholder:text-[#6B7280] focus:border-[#00D9FF] outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('Clear search', 'Hapus pencarian')}
                  className="absolute right-1.5 text-[#A1A1AA] hover:text-[#F5F5F5]"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
        <div
          style={{ maxHeight: menuStyle.listMaxHeight }}
          className="overflow-y-auto overscroll-contain py-1"
        >
          {filteredOptions.length === 0 ? (
            <div className="px-2.5 py-2 text-caption text-[#A1A1AA]">
              {t('No matching options.', 'Tidak ada opsi yang cocok.')}
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[32px] px-2.5 py-1 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                      : 'text-[#E5E7EB] hover:bg-[#171717]'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {opt.badge && (
                      <span className="text-micro font-mono-num text-[#A1A1AA] border border-[#292929] px-1 rounded-[2px]">
                        {opt.badge}
                      </span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid={dataTestId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={buttonAriaLabel ?? ariaLabel}
        title={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`${BARE_ICON_BTN_BASE} ${getBareIconColorClass(open || active, activeTone)} ${className}`}
      >
        {icon}
      </button>
      {menuContent && (typeof document !== 'undefined' ? createPortal(menuContent, document.body) : menuContent)}
    </>
  );
}

export function ViewportIconPopover({
  icon,
  ariaLabel,
  title,
  headerLabel,
  active = false,
  activeTone = 'cyan',
  placement = 'left',
  popupWidth = 220,
  dataTestId,
  className = '',
  children,
}: {
  icon: React.ReactNode;
  ariaLabel: string;
  title?: string;
  headerLabel?: string;
  active?: boolean;
  activeTone?: 'cyan' | 'emerald' | 'amber';
  placement?: 'left' | 'right';
  popupWidth?: number;
  dataTestId?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);

  const recomputePosition = useCallback(() => {
    const next = computeAnchoredPopupPos(triggerRef.current, popupWidth, 240, placement);
    if (!next) {
      setOpen(false);
      return;
    }
    setPos(next);
  }, [placement, popupWidth]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    recomputePosition();
  }, [open, recomputePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onViewportChange = () => recomputePosition();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, recomputePosition]);

  const panelContent =
    open && pos ? (
      <div
        ref={panelRef}
        role="dialog"
        aria-label={ariaLabel}
        style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
        className="z-[80] bg-[#111111] border border-[#00D9FF]/50 rounded-[4px] shadow-2xl overflow-hidden"
      >
        {headerLabel && (
          <div className="px-2.5 py-1.5 border-b border-[#292929] bg-[#0B0D10] text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            {headerLabel}
          </div>
        )}
        <div className="p-2">{children}</div>
      </div>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid={dataTestId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`${BARE_ICON_BTN_BASE} ${getBareIconColorClass(open || active, activeTone)} ${className}`}
      >
        {icon}
      </button>
      {panelContent && (typeof document !== 'undefined' ? createPortal(panelContent, document.body) : panelContent)}
    </>
  );
}
