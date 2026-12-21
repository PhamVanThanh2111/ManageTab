import type { ParsedUrlItem } from '../types';

export interface OpenBatchResult {
  openedIds: string[];
  blockedCount: number;
}

/**
 * Mở một URL trong tab mới và phát hiện chính xác trình duyệt có chặn pop-up hay không.
 *
 * Kỹ thuật xử lý:
 * - Không truyền chuỗi `'noopener,noreferrer'` vào tham số thứ 3 của `window.open`, vì theo chuẩn HTML
 *   điều đó ép `window.open` LUÔN trả về `null` kể cả khi mở thành công (không phát hiện được bị chặn).
 * - Thay vào đó, gọi `window.open(url, '_blank')` để nhận `WindowProxy`:
 *   + Nếu `win` tồn tại => tab mở thành công, lập tức gán `win.opener = null` để chống tabnabbing.
 *   + Kết hợp `<meta name="referrer" content="no-referrer" />` trong `index.html` để ẩn Referer.
 *   + Nếu `win === null` (hoặc `win.closed`) => trình duyệt đã chặn pop-up.
 */
export function openSingleUrl(url: string): boolean {
  try {
    const win = window.open(url, '_blank');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      return false;
    }
    try {
      win.opener = null;
    } catch {
      // Một số trình duyệt bảo vệ cross-origin đã tự tách opener
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Mở đồng loạt danh sách link ngay trong call-stack sự kiện click
 * và trả về đúng những link đã mở thành công vs số link bị trình duyệt chặn.
 */
export function openUrlsSync(items: ParsedUrlItem[]): OpenBatchResult {
  const openedIds: string[] = [];
  let blockedCount = 0;

  for (const item of items) {
    if (openSingleUrl(item.url)) {
      openedIds.push(item.id);
    } else {
      blockedCount += 1;
    }
  }

  return { openedIds, blockedCount };
}

export interface BatchSlice {
  items: ParsedUrlItem[];
  startNumber: number;
  endNumber: number;
  remainingAfter: number;
}

/**
 * Lấy lô (batch) link chưa mở tiếp theo dựa trên kích thước lô người dùng chọn.
 */
export function getNextUnopenedBatch(
  items: ParsedUrlItem[],
  openedSet: ReadonlySet<string>,
  batchSize: number,
): BatchSlice {
  const safeSize = Math.max(1, Math.min(100, Math.floor(batchSize) || 5));
  const unopened = items.filter((item) => !openedSet.has(item.id));
  const slice = unopened.slice(0, safeSize);

  const alreadyOpenedCount = items.length - unopened.length;
  const startNumber = slice.length > 0 ? alreadyOpenedCount + 1 : items.length;
  const endNumber = alreadyOpenedCount + slice.length;
  const remainingAfter = Math.max(0, unopened.length - slice.length);

  return {
    items: slice,
    startNumber,
    endNumber,
    remainingAfter,
  };
}

/**
 * Sao chép chuỗi vào clipboard (có fallback cho các trình duyệt mobile cũ).
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback phía dưới
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
