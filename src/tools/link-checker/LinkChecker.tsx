import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  Info,
  Monitor,
  Play,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
  Square,
  TabletSmartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Button,
  cn,
  uiAlert,
  uiFilterPill,
  uiInput,
  uiOptionChip,
  uiSurface,
} from '../../components/ui';
import { detectDevice, type DevicePlatform } from '../../utils/device';
import { useExtensionBridge } from '../../utils/extensionBridge';
import { readStorage, writeStorage } from '../../utils/storage';
import { copyTextToClipboard } from '../bulk-url-opener/utils/popupOpener';
import { parseUrls } from '../bulk-url-opener/utils/urlParser';
import { AuditResultRow } from './components/AuditResultRow';
import { RapidReviewModal } from './components/RapidReviewModal';
import {
  createEmptyDeviceResult,
  DEVICE_SLOT_LABELS,
  hasDeviceMismatch,
  isFailStatus,
  type AuditLinkItem,
  type DeviceCheckResult,
  type DeviceSlot,
  type LinkCheckerDraft,
  type ProbeConcurrency,
  type ProbeTimeoutSec,
  type StoredDeviceResults,
} from './types';
import { probeSingleUrl, runConcurrentProbePool } from './utils/probeEngine';
import {
  exportAuditCsv,
  exportAuditJson,
  parseAndMergeAuditJson,
} from './utils/reportIo';

const DRAFT_STORAGE_KEY = 'tool:link-checker:draft';
const PAGE_STEP = 50;

const CONCURRENCY_OPTIONS: ProbeConcurrency[] = [2, 4, 6, 8];
const TIMEOUT_OPTIONS: ProbeTimeoutSec[] = [8, 10, 15, 30];

const SAMPLE_URLS = [
  'https://www.baidu.com',
  'https://www.qq.com',
  'https://www.bilibili.com',
  'https://github.com',
  'https://httpbin.org/get',
  'https://tenmienkhongtontai123456.cn',
].join('\n');

type ResultFilter = 'all' | 'idle' | 'ok' | 'reachable' | 'fail' | 'mismatch';

function detectDefaultSlot(platform: DevicePlatform): DeviceSlot {
  if (platform === 'ios') return 'ios';
  if (platform === 'android') return 'android';
  return 'pc';
}

function loadInitialDraft(isMobile: boolean): LinkCheckerDraft {
  const fallback: LinkCheckerDraft = {
    rawInput: '',
    // Trên điện thoại qua VPN nên mặc định 4 luồng để tránh nghẽn tunnel gây timeout oan
    concurrency: isMobile ? 4 : 8,
    timeoutSec: 15,
    resultsByUrl: {},
  };

  const saved = readStorage<Partial<LinkCheckerDraft> | null>(
    DRAFT_STORAGE_KEY,
    null,
  );
  if (!saved) return fallback;

  return {
    rawInput:
      typeof saved.rawInput === 'string' ? saved.rawInput : fallback.rawInput,
    concurrency:
      saved.concurrency === 2 ||
      saved.concurrency === 4 ||
      saved.concurrency === 6 ||
      saved.concurrency === 8
        ? saved.concurrency
        : fallback.concurrency,
    timeoutSec:
      saved.timeoutSec === 8 ||
      saved.timeoutSec === 10 ||
      saved.timeoutSec === 15 ||
      saved.timeoutSec === 30
        ? saved.timeoutSec
        : fallback.timeoutSec,
    resultsByUrl:
      saved.resultsByUrl && typeof saved.resultsByUrl === 'object'
        ? saved.resultsByUrl
        : {},
  };
}

export function LinkChecker() {
  const device = useMemo(() => detectDevice(), []);
  const initialDraft = useMemo(
    () => loadInitialDraft(device.isMobile),
    [device.isMobile],
  );
  const extension = useExtensionBridge();

  // Tự nhận diện đúng cột thiết bị theo máy đang mở (PC / iPhone / Android)
  const [activeSlot, setActiveSlot] = useState<DeviceSlot>(() =>
    detectDefaultSlot(device.platform),
  );
  const [rawInput, setRawInput] = useState<string>(initialDraft.rawInput);
  const [concurrency, setConcurrency] = useState<ProbeConcurrency>(
    initialDraft.concurrency,
  );
  const [timeoutSec, setTimeoutSec] = useState<ProbeTimeoutSec>(
    initialDraft.timeoutSec,
  );
  // Trên Desktop: mặc định Mở tab thật; trên Android (Mises/Kiwi): mặc định Fetch nhanh (ổn định hơn trên di động, vẫn cho chuyển sang Mở tab thật)
  const [extensionProbeMode, setExtensionProbeMode] = useState<'tab' | 'fetch'>(
    () => (device.isMobile ? 'fetch' : 'tab'),
  );
  const [resultsByUrl, setResultsByUrl] = useState<
    Record<string, StoredDeviceResults>
  >(initialDraft.resultsByUrl);

  const [filter, setFilter] = useState<ResultFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const [isProbing, setIsProbing] = useState(false);
  const [probePhase, setProbePhase] = useState<'main' | 'retry'>('main');
  const [probeProgress, setProbeProgress] = useState<{
    completed: number;
    total: number;
    startedAt: number;
  } | null>(null);
  const [showRapidReview, setShowRapidReview] = useState(false);
  const [copiedFailed, setCopiedFailed] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Luôn loại trùng lặp để mỗi URL có 1 bản ghi kết quả duy nhất
  const parsed = useMemo(() => parseUrls(rawInput, true), [rawInput]);

  const auditItems: AuditLinkItem[] = useMemo(() => {
    return parsed.validItems.map((item) => {
      const saved = resultsByUrl[item.url];
      return {
        url: item.url,
        hostname: item.hostname,
        pc: saved?.pc ?? createEmptyDeviceResult(),
        // Tương thích ngược key `mobile` cũ từ localStorage nếu có
        ios: saved?.ios ?? saved?.mobile ?? createEmptyDeviceResult(),
        android: saved?.android ?? createEmptyDeviceResult(),
      };
    });
  }, [parsed.validItems, resultsByUrl]);

  // Tự động lưu nháp & kết quả vào localStorage (debounce 400ms để không lag khi quét 700 link)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cleanResults: Record<string, StoredDeviceResults> = {};
      for (const item of parsed.validItems) {
        const entry = resultsByUrl[item.url];
        if (!entry) continue;
        const pc =
          entry.pc && entry.pc.status !== 'checking' ? entry.pc : undefined;
        const iosSource = entry.ios ?? entry.mobile;
        const ios =
          iosSource && iosSource.status !== 'checking' ? iosSource : undefined;
        const android =
          entry.android && entry.android.status !== 'checking'
            ? entry.android
            : undefined;
        if (pc || ios || android) {
          cleanResults[item.url] = { pc, ios, android };
        }
      }

      const draft: LinkCheckerDraft = {
        rawInput,
        concurrency,
        timeoutSec,
        resultsByUrl: cleanResults,
      };
      writeStorage(DRAFT_STORAGE_KEY, draft);
    }, 400);

    return () => window.clearTimeout(timer);
  }, [concurrency, parsed.validItems, rawInput, resultsByUrl, timeoutSec]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const stats = useMemo(() => {
    let idle = 0;
    let ok = 0;
    let reachable = 0;
    let fail = 0;
    let mismatch = 0;

    for (const item of auditItems) {
      const cur = item[activeSlot];
      if (cur.status === 'ok') ok += 1;
      else if (cur.status === 'reachable') reachable += 1;
      else if (isFailStatus(cur.status)) fail += 1;
      else if (cur.status === 'idle') idle += 1;

      if (hasDeviceMismatch(item)) {
        mismatch += 1;
      }
    }

    return {
      total: auditItems.length,
      idle,
      ok,
      reachable,
      pass: ok + reachable,
      fail,
      mismatch,
    };
  }, [activeSlot, auditItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditItems.filter((item) => {
      if (q && !item.url.toLowerCase().includes(q)) return false;

      const cur = item[activeSlot];
      if (filter === 'idle') return cur.status === 'idle';
      if (filter === 'ok') return cur.status === 'ok';
      if (filter === 'reachable') return cur.status === 'reachable';
      if (filter === 'fail') return isFailStatus(cur.status);
      if (filter === 'mismatch') return hasDeviceMismatch(item);
      return true;
    });
  }, [activeSlot, auditItems, filter, searchQuery]);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [filter, searchQuery, activeSlot]);

  const setSingleResult = useCallback(
    (url: string, slot: DeviceSlot, result: DeviceCheckResult) => {
      setResultsByUrl((prev) => {
        const existing = prev[url];
        return {
          ...prev,
          [url]: {
            pc: existing?.pc,
            ios: existing?.ios ?? existing?.mobile,
            android: existing?.android,
            [slot]: result,
          },
        };
      });
    },
    [],
  );

  const runProbeForUrls = useCallback(
    async (targetUrls: string[], slot: DeviceSlot) => {
      if (targetUrls.length === 0) return;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsProbing(true);
      setProbePhase('main');
      setBannerMessage(null);
      const startedAt = Date.now();
      setProbeProgress({ completed: 0, total: targetUrls.length, startedAt });

      try {
        const useTabProbe =
          extension.status.supportsTabProbe && extensionProbeMode === 'tab';
        const activeProbeFn = useTabProbe
          ? extension.tabProbeUrl
          : extension.status.supportsDeepProbe
            ? extension.deepProbeUrl
            : undefined;
        // Giới hạn tối đa 4 tab thật chạy song song để trình duyệt mượt, không giật RAM
        const effectiveConcurrency = useTabProbe
          ? Math.min(concurrency, 4)
          : concurrency;

        const res = await runConcurrentProbePool({
          urls: targetUrls,
          concurrency: effectiveConcurrency,
          timeoutMs: timeoutSec * 1000,
          signal: controller.signal,
          deepProbe: activeProbeFn,
          // Khi chạy trên trình duyệt không Extension (Mobile VPN), tự xác minh lại các link Timeout ở 2 luồng
          retryTimeoutsCalmly: !activeProbeFn,
          onPhaseChange: (phase, retryTotal) => {
            setProbePhase(phase);
            if (phase === 'retry' && typeof retryTotal === 'number') {
              setProbeProgress({
                completed: 0,
                total: retryTotal,
                startedAt: Date.now(),
              });
            }
          },
          onStartUrl: (url) => {
            setSingleResult(url, slot, {
              status: 'checking',
              httpStatus: null,
              latencyMs: null,
              detail: useTabProbe ? 'Đang mở tab thật kiểm tra...' : 'Đang kiểm tra...',
              manual: false,
              checkedAt: null,
            });
          },
          onResultUrl: (url, result, completed, total) => {
            setSingleResult(url, slot, result);
            setProbeProgress({ completed, total, startedAt });
          },
        });

        const slotLabel = DEVICE_SLOT_LABELS[slot].full;
        const modeLabel = useTabProbe
          ? 'Kiểm tra bằng Tab thật'
          : extension.status.supportsDeepProbe
            ? 'Deep Probe (Fetch)'
            : 'Auto-Probe Mobile';
        if (res.aborted) {
          setBannerMessage({
            tone: 'info',
            text: `Đã dừng quét trên ${slotLabel} (${res.completed}/${targetUrls.length} link đã lưu kết quả).`,
          });
        } else {
          const retryNote =
            res.retriedCount > 0
              ? ` (đã tự xác minh lại ${res.retriedCount} link Timeout ở 2 luồng)`
              : '';
          setBannerMessage({
            tone: 'success',
            text: `Đã hoàn tất ${modeLabel} cho ${res.completed} link trên cột ${slotLabel}${retryNote}.`,
          });
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsProbing(false);
        setProbePhase('main');
        setProbeProgress(null);
      }
    },
    [concurrency, extension, extensionProbeMode, setSingleResult, timeoutSec],
  );

  const handleStopProbe = useCallback(() => {
    abortControllerRef.current?.abort();
    if (extension.status.supportsTabProbe) {
      void extension.cancelTabProbes();
    }
  }, [extension]);

  const handleStartProbeUnchecked = useCallback(() => {
    const unchecked = auditItems
      .filter((item) => item[activeSlot].status === 'idle')
      .map((item) => item.url);

    const targets =
      unchecked.length > 0 ? unchecked : auditItems.map((item) => item.url);
    void runProbeForUrls(targets, activeSlot);
  }, [activeSlot, auditItems, runProbeForUrls]);

  const handleRetryFailed = useCallback(() => {
    const failedUrls = auditItems
      .filter((item) => isFailStatus(item[activeSlot].status))
      .map((item) => item.url);
    void runProbeForUrls(failedUrls, activeSlot);
  }, [activeSlot, auditItems, runProbeForUrls]);

  const handleOpenOrFocusUrl = useCallback(
    async (url: string) => {
      if (extension.status.supportsOpenOrFocus) {
        const res = await extension.openOrFocusUrl(url);
        if (res.ok) return;
      }
      // Fallback an toàn nếu Extension chưa sẵn sàng
      window.open(url, '_blank');
    },
    [extension],
  );

  const handleManualMark = useCallback(
    (
      url: string,
      slot: DeviceSlot,
      status: 'ok' | 'error',
      customDetail?: string,
    ) => {
      setSingleResult(url, slot, {
        status,
        latencyMs: null,
        detail:
          customDetail ||
          (status === 'ok'
            ? 'Đã xác nhận vào được (thủ công)'
            : 'Đã đánh dấu lỗi (thủ công)'),
        manual: true,
        checkedAt: Date.now(),
      });
    },
    [setSingleResult],
  );

  const handleReprobeSingle = useCallback(
    async (url: string, slot: DeviceSlot) => {
      const useTabProbe =
        extension.status.supportsTabProbe && extensionProbeMode === 'tab';
      const activeProbeFn = useTabProbe
        ? extension.tabProbeUrl
        : extension.status.supportsDeepProbe
          ? extension.deepProbeUrl
          : undefined;

      setSingleResult(url, slot, {
        status: 'checking',
        httpStatus: null,
        latencyMs: null,
        detail: useTabProbe ? 'Đang mở tab thật kiểm tra...' : 'Đang kiểm tra...',
        manual: false,
        checkedAt: null,
      });
      const res = await probeSingleUrl(
        url,
        timeoutSec * 1000,
        undefined,
        activeProbeFn,
      );
      setSingleResult(url, slot, res);
    },
    [extension, extensionProbeMode, setSingleResult, timeoutSec],
  );

  const handleResetActiveSlot = useCallback(() => {
    handleStopProbe();
    setResultsByUrl((prev) => {
      const next: Record<string, StoredDeviceResults> = {};
      for (const [url, entry] of Object.entries(prev)) {
        next[url] = {
          pc: entry.pc,
          ios: entry.ios ?? entry.mobile,
          android: entry.android,
          [activeSlot]: undefined,
        };
      }
      return next;
    });
    setBannerMessage({
      tone: 'info',
      text: `Đã xóa kết quả của cột ${DEVICE_SLOT_LABELS[activeSlot].full}.`,
    });
  }, [activeSlot, handleStopProbe]);

  const handleClearAll = useCallback(() => {
    handleStopProbe();
    setRawInput('');
    setResultsByUrl({});
    setBannerMessage(null);
  }, [handleStopProbe]);

  const handleCopyFailedUrls = useCallback(async () => {
    const failed = auditItems
      .filter((item) => isFailStatus(item[activeSlot].status))
      .map((item) => item.url);
    if (failed.length === 0) return;

    const ok = await copyTextToClipboard(failed.join('\n'));
    if (ok) {
      setCopiedFailed(true);
      window.setTimeout(() => setCopiedFailed(false), 2000);
    }
  }, [activeSlot, auditItems]);

  const handleImportJsonFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        const result = parseAndMergeAuditJson(text, resultsByUrl);
        if (!result.ok) {
          setBannerMessage({ tone: 'error', text: result.error });
          return;
        }

        const existingSet = new Set(parsed.validItems.map((i) => i.url));
        const mergedUrlList = [
          ...parsed.validItems.map((i) => i.url),
          ...result.urls.filter((u) => !existingSet.has(u)),
        ];

        setRawInput(mergedUrlList.join('\n'));
        setResultsByUrl(result.mergedResults);
        setBannerMessage({
          tone: 'success',
          text: `Đã nhập & ghép thành công ${result.importedCount} link (giữ nguyên kết quả cả PC, iPhone & Android).`,
        });
      } catch {
        setBannerMessage({
          tone: 'error',
          text: 'Không đọc được file đã chọn.',
        });
      }
    },
    [parsed.validItems, resultsByUrl],
  );

  const visibleItems = filteredItems.slice(0, visibleCount);
  const progressPercent = probeProgress
    ? Math.round((probeProgress.completed / Math.max(1, probeProgress.total)) * 100)
    : 0;
  const activeSlotLabel = DEVICE_SLOT_LABELS[activeSlot];

  const slotButtons: {
    id: DeviceSlot;
    label: string;
    icon: typeof Monitor;
  }[] = [
    { id: 'pc', label: 'PC (LAN)', icon: Monitor },
    { id: 'ios', label: 'iPhone (VPN)', icon: Smartphone },
    { id: 'android', label: 'Android (VPN)', icon: TabletSmartphone },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Thanh chọn thiết bị đang ghi kết quả (PC / iPhone / Android) */}
      <section
        aria-label="Chọn thiết bị kiểm tra"
        className={cn(uiSurface.accentCard, 'p-4')}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                Cột thiết bị đang ghi kết quả
              </h2>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                Thiết bị hiện tại: {device.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Auto-Probe gửi yêu cầu trực tiếp từ trình duyệt máy này (đi qua đúng đường mạng{' '}
              <strong>PC LAN</strong>, <strong>iPhone VPN</strong> hoặc <strong>Android VPN</strong>).
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Chọn cột ghi kết quả PC, iPhone hoặc Android"
            className="grid shrink-0 grid-cols-3 rounded-xl border border-indigo-200 bg-white p-1 dark:border-indigo-500/30 dark:bg-slate-900"
          >
            {slotButtons.map((btn) => {
              const Icon = btn.icon;
              const isSelected = activeSlot === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={isProbing}
                  onClick={() => setActiveSlot(btn.id)}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition disabled:opacity-50 sm:px-3 ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Khung nhập danh sách 600–700 URL + Nhập/Xuất đồng bộ đa thiết bị */}
      <section
        aria-label="Nhập danh sách link cần kiểm tra"
        className={cn(uiSurface.card, 'p-4 sm:p-5')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label
              htmlFor="link-checker-textarea"
              className="block text-base font-semibold text-slate-900 dark:text-white"
            >
              Danh sách link cần kiểm tra ({stats.total} link hợp lệ)
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dán danh sách link (tự động lọc trùng &amp; lưu nháp) hoặc nhập file{' '}
              <code>.json</code> xuất từ thiết bị khác.
            </p>
          </div>

          {!rawInput.trim() && (
            <Button
              variant="softPrimary"
              size="sm"
              onClick={() => setRawInput(SAMPLE_URLS)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Dán mẫu thử</span>
            </Button>
          )}
        </div>

        <textarea
          id="link-checker-textarea"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          rows={5}
          spellCheck={false}
          disabled={isProbing}
          placeholder={`Dán danh sách link cần kiểm tra (mỗi dòng 1 link)...\nhttps://www.baidu.com\nhttps://example.cn`}
          className={cn(uiInput.textarea, 'mt-3')}
        />

        {/* Thanh đồng bộ thiết bị & Xuất báo cáo Excel */}
        <div className={cn('mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5', uiSurface.divider)}>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="success"
              size="md"
              disabled={auditItems.length === 0}
              onClick={() => exportAuditCsv(auditItems)}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Xuất báo cáo Excel (.csv)</span>
            </Button>

            <Button
              variant="secondary"
              size="md"
              disabled={auditItems.length === 0}
              onClick={() => exportAuditJson(auditItems)}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất JSON (Chuyển máy)</span>
            </Button>

            <Button
              variant="softPrimary"
              size="md"
              disabled={isProbing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nhập &amp; Ghép JSON</span>
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                void handleImportJsonFile(e);
              }}
              className="hidden"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={stats.fail === 0}
              onClick={() => {
                void handleCopyFailedUrls();
              }}
            >
              {copiedFailed ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Đã sao chép {stats.fail} link lỗi!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy link lỗi ({stats.fail})</span>
                </>
              )}
            </Button>

            <Button
              variant="softDanger"
              size="md"
              disabled={auditItems.length === 0 || isProbing}
              onClick={handleClearAll}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa tất cả</span>
            </Button>
          </div>
        </div>
      </section>

      {/* 3. Bảng điều khiển Auto-Probe */}
      <section
        aria-label="Điều khiển Auto-Probe"
        className={cn(uiSurface.card, 'p-4 sm:p-5')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Activity className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Auto-Probe ({activeSlotLabel.full})
                </h2>
                {extension.status.supportsTabProbe ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {extensionProbeMode === 'tab'
                      ? 'Tab thật · Chính xác 100%'
                      : 'Deep Probe · Fetch nhanh'}
                  </span>
                ) : extension.status.supportsDeepProbe ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    Reload Extension (v1.4.0) để bật kiểm tra bằng Tab thật
                  </span>
                ) : extension.status.connected ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    Cần Reload Extension (v1.4.0) để bật Tab thật
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                    Network Probe (no-cors)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {extension.status.supportsTabProbe && extensionProbeMode === 'tab'
                  ? 'Extension mở tab thật ở chế độ nền, bắt đúng lỗi trình duyệt (ERR_CONNECTION_CLOSED, HTTP 403/502, trang trắng) rồi tự đóng tab.'
                  : extension.status.supportsDeepProbe
                    ? 'Extension tự đọc mã HTTP (200 / 403 / 404 / 502...), tiêu đề trang và lọc trang trắng / trang bị chặn.'
                    : 'Kiểm tra kết nối trực tiếp qua mạng hiện tại kèm xác minh lại các link phản hồi chậm (>= 8s).'}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={isProbing || stats.pass + stats.fail === 0}
            onClick={handleResetActiveSlot}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset cột {activeSlotLabel.short}</span>
          </Button>
        </div>

        {/* Chọn phương thức kiểm tra khi có Extension v1.4.0+ */}
        {extension.status.supportsTabProbe && (
          <div className={cn(uiSurface.subtleBox, 'mt-4 flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between')}>
            <div className="text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Phương thức kiểm tra (Extension v{extension.status.version})
              </span>
              <p className="text-slate-500 dark:text-slate-400">
                <strong>Mở tab thật</strong> cho kết quả giống 100% khi tự mở tab riêng (tối đa 4 tab nền song song, tự đóng ngay sau khi chấm).
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isProbing}
                onClick={() => setExtensionProbeMode('tab')}
                className={cn(
                  'min-h-[38px] rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-50',
                  uiOptionChip(extensionProbeMode === 'tab'),
                )}
              >
                Mở tab thật (Chuẩn nhất)
              </button>
              <button
                type="button"
                disabled={isProbing}
                onClick={() => setExtensionProbeMode('fetch')}
                className={cn(
                  'min-h-[38px] rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-50',
                  uiOptionChip(extensionProbeMode === 'fetch'),
                )}
              >
                Fetch nhanh
              </button>
            </div>
          </div>
        )}

        {/* Cấu hình luồng song song & Timeout */}
        <div className={cn(uiSurface.subtleBox, 'mt-4 grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2')}>
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Số luồng quét song song
            </span>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {CONCURRENCY_OPTIONS.map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={isProbing}
                  onClick={() => setConcurrency(num)}
                  className={cn(
                    'min-h-[40px] rounded-lg border font-mono text-xs font-semibold transition disabled:opacity-50',
                    uiOptionChip(concurrency === num),
                  )}
                >
                  {num} luồng
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Timeout mỗi link (mặc định 15s)
            </span>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {TIMEOUT_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isProbing}
                  onClick={() => setTimeoutSec(sec)}
                  className={cn(
                    'min-h-[40px] rounded-lg border font-mono text-xs font-semibold transition disabled:opacity-50',
                    uiOptionChip(timeoutSec === sec),
                  )}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Nút bắt đầu / dừng quét */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          {isProbing ? (
            <Button
              variant="danger"
              size="lg"
              onClick={handleStopProbe}
              className="flex-1"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>
                Dừng quét ({probeProgress?.completed ?? 0}/{probeProgress?.total ?? 0} · {progressPercent}%)
              </span>
            </Button>
          ) : (
            <>
              <Button
                variant="primary"
                size="lg"
                disabled={auditItems.length === 0}
                onClick={handleStartProbeUnchecked}
                className="flex-1"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {stats.idle > 0 && stats.idle < stats.total
                    ? `Quét tiếp ${stats.idle} link chưa kiểm tra`
                    : stats.idle === 0 && stats.total > 0
                      ? `Quét lại toàn bộ (${stats.total} link)`
                      : `Bắt đầu Auto-Probe (${stats.total} link)`}
                </span>
              </Button>

              {stats.fail > 0 && (
                <Button
                  variant="softDanger"
                  size="lg"
                  onClick={handleRetryFailed}
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Quét lại {stats.fail} link lỗi</span>
                </Button>
              )}

              <Button
                variant="softPrimary"
                size="lg"
                disabled={filteredItems.length === 0}
                onClick={() => setShowRapidReview(true)}
              >
                <Eye className="h-4.5 w-4.5" />
                <span>Duyệt lưới Iframe ({filteredItems.length})</span>
              </Button>
            </>
          )}
        </div>

        {/* Thanh tiến độ khi đang quét */}
        {isProbing && probeProgress && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-indigo-600 dark:text-indigo-300">
              <span>
                {probePhase === 'retry'
                  ? `Đang xác minh lại ${probeProgress.completed}/${probeProgress.total} link bị Timeout (2 luồng cho thoáng VPN)...`
                  : `Đang kiểm tra ${probeProgress.completed}/${probeProgress.total} link...`}
              </span>
              <span className="font-mono">{progressPercent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Lưu ý minh bạch về cơ chế quét */}
        <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            {extension.status.supportsTabProbe && extensionProbeMode === 'tab' ? (
              <>
                <strong>Chế độ Mở tab thật (Extension v1.4.0):</strong> Trình duyệt tự mở từng tab nền giống hệt thao tác mở tab riêng của bạn — bắt chính xác <code>ERR_CONNECTION_CLOSED</code>, <code>HTTP 403/404/502/522</code>, trang trắng và trang chặn WAF/nhà mạng, sau đó tự đóng tab tạm ngay lập tức.
              </>
            ) : extension.status.supportsDeepProbe ? (
              <>
                <strong>Chế độ Deep Probe (Fetch):</strong> Tự động kiểm tra mã HTTP thật (403, 404, 502, 503), trang trắng và tiêu đề trang chặn mà không mở tab. Nếu muốn giống 100% trình duyệt mở thật, hãy chuyển sang chế độ <strong>Mở tab thật</strong>.
              </>
            ) : (
              <>
                <strong>Tối ưu cho Chrome Android &amp; Safari iPhone:</strong> Auto-Probe tự động dùng thêm đầu dò favicon, xác minh lại các link Timeout ở mức 2 luồng (tránh nghẽn VPN Kuaifan) và lọc link chập chờn. Để chắc chắn <strong>100% như mở tab thật</strong> (đặc biệt với nhóm <em>Cần xác nhận</em> hoặc link <em>HTTP</em>), bấm nút <strong>Duyệt nhanh 1 tay</strong> để xem trước ngay trong khung hoặc chạm mở tab và chấm OK / Lỗi siêu nhanh.
              </>
            )}
          </span>
        </div>

        {bannerMessage && (
          <div
            role="status"
            className={cn(
              'mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
              uiAlert[bannerMessage.tone],
            )}
          >
            <span>{bannerMessage.text}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              aria-label="Đóng thông báo"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 4. Thống kê tổng quan 4 thẻ */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className={cn(uiSurface.card, 'p-3.5')}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Tổng link</span>
            <FileJson className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>

        <div className={cn(uiSurface.card, 'p-3.5')}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{extension.status.supportsDeepProbe ? 'OK (HTTP 200)' : 'OK / Tín hiệu'}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            <span>{stats.ok}</span>
            {stats.reachable > 0 && (
              <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                +{stats.reachable} tín hiệu
              </span>
            )}
          </div>
        </div>

        <div className={cn(uiSurface.card, 'p-3.5')}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Lỗi / Timeout</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">
            {stats.fail}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            setFilter((prev) => (prev === 'mismatch' ? 'all' : 'mismatch'))
          }
          className={cn(
            'rounded-2xl border p-3.5 text-left shadow-2xs transition',
            stats.mismatch > 0
              ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/30 dark:hover:bg-amber-950/50'
              : 'border-slate-200/90 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
          )}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Lệch giữa thiết bị</span>
            <Smartphone className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
            {stats.mismatch}
          </div>
        </button>
      </div>

      {/* 5. Danh sách kết quả & đối chiếu PC / iPhone / Android */}
      <section
        aria-label="Danh sách kết quả kiểm tra"
        className={cn(uiSurface.card, 'p-4 sm:p-5')}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Bộ lọc */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Tất cả (${stats.total})`, tone: 'primary' },
                { id: 'fail', label: `Lỗi (${stats.fail})`, tone: 'danger' },
                { id: 'ok', label: `OK (${stats.ok})`, tone: 'primary' },
                { id: 'reachable', label: `Cần xác nhận (${stats.reachable})`, tone: 'info' },
                { id: 'idle', label: `Chưa quét (${stats.idle})`, tone: 'primary' },
                { id: 'mismatch', label: `Lệch thiết bị (${stats.mismatch})`, tone: 'warning' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  'min-h-[36px] rounded-lg px-2.5 text-xs font-semibold transition',
                  uiFilterPill(filter === tab.id, tab.tone),
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Ô tìm kiếm nhanh + nút Duyệt nhanh nhóm đang lọc */}
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Lọc theo tên miền / URL..."
                className={uiInput.search}
              />
            </div>

            {filteredItems.length > 0 && (
              <Button
                variant="softPrimary"
                size="sm"
                onClick={() => setShowRapidReview(true)}
                className="shrink-0"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Duyệt ({filteredItems.length})</span>
              </Button>
            )}
          </div>
        </div>

        {/* Danh sách các dòng */}
        <div className="mt-4">
          {auditItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Dán danh sách link vào ô phía trên để bắt đầu kiểm tra trên PC, iPhone hoặc Android.
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Không có đường dẫn nào khớp bộ lọc hoặc từ khóa tìm kiếm.
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                {visibleItems.map((item, idx) => (
                  <AuditResultRow
                    key={item.url}
                    index={idx + 1}
                    item={item}
                    activeSlot={activeSlot}
                    isProbingAll={isProbing}
                    canSmartFocusTab={extension.status.supportsOpenOrFocus}
                    onOpenOrFocusUrl={(url) => {
                      void handleOpenOrFocusUrl(url);
                    }}
                    onManualMark={handleManualMark}
                    onReprobeSingle={(url, slot) => {
                      void handleReprobeSingle(url, slot);
                    }}
                  />
                ))}
              </ul>

              {visibleCount < filteredItems.length && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                  >
                    Hiển thị thêm {Math.min(PAGE_STEP, filteredItems.length - visibleCount)} link (đang hiện {visibleItems.length}/{filteredItems.length})
                  </Button>
                  <Button
                    variant="softPrimary"
                    size="md"
                    onClick={() => setVisibleCount(filteredItems.length)}
                  >
                    Hiện tất cả ({filteredItems.length})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      {/* Modal Duyệt nhiều Iframe (Lưới tùy chỉnh) & Duyệt 1 tay */}
      {showRapidReview && filteredItems.length > 0 && (
        <RapidReviewModal
          items={filteredItems}
          activeSlot={activeSlot}
          isMobile={device.isMobile}
          canSmartFocusTab={extension.status.supportsOpenOrFocus}
          onOpenOrFocusUrl={(url) => {
            void handleOpenOrFocusUrl(url);
          }}
          onMarkResult={handleManualMark}
          onExportCsv={() => exportAuditCsv(auditItems)}
          onClose={() => setShowRapidReview(false)}
        />
      )}
    </div>
  );
}
