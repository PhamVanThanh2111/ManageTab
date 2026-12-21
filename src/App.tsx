import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppLayout } from './components/layout';
import { findToolByRoute, TOOLS, type ToolConfig } from './config/tools';
import { detectDevice } from './utils/device';
import { useTheme } from './utils/theme';

function getInitialTool(): ToolConfig {
  if (typeof window === 'undefined') return TOOLS[0];
  return findToolByRoute(window.location.hash || window.location.pathname);
}

export function App() {
  const device = useMemo(() => detectDevice(), []);
  const { theme, toggleTheme } = useTheme();
  const [activeTool, setActiveTool] = useState<ToolConfig>(getInitialTool);

  // Đồng bộ công cụ đang chọn với URL hash để hỗ trợ chia sẻ link & điều hướng Back/Forward
  useEffect(() => {
    const onHashChange = () => {
      setActiveTool(findToolByRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleSelectTool = useCallback((tool: ToolConfig) => {
    setActiveTool(tool);
    if (window.location.hash !== `#${tool.route}`) {
      window.location.hash = `#${tool.route}`;
    }
  }, []);

  const ActiveToolComponent = activeTool.component;

  return (
    <AppLayout
      tools={TOOLS}
      activeTool={activeTool}
      device={device}
      theme={theme}
      onSelectTool={handleSelectTool}
      onToggleTheme={toggleTheme}
    >
      <ActiveToolComponent />
    </AppLayout>
  );
}

export default App;
