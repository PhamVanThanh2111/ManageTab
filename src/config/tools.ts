import type { ComponentType } from 'react';
import { ExternalLink, type LucideIcon } from 'lucide-react';
import { BulkUrlOpener } from '../tools/bulk-url-opener';

export interface ToolConfig {
  /** Định danh duy nhất của công cụ */
  id: string;
  /** Tên hiển thị đầy đủ */
  name: string;
  /** Tên ngắn dùng cho breadcrumb / mobile header */
  shortName: string;
  /** Biểu tượng từ lucide-react */
  icon: LucideIcon;
  /** Đường dẫn hash/route (ví dụ: '/bulk-url-opener') */
  route: string;
  /** Component chính của công cụ */
  component: ComponentType;
  /** Mô tả ngắn gọn chức năng */
  description: string;
  /** Nhãn tùy chọn (ví dụ: 'Mới', 'Phổ biến') */
  badge?: string;
}

/**
 * Danh sách công cụ trung tâm.
 * Để thêm mini-tool mới sau này, chỉ cần tạo thư mục trong `src/tools/<tool-name>/`
 * và thêm 1 object vào mảng TOOLS bên dưới.
 */
export const TOOLS: ToolConfig[] = [
  {
    id: 'bulk-url-opener',
    name: 'Bulk URL Opener',
    shortName: 'Mở hàng loạt link',
    icon: ExternalLink,
    route: '/bulk-url-opener',
    component: BulkUrlOpener,
    description:
      'Mở nhiều đường dẫn cùng lúc, chia lô thông minh hoặc chạm mở nhanh tối ưu cho iPhone, Android và Desktop.',
    badge: 'Sẵn sàng',
  },
];

export const DEFAULT_TOOL_ID = TOOLS[0].id;

export function findToolByRoute(route: string): ToolConfig {
  const normalized = route.replace(/^#/, '').trim();
  return (
    TOOLS.find((tool) => tool.route === normalized || tool.id === normalized) ??
    TOOLS[0]
  );
}
