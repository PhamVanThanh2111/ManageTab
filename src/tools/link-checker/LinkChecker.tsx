import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  Grid2x2,
  Monitor,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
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
  normalizeDeviceResult,
  type AuditLinkItem,
  type CheckStatus,
  type DeviceCheckResult,
  type DeviceSlot,
  type LinkCheckerDraft,
  type StoredDeviceResults,
} from './types';
import {
  exportAuditCsv,
  exportAuditJson,
  parseAndMergeAuditJson,
} from './utils/reportIo';

const DRAFT_STORAGE_KEY = 'tool:link-checker:draft';
const PAGE_STEP = 50;

const SAMPLE_URLS = [
  'https://www.baidu.com',
  'https://www.qq.com',
  'https://www.bilibili.com',
  'https://github.com',
  'https://httpbin.org/get',
  'https://tenmienkhongtontai123456.cn',
].join('\n');

type ResultFilter = 'all' | 'idle' | 'ok' | 'error' | 'mismatch';

function detectDefaultSlot(platform: DevicePlatform): DeviceSlot {
  if (platform === 'ios') return 'ios';
  if (platform === 'android') return 'android';
  return 'pc';
}

function loadInitialDraft(): LinkCheckerDraft {
  const fallback: LinkCheckerDraft = {
    rawInput: '',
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
  const [resultsByUrl, setResultsByUrl] = useState<
    Record<string, StoredDeviceResults>
  >(initialDraft.resultsByUrl);

  const [filter, setFilter] = useState<ResultFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  // Chỉ lưu danh sách URL cố định cho phiên duyệt; dữ liệu trạng thái OK/Lỗi luôn lấy trực tiếp từ `auditItems` để cập nhật tức thì
  const [reviewUrls, setReviewUrls] = useState<string[] | null>(null);
  const [copiedFailed, setCopiedFailed] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Luôn loại trùng lặp để mỗi URL có 1 bản ghi kết quả duy nhất
  const parsed = useMemo(() => parseUrls(rawInput, true), [rawInput]);

  const auditItems: AuditLinkItem[] = useMemo(() => {
    return parsed.validItems.map((item) => {
      const saved = resultsByUrl[item.url];
      return {
        url: item.url,
        hostname: item.hostname,
        pc: saved?.pc ? normalizeDeviceResult(saved.pc) : createEmptyDeviceResult(),
        ios:
          saved?.ios || saved?.mobile
            ? normalizeDeviceResult(saved.ios ?? saved.mobile)
            : createEmptyDeviceResult(),
        android: saved?.android
          ? normalizeDeviceResult(saved.android)
          : createEmptyDeviceResult(),
      };
    });
  }, [parsed.validItems, resultsByUrl]);

  // Tự động lưu nháp & kết quả vào localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cleanResults: Record<string, StoredDeviceResults> = {};
      for (const item of parsed.validItems) {
        const entry = resultsByUrl[item.url];
        if (!entry) continue;
        const pc = entry.pc ? normalizeDeviceResult(entry.pc) : undefined;
        const iosSource = entry.ios ?? entry.mobile;
        const ios = iosSource ? normalizeDeviceResult(iosSource) : undefined;
        const android = entry.android
          ? normalizeDeviceResult(entry.android)
          : undefined;

        const hasData =
          pc?.status !== 'idle' ||
          ios?.status !== 'idle' ||
          android?.status !== 'idle';
        if (hasData) {
          cleanResults[item.url] = {
            pc: pc && pc.status !== 'idle' ? pc : undefined,
            ios: ios && ios.status !== 'idle' ? ios : undefined,
            android: android && android.status !== 'idle' ? android : undefined,
          };
        }
      }

      writeStorage<LinkCheckerDraft>(DRAFT_STORAGE_KEY, {
        rawInput,
        resultsByUrl: cleanResults,
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [parsed.validItems, rawInput, resultsByUrl]);

  const stats = useMemo(() => {
    let idle = 0;
    let ok = 0;
    let error = 0;
    let mismatch = 0;

    for (const item of auditItems) {
      const st = item[activeSlot].status;
      if (st === 'ok') ok += 1;
      else if (st === 'error') error += 1;
      else idle += 1;

      if (hasDeviceMismatch(item)) {
        mismatch += 1;
      }
    }

    const done = ok + error;
    const progressPercent =
      auditItems.length > 0 ? Math.round((done / auditItems.length) * 100) : 0;

    return {
      total: auditItems.length,
      idle,
      ok,
      error,
      done,
      mismatch,
      progressPercent,
    };
  }, [activeSlot, auditItems]);

  const uncheckedItems = useMemo(
    () => auditItems.filter((item) => item[activeSlot].status === 'idle'),
    [activeSlot, auditItems],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditItems.filter((item) => {
      if (q && !item.url.toLowerCase().includes(q)) return false;

      const st = item[activeSlot].status;
      if (filter === 'idle') return st === 'idle';
      if (filter === 'ok') return st === 'ok';
      if (filter === 'error') return st === 'error';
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

  const handleOpenOrFocusUrl = useCallback(
    async (url: string) => {
      if (extension.status.supportsOpenOrFocus) {
        const res = await extension.openOrFocusUrl(url);
        if (res.ok) return;
      }
      window.open(url, '_blank');
    },
    [extension],
  );

  const handleSetStatus = useCallback(
    (
      url: string,
      slot: DeviceSlot,
      status: CheckStatus,
      customDetail?: string,
    ) => {
      if (status === 'idle') {
        setSingleResult(url, slot, createEmptyDeviceResult());
        return;
      }

      setSingleResult(url, slot, {
        status,
        detail:
          customDetail ||
          (status === 'ok' ? 'Vào được' : 'Không vào được'),
        checkedAt: Date.now(),
      });
    },
    [setSingleResult],
  );

  const handleResetActiveSlot = useCallback(() => {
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
  }, [activeSlot]);

  const handleClearAll = useCallback(() => {
    setRawInput('');
    setResultsByUrl({});
    setBannerMessage(null);
  }, []);

  const handleCopyFailedUrls = useCallback(async () => {
    const failed = auditItems
      .filter((item) => item[activeSlot].status === 'error')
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

  const activeReviewItems = useMemo(() => {
    if (!reviewUrls || reviewUrls.length === 0) return null;
    const byUrl = new Map(auditItems.map((item) => [item.url, item]));
    return reviewUrls
      .map((url) => byUrl.get(url))
      .filter((item): item is AuditLinkItem => Boolean(item));
  }, [auditItems, reviewUrls]);

  const visibleItems = filteredItems.slice(0, visibleCount);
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
      {/* 1. Chọn thiết bị đang ghi kết quả (PC / iPhone / Android) */}
      <section
        aria-label="Chọn thiết bị kiểm tra"
        className={cn(uiSurface.accentCard, 'p-4')}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                Cột thiết bị đang chấm kết quả
              </h2>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                Thiết bị hiện tại: {device.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Xem trực tiếp giao diện từng web qua lưới Iframe trên đúng thiết bị đang cầm và tự chấm <strong>OK / Lỗi</strong> chính xác 100%.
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
                  onClick={() => setActiveSlot(btn.id)}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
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

      {/* 2. Nhập danh sách link + Đồng bộ đa thiết bị & Xuất Excel */}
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
          placeholder={`Dán danh sách link cần kiểm tra (mỗi dòng 1 link)...\n636963.com (http://636963.com/)\nhttps://182.16.1.59:6719`}
          className={cn(uiInput.textarea, 'mt-3')}
        />

        <div
          className={cn(
            'mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5',
            uiSurface.divider,
          )}
        >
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
              disabled={stats.error === 0}
              onClick={() => {
                void handleCopyFailedUrls();
              }}
            >
              {copiedFailed ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Đã sao chép {stats.error} link lỗi!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy link lỗi ({stats.error})</span>
                </>
              )}
            </Button>

            <Button
              variant="softDanger"
              size="md"
              disabled={auditItems.length === 0}
              onClick={handleClearAll}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa tất cả</span>
            </Button>
          </div>
        </div>
      </section>

      {/* 3. Trung tâm Duyệt lưới Iframe (Chức năng chính) */}
      <section
        aria-label="Duyệt lưới Iframe"
        className={cn(uiSurface.card, 'p-4 sm:p-5')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Grid2x2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Duyệt lưới Iframe ({activeSlotLabel.full})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mở cùng lúc 10–20 giao diện web trên 1 màn hình để xem trực tiếp và chấm OK / Lỗi siêu nhanh.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={stats.done === 0}
            onClick={handleResetActiveSlot}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset cột {activeSlotLabel.short}</span>
          </Button>
        </div>

        {/* Thanh tiến độ duyệt của thiết bị hiện tại */}
        {stats.total > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>
                Tiến độ {activeSlotLabel.short}:{' '}
                <strong className="font-mono">
                  {stats.done}/{stats.total}
                </strong>{' '}
                link đã chấm
              </span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {stats.progressPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${stats.progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Nút bắt đầu Duyệt lưới Iframe */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <Button
            variant="primary"
            size="lg"
            disabled={auditItems.length === 0}
            onClick={() =>
              setReviewUrls(
                (uncheckedItems.length > 0 ? uncheckedItems : auditItems).map(
                  (item) => item.url,
                ),
              )
            }
            className="min-h-[52px] flex-1"
          >
            <Eye className="h-5 w-5" />
            <span>
              {uncheckedItems.length > 0 && stats.done > 0
                ? `Duyệt tiếp ${uncheckedItems.length} link chưa kiểm tra`
                : stats.total > 0 && uncheckedItems.length === 0
                  ? `Xem lại toàn bộ (${stats.total} link)`
                  : `Bắt đầu Duyệt lưới Iframe (${stats.total} link)`}
            </span>
          </Button>

          {stats.done > 0 && uncheckedItems.length > 0 && (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => setReviewUrls(auditItems.map((item) => item.url))}
              className="min-h-[52px]"
            >
              <Grid2x2 className="h-4.5 w-4.5" />
              <span>Duyệt cả {stats.total} link</span>
            </Button>
          )}
        </div>

        {bannerMessage && (
          <div
            role="status"
            className={cn(
              'mt-3.5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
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
            <span>Vào được (OK)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.ok}
          </div>
        </div>

        <div className={cn(uiSurface.card, 'p-3.5')}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Lỗi</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">
            {stats.error}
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
                { id: 'idle', label: `Chưa duyệt (${stats.idle})`, tone: 'info' },
                { id: 'ok', label: `OK (${stats.ok})`, tone: 'primary' },
                { id: 'error', label: `Lỗi (${stats.error})`, tone: 'danger' },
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

          {/* Ô tìm kiếm nhanh + nút Duyệt lưới nhóm đang lọc */}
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
                onClick={() =>
                  setReviewUrls(filteredItems.map((item) => item.url))
                }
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
            <div className={cn(uiSurface.dashedEmpty, 'py-8 text-center text-sm')}>
              Dán danh sách link vào ô phía trên rồi bấm <strong>Bắt đầu Duyệt lưới Iframe</strong>.
            </div>
          ) : filteredItems.length === 0 ? (
            <div className={cn(uiSurface.dashedEmpty, 'py-8 text-center text-xs')}>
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
                    canSmartFocusTab={extension.status.supportsOpenOrFocus}
                    onOpenOrFocusUrl={(url) => {
                      void handleOpenOrFocusUrl(url);
                    }}
                    onSetStatus={handleSetStatus}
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

      {/* Modal Duyệt lưới nhiều Iframe & Duyệt 1 ô */}
      {activeReviewItems && activeReviewItems.length > 0 && (
        <RapidReviewModal
          items={activeReviewItems}
          activeSlot={activeSlot}
          isMobile={device.isMobile}
          canSmartFocusTab={extension.status.supportsOpenOrFocus}
          onOpenOrFocusUrl={(url) => {
            void handleOpenOrFocusUrl(url);
          }}
          onMarkResult={handleSetStatus}
          onExportCsv={() => exportAuditCsv(auditItems)}
          onClose={() => setReviewUrls(null)}
        />
      )}
    </div>
  );
}
