import type { TabGroupColor } from '../../utils/extensionBridge';

export type OpenMode = 'all' | 'batch' | 'checklist';

export type DelayOption = 0 | 200 | 500 | 1000;

export type CameraGridColumns = 2 | 3 | 4 | 5 | 6;

export interface ParsedUrlItem {
  /** ID ổn định theo URL + thứ tự (hỗ trợ trường hợp không bật lọc trùng) */
  id: string;
  /** URL đã chuẩn hóa đầy đủ (có http:// hoặc https://) */
  url: string;
  /** Tên miền hiển thị nhanh */
  hostname: string;
  /** Phần đường dẫn/query rút gọn cho giao diện mobile */
  displayPath: string;
  /** Chuỗi gốc người dùng nhập vào */
  raw: string;
}

export interface InvalidUrlItem {
  raw: string;
  reason: string;
}

export interface ParseUrlsResult {
  validItems: ParsedUrlItem[];
  invalidItems: InvalidUrlItem[];
  duplicateCount: number;
  totalTokens: number;
}

export interface BulkUrlOpenerDraft {
  rawInput: string;
  removeDuplicates: boolean;
  openMode: OpenMode;
  batchSize: number;
  delayMs: DelayOption;
  openedIds: string[];
  /** Cấu hình Extension Tab Groups */
  tabGroupEnabled: boolean;
  tabGroupTitle: string;
  tabGroupColor: TabGroupColor;
  openInBackground: boolean;
  activeGroupId: number | null;
  /** Cấu hình Camera Giám Sát */
  cameraColumns: CameraGridColumns;
  autoCaptureAfterOpen: boolean;
}

export interface ExtensionNotice {
  tone: 'success' | 'info' | 'warning' | 'error';
  message: string;
}
