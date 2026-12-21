import { useState, type ReactNode } from 'react';
import type { ToolConfig } from '../../config/tools';
import type { DeviceInfo } from '../../utils/device';
import type { ThemeMode } from '../../utils/theme';
import { Footer } from './Footer';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  tools: ToolConfig[];
  activeTool: ToolConfig;
  device: DeviceInfo;
  theme: ThemeMode;
  onSelectTool: (tool: ToolConfig) => void;
  onToggleTheme: () => void;
  children: ReactNode;
}

export function AppLayout({
  tools,
  activeTool,
  device,
  theme,
  onSelectTool,
  onToggleTheme,
  children,
}: AppLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        tools={tools}
        activeToolId={activeTool.id}
        isOpen={sidebarOpen}
        onSelectTool={onSelectTool}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          activeTool={activeTool}
          device={device}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
          {children}
        </main>

        <Footer />
      </div>
    </div>
  );
}
