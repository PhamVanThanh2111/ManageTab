export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60 py-3.5 dark:border-slate-800/80 dark:bg-slate-900/50">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 text-xs text-slate-400 sm:px-6 dark:text-slate-500">
        <span>ManageTab</span>
        <span>&copy; {new Date().getFullYear()}</span>
      </div>
    </footer>
  );
}
