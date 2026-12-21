import { Layers, PlusCircle, X } from 'lucide-react';
import type { ToolConfig } from '../../config/tools';

interface SidebarProps {
  tools: ToolConfig[];
  activeToolId: string;
  isOpen: boolean;
  onSelectTool: (tool: ToolConfig) => void;
  onClose: () => void;
}

export function Sidebar({
  tools,
  activeToolId,
  isOpen,
  onSelectTool,
  onClose,
}: SidebarProps) {
  return (
    <>
      {/* Lớp phủ mờ cho Drawer trên Mobile */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs transition-opacity lg:hidden"
        />
      )}

      <aside
        aria-label="Danh sách công cụ"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 ease-out lg:static lg:z-auto lg:translate-x-0 dark:border-slate-800/80 dark:bg-slate-900 ${
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-5 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900 dark:text-white">
                ManageTab
              </span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Modular Web Toolbox
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tools */}
        <nav className="flex-1 overflow-y-auto p-3">
          <div className="mb-2 px-3 pt-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
            Công cụ ({tools.length})
          </div>
          <ul className="space-y-1.5">
            {tools.map((tool) => {
              const Icon = tool.icon;
              const isActive = tool.id === activeToolId;
              return (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTool(tool);
                      onClose();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition active:scale-[0.99] ${
                      isActive
                        ? 'bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-600/15 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20'
                        : 'font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">
                        {tool.name}
                      </span>
                      <span className="block truncate text-xs font-normal text-slate-500 dark:text-slate-400">
                        {tool.shortName}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Modularity Hint Footer */}
        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800/80">
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700/80 dark:bg-slate-800/40">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <PlusCircle className="h-4 w-4 text-indigo-500" />
              <span>Sẵn sàng mở rộng</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Kiến trúc modular: thêm mini-tool mới trong{' '}
              <code className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-700/80">
                src/config/tools.ts
              </code>
              .
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
