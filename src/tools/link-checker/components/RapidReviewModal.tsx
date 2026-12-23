import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Grid2x2,
  Loader2,
  Maximize2,
  RotateCw,
  Square,
  X,
} from 'lucide-react';
import {
  Button,
  cn,
  ToggleSwitch,
  uiButtonBase,
  uiButtonSizes,
  uiButtonVariants,
  uiOptionChip,
  uiSurface,
} from '../../../components/ui';
import { readStorage, writeStorage } from '../../../utils/storage';
import {
  DEVICE_SLOT_LABELS,
  type AuditLinkItem,
  type CheckStatus,
  type DeviceSlot,
} from '../types';

type ReviewViewMode = 'grid' | 'single';
type ReviewGridCols = 1 | 2 | 3 | 4;

interface ReviewPrefs {
  viewMode: ReviewViewMode;
  batchSize: number;
  columns: ReviewGridCols;
}

interface RapidReviewModalProps {
  items: AuditLinkItem[];
  activeSlot: DeviceSlot;
  isMobile: boolean;
  canSmartFocusTab: boolean;
  onOpenOrFocusUrl: (url: string) => void;
  onMarkResult: (
    url: string,
    slot: DeviceSlot,
    status: CheckStatus,
    customDetail?: string,
  ) => void;
  onExportCsv: () => void;
  onClose: () => void;
}

const PREFS_STORAGE_KEY = 'tool:link-checker:review-prefs';

const BATCH_SIZE_PRESETS = [4, 6, 8, 10, 12, 16, 20];
const COLUMN_OPTIONS: ReviewGridCols[] = [1, 2, 3, 4];

const GRID_COL_CLASSES: Record<ReviewGridCols, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4',
};

const QUICK_ERROR_REASONS = [
  'Chặn VPN / IP',
  'Trang trắng',
  'Lỗi 404 / 502',
  'Đóng kết nối / Timeout',
] as const;

function loadReviewPrefs(isMobile: boolean): ReviewPrefs {
  const fallback: ReviewPrefs = {
    viewMode: 'grid',
    batchSize: 10,
    columns: isMobile ? 2 : 3,
  };
  const saved = readStorage<Partial<ReviewPrefs> | null>(PREFS_STORAGE_KEY, null);
  if (!saved) return fallback;

  return {
    viewMode:
      saved.viewMode === 'grid' || saved.viewMode === 'single'
        ? saved.viewMode
        : fallback.viewMode,
    batchSize:
      typeof saved.batchSize === 'number' &&
      saved.batchSize >= 1 &&
      saved.batchSize <= 30
        ? Math.floor(saved.batchSize)
        : fallback.batchSize,
    columns:
      saved.columns === 1 ||
      saved.columns === 2 ||
      saved.columns === 3 ||
      saved.columns === 4
        ? saved.columns
        : fallback.columns,
  };
}

function getStableTargetName(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) {
    hash = (hash * 31 + url.charCodeAt(i)) | 0;
  }
  return `managetab_review_${Math.abs(hash).toString(36)}`;
}

interface GridIframeTileProps {
  index: number;
  url: string;
  item: AuditLinkItem | null;
  activeSlot: DeviceSlot;
  isHttpsPage: boolean;
  canSmartFocusTab: boolean;
  onOpenOrFocusUrl: (url: string) => void;
  onMark: (status: CheckStatus) => void;
  onInspectSingle: () => void;
}

/**
 * Tính URL nạp vào `<iframe>`:
 * - Khi trang ManageTab chạy trên `https://`, trình duyệt sẽ chặn cứng `<iframe src="http://...">` (Mixed Content)
 *   trước cả khi gửi gói tin ra mạng.
 * - Vì vậy tự động nâng `http://` -> `https://` cho khung iframe để trình duyệt LUÔN thử tải thật và hiển thị
 *   giao diện (hoặc màn hình lỗi thật) lên lưới. Nút "Mở tab" vẫn giữ nguyên URL gốc `http://`.
 */
function resolveIframeSrc(url: string, isHttpsPage: boolean): {
  src: string;
  upgradedToHttps: boolean;
} {
  if (isHttpsPage && /^http:\/\//i.test(url)) {
    return {
      src: url.replace(/^http:\/\//i, 'https://'),
      upgradedToHttps: true,
    };
  }
  return { src: url, upgradedToHttps: false };
}

function GridIframeTile({
  index,
  url,
  item,
  activeSlot,
  isHttpsPage,
  canSmartFocusTab,
  onOpenOrFocusUrl,
  onMark,
  onInspectSingle,
}: GridIframeTileProps) {
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);

  const { src: iframeSrc, upgradedToHttps } = useMemo(
    () => resolveIframeSrc(url, isHttpsPage),
    [isHttpsPage, url],
  );

  // Tự ẩn lớp spinner sau tối đa 7s phòng trường hợp iframe lỗi mạng không bắn onLoad/onError trên iOS Safari
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setLoading(false), 7000);
    return () => window.clearTimeout(timer);
  }, [loading, reloadTick, url]);

  const status = item ? item[activeSlot].status : 'idle';
  const isMarkedOk = status === 'ok';
  const isMarkedError = status === 'error';
  const hostname = item?.hostname ?? url;

  return (
    <article
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border bg-white transition dark:bg-slate-900',
        isMarkedOk
          ? 'border-emerald-400 ring-1 ring-emerald-500/40 dark:border-emerald-500/70'
          : isMarkedError
            ? 'border-rose-400 ring-1 ring-rose-500/40 dark:border-rose-500/70'
            : 'border-slate-200/90 dark:border-slate-800',
      )}
    >
      {/* Thanh đầu ô: STT + Tên miền + Nút Reload / Phóng to / Mở tab */}
      <div className="flex items-center justify-between gap-1 border-b border-slate-100 bg-slate-50/90 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-950/70">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500">
            #{index}
          </span>
          <span
            title={url}
            className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100"
          >
            {hostname}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReloadTick((t) => t + 1);
            }}
            title="Tải lại khung này"
            aria-label={`Tải lại khung ${hostname}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <RotateCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onInspectSingle}
            title="Xem lớn 1 ô"
            aria-label={`Xem lớn ${hostname}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <a
            href={url}
            target={getStableTargetName(url)}
            onClick={(e) => {
              if (
                canSmartFocusTab &&
                !e.metaKey &&
                !e.ctrlKey &&
                !e.shiftKey &&
                !e.altKey &&
                e.button === 0
              ) {
                e.preventDefault();
                onOpenOrFocusUrl(url);
              }
            }}
            title={
              upgradedToHttps
                ? 'Mở link gốc (HTTP) trong tab riêng'
                : 'Mở tab riêng'
            }
            aria-label={`Mở tab riêng ${hostname}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-indigo-600 hover:bg-indigo-100 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
          >
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Khung Iframe luôn hiển thị cho MỌI link (thu phóng 50%, pointer-events-none để vuốt mượt trên mobile) */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
        {loading && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-900/15">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
          </div>
        )}
        <iframe
          key={`${iframeSrc}-${reloadTick}`}
          src={iframeSrc}
          title={`Xem trước ${hostname}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms"
          onLoad={() => setLoading(false)}
          onError={() => setLoading(false)}
          className="pointer-events-none h-[200%] w-[200%] origin-top-left scale-50 border-0 bg-white"
        />

        {/* Nhãn góc nhỏ nếu link gốc là HTTP đã tự nâng lên HTTPS để hiển thị khung */}
        {upgradedToHttps && !isMarkedOk && !isMarkedError && (
          <span
            title="Link gốc là HTTP, khung đang tải qua HTTPS (bấm biểu tượng mở tab nếu web chỉ chạy HTTP)"
            className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300"
          >
            HTTP→HTTPS
          </span>
        )}

        {/* Nhãn góc đã chấm OK / Lỗi */}
        {isMarkedOk && (
          <span className="pointer-events-none absolute top-1.5 right-1.5 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
            OK
          </span>
        )}
        {isMarkedError && (
          <span className="pointer-events-none absolute top-1.5 right-1.5 rounded-full bg-rose-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
            LỖI
          </span>
        )}
      </div>

      {/* 2 nút chấm nhanh Lỗi / OK dưới chân mỗi ô (bấm lại nút đang chọn để bỏ chấm) */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5">
        <Button
          variant={isMarkedError ? 'danger' : 'softDanger'}
          size="xs"
          onClick={() => onMark(isMarkedError ? 'idle' : 'error')}
          className="min-h-[36px] rounded-lg px-1.5 text-[11px]"
        >
          <X className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Lỗi</span>
        </Button>

        <Button
          variant={isMarkedOk ? 'success' : 'softSuccess'}
          size="xs"
          onClick={() => onMark(isMarkedOk ? 'idle' : 'ok')}
          className="min-h-[36px] rounded-lg px-1.5 text-[11px]"
        >
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>OK</span>
        </Button>
      </div>
    </article>
  );
}

export function RapidReviewModal({
  items,
  activeSlot,
  isMobile,
  canSmartFocusTab,
  onOpenOrFocusUrl,
  onMarkResult,
  onExportCsv,
  onClose,
}: RapidReviewModalProps) {
  const initialPrefs = useMemo(() => loadReviewPrefs(isMobile), [isMobile]);

  // Khóa danh sách URL của phiên duyệt để không bị nhảy thứ tự khi người dùng đang lọc
  const [queueUrls] = useState<string[]>(() => items.map((item) => item.url));
  const [viewMode, setViewMode] = useState<ReviewViewMode>(initialPrefs.viewMode);
  const [batchSize, setBatchSize] = useState<number>(initialPrefs.batchSize);
  const [columns, setColumns] = useState<ReviewGridCols>(initialPrefs.columns);

  // Chỉ số trang cho chế độ Lưới nhiều ô & chỉ số link cho chế độ 1 ô
  const [pageIndex, setPageIndex] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [showIframeSingle, setShowIframeSingle] = useState(true);
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [openedCurrentTab, setOpenedCurrentTab] = useState(false);
  const [returnedFromTab, setReturnedFromTab] = useState(false);

  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const singleScrollRef = useRef<HTMLDivElement | null>(null);

  // Lưu tùy chỉnh lưới vào localStorage
  useEffect(() => {
    writeStorage<ReviewPrefs>(PREFS_STORAGE_KEY, {
      viewMode,
      batchSize,
      columns,
    });
  }, [batchSize, columns, viewMode]);

  const itemByUrl = useMemo(
    () => new Map(items.map((item) => [item.url, item])),
    [items],
  );

  // Thống kê thực tế trực tiếp trên toàn bộ hàng đợi của phiên
  const queueStats = useMemo(() => {
    let ok = 0;
    let error = 0;
    for (const url of queueUrls) {
      const st = itemByUrl.get(url)?.[activeSlot].status;
      if (st === 'ok') ok += 1;
      else if (st === 'error') error += 1;
    }
    return { ok, error, done: ok + error };
  }, [activeSlot, itemByUrl, queueUrls]);

  const totalPages = Math.max(1, Math.ceil(queueUrls.length / batchSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);
  const pageStart = safePageIndex * batchSize;
  const pageEnd = Math.min(queueUrls.length, pageStart + batchSize);
  const currentPageUrls = useMemo(
    () => queueUrls.slice(pageStart, pageEnd),
    [pageEnd, pageStart, queueUrls],
  );

  // Đếm số link chưa chấm OK/Lỗi trong lô hiện tại (cho nút "Còn lại = OK")
  const unmarkedInCurrentPage = useMemo(() => {
    return currentPageUrls.filter((url) => {
      const st = itemByUrl.get(url)?.[activeSlot].status;
      return st !== 'ok' && st !== 'error';
    });
  }, [activeSlot, currentPageUrls, itemByUrl]);

  const isSingleFinished =
    viewMode === 'single' && currentIndex >= queueUrls.length;
  const currentUrl =
    viewMode === 'single' && !isSingleFinished ? queueUrls[currentIndex] : null;
  const currentItem = currentUrl ? itemByUrl.get(currentUrl) ?? null : null;

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const singleIframeResolved = useMemo(
    () =>
      currentUrl
        ? resolveIframeSrc(currentUrl, isHttpsPage)
        : { src: '', upgradedToHttps: false },
    [currentUrl, isHttpsPage],
  );

  // Tự ẩn lớp spinner ở chế độ 1 ô sau tối đa 7s nếu trang lỗi không bắn onLoad
  useEffect(() => {
    if (!iframeLoading) return;
    const timer = window.setTimeout(() => setIframeLoading(false), 7000);
    return () => window.clearTimeout(timer);
  }, [iframeLoading, currentIndex, iframeKey]);

  // Khóa cuộn trang nền khi mở modal
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Tự động cuộn lên đầu mỗi khi chuyển sang lô tiếp theo / lô trước hoặc đổi số ô/trang
  useEffect(() => {
    if (viewMode === 'grid' && gridScrollRef.current) {
      gridScrollRef.current.scrollTop = 0;
    }
  }, [safePageIndex, batchSize, viewMode]);

  useEffect(() => {
    if (viewMode === 'single' && singleScrollRef.current) {
      singleScrollRef.current.scrollTop = 0;
    }
  }, [currentIndex, viewMode]);

  // Phát hiện người dùng vừa quay lại từ tab đã mở ở chế độ 1 ô
  useEffect(() => {
    if (!openedCurrentTab) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setReturnedFromTab(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [openedCurrentTab]);

  useEffect(() => {
    setIframeLoading(true);
    setOpenedCurrentTab(false);
    setReturnedFromTab(false);
  }, [currentIndex, iframeKey, showIframeSingle]);

  const advanceSingle = useCallback(() => {
    setCurrentIndex((prev) => prev + 1);
  }, []);

  const handleSingleVote = useCallback(
    (status: 'ok' | 'error', customDetail?: string) => {
      if (!currentUrl) return;
      onMarkResult(currentUrl, activeSlot, status, customDetail);
      advanceSingle();
    },
    [activeSlot, advanceSingle, currentUrl, onMarkResult],
  );

  const handleMarkRemainingPage = useCallback(
    (status: 'ok' | 'error') => {
      for (const url of unmarkedInCurrentPage) {
        onMarkResult(url, activeSlot, status);
      }
    },
    [activeSlot, onMarkResult, unmarkedInCurrentPage],
  );

  // Phím tắt ESC & điều hướng
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (viewMode === 'single' && !isSingleFinished) {
        if (event.key === 'ArrowLeft' && currentIndex > 0) {
          setCurrentIndex((prev) => Math.max(0, prev - 1));
        } else if (event.key === 'ArrowRight') {
          advanceSingle();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceSingle, currentIndex, isSingleFinished, onClose, viewMode]);

  const slotLabel = DEVICE_SLOT_LABELS[activeSlot].full;
  const progressPercent =
    queueUrls.length > 0
      ? Math.round((queueStats.done / queueUrls.length) * 100)
      : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Duyệt Iframe nhiều ô và duyệt nhanh 1 tay"
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Header cố định trên cùng */}
      <header className="shrink-0 border-b border-slate-200/80 bg-white px-3 py-2.5 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl space-y-2.5">
          {/* Hàng 1: Tiêu đề + Chuyển chế độ Lưới / 1 ô + Đóng */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Duyệt giao diện trực tiếp
                </h2>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {queueStats.done}/{queueUrls.length} đã chấm
                </span>
                <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-flex dark:bg-slate-800 dark:text-slate-300">
                  {slotLabel}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {/* Chuyển Lưới nhiều ô / 1 ô */}
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition',
                    viewMode === 'grid'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                  <span>Nhiều ô</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIndex(pageStart);
                    setViewMode('single');
                  }}
                  className={cn(
                    'inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition',
                    viewMode === 'single'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>1 ô</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng duyệt giao diện"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Hàng 2 (riêng chế độ Nhiều ô): Tùy chỉnh số Iframe mỗi trang (4..20 / nhập tay) + Số cột (1..4) */}
          {viewMode === 'grid' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
              {/* Số Iframe mỗi trang */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Số ô/trang:
                </span>
                {BATCH_SIZE_PRESETS.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      setBatchSize(size);
                      setPageIndex(0);
                    }}
                    className={cn(
                      'min-h-[30px] min-w-[32px] rounded-lg border px-1.5 font-mono text-xs font-semibold transition',
                      uiOptionChip(batchSize === size),
                    )}
                  >
                    {size}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={batchSize}
                  aria-label="Nhập số ô iframe tùy chỉnh"
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(n)) {
                      setBatchSize(Math.max(1, Math.min(30, n)));
                      setPageIndex(0);
                    }
                  }}
                  className="h-[30px] w-12 rounded-lg border border-slate-200 bg-white text-center font-mono text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {/* Số cột lưới */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Cột:
                </span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  {COLUMN_OPTIONS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setColumns(col)}
                      className={cn(
                        'min-h-[28px] min-w-[28px] rounded-md font-mono text-xs font-semibold transition',
                        columns === col
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                      )}
                    >
                      {col}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Thanh tiến độ tổng */}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </header>

      {/* ================= CHẾ ĐỘ 1: LƯỚI NHIỀU IFRAME CÙNG LÚC ================= */}
      {viewMode === 'grid' && (
        <>
          <div
            ref={gridScrollRef}
            className="flex-1 overflow-y-auto px-3 py-3 sm:px-5"
          >
            <div className="mx-auto max-w-7xl">
              <div
                key={`page-${safePageIndex}-${batchSize}`}
                className={cn('grid gap-2.5 sm:gap-3', GRID_COL_CLASSES[columns])}
              >
                {currentPageUrls.map((url, idx) => {
                  const absoluteIdx = pageStart + idx;
                  return (
                    <GridIframeTile
                      key={url}
                      index={absoluteIdx + 1}
                      url={url}
                      item={itemByUrl.get(url) ?? null}
                      activeSlot={activeSlot}
                      isHttpsPage={isHttpsPage}
                      canSmartFocusTab={canSmartFocusTab}
                      onOpenOrFocusUrl={onOpenOrFocusUrl}
                      onMark={(status) => onMarkResult(url, activeSlot, status)}
                      onInspectSingle={() => {
                        setCurrentIndex(absoluteIdx);
                        setViewMode('single');
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Thanh điều khiển lô & chấm nhanh dưới đáy */}
          <footer className="shrink-0 border-t border-slate-200/90 bg-white px-3 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-lg sm:px-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex max-w-7xl flex-col gap-2">
              {/* Hàng chấm nhanh cả lô & Xuất Excel */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Ô{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {pageStart + 1}–{pageEnd}
                    </strong>{' '}
                    / {queueUrls.length}
                  </span>
                  <span>·</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    OK: {queueStats.ok}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Lỗi: {queueStats.error}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {unmarkedInCurrentPage.length > 0 && (
                    <>
                      <Button
                        variant="softDanger"
                        size="xs"
                        onClick={() => handleMarkRemainingPage('error')}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Còn lại = Lỗi ({unmarkedInCurrentPage.length})</span>
                      </Button>

                      <Button
                        variant="softSuccess"
                        size="xs"
                        onClick={() => handleMarkRemainingPage('ok')}
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        <span>Còn lại = OK ({unmarkedInCurrentPage.length})</span>
                      </Button>
                    </>
                  )}

                  <Button variant="secondary" size="xs" onClick={onExportCsv}>
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Xuất Excel</span>
                  </Button>
                </div>
              </div>

              {/* Hàng chuyển Lô trước / Lô tiếp theo */}
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  disabled={safePageIndex === 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>
                    Lô trước ({safePageIndex}/{totalPages})
                  </span>
                </Button>

                {safePageIndex < totalPages - 1 ? (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() =>
                      setPageIndex((p) => Math.min(totalPages - 1, p + 1))
                    }
                  >
                    <span>
                      Lô tiếp ({pageEnd + 1}–{Math.min(queueUrls.length, pageEnd + batchSize)})
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button variant="success" size="md" onClick={onExportCsv}>
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>Hoàn tất &amp; Xuất Excel</span>
                  </Button>
                )}
              </div>
            </div>
          </footer>
        </>
      )}

      {/* ================= CHẾ ĐỘ 2: DUYỆT NHANH 1 Ô (NGÓN TAY CÁI) ================= */}
      {viewMode === 'single' && (
        <>
          <div
            ref={singleScrollRef}
            className="flex-1 overflow-y-auto px-4 py-3 sm:py-4"
          >
            <div className="mx-auto flex h-full max-w-2xl flex-col gap-3">
              {isSingleFinished ? (
                <div
                  className={cn(
                    uiSurface.card,
                    'my-auto flex flex-col items-center p-6 text-center',
                  )}
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-8 w-8" />
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                    Đã duyệt xong {queueUrls.length} đường dẫn!
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Kết quả cho cột <strong>{slotLabel}</strong> đã được tự động lưu.
                  </p>

                  <div className="mt-4 grid w-full max-w-xs grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                      <span className="block text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        Vào được (OK)
                      </span>
                      <span className="mt-0.5 block font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                        {queueStats.ok}
                      </span>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 dark:border-rose-500/30 dark:bg-rose-950/30">
                      <span className="block text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        Báo lỗi
                      </span>
                      <span className="mt-0.5 block font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">
                        {queueStats.error}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
                    <Button variant="success" size="lg" onClick={onExportCsv}>
                      <FileSpreadsheet className="h-4.5 w-4.5" />
                      <span>Xuất báo cáo Excel (.csv)</span>
                    </Button>
                    <Button variant="secondary" size="md" onClick={onClose}>
                      <span>Quay lại danh sách</span>
                    </Button>
                  </div>
                </div>
              ) : currentUrl ? (
                <>
                  <div className={cn(uiSurface.card, 'p-3.5')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            #{currentIndex + 1}/{queueUrls.length}
                          </span>
                          <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {currentItem?.hostname ?? currentUrl}
                          </span>
                        </div>
                        <p className="mt-1 break-all font-mono text-xs text-slate-500 dark:text-slate-400">
                          {currentUrl}
                        </p>
                      </div>

                      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 select-none">
                        <ToggleSwitch
                          size="sm"
                          checked={showIframeSingle}
                          onChange={setShowIframeSingle}
                          ariaLabel="Bật tắt khung xem trước"
                        />
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          Iframe
                        </span>
                      </label>
                    </div>
                  </div>

                  {showIframeSingle && (
                    <div
                      className={cn(
                        uiSurface.card,
                        'relative flex min-h-[220px] flex-1 flex-col overflow-hidden',
                      )}
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Eye className="h-3.5 w-3.5 text-indigo-500" />
                          <span>
                            {singleIframeResolved.upgradedToHttps ? (
                              <>
                                Link gốc HTTP (đang tải khung qua HTTPS) — nếu lỗi SSL hãy bấm{' '}
                                <strong>Mở tab</strong>
                              </>
                            ) : (
                              <>
                                Xem thử trực tiếp — nếu bị trắng/chặn khung hãy bấm{' '}
                                <strong>Mở tab</strong>
                              </>
                            )}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setIframeKey((k) => k + 1)}
                          title="Tải lại khung xem trước"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="relative flex-1 bg-white dark:bg-slate-950">
                        {iframeLoading && (
                          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-900/20 backdrop-blur-[1px]">
                            <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                            <span className="rounded-full bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-white">
                              Đang tải khung xem trước...
                            </span>
                          </div>
                        )}
                        <iframe
                          key={`${singleIframeResolved.src}-${iframeKey}`}
                          src={singleIframeResolved.src}
                          title={`Xem trước ${currentUrl}`}
                          referrerPolicy="no-referrer"
                          sandbox="allow-scripts allow-same-origin allow-forms"
                          onLoad={() => setIframeLoading(false)}
                          onError={() => setIframeLoading(false)}
                          className="h-full min-h-[220px] w-full border-0 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Báo lỗi nhanh kèm lý do:
                    </span>
                    {QUICK_ERROR_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => handleSingleVote('error', `Lỗi: ${reason}`)}
                        className="min-h-[32px] rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-95 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {!isSingleFinished && currentUrl && (
            <footer className="shrink-0 border-t border-slate-200/90 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg dark:border-slate-800 dark:bg-slate-900">
              <div className="mx-auto max-w-2xl space-y-2.5">
                {returnedFromTab && (
                  <p className="text-center text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    Bạn vừa xem xong trang này — chạm kết quả bên dưới để sang link tiếp theo:
                  </p>
                )}

                <a
                  href={currentUrl}
                  target={getStableTargetName(currentUrl)}
                  onClick={(e) => {
                    setOpenedCurrentTab(true);
                    if (
                      canSmartFocusTab &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey &&
                      e.button === 0
                    ) {
                      e.preventDefault();
                      onOpenOrFocusUrl(currentUrl);
                    }
                  }}
                  className={cn(
                    uiButtonBase,
                    uiButtonVariants.softPrimary,
                    uiButtonSizes.lg,
                    'w-full',
                  )}
                >
                  <ExternalLink className="h-4.5 w-4.5" />
                  <span>Mở tab kiểm tra trên trình duyệt</span>
                </a>

                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    variant="danger"
                    size="lg"
                    onClick={() => handleSingleVote('error')}
                    className={cn(
                      'min-h-[54px] text-sm',
                      returnedFromTab &&
                        'ring-2 ring-rose-400/70 ring-offset-2 dark:ring-offset-slate-900',
                    )}
                  >
                    <X className="h-5 w-5 stroke-[2.5]" />
                    <span>KHÔNG VÀO ĐƯỢC</span>
                  </Button>

                  <Button
                    variant="success"
                    size="lg"
                    onClick={() => handleSingleVote('ok')}
                    className={cn(
                      'min-h-[54px] text-sm',
                      returnedFromTab &&
                        'ring-2 ring-emerald-400/70 ring-offset-2 dark:ring-offset-slate-900',
                    )}
                  >
                    <Check className="h-5 w-5 stroke-[2.5]" />
                    <span>VÀO ĐƯỢC (OK)</span>
                  </Button>
                </div>

                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Link trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPageIndex(Math.floor(currentIndex / batchSize));
                      setViewMode('grid');
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
                  >
                    <Grid2x2 className="h-3.5 w-3.5" />
                    <span>Về lưới nhiều ô</span>
                  </button>

                  <button
                    type="button"
                    onClick={advanceSingle}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 font-semibold text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span>Bỏ qua</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </footer>
          )}
        </>
      )}
    </div>
  );
}
