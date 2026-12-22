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
import { detectDevice, type DevicePlatform } from '../../utils/device';
import { useExtensionBridge } from '../../utils/extensionBridge';
import { readStorage, writeStorage } from '../../utils/storage';
import { copyTextToClipboard } from '../bulk-url-opener/utils/popupOpener';
import { parseUrls } from '../bulk-url-opener/utils/urlParser';
import { AuditResultRow } from './components/AuditResultRow';
import {
  createEmptyDeviceResult,
  DEVICE_SLOT_LABELS,
  hasDeviceMismatch,
  isFailStatus,
  isPassStatus,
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

const CONCURRENCY_OPTIONS: ProbeConcurrency[] = [4, 6, 8, 10];
const TIMEOUT_OPTIONS: ProbeTimeoutSec[] = [5, 8, 10, 15];

const SAMPLE_URLS = [
  'https://www.baidu.com',
  'https://www.qq.com',
  'https://www.bilibili.com',
  'https://github.com',
  'https://httpbin.org/get',
  'https://tenmienkhongtontai123456.cn',
].join('\n');

type ResultFilter = 'all' | 'idle' | 'pass' | 'fail' | 'mismatch';

function detectDefaultSlot(platform: DevicePlatform): DeviceSlot {
  if (platform === 'ios') return 'ios';
  if (platform === 'android') return 'android';
  return 'pc';
}

function loadInitialDraft(): LinkCheckerDraft {
  const fallback: LinkCheckerDraft = {
    rawInput: '',
    concurrency: 8,
    timeoutSec: 8,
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
      saved.concurrency === 4 ||
      saved.concurrency === 6 ||
      saved.concurrency === 8 ||
      saved.concurrency === 10
        ? saved.concurrency
        : fallback.concurrency,
    timeoutSec:
      saved.timeoutSec === 5 ||
      saved.timeoutSec === 8 ||
      saved.timeoutSec === 10 ||
      saved.timeoutSec === 15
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
  const initialDraft = useMemo(() => loadInitialDraft(), []);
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
  const [resultsByUrl, setResultsByUrl] = useState<
    Record<string, StoredDeviceResults>
  >(initialDraft.resultsByUrl);

  const [filter, setFilter] = useState<ResultFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const [isProbing, setIsProbing] = useState(false);
  const [probeProgress, setProbeProgress] = useState<{
    completed: number;
    total: number;
    startedAt: number;
  } | null>(null);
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
    let pass = 0;
    let fail = 0;
    let mismatch = 0;

    for (const item of auditItems) {
      const cur = item[activeSlot];
      if (isPassStatus(cur.status)) pass += 1;
      else if (isFailStatus(cur.status)) fail += 1;
      else if (cur.status === 'idle') idle += 1;

      if (hasDeviceMismatch(item)) {
        mismatch += 1;
      }
    }

    return { total: auditItems.length, idle, pass, fail, mismatch };
  }, [activeSlot, auditItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditItems.filter((item) => {
      if (q && !item.url.toLowerCase().includes(q)) return false;

      const cur = item[activeSlot];
      if (filter === 'idle') return cur.status === 'idle';
      if (filter === 'pass') return isPassStatus(cur.status);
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
      setBannerMessage(null);
      const startedAt = Date.now();
      setProbeProgress({ completed: 0, total: targetUrls.length, startedAt });

      try {
        const res = await runConcurrentProbePool({
          urls: targetUrls,
          concurrency,
          timeoutMs: timeoutSec * 1000,
          signal: controller.signal,
          onStartUrl: (url) => {
            setSingleResult(url, slot, {
              status: 'checking',
              latencyMs: null,
              detail: 'Đang kiểm tra...',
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
        if (res.aborted) {
          setBannerMessage({
            tone: 'info',
            text: `Đã dừng quét trên ${slotLabel} (${res.completed}/${targetUrls.length} link đã lưu kết quả).`,
          });
        } else {
          setBannerMessage({
            tone: 'success',
            text: `Đã hoàn tất Auto-Probe ${res.completed} link cho cột ${slotLabel}.`,
          });
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsProbing(false);
        setProbeProgress(null);
      }
    },
    [concurrency, setSingleResult, timeoutSec],
  );

  const handleStopProbe = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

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
    (url: string, slot: DeviceSlot, status: 'ok' | 'error') => {
      setSingleResult(url, slot, {
        status,
        latencyMs: null,
        detail:
          status === 'ok'
            ? 'Đã xác nhận vào được (thủ công)'
            : 'Đã đánh dấu lỗi (thủ công)',
        manual: true,
        checkedAt: Date.now(),
      });
    },
    [setSingleResult],
  );

  const handleReprobeSingle = useCallback(
    async (url: string, slot: DeviceSlot) => {
      setSingleResult(url, slot, {
        status: 'checking',
        latencyMs: null,
        detail: 'Đang kiểm tra...',
        manual: false,
        checkedAt: null,
      });
      const res = await probeSingleUrl(url, timeoutSec * 1000);
      setSingleResult(url, slot, res);
    },
    [setSingleResult, timeoutSec],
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
        className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-500/30 dark:bg-indigo-950/30"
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
        className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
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
            <button
              type="button"
              onClick={() => setRawInput(SAMPLE_URLS)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Dán mẫu thử</span>
            </button>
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
          className="mt-3 block w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500"
        />

        {/* Thanh đồng bộ thiết bị & Xuất báo cáo Excel */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={auditItems.length === 0}
              onClick={() => exportAuditCsv(auditItems)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-45"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Xuất báo cáo Excel (.csv)</span>
            </button>

            <button
              type="button"
              disabled={auditItems.length === 0}
              onClick={() => exportAuditJson(auditItems)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất JSON (Chuyển máy)</span>
            </button>

            <button
              type="button"
              disabled={isProbing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 disabled:opacity-45 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nhập &amp; Ghép JSON</span>
            </button>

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
            <button
              type="button"
              disabled={stats.fail === 0}
              onClick={() => {
                void handleCopyFailedUrls();
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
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
            </button>

            <button
              type="button"
              disabled={auditItems.length === 0 || isProbing}
              onClick={handleClearAll}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-95 disabled:opacity-45 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa tất cả</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Bảng điều khiển Auto-Probe */}
      <section
        aria-label="Điều khiển Auto-Probe"
        className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Activity className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Auto-Probe ({activeSlotLabel.full})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tự động dò khả năng kết nối mạng song song — quét hàng trăm link chỉ trong ~1–2 phút.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isProbing || stats.pass + stats.fail === 0}
            onClick={handleResetActiveSlot}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset cột {activeSlotLabel.short}</span>
          </button>
        </div>

        {/* Cấu hình luồng song song & Timeout */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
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
                  className={`min-h-[40px] rounded-lg border font-mono text-xs font-semibold transition disabled:opacity-50 ${
                    concurrency === num
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {num} luồng
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Timeout mỗi link (Server TQ nên chọn 8s–10s)
            </span>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {TIMEOUT_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isProbing}
                  onClick={() => setTimeoutSec(sec)}
                  className={`min-h-[40px] rounded-lg border font-mono text-xs font-semibold transition disabled:opacity-50 ${
                    timeoutSec === sec
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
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
            <button
              type="button"
              onClick={handleStopProbe}
              className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.99]"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>
                Dừng quét ({probeProgress?.completed ?? 0}/{probeProgress?.total ?? 0} · {progressPercent}%)
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={auditItems.length === 0}
                onClick={handleStartProbeUnchecked}
                className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {stats.idle > 0 && stats.idle < stats.total
                    ? `Quét tiếp ${stats.idle} link chưa kiểm tra`
                    : stats.idle === 0 && stats.total > 0
                      ? `Quét lại toàn bộ (${stats.total} link)`
                      : `Bắt đầu Auto-Probe (${stats.total} link)`}
                </span>
              </button>

              {stats.fail > 0 && (
                <button
                  type="button"
                  onClick={handleRetryFailed}
                  className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Quét lại {stats.fail} link lỗi</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Thanh tiến độ khi đang quét */}
        {isProbing && probeProgress && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-indigo-600 dark:text-indigo-300">
              <span>
                Đang kiểm tra {probeProgress.completed}/{probeProgress.total} link...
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

        {/* Lưu ý minh bạch về cơ chế no-cors */}
        <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            <strong>Mẹo dùng trên điện thoại:</strong> Bật sẵn VPN và giữ màn hình sáng khi chạy số lượng lớn (kết quả được tự lưu liên tục). Auto-Probe lọc chính xác các link <strong>chết mạng / timeout / bị VPN chặn</strong>; với link hiện <em>Phản hồi</em> nhưng muốn xác nhận thêm bằng mắt, bạn có thể bấm mở nhanh từng link rồi chấm tay <strong>OK / Lỗi</strong> ngay trên danh sách.
          </span>
        </div>

        {bannerMessage && (
          <div
            role="status"
            className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              bannerMessage.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
                : bannerMessage.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200'
                  : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200'
            }`}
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
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Tổng link</span>
            <FileJson className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Vào được / Phản hồi</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.pass}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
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
          className={`rounded-2xl border p-3.5 text-left shadow-2xs transition ${
            stats.mismatch > 0
              ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/30'
              : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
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
        className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Bộ lọc */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Tất cả (${stats.total})` },
                { id: 'fail', label: `Lỗi (${stats.fail})` },
                { id: 'pass', label: `Phản hồi / OK (${stats.pass})` },
                { id: 'idle', label: `Chưa quét (${stats.idle})` },
                { id: 'mismatch', label: `Lệch thiết bị (${stats.mismatch})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold transition ${
                  filter === tab.id
                    ? tab.id === 'fail'
                      ? 'bg-rose-600 text-white'
                      : tab.id === 'mismatch'
                        ? 'bg-amber-500 text-white'
                        : 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Ô tìm kiếm nhanh */}
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Lọc theo tên miền / URL..."
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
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
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Hiển thị thêm {Math.min(PAGE_STEP, filteredItems.length - visibleCount)} link (đang hiện {visibleItems.length}/{filteredItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filteredItems.length)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    Hiện tất cả ({filteredItems.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
