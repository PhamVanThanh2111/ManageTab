import type { DeviceCheckResult } from '../types';

/**
 * Kiểm tra khả năng truy cập của 1 URL trực tiếp từ trình duyệt hiện tại
 * (đi qua đúng đường mạng LAN của PC hoặc VPN Kuaifan của iPhone).
 *
 * Dùng `fetch(..., { mode: 'no-cors', cache: 'no-store' })` kèm AbortController:
 * - Nếu server phản hồi trước timeout => `reachable` kèm độ trễ (ms).
 * - Nếu vượt timeout => `timeout` (đặc trưng khi GFW/VPN drop gói tin).
 * - Nếu reject nhanh => `error` (DNS chết, từ chối kết nối, lỗi SSL) hoặc `mixed_content`
 *   nếu đang chạy trang HTTPS mà probe link HTTP thuần.
 */
export async function probeSingleUrl(
  url: string,
  timeoutMs: number,
  outerSignal?: AbortSignal,
): Promise<DeviceCheckResult> {
  const startedAt = performance.now();
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = url.startsWith('http://');

  const controller = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      return {
        status: 'idle',
        latencyMs: null,
        detail: 'Đã hủy',
        checkedAt: null,
      };
    }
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
      latencyMs: elapsed,
      detail: `Có phản hồi (${elapsed}ms)`,
      manual: false,
      checkedAt: Date.now(),
    };
  } catch {
    const elapsed = Math.max(1, Math.round(performance.now() - startedAt));

    // Bị người dùng bấm Dừng quét
    if (outerSignal?.aborted && !timedOut) {
      return {
        status: 'idle',
        latencyMs: null,
        detail: '',
        manual: false,
        checkedAt: null,
      };
    }

    if (timedOut) {
      return {
        status: 'timeout',
        latencyMs: elapsed,
        detail: `Hết giờ (>${Math.round(timeoutMs / 1000)}s)`,
        manual: false,
        checkedAt: Date.now(),
      };
    }

    // Cảnh báo rõ khi trang web đang chạy HTTPS mà gọi link HTTP thuần (bị trình duyệt chặn Mixed Content)
    if (isHttpsPage && isHttpTarget && elapsed < 150) {
      return {
        status: 'mixed_content',
        latencyMs: elapsed,
        detail: 'Link HTTP bị chặn Mixed Content — bấm mở tab để kiểm tra',
        manual: false,
        checkedAt: Date.now(),
      };
    }

    return {
      status: 'error',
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
  onStartUrl: (url: string) => void;
  onResultUrl: (
    url: string,
    result: DeviceCheckResult,
    completedCount: number,
    totalCount: number,
  ) => void;
}

/**
 * Chạy pool kiểm tra song song `concurrency` luồng để quét 600–700 link nhanh và ổn định trên Safari iOS.
 */
export async function runConcurrentProbePool({
  urls,
  concurrency,
  timeoutMs,
  signal,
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

      const result = await probeSingleUrl(url, timeoutMs, signal);
      if (signal.aborted && result.status === 'idle') {
        // Trả về idle để không ghi đè trạng thái khi người dùng bấm Dừng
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
