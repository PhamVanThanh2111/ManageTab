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

export type TabHealth = 'loading' | 'ok' | 'error' | 'closed';

export interface MonitoredTabInfo {
  tabId: number;
  windowId: number;
  url: string;
  finalUrl: string;
  title: string;
  favIconUrl: string;
  status: string;
  health: TabHealth;
  httpStatus: number | null;
  errorText: string | null;
  closed: boolean;
  updatedAt: number;
  /** Ảnh chụp màn hình JPEG base64 từ Extension (lưu trong RAM phía web) */
  screenshot?: string | null;
  capturedAt?: number | null;
  captureError?: string | null;
}

export interface CaptureProgressEvent {
  tabId: number;
  index: number;
  total: number;
  ok: boolean;
  screenshot: string | null;
  capturedAt: number;
  tabInfo: MonitoredTabInfo | null;
  error: string | null;
}

export interface ExtensionStatus {
  connected: boolean;
  version: string | null;
  capabilities: string[];
  supportsMonitor: boolean;
  supportsOpenOrFocus: boolean;
  supportsDeepProbe: boolean;
  supportsTabProbe: boolean;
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
  openedTabs?: MonitoredTabInfo[];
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

export interface ExtensionCaptureTabResult {
  ok: boolean;
  tabId?: number;
  screenshot?: string;
  capturedAt?: number;
  tabInfo?: MonitoredTabInfo | null;
  error?: string;
}

export interface ExtensionCaptureAllResult {
  ok: boolean;
  capturedCount: number;
  failedCount: number;
  aborted: boolean;
  results?: CaptureProgressEvent[];
  error?: string;
}

export interface ExtensionSyncTabsResult {
  ok: boolean;
  tabs: MonitoredTabInfo[];
  error?: string;
}

export interface ExtensionSimpleResult {
  ok: boolean;
  closedCount?: number;
  error?: string;
}

export interface ExtensionOpenOrFocusResult {
  ok: boolean;
  action?: 'focused' | 'opened';
  tabId?: number | null;
  error?: string;
}

export interface ExtensionDeepProbeResult {
  ok: boolean;
  status: 'ok' | 'timeout' | 'error';
  httpStatus: number | null;
  latencyMs: number | null;
  finalUrl: string;
  title: string;
  detail: string;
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

      if (
        data.requestId !== requestId &&
        !(type === 'MANAGETAB_PING' && data.requestId === null)
      ) {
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

function normalizeCapabilities(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

/**
 * Gửi MANAGETAB_PING để kiểm tra Extension có đang hoạt động trên tab này không.
 */
export async function pingExtension(
  timeoutMs = 700,
): Promise<{ connected: boolean; version: string | null; capabilities: string[] }> {
  try {
    const res = await sendExtensionRequest<
      Record<string, never>,
      { version?: string; capabilities?: unknown }
    >('MANAGETAB_PING', 'MANAGETAB_PONG', {}, timeoutMs);

    return {
      connected: true,
      version: typeof res?.version === 'string' ? res.version : '1.0.0',
      capabilities: normalizeCapabilities(res?.capabilities),
    };
  } catch {
    return {
      connected: false,
      version: null,
      capabilities: [],
    };
  }
}

export async function openUrlsViaExtension(
  params: ExtensionOpenUrlsParams,
): Promise<ExtensionOpenUrlsResult> {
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
      openedTabs: [],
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

export async function syncTabsViaExtension(
  tabIds: number[],
): Promise<ExtensionSyncTabsResult> {
  try {
    return await sendExtensionRequest<{ tabIds: number[] }, ExtensionSyncTabsResult>(
      'MANAGETAB_SYNC_TABS',
      'MANAGETAB_SYNC_TABS_RESULT',
      { tabIds },
      5000,
    );
  } catch (error) {
    return {
      ok: false,
      tabs: [],
      error: error instanceof Error ? error.message : 'Không thể đồng bộ trạng thái tab.',
    };
  }
}

export async function captureTabViaExtension(
  tabId: number,
): Promise<ExtensionCaptureTabResult> {
  try {
    return await sendExtensionRequest<{ tabId: number }, ExtensionCaptureTabResult>(
      'MANAGETAB_CAPTURE_TAB',
      'MANAGETAB_CAPTURE_TAB_RESULT',
      { tabId },
      6000,
    );
  } catch (error) {
    return {
      ok: false,
      tabId,
      error: error instanceof Error ? error.message : 'Không thể chụp ảnh tab.',
    };
  }
}

export async function captureAllTabsViaExtension(
  tabIds: number[],
): Promise<ExtensionCaptureAllResult> {
  // Mỗi tab tốn ~600ms do giới hạn quota 2 lần/giây của Chrome
  const timeoutMs = Math.max(15000, tabIds.length * 1600);
  try {
    return await sendExtensionRequest<
      { tabIds: number[] },
      ExtensionCaptureAllResult
    >('MANAGETAB_CAPTURE_ALL', 'MANAGETAB_CAPTURE_ALL_RESULT', { tabIds }, timeoutMs);
  } catch (error) {
    return {
      ok: false,
      capturedCount: 0,
      failedCount: tabIds.length,
      aborted: false,
      error:
        error instanceof Error
          ? error.message
          : 'Quá trình quét ảnh gặp sự cố hoặc hết thời gian chờ.',
    };
  }
}

export async function cancelCaptureViaExtension(): Promise<ExtensionSimpleResult> {
  try {
    return await sendExtensionRequest<Record<string, never>, ExtensionSimpleResult>(
      'MANAGETAB_CANCEL_CAPTURE',
      'MANAGETAB_CANCEL_CAPTURE_RESULT',
      {},
      2000,
    );
  } catch {
    return { ok: false };
  }
}

export async function focusTabViaExtension(
  tabId: number,
): Promise<ExtensionSimpleResult> {
  try {
    return await sendExtensionRequest<{ tabId: number }, ExtensionSimpleResult>(
      'MANAGETAB_FOCUS_TAB',
      'MANAGETAB_FOCUS_TAB_RESULT',
      { tabId },
      3000,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Không thể chuyển sang tab.',
    };
  }
}

export async function reloadTabViaExtension(
  tabId: number,
): Promise<ExtensionSimpleResult> {
  try {
    return await sendExtensionRequest<{ tabId: number }, ExtensionSimpleResult>(
      'MANAGETAB_RELOAD_TAB',
      'MANAGETAB_RELOAD_TAB_RESULT',
      { tabId },
      3000,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Không thể tải lại tab.',
    };
  }
}

export async function closeTabsViaExtension(
  tabIds: number[],
): Promise<ExtensionSimpleResult> {
  try {
    return await sendExtensionRequest<{ tabIds: number[] }, ExtensionSimpleResult>(
      'MANAGETAB_CLOSE_TABS',
      'MANAGETAB_CLOSE_TABS_RESULT',
      { tabIds },
      4000,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Không thể đóng tab.',
    };
  }
}

/**
 * Kiểm tra các tab đang mở trên trình duyệt:
 * nếu đã mở URL này thì chuyển thẳng qua tab đó, chưa có mới mở tab mới.
 */
export async function openOrFocusUrlViaExtension(
  url: string,
): Promise<ExtensionOpenOrFocusResult> {
  try {
    return await sendExtensionRequest<{ url: string }, ExtensionOpenOrFocusResult>(
      'MANAGETAB_OPEN_OR_FOCUS_URL',
      'MANAGETAB_OPEN_OR_FOCUS_URL_RESULT',
      { url },
      4000,
    );
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể kiểm tra hoặc mở tab qua Extension.',
    };
  }
}

/**
 * Deep Probe qua Extension Background (không bị CORS):
 * Đọc chính xác mã HTTP (200/403/404/502...), tiêu đề trang và phát hiện trang trắng / trang chặn.
 */
export async function deepProbeUrlViaExtension(
  url: string,
  timeoutMs: number,
): Promise<ExtensionDeepProbeResult> {
  try {
    return await sendExtensionRequest<
      { url: string; timeoutMs: number },
      ExtensionDeepProbeResult
    >(
      'MANAGETAB_DEEP_PROBE',
      'MANAGETAB_DEEP_PROBE_RESULT',
      { url, timeoutMs },
      timeoutMs + 3000,
    );
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      httpStatus: null,
      latencyMs: null,
      finalUrl: url,
      title: '',
      detail:
        error instanceof Error
          ? error.message
          : 'Lỗi khi gọi Deep Probe qua Extension.',
    };
  }
}

/**
 * Real Tab Probe qua Extension (v1.4.0+):
 * Mở tab trình duyệt thật ở chế độ nền, bắt chính xác lỗi kết nối (ERR_CONNECTION_CLOSED, DNS, SSL),
 * mã HTTP (403/404/502/522), trang trắng JS và trang chặn WAF/ISP, sau đó tự đóng tab tạm.
 */
export async function tabProbeUrlViaExtension(
  url: string,
  timeoutMs: number,
): Promise<ExtensionDeepProbeResult> {
  try {
    return await sendExtensionRequest<
      { url: string; timeoutMs: number },
      ExtensionDeepProbeResult
    >(
      'MANAGETAB_TAB_PROBE',
      'MANAGETAB_TAB_PROBE_RESULT',
      { url, timeoutMs },
      timeoutMs + 5000,
    );
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      httpStatus: null,
      latencyMs: null,
      finalUrl: url,
      title: '',
      detail:
        error instanceof Error
          ? error.message
          : 'Lỗi khi kiểm tra bằng tab thật qua Extension.',
    };
  }
}

export async function cancelTabProbesViaExtension(): Promise<ExtensionSimpleResult> {
  try {
    return await sendExtensionRequest<Record<string, never>, ExtensionSimpleResult>(
      'MANAGETAB_CANCEL_TAB_PROBES',
      'MANAGETAB_CANCEL_TAB_PROBES_RESULT',
      {},
      2000,
    );
  } catch {
    return { ok: false };
  }
}

/**
 * Đăng ký lắng nghe sự kiện đẩy thời gian thực từ Extension (`MANAGETAB_TAB_UPDATE` & `MANAGETAB_CAPTURE_PROGRESS`).
 */
export function subscribeExtensionEvents(handlers: {
  onTabUpdate?: (tab: MonitoredTabInfo) => void;
  onCaptureProgress?: (event: CaptureProgressEvent) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  const onMessage = (event: MessageEvent<ExtensionMessageEnvelope>) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== EXT_SOURCE) return;

    if (data.type === 'MANAGETAB_TAB_UPDATE' && handlers.onTabUpdate && data.payload) {
      handlers.onTabUpdate(data.payload as MonitoredTabInfo);
    } else if (
      data.type === 'MANAGETAB_CAPTURE_PROGRESS' &&
      handlers.onCaptureProgress &&
      data.payload
    ) {
      handlers.onCaptureProgress(data.payload as CaptureProgressEvent);
    }
  };

  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

/**
 * React Hook quản lý kết nối hai chiều với ManageTab Companion Extension.
 */
export function useExtensionBridge() {
  const [status, setStatus] = useState<ExtensionStatus>({
    connected: false,
    version: null,
    capabilities: [],
    supportsMonitor: false,
    supportsOpenOrFocus: false,
    supportsDeepProbe: false,
    supportsTabProbe: false,
    checking: true,
  });

  const recheckConnection = useCallback(async () => {
    setStatus((prev) => ({ ...prev, checking: true }));
    const res = await pingExtension(700);
    setStatus({
      connected: res.connected,
      version: res.version,
      capabilities: res.capabilities,
      supportsMonitor: res.capabilities.includes('tabMonitor'),
      supportsOpenOrFocus: res.capabilities.includes('openOrFocus'),
      supportsDeepProbe: res.capabilities.includes('deepProbe'),
      supportsTabProbe: res.capabilities.includes('tabProbe'),
      checking: false,
    });
    return res.connected;
  }, []);

  useEffect(() => {
    let active = true;

    const onMessage = (
      event: MessageEvent<
        ExtensionMessageEnvelope<{ version?: string; capabilities?: unknown }>
      >,
    ) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== EXT_SOURCE || data.type !== 'MANAGETAB_PONG') {
        return;
      }
      if (active) {
        const capabilities = normalizeCapabilities(data.payload?.capabilities);
        setStatus({
          connected: true,
          version:
            typeof data.payload?.version === 'string'
              ? data.payload.version
              : '1.0.0',
          capabilities,
          supportsMonitor: capabilities.includes('tabMonitor'),
          supportsOpenOrFocus: capabilities.includes('openOrFocus'),
          supportsDeepProbe: capabilities.includes('deepProbe'),
          supportsTabProbe: capabilities.includes('tabProbe'),
          checking: false,
        });
      }
    };

    window.addEventListener('message', onMessage);

    (async () => {
      const firstTry = await pingExtension(500);
      if (!active) return;

      if (firstTry.connected) {
        setStatus({
          connected: true,
          version: firstTry.version,
          capabilities: firstTry.capabilities,
          supportsMonitor: firstTry.capabilities.includes('tabMonitor'),
          supportsOpenOrFocus: firstTry.capabilities.includes('openOrFocus'),
          supportsDeepProbe: firstTry.capabilities.includes('deepProbe'),
          supportsTabProbe: firstTry.capabilities.includes('tabProbe'),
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
          capabilities: secondTry.capabilities,
          supportsMonitor: secondTry.capabilities.includes('tabMonitor'),
          supportsOpenOrFocus: secondTry.capabilities.includes('openOrFocus'),
          supportsDeepProbe: secondTry.capabilities.includes('deepProbe'),
          supportsTabProbe: secondTry.capabilities.includes('tabProbe'),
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
    syncTabs: syncTabsViaExtension,
    captureTab: captureTabViaExtension,
    captureAllTabs: captureAllTabsViaExtension,
    cancelCapture: cancelCaptureViaExtension,
    focusTab: focusTabViaExtension,
    reloadTab: reloadTabViaExtension,
    closeTabs: closeTabsViaExtension,
    openOrFocusUrl: openOrFocusUrlViaExtension,
    deepProbeUrl: deepProbeUrlViaExtension,
    tabProbeUrl: tabProbeUrlViaExtension,
    cancelTabProbes: cancelTabProbesViaExtension,
  };
}
