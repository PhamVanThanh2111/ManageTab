import { ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60 py-4 dark:border-slate-800/80 dark:bg-slate-900/50">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 text-center text-xs text-slate-500 sm:flex-row sm:px-6 sm:text-left dark:text-slate-400">
        <div className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>
            100% client-side — danh sách link của bạn chỉ lưu cục bộ trên trình duyệt.
          </span>
        </div>
        <span className="text-slate-400 dark:text-slate-500">
          ManageTab · Modular Toolbox
        </span>
      </div>
    </footer>
  );
}
