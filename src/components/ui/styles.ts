/**
 * Hệ thống token giao diện dùng chung cho toàn bộ các công cụ trong ManageTab.
 * Mọi biến thể màu sắc đều định nghĩa đầy đủ trạng thái Light + Dark (hover / focus / active / disabled)
 * để đảm bảo đồng bộ tuyệt đối giữa các mini-tool hiện tại và tương lai.
 */

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'softPrimary'
  | 'success'
  | 'softSuccess'
  | 'danger'
  | 'softDanger'
  | 'softWarning';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export type AlertTone = 'success' | 'info' | 'warning' | 'error';

export type FilterPillTone = 'primary' | 'danger' | 'info' | 'warning';

export const uiSurface = {
  card: 'rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900',
  subtleBox:
    'rounded-xl border border-slate-200/80 bg-slate-50/75 dark:border-slate-800 dark:bg-slate-800/40',
  accentCard:
    'rounded-2xl border border-indigo-200/80 bg-indigo-50/70 dark:border-indigo-500/30 dark:bg-indigo-950/30',
  dashedEmpty:
    'rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400',
  divider: 'border-slate-100 dark:border-slate-800',
} as const;

export const uiButtonBase =
  'inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45';

export const uiButtonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25 hover:bg-indigo-700 dark:bg-indigo-600 dark:hover:bg-indigo-500',
  secondary:
    'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
  softPrimary:
    'border border-indigo-200 bg-indigo-50/85 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25',
  success:
    'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500',
  softSuccess:
    'border border-emerald-200 bg-emerald-50/75 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/70',
  danger:
    'bg-rose-600 text-white shadow-sm hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500',
  softDanger:
    'border border-rose-200 bg-rose-50/75 text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/70',
  softWarning:
    'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/75',
};

export const uiButtonSizes: Record<ButtonSize, string> = {
  xs: 'min-h-[36px] px-2.5 text-xs',
  sm: 'min-h-[40px] px-3 text-xs',
  md: 'min-h-[44px] px-3.5 text-xs',
  lg: 'min-h-[50px] px-5 text-sm',
};

export const uiInput = {
  textarea:
    'block w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-950',
  text:
    'block w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900',
  search:
    'min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900',
} as const;

export const uiAlert: Record<AlertTone, string> = {
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200',
  info:
    'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200',
  warning:
    'border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200',
  error:
    'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200',
};

/**
 * Class cho các nút chọn cấu hình dạng chip (VD: 4/6/8/10 luồng, 8s/10s/15s/30s, 0ms/200ms...).
 */
export function uiOptionChip(selected: boolean): string {
  return selected
    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-600'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
}

/**
 * Class cho các nút lọc (Filter pills) thống nhất Light + Dark.
 */
export function uiFilterPill(
  active: boolean,
  tone: FilterPillTone = 'primary',
): string {
  if (!active) {
    return 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700';
  }
  switch (tone) {
    case 'danger':
      return 'bg-rose-600 text-white shadow-xs';
    case 'info':
      return 'bg-sky-600 text-white shadow-xs';
    case 'warning':
      return 'bg-amber-500 text-white shadow-xs';
    default:
      return 'bg-indigo-600 text-white shadow-xs';
  }
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
