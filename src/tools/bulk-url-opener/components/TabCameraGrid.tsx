import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  ExternalLink,
  Globe,
  Grid2x2,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
  Video,
  X,
  ZoomIn,
} from 'lucide-react';
import type { DeviceInfo } from '../../../utils/device';
import type {
  ExtensionStatus,
  MonitoredTabInfo,
} from '../../../utils/extensionBridge';
import type { CameraGridColumns } from '../types';

type CameraFilter = 'all' | 'error' | 'ok' | 'loading';

interface TabCameraGridProps {
  device: DeviceInfo;
  extensionStatus: ExtensionStatus;
  tabs: MonitoredTabInfo[];
  columns: CameraGridColumns;
  autoCaptureAfterOpen: boolean;
  isCapturingAll: boolean;
  captureProgress: { current: number; total: number } | null;
  capturingTabId: number | null;
  onChangeColumns: (cols: CameraGridColumns) => void;
  onToggleAutoCapture: (enabled: boolean) => void;
  onCaptureAll: () => void;
  onCancelCapture: () => void;
  onCaptureSingle: (tabId: number) => void;
  onFocusTab: (tabId: number) => void;
  onReloadTab: (tabId: number) => void;
  onCloseTab: (tabId: number) => void;
  onCloseErrorTabs: () => void;
  onClearMonitor: () => void;
  onSyncTabs: () => void;
  onRecheckExtension: () => void;
}

const COLUMN_OPTIONS: CameraGridColumns[] = [2, 3, 4, 5, 6];

const NORMAL_GRID_CLASSES: Record<CameraGridColumns, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6',
};

const FULLSCREEN_GRID_CLASSES: Record<CameraGridColumns, string> = {
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
  5: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6',
};

function formatTime(ts?: number | null): string {
  if (!ts) return '--:--:--';
  const d = new Date(ts);
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function getHostnameSafe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url || 'Không rõ';
  }
}

export function TabCameraGrid({
  device,
  extensionStatus,
  tabs,
  columns,
  autoCaptureAfterOpen,
  isCapturingAll,
  captureProgress,
  capturingTabId,
  onChangeColumns,
  onToggleAutoCapture,
  onCaptureAll,
  onCancelCapture,
  onCaptureSingle,
  onFocusTab,
  onReloadTab,
  onCloseTab,
  onCloseErrorTabs,
  onClearMonitor,
  onSyncTabs,
  onRecheckExtension,
}: TabCameraGridProps) {
  const [filter, setFilter] = useState<CameraFilter>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomedTab, setZoomedTab] = useState<MonitoredTabInfo | null>(null);

  // Phím ESC để thoát chế độ Phóng to ảnh hoặc Toàn màn hình CCTV
  useEffect(() => {
    if (!isFullscreen && !zoomedTab) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (zoomedTab) {
          setZoomedTab(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, zoomedTab]);

  // Khóa cuộn trang nền khi bật Toàn màn hình CCTV
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  const counts = useMemo(() => {
    let ok = 0;
    let error = 0;
    let loading = 0;
    let closed = 0;
    let openCount = 0;

    for (const tab of tabs) {
      if (tab.closed || tab.health === 'closed') {
        closed += 1;
      } else {
        openCount += 1;
        if (tab.health === 'error') error += 1;
        else if (tab.health === 'loading') loading += 1;
        else ok += 1;
      }
    }
    return { ok, error, loading, closed, openCount };
  }, [tabs]);

  const filteredTabs = useMemo(() => {
    return tabs.filter((tab) => {
      if (filter === 'error') return tab.health === 'error';
      if (filter === 'ok') return tab.health === 'ok';
      if (filter === 'loading') return tab.health === 'loading';
      return true;
    });
  }, [filter, tabs]);

  // Ẩn gọn trên Mobile (vì không có Chrome Extension Desktop)
  if (device.isMobile) {
    return null;
  }

  // Trường hợp Desktop chưa cài Extension
  if (!extensionStatus.connected) {
    return (
      <section
        aria-label="Camera Giám Sát Tab"
        className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Video className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Camera Giám Sát Tab (CCTV Wall)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cài đặt <strong>ManageTab Extension</strong> trên Chrome/Edge để xem ảnh giao diện từng tab theo lưới tùy chỉnh và tự động phát hiện link lỗi.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Trường hợp đã cài Extension v1.0.0 nhưng chưa bấm Reload lên v1.1.0
  if (!extensionStatus.supportsMonitor) {
    return (
      <section
        aria-label="Cập nhật Extension để mở khóa Camera Giám Sát"
        className="rounded-2xl border border-amber-300/80 bg-amber-50/80 p-4 dark:border-amber-500/35 dark:bg-amber-950/30"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Video className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Cần tải lại Extension để mở khóa Camera Giám Sát (v1.1.0)
              </h2>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200/90">
                Extension hiện tại là <strong>v{extensionStatus.version ?? '1.0.0'}</strong>. Hãy vào{' '}
                <code className="rounded bg-amber-200/70 px-1 font-mono dark:bg-amber-900/60">
                  chrome://extensions
                </code>{' '}
                &rarr; bấm <strong>Reload (↻)</strong> ở thẻ ManageTab &rarr; rồi bấm nút bên cạnh.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRecheckExtension}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Kiểm tra lại</span>
          </button>
        </div>
      </section>
    );
  }

  const gridClass = isFullscreen
    ? FULLSCREEN_GRID_CLASSES[columns]
    : NORMAL_GRID_CLASSES[columns];

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100'
    : 'rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900';

  return (
    <>
      <section aria-label="Camera Giám Sát Tab" className={containerClass}>
        {/* Header & Thanh điều khiển CCTV */}
        <div
          className={
            isFullscreen
              ? 'shrink-0 border-b border-slate-800 bg-slate-900/95 px-4 py-3 sm:px-6'
              : ''
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isFullscreen
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                }`}
              >
                <Video className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    className={`text-base font-semibold ${
                      isFullscreen
                        ? 'text-white'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    Camera Giám Sát Tab
                  </h2>
                  {tabs.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                      {counts.openCount} ĐANG MỞ
                    </span>
                  )}
                  {counts.error > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                      <AlertOctagon className="h-3 w-3" />
                      {counts.error} LỖI
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs ${
                    isFullscreen
                      ? 'text-slate-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Quan sát nhanh giao diện từng tab đã mở — bấm vào ô để nhảy tới tab tương ứng.
                </p>
              </div>
            </div>

            {/* Nhóm nút hành động phải */}
            <div className="flex flex-wrap items-center gap-2">
              {isCapturingAll ? (
                <button
                  type="button"
                  onClick={onCancelCapture}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 active:scale-95"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>
                    Dừng quét ({captureProgress?.current ?? 0}/{captureProgress?.total ?? 0})
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={counts.openCount === 0}
                  onClick={onCaptureAll}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Camera className="h-4 w-4" />
                  <span>Quét ảnh toàn bộ ({counts.openCount})</span>
                </button>
              )}

              {counts.error > 0 && (
                <button
                  type="button"
                  onClick={onCloseErrorTabs}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-95 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Đóng {counts.error} tab lỗi</span>
                </button>
              )}

              {tabs.length > 0 && (
                <button
                  type="button"
                  onClick={onSyncTabs}
                  title="Đồng bộ lại trạng thái các tab"
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition active:scale-95 ${
                    isFullscreen
                      ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsFullscreen((prev) => !prev)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 ${
                  isFullscreen
                    ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-4 w-4" />
                    <span>Thu nhỏ (Esc)</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-4 w-4" />
                    <span>Toàn màn hình</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Thanh tùy chỉnh Lưới (2–6 cột) + Bộ lọc + Tự động quét ảnh */}
          <div
            className={`mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5 ${
              isFullscreen
                ? 'border-slate-800'
                : 'border-slate-100 dark:border-slate-800'
            }`}
          >
            {/* Bộ lọc trạng thái */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${tabs.length})`, accent: false },
                  { id: 'error', label: `Chỉ hiện lỗi (${counts.error})`, accent: counts.error > 0 },
                  { id: 'ok', label: `OK (${counts.ok})`, accent: false },
                  { id: 'loading', label: `Đang tải (${counts.loading})`, accent: false },
                ] as const
              ).map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold transition ${
                      active
                        ? item.id === 'error'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-indigo-600 text-white shadow-xs'
                        : item.accent
                          ? 'bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 dark:text-rose-300'
                          : isFullscreen
                            ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Chọn số cột lưới + Toggle Tự quét ảnh + Xóa lưới */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Custom Grid Columns */}
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    isFullscreen
                      ? 'text-slate-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                  <span>Lưới:</span>
                </span>
                <div
                  role="group"
                  aria-label="Chọn số cột lưới Camera"
                  className={`inline-flex rounded-lg p-0.5 ${
                    isFullscreen
                      ? 'bg-slate-800'
                      : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  {COLUMN_OPTIONS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => onChangeColumns(col)}
                      className={`min-h-[30px] min-w-[30px] rounded-md font-mono text-xs font-semibold transition ${
                        columns === col
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : isFullscreen
                            ? 'text-slate-300 hover:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {col}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tự quét ảnh sau khi mở */}
              <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                <span className="relative inline-flex items-center">
                  <input
                    type="checkbox"
                    checked={autoCaptureAfterOpen}
                    onChange={(e) => onToggleAutoCapture(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 dark:bg-slate-700" />
                  <span className="absolute left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition peer-checked:translate-x-4" />
                </span>
                <span
                  className={`text-xs font-medium ${
                    isFullscreen
                      ? 'text-slate-300'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Tự quét ảnh khi mở xong
                </span>
              </label>

              {tabs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMonitor}
                  className={`text-xs font-medium underline decoration-dotted underline-offset-2 transition ${
                    isFullscreen
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Xóa lưới
                </button>
              )}
            </div>
          </div>

          {/* Thanh tiến độ đang quét ảnh */}
          {isCapturingAll && captureProgress && (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-indigo-500 dark:text-indigo-300">
                <span>
                  Đang lướt chụp ảnh các tab ({captureProgress.current}/{captureProgress.total})...
                </span>
                <span className="font-mono">
                  {Math.round((captureProgress.current / Math.max(1, captureProgress.total)) * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{
                    width: `${Math.round((captureProgress.current / Math.max(1, captureProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Khu vực lưới các ô Camera */}
        <div
          className={
            isFullscreen
              ? 'flex-1 overflow-y-auto p-4 sm:p-6'
              : 'mt-4'
          }
        >
          {tabs.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed px-4 py-10 text-center text-sm ${
                isFullscreen
                  ? 'border-slate-800 bg-slate-900/50 text-slate-400'
                  : 'border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400'
              }`}
            >
              <Video className="mx-auto mb-2.5 h-8 w-8 opacity-40" />
              <p className="font-medium">Chưa có tab nào đang được giám sát.</p>
              <p className="mt-1 text-xs opacity-80">
                Hãy bấm <strong>Mở tất cả</strong> hoặc <strong>Mở theo lô</strong> ở trên — từng tab mở ra sẽ tự xuất hiện thành 1 ô Camera tại đây.
              </p>
            </div>
          ) : filteredTabs.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed px-4 py-8 text-center text-xs ${
                isFullscreen
                  ? 'border-slate-800 text-slate-400'
                  : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400'
              }`}
            >
              Không có tab nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className={`grid gap-3 ${gridClass}`}>
              {filteredTabs.map((tab) => {
                const camNumber = String(
                  tabs.findIndex((t) => t.tabId === tab.tabId) + 1,
                ).padStart(2, '0');
                const hostname = getHostnameSafe(tab.finalUrl || tab.url);
                const isError = tab.health === 'error';
                const isClosed = tab.closed || tab.health === 'closed';
                const isLoading = tab.health === 'loading';
                const isCapturingThis = capturingTabId === tab.tabId;

                const statusLabel = isClosed
                  ? 'ĐÃ ĐÓNG'
                  : isError
                    ? tab.errorText || (tab.httpStatus ? `HTTP ${tab.httpStatus}` : 'LỖI')
                    : isLoading
                      ? 'ĐANG TẢI...'
                      : tab.httpStatus
                        ? `OK · ${tab.httpStatus}`
                        : 'OK';

                return (
                  <article
                    key={tab.tabId}
                    className={`group flex flex-col overflow-hidden rounded-xl border transition ${
                      isError
                        ? 'border-rose-500/80 ring-1 ring-rose-500/40'
                        : isClosed
                          ? isFullscreen
                            ? 'border-slate-800 opacity-60'
                            : 'border-slate-200 opacity-65 dark:border-slate-800'
                          : isFullscreen
                            ? 'border-slate-800 bg-slate-900 hover:border-indigo-500/60'
                            : 'border-slate-200/90 bg-slate-50/50 hover:border-indigo-400/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-indigo-500/60'
                    }`}
                  >
                    {/* Thanh trạng thái trên cùng kiểu CCTV */}
                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] ${
                        isError
                          ? 'bg-rose-950/90 text-rose-200'
                          : isFullscreen
                            ? 'bg-slate-900 text-slate-300'
                            : 'bg-slate-900 text-slate-200 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 font-mono text-[10px] font-bold text-slate-400">
                          CAM {camNumber}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 truncate rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            isClosed
                              ? 'bg-slate-700 text-slate-300'
                              : isError
                                ? 'bg-rose-500/30 text-rose-200'
                                : isLoading
                                  ? 'bg-sky-500/25 text-sky-200'
                                  : 'bg-emerald-500/25 text-emerald-300'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isClosed
                                ? 'bg-slate-400'
                                : isError
                                  ? 'bg-rose-400'
                                  : isLoading
                                    ? 'animate-pulse bg-sky-400'
                                    : 'bg-emerald-400'
                            }`}
                          />
                          <span className="truncate">{statusLabel}</span>
                        </span>
                      </div>

                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {formatTime(tab.capturedAt)}
                      </span>
                    </div>

                    {/* Khung màn hình 16:10 — bấm vào để nhảy thẳng sang tab */}
                    <div
                      role="button"
                      tabIndex={isClosed ? -1 : 0}
                      onClick={() => {
                        if (!isClosed) onFocusTab(tab.tabId);
                      }}
                      onKeyDown={(e) => {
                        if (!isClosed && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onFocusTab(tab.tabId);
                        }
                      }}
                      title={
                        isClosed
                          ? 'Tab này đã đóng'
                          : `Bấm để nhảy sang tab ${hostname}`
                      }
                      className={`relative aspect-[16/10] w-full overflow-hidden bg-slate-950 ${
                        isClosed ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      {tab.screenshot ? (
                        <img
                          src={tab.screenshot}
                          alt={`Ảnh chụp màn hình ${hostname}`}
                          loading="lazy"
                          className="h-full w-full object-cover object-top transition duration-200 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
                          {isClosed ? (
                            <>
                              <X className="h-6 w-6 text-slate-600" />
                              <span className="text-[11px] font-medium text-slate-500">
                                Tab đã đóng
                              </span>
                            </>
                          ) : isLoading ? (
                            <>
                              <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                              <span className="text-[11px] font-medium text-slate-400">
                                Đang tải trang...
                              </span>
                            </>
                          ) : isError ? (
                            <>
                              <AlertOctagon className="h-7 w-7 text-rose-500" />
                              <span className="max-w-full truncate font-mono text-[11px] font-semibold text-rose-300">
                                {tab.errorText || `HTTP ${tab.httpStatus}`}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Bấm Chụp ảnh hoặc nhảy sang tab để xem chi tiết
                              </span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-6 w-6 text-emerald-400/80" />
                              <span className="text-[11px] font-medium text-slate-300">
                                {tab.captureError
                                  ? 'Không chụp được ảnh ô này'
                                  : 'Đã tải xong — chưa chụp ảnh'}
                              </span>
                              <span className="max-w-full truncate text-[10px] text-slate-400">
                                {tab.captureError
                                  ? tab.captureError
                                  : 'Bấm "Quét ảnh" hoặc biểu tượng máy ảnh'}
                              </span>
                            </>
                          )}
                        </div>
                      )}

                      {/* Lớp phủ nhẹ khi hover */}
                      {!isClosed && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/0 opacity-0 transition group-hover:bg-slate-950/35 group-hover:opacity-100">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3 py-1 text-[11px] font-semibold text-white shadow-sm backdrop-blur-xs">
                            <ExternalLink className="h-3 w-3" />
                            <span>Mở tab này</span>
                          </span>
                        </div>
                      )}

                      {/* Badge đang chụp ô này */}
                      {isCapturingThis && (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 backdrop-blur-[1px]">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Đang chụp...</span>
                          </span>
                        </div>
                      )}

                      {/* Nút phóng to ảnh nhanh ở góc phải dưới nếu đã có screenshot */}
                      {tab.screenshot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomedTab(tab);
                          }}
                          aria-label={`Phóng to ảnh chụp của ${hostname}`}
                          title="Phóng to ảnh xem nhanh"
                          className="absolute right-2 bottom-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/80 text-white opacity-0 transition hover:bg-indigo-600 group-hover:opacity-100"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Thanh tên miền & nút thao tác nhanh (Reload / Capture / Close) */}
                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 ${
                        isFullscreen
                          ? 'bg-slate-900/90 text-slate-200'
                          : 'bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {tab.favIconUrl ? (
                          <img
                            src={tab.favIconUrl}
                            alt=""
                            className="h-4 w-4 shrink-0 rounded-xs"
                          />
                        ) : (
                          <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">
                            {hostname}
                          </div>
                          <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {tab.title || tab.url}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isClosed}
                          onClick={() => onReloadTab(tab.tabId)}
                          title="Tải lại tab (Reload)"
                          aria-label={`Tải lại tab ${hostname}`}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition disabled:opacity-35 ${
                            isFullscreen
                              ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                          }`}
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isClosed || isCapturingAll || isCapturingThis}
                          onClick={() => onCaptureSingle(tab.tabId)}
                          title="Chụp lại ảnh ô này"
                          aria-label={`Chụp lại ảnh tab ${hostname}`}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition disabled:opacity-35 ${
                            isFullscreen
                              ? 'text-slate-300 hover:bg-indigo-500/25 hover:text-indigo-200'
                              : 'text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300'
                          }`}
                        >
                          <Camera className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isClosed}
                          onClick={() => onCloseTab(tab.tabId)}
                          title="Đóng tab trên trình duyệt"
                          aria-label={`Đóng tab ${hostname}`}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition disabled:opacity-35 ${
                            isFullscreen
                              ? 'text-slate-300 hover:bg-rose-500/25 hover:text-rose-300'
                              : 'text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-300'
                          }`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Lightbox phóng to ảnh chụp 1 ô Camera xem chi tiết */}
      {zoomedTab && zoomedTab.screenshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phóng to ảnh chụp tab"
          onClick={() => setZoomedTab(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 text-slate-100">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {zoomedTab.title || getHostnameSafe(zoomedTab.url)}
                </p>
                <p className="truncate font-mono text-xs text-slate-400">
                  {zoomedTab.finalUrl || zoomedTab.url}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!zoomedTab.closed && (
                  <button
                    type="button"
                    onClick={() => {
                      onFocusTab(zoomedTab.tabId);
                      setZoomedTab(null);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Nhảy tới tab</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setZoomedTab(null)}
                  aria-label="Đóng xem ảnh phóng to"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="overflow-auto bg-slate-950 p-2">
              <img
                src={zoomedTab.screenshot}
                alt={zoomedTab.title || zoomedTab.url}
                className="mx-auto max-h-[75vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
