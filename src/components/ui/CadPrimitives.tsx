import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, RotateCcw, Search, X, XCircle } from 'lucide-react';
import { PROVENANCE_LABELS, type ResultProvenance } from '@/types/engineering';
import type {
  CoupledParameterSuggestion,
  FitStatus,
  ParameterHealthCheck,
} from '@/core/engineering/validation/designHealth';

export function FitStatusBadge({
  status,
  text,
}: {
  status: FitStatus;
  text?: string;
}) {
  const styles: Record<FitStatus, string> = {
    optimal: 'border-[#28C78A]/50 bg-[#28C78A]/10 text-[#28C78A]',
    low: 'border-[#F2B84B]/50 bg-[#F2B84B]/12 text-[#F2B84B]',
    over: 'border-[#FF9B45]/55 bg-[#FF9B45]/12 text-[#FF9B45]',
    critical: 'border-[#EF5350]/60 bg-[#EF5350]/15 text-[#EF5350]',
  };
  const fallbackLabel: Record<FitStatus, string> = {
    optimal: 'OPTIMAL',
    low: 'UNDER',
    over: 'OVER',
    critical: 'CRITICAL',
  };
  return (
    <span
      className={`inline-flex items-center border px-1.5 py-0.5 text-[10px] font-mono-num font-semibold tracking-tight rounded-[2px] shrink-0 ${styles[status]}`}
    >
      {text ?? fallbackLabel[status]}
    </span>
  );
}

export interface CadDropdownOption<T extends string | number> {
  value: T;
  label: string;
  shortLabel?: string;
  badge?: string;
  category?: string;
  keywords?: string[];
}

export function CadDropdown<T extends string | number>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  buttonText,
  ariaPressed,
  activeHighlight = false,
  className = '',
  menuAlign = 'left',
  searchable = false,
  searchPlaceholder,
  categories,
}: {
  id?: string;
  value: T;
  options: Array<CadDropdownOption<T>>;
  onChange: (val: T) => void;
  ariaLabel: string;
  prefix?: string;
  buttonText?: string;
  ariaPressed?: boolean;
  activeHighlight?: boolean;
  className?: string;
  menuAlign?: 'left' | 'right';
  searchable?: boolean;
  searchPlaceholder?: string;
  categories?: Array<{ id: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const rootRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open || !searchable || typeof window === 'undefined') return;
    const isDesktopFinePointer =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      window.innerWidth >= 768;
    if (isDesktopFinePointer) {
      searchInputRef.current?.focus({ preventScroll: true });
    }
  }, [open, searchable]);

  const computeMenuPosition = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 4;

    if (rect.width === 0 && rect.height === 0 && rect.bottom < 0) return;
    if (rect.bottom < -4 || rect.top > vh + 4) {
      setOpen(false);
      return;
    }

    const mobileNav = document.querySelector('nav[aria-label="Mobile Primary Navigation"]');
    const navRect = mobileNav?.getBoundingClientRect();
    const safeBottom =
      navRect && navRect.height > 0 && navRect.top < vh
        ? Math.min(vh - margin, navRect.top - margin)
        : vh - margin;

    const preferredWidth = searchable ? Math.min(320, vw - margin * 2) : Math.min(250, vw - margin * 2);
    const width = Math.min(vw - margin * 2, Math.max(rect.width, preferredWidth));
    const rawLeft = menuAlign === 'right' ? rect.right - width : rect.left;
    const left = Math.max(margin, Math.min(rawLeft, vw - margin - width));

    const headerAllowance = (searchable ? 42 : 0) + (categories && categories.length > 0 ? 48 : 0) + 12;
    const desiredListHeight = Math.min(240, Math.max(88, options.length * 36 + 8));
    const spaceBelow = safeBottom - (rect.bottom + gap);
    const spaceAbove = rect.top - gap - margin;
    const openUpward = spaceBelow < Math.min(desiredListHeight + headerAllowance, 190) && spaceAbove > spaceBelow;
    const availVertical = Math.max(116, openUpward ? spaceAbove : spaceBelow);
    const listMaxHeight = Math.max(84, Math.min(240, availVertical - headerAllowance));

    setMenuStyle(
      openUpward
        ? { left, width, bottom: Math.max(margin, vh - (rect.top - gap)), listMaxHeight }
        : { left, width, top: Math.max(margin, rect.bottom + gap), listMaxHeight }
    );
  }, [categories, menuAlign, options.length, searchable]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }
    computeMenuPosition();
  }, [open, computeMenuPosition, query, activeCategory]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveCategory('all');
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inTrigger = Boolean(rootRef.current && rootRef.current.contains(target));
      const inMenu = Boolean(menuRef.current && menuRef.current.contains(target));
      if (!inTrigger && !inMenu) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onViewportChange = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      computeMenuPosition();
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
  }, [open, computeMenuPosition]);

  const filteredOptions = useMemo(() => {
    if (!searchable && !categories?.length) return options;
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return options.filter((opt) => {
      if (
        categories?.length &&
        activeCategory !== 'all' &&
        opt.category !== activeCategory &&
        String(opt.value) !== 'custom_target_engine'
      ) {
        return false;
      }
      if (tokens.length === 0) return true;
      const haystack = [
        opt.label,
        opt.shortLabel ?? '',
        opt.badge ?? '',
        String(opt.value),
        ...(opt.keywords ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [options, searchable, categories, activeCategory, query]);

  const current = options.find((o) => o.value === value) ?? options[0];
  const labelText = buttonText ?? `${prefix ? `${prefix}: ` : ''}${current?.shortLabel ?? current?.label ?? ''}`;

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
        className="z-[80] bg-[#111111] border border-[#00D9FF]/50 rounded-[2px] shadow-2xl overflow-hidden"
      >
        {(searchable || (categories && categories.length > 0)) && (
          <div className="p-1.5 border-b border-[#292929] bg-[#0B0D10] space-y-1.5">
            {searchable && (
              <div className="relative flex items-center">
                <Search
                  className="w-3.5 h-3.5 text-[#8A8A8A] absolute left-2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  aria-label={`Cari ${ariaLabel}`}
                  placeholder={searchPlaceholder ?? 'Cari...'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full bg-[#141414] border border-[#292929] pl-7 pr-6 py-1 text-[11px] text-[#F5F5F5] rounded-[2px] placeholder:text-[#6B7280] focus:border-[#00D9FF] outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label={`Hapus pencarian ${ariaLabel}`}
                    className="absolute right-1.5 text-[#8A8A8A] hover:text-[#F5F5F5]"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {categories && categories.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label={`Kategori ${ariaLabel}`}>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-1.5 py-0.5 text-[10px] rounded-[2px] border transition-colors ${
                      activeCategory === cat.id
                        ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                        : 'border-[#292929] bg-[#141414] text-[#9CA3AF] hover:border-[#00D9FF]/50'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div
          style={{ maxHeight: menuStyle.listMaxHeight }}
          className="overflow-y-auto overscroll-contain py-1"
        >
          {filteredOptions.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-[#8A8A8A]">
              Tidak ada opsi yang cocok.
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
                  className={`w-full px-2.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                      : 'text-[#D4D4D4] hover:bg-[#171717] hover:text-[#F5F5F5]'
                  }`}
                >
                  <span className="leading-snug break-words min-w-0">{opt.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {opt.badge && (
                      <span className="text-[10px] font-mono-num text-[#8A8A8A] border border-[#292929] px-1 rounded-[2px]">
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
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-pressed={ariaPressed}
        title={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={`w-full min-h-[36px] md:min-h-[30px] inline-flex items-center justify-between gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-[2px] border transition-colors ${
          activeHighlight || open
            ? 'border-[#00D9FF] bg-[#171717] text-[#00D9FF]'
            : 'border-[#292929] bg-[#141414] text-[#F5F5F5] hover:border-[#00D9FF]/60'
        }`}
      >
        <span className="truncate">{labelText}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180 text-[#00D9FF]' : 'text-[#8A8A8A]'}`}
          aria-hidden="true"
        />
      </button>

      {menuContent && (typeof document !== 'undefined' ? createPortal(menuContent, document.body) : menuContent)}
    </div>
  );
}

export function ResetButton({
  onClick,
  label = 'Reset',
  title = 'Reset to scientific default',
}: {
  onClick: () => void;
  label?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="min-h-[28px] inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[#292929] bg-[#171717] text-[11px] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
    >
      <RotateCcw className="w-3 h-3" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

export function ProvenanceTag({
  provenance,
  compact = false,
}: {
  provenance: ResultProvenance;
  compact?: boolean;
}) {
  const styles: Record<ResultProvenance, string> = {
    verified_engineering: 'border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A]',
    manufacturer_spec: 'border-[#00D9FF]/40 bg-[#00D9FF]/10 text-[#00D9FF]',
    theoretical: 'border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B]',
    empirical: 'border-[#FF9B45]/40 bg-[#FF9B45]/10 text-[#FF9B45]',
    experimental: 'border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A]',
    numerical_simulation: 'border-[#00D9FF]/40 bg-[#00D9FF]/10 text-[#00D9FF]',
  };

  const shortLabels: Record<ResultProvenance, string> = {
    verified_engineering: 'Verified',
    manufacturer_spec: 'OEM Spec',
    theoretical: 'Theoretical',
    empirical: 'Empirical',
    experimental: 'Experimental',
    numerical_simulation: 'Simulation',
  };

  return (
    <span
      className={`inline-flex items-center border px-1.5 py-0.5 text-[11px] font-medium tracking-tight rounded-[2px] ${styles[provenance]}`}
      title={PROVENANCE_LABELS[provenance]}
    >
      {compact ? shortLabels[provenance] : PROVENANCE_LABELS[provenance]}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={`bg-[#111111] border border-[#292929] rounded-[3px] min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#292929] bg-[#141414]">
          <div className="min-w-0">
            {title && (
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F5F5] truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[#8A8A8A] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-1.5">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-3'}>{children}</div>
    </section>
  );
}

export function MetricCell({
  label,
  value,
  unit,
  provenance,
  status,
  subtext,
}: {
  label: string;
  value: string;
  unit?: string;
  provenance?: ResultProvenance;
  status?: 'ok' | 'warning' | 'error';
  subtext?: string;
}) {
  const statusBorder =
    status === 'error'
      ? 'border-[#EF5350]/60'
      : status === 'warning'
        ? 'border-[#F2B84B]/60'
        : status === 'ok'
          ? 'border-[#28C78A]/40'
          : 'border-[#292929]';

  const valueColor =
    status === 'error'
      ? 'text-[#EF5350]'
      : status === 'warning'
        ? 'text-[#F2B84B]'
        : status === 'ok'
          ? 'text-[#28C78A]'
          : 'text-[#F5F5F5]';

  return (
    <div className={`bg-[#171717] border ${statusBorder} rounded-[2px] px-2.5 py-2 min-w-0`}>
      <div className="flex items-center justify-between gap-1.5 mb-1">
        <span className="text-[11px] font-medium text-[#8A8A8A] truncate">{label}</span>
        {provenance && <ProvenanceTag provenance={provenance} compact />}
      </div>
      <div className="flex items-baseline gap-1 min-w-0">
        <span className={`font-mono-num text-base font-semibold truncate ${valueColor}`}>
          {value}
        </span>
        {unit && <span className="font-mono-num text-xs text-[#8A8A8A] shrink-0">{unit}</span>}
      </div>
      {subtext && <div className="text-[11px] text-[#8A8A8A] mt-0.5 truncate">{subtext}</div>}
    </div>
  );
}

export function AlertBanner({
  tone,
  title,
  message,
}: {
  tone: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
}) {
  const styles = {
    info: 'border-[#00D9FF]/40 bg-[#00D9FF]/8 text-[#F5F5F5]',
    success: 'border-[#28C78A]/40 bg-[#28C78A]/8 text-[#F5F5F5]',
    warning: 'border-[#F2B84B]/45 bg-[#F2B84B]/10 text-[#F5F5F5]',
    error: 'border-[#EF5350]/50 bg-[#EF5350]/10 text-[#F5F5F5]',
  };
  const icons = {
    info: <Info className="w-4 h-4 text-[#00D9FF] shrink-0 mt-0.5" aria-hidden="true" />,
    success: <CheckCircle2 className="w-4 h-4 text-[#28C78A] shrink-0 mt-0.5" aria-hidden="true" />,
    warning: <AlertTriangle className="w-4 h-4 text-[#F2B84B] shrink-0 mt-0.5" aria-hidden="true" />,
    error: <XCircle className="w-4 h-4 text-[#EF5350] shrink-0 mt-0.5" aria-hidden="true" />,
  };

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 border rounded-[2px] px-3 py-2 text-xs leading-relaxed ${styles[tone]}`}
    >
      {icons[tone]}
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-[#F5F5F5] mb-0.5">{title}</div>}
        <p className="text-[#D4D4D4] text-justify leading-relaxed">{message}</p>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#292929] bg-[#0D0D0D] rounded-[3px] p-6 text-center">
      <h3 className="text-sm font-semibold text-[#F5F5F5]">{title}</h3>
      <p className="text-xs text-[#8A8A8A] mt-1 max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-[#111111] border border-[#292929] rounded-[3px] max-h-[90dvh] flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#292929] bg-[#141414]">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[2px] text-[#8A8A8A] hover:text-[#F5F5F5] hover:bg-[#1E1E1E]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/**
 * Touch-safe range slider: preserves instant mouse/keyboard control on desktop,
 * while gating touch input so accidental taps or vertical scrolling on mobile
 * cannot shift parameter values (requires touching near the thumb and dragging horizontally).
 */
export function SafeRangeSlider({
  id,
  ariaLabel,
  min,
  max,
  step = 1,
  value,
  disabled = false,
  onChange,
  className = 'w-full h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]',
}: {
  id?: string;
  ariaLabel?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  disabled?: boolean;
  onChange: (val: number) => void;
  className?: string;
}) {
  const touchGuardRef = useRef({
    active: false,
    nearThumb: false,
    unlocked: false,
    cancelled: false,
    startX: 0,
    startY: 0,
  });
  const lastTouchBlockedAtRef = useRef(0);

  const safeMax = max >= min ? max : min;
  const clampedValue = Math.min(safeMax, Math.max(min, Number.isFinite(value) ? value : min));

  const snapFromClientX = (el: HTMLInputElement, clientX: number): number => {
    const rect = el.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / width));
    const raw = min + ratio * (safeMax - min);
    const safeStep = step > 0 ? step : 1;
    const stepped = min + Math.round((raw - min) / safeStep) * safeStep;
    const decimals = (safeStep.toString().split('.')[1] ?? '').length;
    return Number(Math.min(safeMax, Math.max(min, stepped)).toFixed(decimals));
  };

  return (
    <input
      id={id}
      type="range"
      aria-label={ariaLabel}
      min={min}
      max={safeMax}
      step={step}
      value={clampedValue}
      disabled={disabled}
      onPointerDown={(e) => {
        if (disabled || e.pointerType !== 'touch') {
          touchGuardRef.current.active = false;
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const span = safeMax - min;
        const ratio = span > 0 ? (clampedValue - min) / span : 0;
        const thumbX = rect.left + Math.min(1, Math.max(0, ratio)) * rect.width;
        const nearThumb = Math.abs(e.clientX - thumbX) <= 28;
        touchGuardRef.current = {
          active: true,
          nearThumb,
          unlocked: false,
          cancelled: !nearThumb,
          startX: e.clientX,
          startY: e.clientY,
        };
        if (!nearThumb) {
          lastTouchBlockedAtRef.current = performance.now();
        }
      }}
      onPointerMove={(e) => {
        const guard = touchGuardRef.current;
        if (!guard.active || guard.cancelled) return;
        const dx = Math.abs(e.clientX - guard.startX);
        const dy = Math.abs(e.clientY - guard.startY);
        if (!guard.unlocked) {
          if (dy >= 8 && dy >= dx) {
            guard.cancelled = true;
            lastTouchBlockedAtRef.current = performance.now();
            e.currentTarget.value = String(clampedValue);
            return;
          }
          if (guard.nearThumb && dx >= 8 && dx > dy * 1.25) {
            guard.unlocked = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Synthetic touch tests without active pointerId can continue cleanly
            }
          }
        }
        if (guard.unlocked) {
          const next = snapFromClientX(e.currentTarget, e.clientX);
          if (Math.abs(next - clampedValue) > 1e-9) {
            onChange(next);
          }
        }
      }}
      onPointerUp={(e) => {
        const guard = touchGuardRef.current;
        if (guard.active && !guard.unlocked) {
          lastTouchBlockedAtRef.current = performance.now();
          e.currentTarget.value = String(clampedValue);
        }
        touchGuardRef.current.active = false;
      }}
      onPointerCancel={(e) => {
        if (touchGuardRef.current.active && !touchGuardRef.current.unlocked) {
          lastTouchBlockedAtRef.current = performance.now();
          e.currentTarget.value = String(clampedValue);
        }
        touchGuardRef.current.active = false;
      }}
      onLostPointerCapture={() => {
        touchGuardRef.current.active = false;
      }}
      onChange={(e) => {
        const guard = touchGuardRef.current;
        const blockedByActiveTouch = guard.active && (!guard.nearThumb || !guard.unlocked || guard.cancelled);
        const blockedByRecentTouch = performance.now() - lastTouchBlockedAtRef.current < 400;
        if (blockedByActiveTouch || blockedByRecentTouch) {
          e.currentTarget.value = String(clampedValue);
          return;
        }
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      className={`touch-pan-y select-none ${className}`}
    />
  );
}

export function NumberInputRow({
  id,
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
  disabled = false,
  health,
  defaultValue,
  onApplySuggestion,
}: {
  id: string;
  label: string;
  value: number;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (val: number) => void;
  disabled?: boolean;
  health?: ParameterHealthCheck;
  defaultValue?: number;
  onApplySuggestion?: (suggestion: CoupledParameterSuggestion) => void;
}) {
  const inputBorder =
    health?.status === 'critical'
      ? 'border-[#EF5350]'
      : health?.status === 'over'
        ? 'border-[#FF9B45]'
        : health?.status === 'low'
          ? 'border-[#F2B84B]'
          : 'border-[#292929]';

  const isModified =
    defaultValue !== undefined && Math.abs(value - defaultValue) > 1e-6;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <label htmlFor={id} className="text-xs text-[#D4D4D4] truncate">
            {label}
          </label>
          {health && <FitStatusBadge status={health.status} text={health.badgeText} />}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isModified && defaultValue !== undefined && (
            <button
              type="button"
              onClick={() => onChange(defaultValue)}
              title={`Reset ${label} to default (${defaultValue} ${unit})`}
              aria-label={`Reset ${label} to default`}
              className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded-[2px] text-[#8A8A8A] hover:text-[#00D9FF] hover:bg-[#1E1E1E]"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <input
            id={id}
            type="number"
            value={Number.isFinite(value) ? value : 0}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) onChange(parsed);
            }}
            onWheel={(e) => e.currentTarget.blur()}
            className={`w-20 bg-[#080808] border ${inputBorder} rounded-[2px] px-2 py-1 text-right font-mono-num text-xs text-[#F5F5F5] focus:border-[#00D9FF] disabled:opacity-50`}
          />
          <span className="font-mono-num text-[11px] text-[#8A8A8A] w-8">{unit}</span>
        </div>
      </div>
      {min !== undefined && max !== undefined && (
        <SafeRangeSlider
          ariaLabel={`${label} slider`}
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : min}
          disabled={disabled}
          onChange={onChange}
          className="w-full h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]"
        />
      )}
      {health && (
        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#8A8A8A]">
          <span className="font-mono-num">Ideal: {health.recommendedRange}</span>
          <span className="truncate" title={health.reference}>
            Ref: {health.reference}
          </span>
        </div>
      )}
      {health && health.status !== 'optimal' && (
        <div
          className={`text-[11px] text-justify leading-relaxed px-2 py-1 rounded-[2px] border ${
            health.status === 'critical'
              ? 'bg-[#EF5350]/10 border-[#EF5350]/40 text-[#F5F5F5]'
              : 'bg-[#F2B84B]/8 border-[#F2B84B]/35 text-[#D4D4D4]'
          }`}
        >
          {health.reason}{' '}
          <span className="font-mono-num text-[#8A8A8A]">(Ref: {health.recommendedRange})</span>
        </div>
      )}
      {health?.suggestions && health.suggestions.length > 0 && (
        <div className="space-y-1 bg-[#0A1116] border border-[#00D9FF]/35 rounded-[2px] p-1.5">
          {health.suggestions.map((sug) => (
            <div key={sug.id} className="space-y-0.5 text-[11px] leading-snug">
              <div className="flex items-start justify-between gap-1.5">
                <span className="font-medium text-[#00D9FF]">{sug.actionText}</span>
                {onApplySuggestion && (
                  <button
                    type="button"
                    onClick={() => onApplySuggestion(sug)}
                    className="shrink-0 px-1.5 py-0.5 text-[10px] font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                  >
                    Terapkan
                  </button>
                )}
              </div>
              <div className="text-[10px] text-[#D4D4D4] text-justify leading-relaxed">{sug.rationale}</div>
              <div className="text-[10px] text-[#8A8A8A]">Jurnal: {sug.journalReference}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
