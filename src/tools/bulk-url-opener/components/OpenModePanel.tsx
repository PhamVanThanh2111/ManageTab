import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  ExternalLink,
  Layers,
  ListChecks,
  Play,
  Rocket,
  RotateCcw,
  ShieldAlert,
  Square,
  Timer,
  X,
  XCircle,
} from 'lucide-react';
import type { DeviceInfo } from '../../../utils/device';
import type { DelayOption, OpenMode, ParsedUrlItem } from '../types';
import { getNextUnopenedBatch } from '../utils/popupOpener';

interface OpenModePanelProps {
  device: DeviceInfo;
  items: ParsedUrlItem[];
  openedSet: ReadonlySet<string>;
  openMode: OpenMode;
  batchSize: number;
  delayMs: DelayOption;
  isOpeningAll: boolean;
  openingProgress: { current: number; total: number } | null;
  popupBlockNotice: { openedCount: number; blockedCount: number } | null;
  extensionConnected: boolean;
  tabGroupEnabled: boolean;
  activeGroupId: number | null;
  isBusyOpening: boolean;
  batchCancelled: boolean;
  onDismissPopupNotice: () => void;
  onChangeMode: (mode: OpenMode) => void;
  onChangeBatchSize: (size: number) => void;
  onChangeDelayMs: (delay: DelayOption) => void;
  onOpenAll: (onlyUnopened: boolean) => void;
  onCancelOpenAll: () => void;
  onOpenNextBatch: () => void;
  onCancelBatch: () => void;
  onResumeBatch: () => void;
  onResetBatchFromStart: () => void;
  onMarkOpened: (id: string) => void;
  onToggleOpened: (id: string) => void;
  onResetOpened: () => void;
}

const DELAY_OPTIONS: { value: DelayOption; label: string }[] = [
  { value: 0, label: '0ms (Ngay lập tức)' },
  { value: 200, label: '200ms' },
  { value: 500, label: '500ms' },
  { value: 1000, label: '1000ms' },
];

const BATCH_PRESETS = [5, 10, 15, 20];

type ChecklistFilter = 'all' | 'unopened' | 'opened';

export function OpenModePanel({
  device,
  items,
  openedSet,
  openMode,
  batchSize,
  delayMs,
  isOpeningAll,
  openingProgress,
  popupBlockNotice,
  extensionConnected,
  tabGroupEnabled,
  activeGroupId,
  isBusyOpening,
  batchCancelled,
  onDismissPopupNotice,
  onChangeMode,
  onChangeBatchSize,
  onChangeDelayMs,
  onOpenAll,
  onCancelOpenAll,
  onOpenNextBatch,
  onCancelBatch,
  onResumeBatch,
  onResetBatchFromStart,
  onMarkOpened,
  onToggleOpened,
  onResetOpened,
}: OpenModePanelProps) {
  const [checklistFilter, setChecklistFilter] =
    useState<ChecklistFilter>('all');

  const totalCount = items.length;
  const openedCount = items.reduce(
    (acc, item) => (openedSet.has(item.id) ? acc + 1 : acc),
    0,
  );
  const unopenedCount = totalCount - openedCount;
  const progressPercent =
    totalCount > 0 ? Math.round((openedCount / totalCount) * 100) : 0;

  const nextBatch = getNextUnopenedBatch(items, openedSet, batchSize);

  const filteredChecklistItems = items.filter((item) => {
    const isOpened = openedSet.has(item.id);
    if (checklistFilter === 'unopened') return !isOpened;
    if (checklistFilter === 'opened') return isOpened;
    return true;
  });

  const modeTabs: {
    id: OpenMode;
    label: string;
    hint: string;
    recommended: boolean;
    icon: typeof Rocket;
  }[] = [
    {
      id: 'all',
      label: 'Mở tất cả',
      hint: 'Desktop khuyên dùng',
      recommended: !device.isMobile,
      icon: Rocket,
    },
    {
      id: 'batch',
      label: 'Mở theo lô',
      hint: 'Batch Mode',
      recommended: false,
      icon: Layers,
    },
    {
      id: 'checklist',
      label: 'Bấm nhanh',
      hint: 'Tối ưu iOS / Android',
      recommended: device.isMobile,
      icon: ListChecks,
    },
  ];

  return (
    <section
      aria-label="Chế độ mở link"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header + Progress tổng */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Chế độ mở link
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chọn cách mở phù hợp với thiết bị và số lượng đường dẫn của bạn.
          </p>
        </div>

        {totalCount > 0 && (
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>
              Tiến độ: <strong className="font-mono">{progressPercent}%</strong>
            </span>
          </div>
        )}
      </div>

      {/* Thanh tiến độ */}
      {totalCount > 0 && (
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      )}

      {/* Bộ chọn 3 chế độ (Touch targets lớn >= 48px) */}
      <div
        role="tablist"
        aria-label="Chọn chế độ mở URL"
        className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {modeTabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = openMode === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isSelected}
              onClick={() => onChangeMode(tab.id)}
              className={`relative flex min-h-[56px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                isSelected
                  ? 'border-indigo-600 bg-indigo-50/80 text-indigo-900 ring-1 ring-indigo-600/20 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-white'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  isSelected
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-500 shadow-2xs dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <span className="truncate">{tab.label}</span>
                  {tab.recommended && (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      Khuyên dùng
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {tab.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Cảnh báo phát hiện trình duyệt chặn Pop-up */}
      {popupBlockNotice && popupBlockNotice.blockedCount > 0 && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                  Trình duyệt vừa chặn {popupBlockNotice.blockedCount} tab (chỉ mở được{' '}
                  {popupBlockNotice.openedCount} tab)
                </p>
                <p className="mt-1 text-rose-800 dark:text-rose-200/90">
                  Các link bị chặn <strong>chưa bị đánh dấu đã mở</strong>. Trình duyệt mặc định chỉ cho phép mở 1 tab mỗi lần bấm để chặn quảng cáo pop-up.
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-rose-900 dark:text-rose-200">
                  {device.platform === 'ios' ? (
                    <>
                      <li>
                        Vào <strong>Cài đặt &rarr; Safari &rarr; Tắt &ldquo;Chặn cửa sổ bật lên&rdquo;</strong>, hoặc
                      </li>
                      <li>
                        Chuyển sang chế độ <strong>Bấm nhanh (Checklist)</strong> để chạm mở từng link không bao giờ bị chặn.
                      </li>
                    </>
                  ) : device.platform === 'android' ? (
                    <>
                      <li>
                        Bấm <strong>Luôn hiển thị</strong> trên thanh thông báo chặn pop-up ở cuối màn hình (hoặc vào <strong>⋮ &rarr; Cài đặt trang web &rarr; Cửa sổ bật lên &rarr; Cho phép</strong>).
                      </li>
                      <li>
                        Quay lại bấm nút mở tiếp các link chưa mở, hoặc chuyển sang <strong>Checklist Mode</strong>.
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        Nhìn góc phải thanh địa chỉ (URL bar) &rarr; bấm vào biểu tượng{' '}
                        <strong>Chặn pop-up có dấu đỏ</strong>.
                      </li>
                      <li>
                        Chọn <strong>&ldquo;Luôn cho phép cửa sổ bật lên và chuyển hướng từ trang này&rdquo;</strong> &rarr; bấm <strong>Xong (Done)</strong>.
                      </li>
                      <li>
                        Bấm nút mở bên dưới để mở tiếp các link chưa mở.
                      </li>
                    </>
                  )}
                </ol>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeMode('checklist')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-700 active:scale-95"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    <span>Chuyển sang Checklist (không bị chặn)</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissPopupNotice}
              aria-label="Đóng thông báo chặn pop-up"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Nội dung tương ứng từng chế độ */}
      <div className="mt-5">
        {totalCount === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
            Hãy dán ít nhất 1 đường dẫn hợp lệ vào ô bên trên để bắt đầu mở link.
          </div>
        ) : (
          <>
            {/* MODE 1: MỞ TẤT CẢ */}
            {openMode === 'all' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <Timer className="h-4 w-4 text-indigo-500" />
                      <span>Độ trễ giữa các tab (Delay)</span>
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      0ms ít bị chặn pop-up nhất
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {DELAY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={isOpeningAll}
                        onClick={() => onChangeDelayMs(opt.value)}
                        className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition active:scale-[0.98] disabled:opacity-50 ${
                          delayMs === opt.value
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {delayMs > 0 && !extensionConnected && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <strong>Cảnh báo trình duyệt chặn pop-up:</strong> Khi đặt độ trễ ({delayMs}ms), các tab sau được mở bằng{' '}
                        <code className="rounded bg-amber-200/60 px-1 font-mono dark:bg-amber-900/60">
                          setTimeout
                        </code>{' '}
                        ngoài sự kiện click trực tiếp nên Chrome/Safari/Firefox có thể chặn pop-up. Hãy bật quyền cho phép Pop-up cho trang này hoặc chuyển về <strong>0ms</strong> / <strong>Batch Mode</strong>.
                      </div>
                    </div>
                  )}

                  {delayMs > 0 && extensionConnected && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        <strong>Extension đang kết nối:</strong> Các tab sẽ mở lần lượt mỗi {delayMs}ms qua Chrome API mà không bị chặn pop-up
                        {tabGroupEnabled ? ' và tự động gom vào cùng 1 Tab Group.' : '.'}
                      </span>
                    </div>
                  )}

                  {device.isMobile && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span>
                        Trên <strong>{device.label}</strong>, mở đồng loạt nhiều tab thường bị hệ điều hành chặn sau tab đầu tiên. Bạn nên ưu tiên chế độ <strong>Bấm nhanh (Checklist)</strong>.
                      </span>
                    </div>
                  )}
                </div>

                {/* Nút hành động chính */}
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  {isOpeningAll ? (
                    <button
                      type="button"
                      onClick={onCancelOpenAll}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.99]"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      <span>
                        Dừng mở ({openingProgress?.current ?? 0}/{openingProgress?.total ?? 0})
                      </span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isBusyOpening}
                        onClick={() => onOpenAll(unopenedCount > 0 && openedCount > 0)}
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60"
                      >
                        <Rocket className="h-4.5 w-4.5" />
                        <span>
                          {openedCount > 0 && unopenedCount > 0
                            ? `Mở ${unopenedCount} link chưa mở`
                            : `Mở tất cả (${totalCount} link)`}
                        </span>
                      </button>

                      {openedCount > 0 && unopenedCount > 0 && (
                        <button
                          type="button"
                          disabled={isBusyOpening}
                          onClick={() => onOpenAll(false)}
                          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>Mở lại cả {totalCount}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* MODE 2: MỞ THEO LÔ (BATCH MODE) */}
            {openMode === 'batch' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="batch-size-input"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Số lượng link mỗi lần mở
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tránh treo RAM/CPU khi có nhiều tab
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {BATCH_PRESETS.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onChangeBatchSize(size)}
                        className={`min-h-[44px] min-w-[54px] rounded-xl border px-3 text-sm font-semibold transition active:scale-[0.98] ${
                          batchSize === size
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {size}
                      </button>
                    ))}

                    <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Tùy chỉnh:
                      </span>
                      <input
                        id="batch-size-input"
                        type="number"
                        min={1}
                        max={100}
                        value={batchSize}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          if (!Number.isNaN(parsed)) {
                            onChangeBatchSize(Math.max(1, Math.min(100, parsed)));
                          }
                        }}
                        className="h-9 w-14 bg-transparent text-center font-mono text-sm font-semibold text-slate-900 focus:outline-none dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {nextBatch.items.length > 0 && batchCancelled ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/30 dark:bg-amber-950/30">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-100">
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div>
                          <p className="text-sm font-semibold">
                            Đã dừng phiên mở theo lô
                          </p>
                          <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200/90">
                            Đã mở <strong>{openedCount}/{totalCount}</strong> link · Đã hủy không mở{' '}
                            <strong>{unopenedCount}</strong> link còn lại.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onResumeBatch}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white transition hover:bg-indigo-700 active:scale-95 sm:flex-none"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Tiếp tục ({unopenedCount} link)</span>
                        </button>
                        <button
                          type="button"
                          onClick={onResetBatchFromStart}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 active:scale-95 sm:flex-none dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Đặt lại từ đầu</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : nextBatch.items.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        disabled={isBusyOpening}
                        onClick={onOpenNextBatch}
                        className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60"
                      >
                        <Layers className="h-4.5 w-4.5" />
                        <span>
                          Mở lô tiếp theo ({nextBatch.startNumber}–{nextBatch.endNumber})
                        </span>
                        <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-xs">
                          {nextBatch.items.length} link
                        </span>
                      </button>

                      {openedCount > 0 && (
                        <button
                          type="button"
                          disabled={isBusyOpening}
                          onClick={onCancelBatch}
                          className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/80 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] disabled:opacity-60 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/60"
                        >
                          <XCircle className="h-4.5 w-4.5" />
                          <span>Hủy mở tiếp</span>
                        </button>
                      )}
                    </div>

                    {extensionConnected && tabGroupEnabled && (
                      <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                        {activeGroupId !== null
                          ? `Lô này sẽ tự động thêm vào Tab Group hiện tại (#${activeGroupId}).`
                          : 'Lô đầu tiên sẽ tạo Tab Group mới và tự động gắn cho các lô kế tiếp.'}
                      </p>
                    )}

                    {/* Xem trước các link trong lô sắp mở */}
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                      <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Sắp mở trong lô này:</span>
                        <span>Còn lại sau lô này: {nextBatch.remainingAfter}</span>
                      </div>
                      <ul className="space-y-1.5">
                        {nextBatch.items.map((item, idx) => (
                          <li
                            key={item.id}
                            className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
                          >
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-100 font-mono text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              {nextBatch.startNumber + idx}
                            </span>
                            <span className="truncate font-mono">{item.url}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-center sm:flex-row sm:text-left dark:border-emerald-500/30 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-200">
                      <CheckCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-sm font-semibold">
                        Tuyệt vời! Bạn đã mở hết toàn bộ {totalCount} đường dẫn.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onResetOpened}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-95"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Mở lại từ đầu</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODE 3: DANH SÁCH BẤM NHANH (CHECKLIST MODE) */}
            {openMode === 'checklist' && (
              <div className="space-y-3">
                {/* Bộ lọc nhanh */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid w-full grid-cols-3 rounded-xl border border-slate-200 bg-slate-100/80 p-1 sm:inline-flex sm:w-auto dark:border-slate-800 dark:bg-slate-800/70">
                    {(
                      [
                        { id: 'all', label: `Tất cả (${totalCount})` },
                        { id: 'unopened', label: `Chưa mở (${unopenedCount})` },
                        { id: 'opened', label: `Đã mở (${openedCount})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setChecklistFilter(f.id)}
                        className={`min-h-[36px] truncate rounded-lg px-2 text-xs font-medium transition sm:px-2.5 ${
                          checklistFilter === f.id
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Chạm trực tiếp vào từng thẻ để mở không bị chặn
                  </span>
                </div>

                {/* Danh sách thẻ <a> lớn thân thiện ngón tay */}
                {filteredChecklistItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Không có đường dẫn nào trong mục lọc này.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {filteredChecklistItems.map((item) => {
                      const isOpened = openedSet.has(item.id);
                      const globalIndex = items.findIndex((x) => x.id === item.id) + 1;

                      return (
                        <li
                          key={item.id}
                          className={`flex items-stretch overflow-hidden rounded-xl border transition ${
                            isOpened
                              ? 'border-emerald-200/90 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-950/25'
                              : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-indigo-500/50'
                          }`}
                        >
                          {/* Nút đánh dấu thủ công (touch target 48px) */}
                          <button
                            type="button"
                            onClick={() => onToggleOpened(item.id)}
                            aria-label={
                              isOpened
                                ? `Bỏ đánh dấu đã mở cho ${item.hostname}`
                                : `Đánh dấu đã mở cho ${item.hostname}`
                            }
                            className="flex min-w-[48px] shrink-0 items-center justify-center border-r border-slate-200/70 transition hover:bg-slate-100/80 active:bg-slate-200/70 dark:border-slate-800 dark:hover:bg-slate-800/80"
                          >
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                                isOpened
                                  ? 'border-emerald-500 bg-emerald-500 text-white'
                                  : 'border-slate-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-800'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </span>
                          </button>

                          {/* Thẻ <a> chuẩn HTML giúp mở tab trực tiếp không bị trình duyệt mobile chặn pop-up */}
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onMarkOpened(item.id)}
                            className="flex min-h-[56px] min-w-0 flex-1 items-center justify-between gap-3 px-3.5 py-2.5 active:bg-indigo-50/60 dark:active:bg-indigo-950/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                                  #{globalIndex}
                                </span>
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    isOpened
                                      ? 'text-emerald-800 line-through decoration-emerald-500/70 dark:text-emerald-300'
                                      : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {item.hostname}
                                </span>
                              </div>
                              <p
                                className={`mt-0.5 truncate font-mono text-xs ${
                                  isOpened
                                    ? 'text-emerald-700/75 line-through dark:text-emerald-400/70'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {item.url}
                              </p>
                            </div>

                            <span
                              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                isOpened
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                  : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                              }`}
                            >
                              <ExternalLink className="h-4 w-4" />
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
