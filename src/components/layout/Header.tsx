import { Menu, Moon, Sun, Monitor, Smartphone, Layers } from 'lucide-react';
import type { ToolConfig } from '../../config/tools';
import type { DeviceInfo } from '../../utils/device';
import type { ThemeMode } from '../../utils/theme';

interface HeaderProps {
  activeTool: ToolConfig;
  device: DeviceInfo;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSidebar: () => void;
}

export function Header({
  activeTool,
  device,
  theme,
  onToggleTheme,
  onOpenSidebar,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {/* Nút mở Sidebar trên Mobile / Tablet */}
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Mở danh sách công cụ"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Logo gọn trên Mobile (Desktop hiển thị trong Sidebar) */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30 lg:hidden">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  {activeTool.name}
                </h1>
                {activeTool.badge && (
                  <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 sm:inline-flex dark:bg-indigo-500/15 dark:text-indigo-300">
                    {activeTool.badge}
                  </span>
                )}
              </div>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                {activeTool.shortName} · 100% chạy trên trình duyệt
              </p>
            </div>
          </div>
        </div>

        {/* Cụm tiện ích bên phải: Thiết bị + Dark Mode */}
        <div className="flex shrink-0 items-center gap-2">
          <div
            title={`Thiết bị phát hiện: ${device.label}`}
            className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 xs:inline-flex sm:inline-flex dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300"
          >
            {device.isMobile ? (
              <Smartphone className="h-3.5 w-3.5 text-indigo-500" />
            ) : (
              <Monitor className="h-3.5 w-3.5 text-indigo-500" />
            )}
            <span>{device.label}</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark'
                ? 'Chuyển sang giao diện sáng'
                : 'Chuyển sang giao diện tối'
            }
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? (
              <Sun className="h-5 w-5" />
            ) : (
              <Moon className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
