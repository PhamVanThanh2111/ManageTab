import type { ExtensionDeepProbeResult } from '../../../utils/extensionBridge';
import type { DeviceCheckResult } from '../types';

export type DeepProbeFn = (
  url: string,
  timeoutMs: number,
) => Promise<ExtensionDeepProbeResult>;

/**
 * Đầu dò phụ qua thẻ `<img>` tải `origin/favicon.ico` (`Sec-Fetch-Dest: image`):
 * - Nhiều WAF/server chặn hoặc thả trôi request `fetch` (`Sec-Fetch-Dest: empty`), nhưng vẫn cho tải favicon.
 * - CHỈ trả về `true` khi sự kiện `onload` kích hoạt (tức tải được ảnh thật 200 OK từ đúng origin đó),
 *   không bao giờ tạo báo dương giả (false positive).
 */
function probeFaviconImage(
  url: string,
  timeoutMs: number,
  outerSignal?: AbortSignal,
): Promise<{ ok: boolean; elapsed: number }> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || outerSignal?.aborted) {
      resolve({ ok: false, elapsed: 0 });
      return;
    }

    let faviconUrl = '';
    try {
      const parsed = new URL(url);
      // Tránh mixed-content nếu trang web đang chạy HTTPS mà link đích là HTTP
      if (window.location.protocol === 'https:' && parsed.protocol === 'http:') {
        resolve({ ok: false, elapsed: 0 });
        return;
      }
      faviconUrl = `${parsed.origin}/favicon.ico?_mt=${Date.now()}`;
    } catch {
      resolve({ ok: false, elapsed: 0 });
      return;
    }

    const startedAt = performance.now();
    const img = new Image();
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      img.onload = null;
      img.onerror = null;
      img.src = '';
      if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
      resolve({ ok, elapsed: Math.max(1, Math.round(performance.now() - startedAt)) });
    };

    const onAbort = () => finish(false);
    if (outerSignal) {
      outerSignal.addEventListener('abort', onAbort, { once: true });
    }

    const timerId = window.setTimeout(() => finish(false), timeoutMs);

    img.referrerPolicy = 'no-referrer';
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = faviconUrl;
  });
}

/**
 * Kiểm tra khả năng truy cập của 1 URL trực tiếp từ thiết bị hiện tại:
 * 1) Nếu có Extension (Tab Probe / Deep Probe): dùng Extension để đọc kết quả thật không bị CORS.
 * 2) Nếu không có Extension (Chrome Android / Safari iPhone):
 *    - Dùng `fetch(..., { mode: 'no-cors', cache: 'no-store' })`
 *    - Nếu `fetch` bị WAF drop/timeout hoặc lỗi mạng => thử đầu dò phụ `favicon.ico` (`Sec-Fetch-Dest: image`)
 *    - Nếu `fetch` phản hồi chậm bất thường (>= 8s) => tự xác minh lại nhanh 6s để loại link chập chờn / proxy lỗi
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

  // Nhánh 1: Extension Probe (Mở tab thật hoặc Deep Probe Fetch)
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

  // Nhánh 2: Network Probe (no-cors) + Favicon Image Fallback tối ưu cho Chrome Android / Safari iPhone
  const runNoCorsAttempt = async (
    targetUrl: string,
    attemptTimeoutMs: number,
  ): Promise<
    | { ok: true; elapsed: number }
    | { ok: false; elapsed: number; timedOut: boolean; aborted: boolean }
  > => {
    const startedAt = performance.now();
    const controller = new AbortController();
    let timedOut = false;

    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) {
        return { ok: false, elapsed: 0, timedOut: false, aborted: true };
      }
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }

    const timerId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, attemptTimeoutMs);

    try {
      await fetch(targetUrl, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
      });
      return {
        ok: true,
        elapsed: Math.max(1, Math.round(performance.now() - startedAt)),
      };
    } catch {
      const elapsed = Math.max(1, Math.round(performance.now() - startedAt));
      return {
        ok: false,
        elapsed,
        timedOut,
        aborted: Boolean(outerSignal?.aborted && !timedOut),
      };
    } finally {
      window.clearTimeout(timerId);
      if (outerSignal) {
        outerSignal.removeEventListener('abort', onOuterAbort);
      }
    }
  };

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = /^http:\/\//i.test(url);

  // Khi trang đang chạy HTTPS mà link là HTTP thuần, thử luôn bản HTTPS để tránh bị chặn Mixed Content oan
  const probeUrl =
    isHttpsPage && isHttpTarget ? url.replace(/^http:\/\//i, 'https://') : url;

  const first = await runNoCorsAttempt(probeUrl, timeoutMs);

  if (first.ok) {
    // Nếu phản hồi chậm >= 8s (rất dễ là CDN/proxy đợi origin chết rồi trả lỗi 502/522),
    // xác minh lại nhanh 6s để lọc link chập chờn
    if (first.elapsed >= 8000) {
      const verify = await runNoCorsAttempt(
        probeUrl,
        Math.min(6000, timeoutMs),
      );
      if (!verify.ok) {
        if (verify.aborted) {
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
          status: 'error',
          httpStatus: null,
          latencyMs: first.elapsed,
          detail: `Kết nối không ổn định / nghi lỗi proxy (lần 1: ${first.elapsed}ms, xác minh lại thất bại)`,
          manual: false,
          checkedAt: Date.now(),
        };
      }
    }

    return {
      status: 'reachable',
      httpStatus: null,
      latencyMs: first.elapsed,
      detail:
        isHttpsPage && isHttpTarget
          ? `Server phản hồi qua HTTPS (${first.elapsed}ms) — kiểm tra giao diện bằng Duyệt lưới Iframe`
          : `Server có phản hồi (${first.elapsed}ms) — kiểm tra giao diện bằng Duyệt lưới Iframe`,
      manual: false,
      checkedAt: Date.now(),
    };
  }

  if (first.aborted) {
    return {
      status: 'idle',
      httpStatus: null,
      latencyMs: null,
      detail: '',
      manual: false,
      checkedAt: null,
    };
  }

  // Fallback đầu dò ảnh (favicon.ico): cứu các server chặn `fetch` (`Sec-Fetch-Dest: empty`) nhưng vẫn mở bình thường
  const favCheck = await probeFaviconImage(
    probeUrl,
    Math.min(5000, timeoutMs),
    outerSignal,
  );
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

  if (favCheck.ok) {
    return {
      status: 'reachable',
      httpStatus: null,
      latencyMs: favCheck.elapsed,
      detail: `Phản hồi qua favicon (${favCheck.elapsed}ms — server có thể chặn fetch, nên xem khung Iframe)`,
      manual: false,
      checkedAt: Date.now(),
    };
  }

  if (isHttpsPage && isHttpTarget) {
    return {
      status: 'mixed_content',
      httpStatus: null,
      latencyMs: first.elapsed,
      detail:
        'Link HTTP (không vào được qua HTTPS) — bấm Mở tab để kiểm tra giao thức HTTP gốc',
      manual: false,
      checkedAt: Date.now(),
    };
  }

  if (first.timedOut) {
    return {
      status: 'timeout',
      httpStatus: null,
      latencyMs: first.elapsed,
      detail: `Hết giờ (>${Math.round(timeoutMs / 1000)}s)`,
      manual: false,
      checkedAt: Date.now(),
    };
  }

  return {
    status: 'error',
    httpStatus: null,
    latencyMs: first.elapsed,
    detail: 'Không kết nối được (DNS / SSL / VPN chặn)',
    manual: false,
    checkedAt: Date.now(),
  };
}

export interface ConcurrentProbeOptions {
  urls: string[];
  concurrency: number;
  timeoutMs: number;
  signal: AbortSignal;
  deepProbe?: DeepProbeFn;
  /** Nếu bật (khuyên dùng cho Mobile VPN), tự chạy lại các link bị Timeout ở mức 2 luồng để tránh timeout oan do nghẽn VPN */
  retryTimeoutsCalmly?: boolean;
  onPhaseChange?: (phase: 'main' | 'retry', retryTotal?: number) => void;
  onStartUrl: (url: string) => void;
  onResultUrl: (
    url: string,
    result: DeviceCheckResult,
    completedCount: number,
    totalCount: number,
  ) => void;
}

/**
 * Chạy pool kiểm tra song song `concurrency` luồng, kèm lượt xác minh lại êm ái (2 luồng)
 * cho các link bị Timeout để hạn chế tối đa tình trạng timeout oan do nghẽn VPN trên điện thoại.
 */
export async function runConcurrentProbePool({
  urls,
  concurrency,
  timeoutMs,
  signal,
  deepProbe,
  retryTimeoutsCalmly = false,
  onPhaseChange,
  onStartUrl,
  onResultUrl,
}: ConcurrentProbeOptions): Promise<{
  completed: number;
  retriedCount: number;
  aborted: boolean;
}> {
  const total = urls.length;
  if (total === 0) return { completed: 0, retriedCount: 0, aborted: false };

  onPhaseChange?.('main');
  const timedOutUrls: string[] = [];

  const runPass = async (
    passUrls: string[],
    passConcurrency: number,
    isRetryPass: boolean,
  ): Promise<number> => {
    const passTotal = passUrls.length;
    const workerCount = Math.max(1, Math.min(passConcurrency, passTotal));
    let cursor = 0;
    let completed = 0;

    async function worker() {
      while (!signal.aborted) {
        const idx = cursor;
        cursor += 1;
        if (idx >= passTotal) break;

        const url = passUrls[idx];
        onStartUrl(url);

        const result = await probeSingleUrl(url, timeoutMs, signal, deepProbe);
        if (signal.aborted && result.status === 'idle') {
          onResultUrl(url, result, completed, passTotal);
          break;
        }

        if (!isRetryPass && result.status === 'timeout') {
          timedOutUrls.push(url);
        }

        completed += 1;
        onResultUrl(url, result, completed, passTotal);
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return completed;
  };

  const mainCompleted = await runPass(urls, concurrency, false);

  // Lượt 2: nếu đang chạy > 2 luồng và có link bị Timeout, tự kiểm tra lại ở mức 2 luồng cho thoáng VPN
  let retriedCount = 0;
  if (
    !signal.aborted &&
    retryTimeoutsCalmly &&
    concurrency > 2 &&
    timedOutUrls.length > 0
  ) {
    onPhaseChange?.('retry', timedOutUrls.length);
    retriedCount = await runPass(timedOutUrls, 2, true);
  }

  return {
    completed: mainCompleted,
    retriedCount,
    aborted: signal.aborted,
  };
}
