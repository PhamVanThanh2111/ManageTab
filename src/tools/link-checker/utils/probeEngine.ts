import type { ExtensionDeepProbeResult } from '../../../utils/extensionBridge';
import type { DeviceCheckResult } from '../types';

export type DeepProbeFn = (
  url: string,
  timeoutMs: number,
) => Promise<ExtensionDeepProbeResult>;

/**
 * Kiểm tra khả năng truy cập của 1 URL trực tiếp từ thiết bị hiện tại:
 * 1) Nếu có Extension Deep Probe (trên PC): gọi `fetch` thật không bị CORS từ Service Worker
 *    => đọc chính xác HTTP status (200 vs 403/404/502/503), tiêu đề trang & phát hiện trang trắng / trang chặn!
 * 2) Nếu không có Extension (trên iPhone / Android / Desktop chưa cài): dùng `fetch(..., { mode: 'no-cors' })`
 *    => lọc chính xác lỗi mạng / DNS / SSL / Timeout; những link có phản hồi tầng mạng được gắn nhãn
 *    `reachable` ("Có tín hiệu — chưa đọc được mã 403/404/502") để tránh báo nhầm là chắc chắn OK.
 */
export async function probeSingleUrl(
  url: string,
  timeoutMs: number,
  outerSignal?: AbortSignal,
  deepProbe?: DeepProbeFn,
): Promise<DeviceCheckResult> {
  if (outerSignal?.aborted) {
    return {
      status: 'idle',
      httpStatus: null,
      latencyMs: null,
      detail: '',
      manual: false,
      checkedAt: null,
    };
  }

  // Nhánh 1: Deep Probe chính xác cao qua ManageTab Extension (v1.3.0+)
  if (deepProbe) {
    const res = await deepProbe(url, timeoutMs);
    if (outerSignal?.aborted) {
      return {
        status: 'idle',
        httpStatus: null,
        latencyMs: null,
        detail: '',
        manual: false,
        checkedAt: null,
      };
    }

    return {
      status: res.status,
      httpStatus: res.httpStatus,
      latencyMs: res.latencyMs,
      detail: res.detail || res.error || '',
      manual: false,
      checkedAt: Date.now(),
    };
  }

  // Nhánh 2: Network Probe (no-cors) thuần trình duyệt cho Android / iPhone
  const startedAt = performance.now();
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = url.startsWith('http://');

  const controller = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  const timerId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    await fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal,
    });

    const elapsed = Math.max(1, Math.round(performance.now() - startedAt));
    return {
      status: 'reachable',
      httpStatus: null,
      latencyMs: elapsed,
      detail: `Server có phản hồi (${elapsed}ms) — no-cors không đọc được mã 403/404/502, nên bấm mở xác nhận`,
      manual: false,
      checkedAt: Date.now(),
    };
  } catch {
    const elapsed = Math.max(1, Math.round(performance.now() - startedAt));

    if (outerSignal?.aborted && !timedOut) {
      return {
        status: 'idle',
        httpStatus: null,
        latencyMs: null,
        detail: '',
        manual: false,
        checkedAt: null,
      };
    }

    if (timedOut) {
      return {
        status: 'timeout',
        httpStatus: null,
        latencyMs: elapsed,
        detail: `Hết giờ (>${Math.round(timeoutMs / 1000)}s)`,
        manual: false,
        checkedAt: Date.now(),
      };
    }

    if (isHttpsPage && isHttpTarget && elapsed < 150) {
      return {
        status: 'mixed_content',
        httpStatus: null,
        latencyMs: elapsed,
        detail: 'Link HTTP bị chặn Mixed Content trên trang HTTPS — bấm mở tab để kiểm tra',
        manual: false,
        checkedAt: Date.now(),
      };
    }

    return {
      status: 'error',
      httpStatus: null,
      latencyMs: elapsed,
      detail: 'Không kết nối được (DNS / SSL / VPN chặn)',
      manual: false,
      checkedAt: Date.now(),
    };
  } finally {
    window.clearTimeout(timerId);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

export interface ConcurrentProbeOptions {
  urls: string[];
  concurrency: number;
  timeoutMs: number;
  signal: AbortSignal;
  deepProbe?: DeepProbeFn;
  onStartUrl: (url: string) => void;
  onResultUrl: (
    url: string,
    result: DeviceCheckResult,
    completedCount: number,
    totalCount: number,
  ) => void;
}

/**
 * Chạy pool kiểm tra song song `concurrency` luồng.
 */
export async function runConcurrentProbePool({
  urls,
  concurrency,
  timeoutMs,
  signal,
  deepProbe,
  onStartUrl,
  onResultUrl,
}: ConcurrentProbeOptions): Promise<{ completed: number; aborted: boolean }> {
  const total = urls.length;
  if (total === 0) return { completed: 0, aborted: false };

  const workerCount = Math.max(1, Math.min(concurrency, total));
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (!signal.aborted) {
      const idx = cursor;
      cursor += 1;
      if (idx >= total) break;

      const url = urls[idx];
      onStartUrl(url);

      const result = await probeSingleUrl(url, timeoutMs, signal, deepProbe);
      if (signal.aborted && result.status === 'idle') {
        onResultUrl(url, result, completed, total);
        break;
      }

      completed += 1;
      onResultUrl(url, result, completed, total);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { completed, aborted: signal.aborted };
}
