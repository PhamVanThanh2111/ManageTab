import {
  AlertTriangle,
  CheckCircle2,
  CopyMinus,
  Link2,
} from 'lucide-react';

interface UrlStatsBarProps {
  validCount: number;
  duplicateCount: number;
  removeDuplicates: boolean;
  invalidCount: number;
  openedCount: number;
  onClickInvalid?: () => void;
}

export function UrlStatsBar({
  validCount,
  duplicateCount,
  removeDuplicates,
  invalidCount,
  openedCount,
  onClickInvalid,
}: UrlStatsBarProps) {
  return (
    <div
      aria-label="Thống kê danh sách URL"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
    >
      {/* Link hợp lệ */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>Link hợp lệ</span>
          <Link2 className="h-4 w-4 text-indigo-500" />
        </div>
        <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {validCount}
        </div>
      </div>

      {/* Đã mở */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>Đã mở</span>
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-1 font-mono text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
          <span>{openedCount}</span>
          <span className="text-sm font-medium text-slate-400 dark:text-slate-500">
            /{validCount}
          </span>
        </div>
      </div>

      {/* Trùng lặp */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{removeDuplicates ? 'Trùng đã lọc' : 'Link trùng'}</span>
          <CopyMinus className="h-4 w-4 text-sky-500" />
        </div>
        <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {duplicateCount}
        </div>
      </div>

      {/* Link lỗi */}
      <button
        type="button"
        disabled={invalidCount === 0}
        onClick={onClickInvalid}
        className={`rounded-2xl border p-3.5 text-left shadow-2xs transition ${
          invalidCount > 0
            ? 'cursor-pointer border-rose-200 bg-rose-50/70 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-950/30 dark:hover:bg-rose-950/50'
            : 'cursor-default border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>Link lỗi</span>
          <AlertTriangle
            className={`h-4 w-4 ${
              invalidCount > 0 ? 'text-rose-500' : 'text-slate-400'
            }`}
          />
        </div>
        <div
          className={`mt-1.5 flex items-baseline justify-between font-mono text-2xl font-bold tracking-tight ${
            invalidCount > 0
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          <span>{invalidCount}</span>
          {invalidCount > 0 && (
            <span className="font-sans text-[11px] font-medium text-rose-600 underline dark:text-rose-300">
              Xem
            </span>
          )}
        </div>
      </button>
    </div>
  );
}
