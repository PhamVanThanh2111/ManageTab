import { useCallback, useEffect, useState } from 'react';

const WEB_SOURCE = 'managetab-web';
const EXT_SOURCE = 'managetab-extension';

/**
 * 9 màu chuẩn của API `chrome.tabGroups.ColorEnum` trên Chrome / Edge.
 */
export type TabGroupColor =
  | 'grey'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'cyan'
  | 'orange';

export interface TabGroupColorMeta {
  id: TabGroupColor;
  label: string;
  swatchClass: string;
  badgeClass: string;
}

export const TAB_GROUP_COLORS: TabGroupColorMeta[] = [
  {
    id: 'grey',
    label: 'Xám',
    swatchClass: 'bg-slate-500',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
  },
  {
    id: 'blue',
    label: 'Xanh dương',
    swatchClass: 'bg-blue-500',
    badgeClass:
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-200',
  },
  {
    id: 'red',
    label: 'Đỏ',
    swatchClass: 'bg-red-500',
    badgeClass:
      'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200',
  },
  {
    id: 'yellow',
    label: 'Vàng',
    swatchClass: 'bg-amber-400',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200',
  },
  {
    id: 'green',
    label: 'Xanh lá',
    swatchClass: 'bg-emerald-500',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
  {
    id: 'pink',
    label: 'Hồng',
    swatchClass: 'bg-pink-500',
    badgeClass:
      'border-pink-300 bg-pink-50 text-pink-700 dark:border-pink-500/40 dark:bg-pink-950/50 dark:text-pink-200',
  },
  {
    id: 'purple',
    label: 'Tím',
    swatchClass: 'bg-purple-500',
    badgeClass:
      'border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-500/40 dark:bg-purple-950/50 dark:text-purple-200',
  },
  {
    id: 'cyan',
    label: 'Xanh ngọc',
    swatchClass: 'bg-cyan-500',
    badgeClass:
      'border-cyan-300 bg-cyan-50 text-cyan-700 dark:border-cyan-500/40 dark:bg-cyan-950/50 dark:text-cyan-200',
  },
  {
    id: 'orange',
    label: 'Cam',
    swatchClass: 'bg-orange-500',
    badgeClass:
      'border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-500/40 dark:bg-orange-950/50 dark:text-orange-200',
  },
];

export function isValidTabGroupColor(value: unknown): value is TabGroupColor {
  return (
    typeof value === 'string' &&
    TAB_GROUP_COLORS.some((color) => color.id === value)
  );
}

export function getTabGroupColorMeta(color: TabGroupColor): TabGroupColorMeta {
  return (
    TAB_GROUP_COLORS.find((item) => item.id === color) ?? TAB_GROUP_COLORS[1]
  );
}

export interface ExtensionStatus {
  connected: boolean;
  version: string | null;
  checking: boolean;
}

export interface ExtensionOpenUrlsParams {
  urls: string[];
  useTabGroup: boolean;
  groupTitle: string;
  groupColor: TabGroupColor;
  groupId: number | null;
  activeInBackground: boolean;
}

export interface ExtensionOpenUrlsResult {
  ok: boolean;
  openedUrls: string[];
  failedUrls: string[];
  groupId: number | null;
  reusedGroup: boolean;
  groupRecreated: boolean;
  error?: string;
}

export interface ExtensionUngroupResult {
  ok: boolean;
  ungroupedCount: number;
  alreadyClosed?: boolean;
  error?: string;
}

export interface ExtensionCheckGroupResult {
  ok: boolean;
  exists: boolean;
  title?: string;
  color?: TabGroupColor;
  tabCount?: number;
  error?: string;
}

interface ExtensionMessageEnvelope<T = unknown> {
  source?: string;
  type?: string;
  requestId?: string | null;
  payload?: T;
}

let requestCounter = 0;

function createRequestId(prefix: string): string {
  requestCounter += 1;
  return `${prefix}-${Date.now()}-${requestCounter}`;
}

function getTargetOrigin(): string {
  if (typeof window === 'undefined') return '*';
  return window.location.origin === 'null' ? '*' : window.location.origin;
}

/**
 * Gửi một lệnh bất đồng bộ qua `window.postMessage` tới content_script của Extension
 * và đợi phản hồi khớp `requestId` (kèm timeout bảo vệ).
 */
function sendExtensionRequest<TPayload, TResult>(
  type: string,
  expectedResponseType: string,
  payload: TPayload,
  timeoutMs: number,
): Promise<TResult> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Không chạy trong môi trường trình duyệt.'));
  }

  const requestId = createRequestId(type);

  return new Promise<TResult>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timerId);
    };

    const onMessage = (event: MessageEvent<ExtensionMessageEnvelope<TResult>>) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== EXT_SOURCE) return;
      if (data.type !== expectedResponseType) return;

      // Cho phép khớp requestId, hoặc nhận PONG broadcast nếu đang PING
      if (data.requestId !== requestId && !(type === 'MANAGETAB_PING' && data.requestId === null)) {
        return;
      }

      if (!settled) {
        settled = true;
        cleanup();
        resolve(data.payload as TResult);
      }
    };

    const timerId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Hết thời gian chờ phản hồi từ Extension ManageTab.'));
      }
    }, timeoutMs);

    window.addEventListener('message', onMessage);

    window.postMessage(
      {
        source: WEB_SOURCE,
        type,
        requestId,
        payload,
      },
      getTargetOrigin(),
    );
  });
}

/**
 * Gửi MANAGETAB_PING để kiểm tra Extension có đang hoạt động trên tab này không.
 */
export async function pingExtension(
  timeoutMs = 700,
): Promise<{ connected: boolean; version: string | null }> {
  try {
    const res = await sendExtensionRequest<
      Record<string, never>,
      { version?: string }
    >('MANAGETAB_PING', 'MANAGETAB_PONG', {}, timeoutMs);

    return {
      connected: true,
      version: typeof res?.version === 'string' ? res.version : '1.0.0',
    };
  } catch {
    return {
      connected: false,
      version: null,
    };
  }
}

/**
 * Mở danh sách URL thông qua Extension (tùy chọn gom nhóm hoặc nối tiếp vào groupId cũ).
 */
export async function openUrlsViaExtension(
  params: ExtensionOpenUrlsParams,
): Promise<ExtensionOpenUrlsResult> {
  // Timeout linh hoạt theo số lượng link
  const timeoutMs = Math.max(8000, params.urls.length * 400);
  try {
    return await sendExtensionRequest<
      ExtensionOpenUrlsParams,
      ExtensionOpenUrlsResult
    >('MANAGETAB_OPEN_URLS', 'MANAGETAB_OPEN_URLS_RESULT', params, timeoutMs);
  } catch (error) {
    return {
      ok: false,
      openedUrls: [],
      failedUrls: params.urls,
      groupId: params.groupId,
      reusedGroup: false,
      groupRecreated: false,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể gửi lệnh mở tab tới Extension.',
    };
  }
}

/**
 * Gửi lệnh rã nhóm (Ungroup) toàn bộ tab đang thuộc `groupId` trên trình duyệt.
 */
export async function ungroupViaExtension(
  groupId: number,
): Promise<ExtensionUngroupResult> {
  try {
    return await sendExtensionRequest<{ groupId: number }, ExtensionUngroupResult>(
      'MANAGETAB_UNGROUP',
      'MANAGETAB_UNGROUP_RESULT',
      { groupId },
      4000,
    );
  } catch (error) {
    return {
      ok: false,
      ungroupedCount: 0,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể gửi lệnh rã nhóm tới Extension.',
    };
  }
}

/**
 * Kiểm tra xem một `groupId` đã lưu có còn tồn tại trên trình duyệt không.
 */
export async function checkGroupViaExtension(
  groupId: number,
): Promise<ExtensionCheckGroupResult> {
  try {
    return await sendExtensionRequest<
      { groupId: number },
      ExtensionCheckGroupResult
    >('MANAGETAB_CHECK_GROUP', 'MANAGETAB_CHECK_GROUP_RESULT', { groupId }, 3000);
  } catch (error) {
    return {
      ok: false,
      exists: false,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể kiểm tra trạng thái nhóm tab.',
    };
  }
}

/**
 * React Hook quản lý kết nối hai chiều với ManageTab Companion Extension.
 * - Tự động PING khi mount + lắng nghe sự kiện MANAGETAB_PONG chủ động từ content_script.
 * - Hoàn toàn an toàn trên Mobile / trình duyệt chưa cài Extension (connected = false).
 */
export function useExtensionBridge() {
  const [status, setStatus] = useState<ExtensionStatus>({
    connected: false,
    version: null,
    checking: true,
  });

  const recheckConnection = useCallback(async () => {
    setStatus((prev) => ({ ...prev, checking: true }));
    const res = await pingExtension(700);
    setStatus({
      connected: res.connected,
      version: res.version,
      checking: false,
    });
    return res.connected;
  }, []);

  useEffect(() => {
    let active = true;

    // Lắng nghe phản hồi PONG chủ động nếu content_script inject sau React mount
    const onMessage = (
      event: MessageEvent<ExtensionMessageEnvelope<{ version?: string }>>,
    ) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== EXT_SOURCE || data.type !== 'MANAGETAB_PONG') {
        return;
      }
      if (active) {
        setStatus({
          connected: true,
          version:
            typeof data.payload?.version === 'string'
              ? data.payload.version
              : '1.0.0',
          checking: false,
        });
      }
    };

    window.addEventListener('message', onMessage);

    // Ping lần 1 ngay khi mount; nếu chưa thấy, thử lại nhanh 1 lần sau 350ms
    (async () => {
      const firstTry = await pingExtension(500);
      if (!active) return;

      if (firstTry.connected) {
        setStatus({
          connected: true,
          version: firstTry.version,
          checking: false,
        });
        return;
      }

      window.setTimeout(async () => {
        if (!active) return;
        const secondTry = await pingExtension(500);
        if (!active) return;
        setStatus({
          connected: secondTry.connected,
          version: secondTry.version,
          checking: false,
        });
      }, 350);
    })();

    return () => {
      active = false;
      window.removeEventListener('message', onMessage);
    };
  }, []);

  return {
    status,
    recheckConnection,
    openUrls: openUrlsViaExtension,
    ungroup: ungroupViaExtension,
    checkGroup: checkGroupViaExtension,
  };
}
