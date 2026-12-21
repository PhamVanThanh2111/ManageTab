import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { detectDevice } from '../../utils/device';
import { readStorage, writeStorage } from '../../utils/storage';
import { DevicePopupHint } from './components/DevicePopupHint';
import { OpenModePanel } from './components/OpenModePanel';
import { UrlStatsBar } from './components/UrlStatsBar';
import type { BulkUrlOpenerDraft, DelayOption, OpenMode } from './types';
import {
  copyTextToClipboard,
  getNextUnopenedBatch,
  openSingleUrl,
  openUrlsSync,
} from './utils/popupOpener';
import { parseUrls } from './utils/urlParser';

const DRAFT_STORAGE_KEY = 'tool:bulk-url-opener:draft';

const SAMPLE_URLS = [
  'github.com',
  'https://developer.mozilla.org/en-US/',
  'tailwindcss.com/docs',
  'react.dev',
  'vite.dev',
  'https://news.ycombinator.com',
].join('\n');

function getInitialDraft(isMobile: boolean): BulkUrlOpenerDraft {
  const fallback: BulkUrlOpenerDraft = {
    rawInput: '',
    removeDuplicates: true,
    // Mặc định Checklist Mode cho Mobile để mở mượt không bị chặn pop-up; Desktop dùng Mở tất cả
    openMode: isMobile ? 'checklist' : 'all',
    batchSize: isMobile ? 5 : 10,
    delayMs: 0,
    openedIds: [],
  };

  const saved = readStorage<Partial<BulkUrlOpenerDraft> | null>(
    DRAFT_STORAGE_KEY,
    null,
  );
  if (!saved) return fallback;

  return {
    rawInput: typeof saved.rawInput === 'string' ? saved.rawInput : fallback.rawInput,
    removeDuplicates:
      typeof saved.removeDuplicates === 'boolean'
        ? saved.removeDuplicates
        : fallback.removeDuplicates,
    openMode:
      saved.openMode === 'all' ||
      saved.openMode === 'batch' ||
      saved.openMode === 'checklist'
        ? saved.openMode
        : fallback.openMode,
    batchSize:
      typeof saved.batchSize === 'number' && saved.batchSize >= 1
        ? Math.min(100, saved.batchSize)
        : fallback.batchSize,
    delayMs:
      saved.delayMs === 0 ||
      saved.delayMs === 200 ||
      saved.delayMs === 500 ||
      saved.delayMs === 1000
        ? saved.delayMs
        : fallback.delayMs,
    openedIds: Array.isArray(saved.openedIds)
      ? saved.openedIds.filter((id: unknown): id is string => typeof id === 'string')
      : [],
  };
}

export function BulkUrlOpener() {
  const device = useMemo(() => detectDevice(), []);
  const initialDraft = useMemo(
    () => getInitialDraft(device.isMobile),
    [device.isMobile],
  );

  const [rawInput, setRawInput] = useState<string>(initialDraft.rawInput);
  const [removeDuplicates, setRemoveDuplicates] = useState<boolean>(
    initialDraft.removeDuplicates,
  );
  const [openMode, setOpenMode] = useState<OpenMode>(initialDraft.openMode);
  const [batchSize, setBatchSize] = useState<number>(initialDraft.batchSize);
  const [delayMs, setDelayMs] = useState<DelayOption>(initialDraft.delayMs);
  const [openedIds, setOpenedIds] = useState<string[]>(initialDraft.openedIds);

  const [showInvalidModal, setShowInvalidModal] = useState(false);
  const [copiedState, setCopiedState] = useState(false);
  const [popupBlockNotice, setPopupBlockNotice] = useState<{
    openedCount: number;
    blockedCount: number;
  } | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    rawInput: string;
    openedIds: string[];
  } | null>(null);

  // Quản lý hàng đợi mở có delay (hỗ trợ hủy giữa chừng)
  const [openingProgress, setOpeningProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const timersRef = useRef<number[]>([]);
  const undoTimerRef = useRef<number | null>(null);

  const parsed = useMemo(
    () => parseUrls(rawInput, removeDuplicates),
    [rawInput, removeDuplicates],
  );

  // Chỉ giữ các ID đã mở còn tồn tại trong danh sách hợp lệ hiện tại
  const validIdSet = useMemo(
    () => new Set(parsed.validItems.map((item) => item.id)),
    [parsed.validItems],
  );

  const activeOpenedSet = useMemo(() => {
    const next = new Set<string>();
    for (const id of openedIds) {
      if (validIdSet.has(id)) {
        next.add(id);
      }
    }
    return next;
  }, [openedIds, validIdSet]);

  // Tự động lưu nháp & trạng thái vào localStorage
  useEffect(() => {
    const draft: BulkUrlOpenerDraft = {
      rawInput,
      removeDuplicates,
      openMode,
      batchSize,
      delayMs,
      openedIds: Array.from(activeOpenedSet),
    };
    writeStorage(DRAFT_STORAGE_KEY, draft);
  }, [rawInput, removeDuplicates, openMode, batchSize, delayMs, activeOpenedSet]);

  const cancelScheduledOpens = useCallback(() => {
    for (const timerId of timersRef.current) {
      window.clearTimeout(timerId);
    }
    timersRef.current = [];
    setOpeningProgress(null);
  }, []);

  // Dọn dẹp timer khi unmount
  useEffect(() => {
    return () => {
      cancelScheduledOpens();
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, [cancelScheduledOpens]);

  const markManyOpened = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setOpenedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return Array.from(next);
    });
  }, []);

  const handleMarkOpened = useCallback(
    (id: string) => {
      markManyOpened([id]);
    },
    [markManyOpened],
  );

  const handleToggleOpened = useCallback((id: string) => {
    setOpenedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return Array.from(next);
    });
  }, []);

  const handleOpenAll = useCallback(
    (onlyUnopened: boolean) => {
      cancelScheduledOpens();
      setPopupBlockNotice(null);

      const targets = onlyUnopened
        ? parsed.validItems.filter((item) => !activeOpenedSet.has(item.id))
        : parsed.validItems;

      if (targets.length === 0) return;

      // Mở đồng loạt 0ms ngay trong call-stack sự kiện click để hạn chế tối đa bị chặn pop-up
      if (delayMs === 0) {
        const result = openUrlsSync(targets);
        markManyOpened(result.openedIds);
        if (result.blockedCount > 0) {
          setPopupBlockNotice({
            openedCount: result.openedIds.length,
            blockedCount: result.blockedCount,
          });
        }
        return;
      }

      // Có delay: mở tab đầu tiên ngay lập tức trong sự kiện click, các tab sau dùng setTimeout
      let openedInRun = 0;
      let blockedInRun = 0;

      setOpeningProgress({ current: 1, total: targets.length });
      if (openSingleUrl(targets[0].url)) {
        openedInRun += 1;
        markManyOpened([targets[0].id]);
      } else {
        blockedInRun += 1;
        setPopupBlockNotice({ openedCount: openedInRun, blockedCount: blockedInRun });
      }

      if (targets.length === 1) {
        setOpeningProgress(null);
        return;
      }

      const scheduled: number[] = [];
      targets.slice(1).forEach((item, idx) => {
        const stepNumber = idx + 2;
        const timerId = window.setTimeout(() => {
          if (openSingleUrl(item.url)) {
            openedInRun += 1;
            markManyOpened([item.id]);
          } else {
            blockedInRun += 1;
          }

          if (blockedInRun > 0) {
            setPopupBlockNotice({
              openedCount: openedInRun,
              blockedCount: blockedInRun,
            });
          }

          if (stepNumber === targets.length) {
            timersRef.current = [];
            setOpeningProgress(null);
          } else {
            setOpeningProgress({ current: stepNumber, total: targets.length });
          }
        }, delayMs * (idx + 1));
        scheduled.push(timerId);
      });

      timersRef.current = scheduled;
    },
    [
      activeOpenedSet,
      cancelScheduledOpens,
      delayMs,
      markManyOpened,
      parsed.validItems,
    ],
  );

  const handleOpenNextBatch = useCallback(() => {
    setPopupBlockNotice(null);
    const batch = getNextUnopenedBatch(
      parsed.validItems,
      activeOpenedSet,
      batchSize,
    );
    if (batch.items.length === 0) return;

    const result = openUrlsSync(batch.items);
    markManyOpened(result.openedIds);
    if (result.blockedCount > 0) {
      setPopupBlockNotice({
        openedCount: result.openedIds.length,
        blockedCount: result.blockedCount,
      });
    }
  }, [activeOpenedSet, batchSize, markManyOpened, parsed.validItems]);

  const handleResetOpened = useCallback(() => {
    cancelScheduledOpens();
    setPopupBlockNotice(null);
    setOpenedIds([]);
  }, [cancelScheduledOpens]);

  const handleClearAll = useCallback(() => {
    if (!rawInput.trim() && openedIds.length === 0) return;
    cancelScheduledOpens();
    setPopupBlockNotice(null);

    // Lưu bản tạm để người dùng có thể Hoàn tác nhanh trong 6 giây
    setUndoSnapshot({ rawInput, openedIds });
    setRawInput('');
    setOpenedIds([]);
    setShowInvalidModal(false);

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoSnapshot(null);
    }, 6000);
  }, [cancelScheduledOpens, openedIds, rawInput]);

  const handleUndoClear = useCallback(() => {
    if (!undoSnapshot) return;
    setRawInput(undoSnapshot.rawInput);
    setOpenedIds(undoSnapshot.openedIds);
    setUndoSnapshot(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, [undoSnapshot]);

  const handleCopyCleanList = useCallback(async () => {
    if (parsed.validItems.length === 0) return;
    const cleanText = parsed.validItems.map((item) => item.url).join('\n');
    const ok = await copyTextToClipboard(cleanText);
    if (ok) {
      setCopiedState(true);
      window.setTimeout(() => setCopiedState(false), 2000);
    }
  }, [parsed.validItems]);

  const handleLoadSample = useCallback(() => {
    setRawInput(SAMPLE_URLS);
    setOpenedIds([]);
    setUndoSnapshot(null);
  }, []);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Gợi ý bật quyền Pop-up theo thiết bị */}
      <DevicePopupHint device={device} />

      {/* 2. Khung nhập danh sách URL + Tiện ích nhanh */}
      <section
        aria-label="Nhập danh sách đường dẫn"
        className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label
              htmlFor="bulk-url-textarea"
              className="block text-base font-semibold text-slate-900 dark:text-white"
            >
              Danh sách URL
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dán mỗi dòng 1 link, hoặc cách nhau bằng dấu phẩy / khoảng trắng. Tự động thêm{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                https://
              </code>{' '}
              nếu thiếu.
            </p>
          </div>

          {!rawInput.trim() && (
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Dán mẫu thử</span>
            </button>
          )}
        </div>

        <textarea
          id="bulk-url-textarea"
          value={rawInput}
          onChange={(e) => {
            setRawInput(e.target.value);
            if (undoSnapshot) setUndoSnapshot(null);
          }}
          rows={6}
          spellCheck={false}
          placeholder={`Ví dụ:\ngithub.com\nhttps://react.dev, tailwindcss.com\nvnexpress.net`}
          className="mt-3 block w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-950"
        />

        {/* Banner Hoàn tác sau khi bấm Xóa tất cả */}
        {undoSnapshot && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-100/90 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span>Đã xóa danh sách URL.</span>
            <button
              type="button"
              onClick={handleUndoClear}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 font-semibold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Hoàn tác</span>
            </button>
          </div>
        )}

        {/* Tùy chọn lọc trùng + Thanh nút tiện ích */}
        <div className="mt-3.5 flex flex-col gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          {/* Switch Loại bỏ link trùng lặp */}
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 select-none">
            <span className="relative inline-flex items-center">
              <input
                type="checkbox"
                checked={removeDuplicates}
                onChange={(e) => setRemoveDuplicates(e.target.checked)}
                className="peer sr-only"
              />
              <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-900" />
              <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition peer-checked:translate-x-5" />
            </span>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Loại bỏ link trùng lặp
            </span>
          </label>

          {/* Nhóm nút tiện ích bổ sung */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={parsed.validItems.length === 0}
              onClick={handleCopyCleanList}
              className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:col-span-1 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedState ? (
                <>
                  <Check className="h-4 w-4 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Đã sao chép!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Sao chép danh sách sạch</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={activeOpenedSet.size === 0}
              onClick={handleResetOpened}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset đã mở</span>
            </button>

            <button
              type="button"
              disabled={!rawInput.trim() && openedIds.length === 0}
              onClick={handleClearAll}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
            >
              <Trash2 className="h-4 w-4" />
              <span>Xóa tất cả</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Thống kê trực tiếp */}
      <UrlStatsBar
        validCount={parsed.validItems.length}
        duplicateCount={parsed.duplicateCount}
        removeDuplicates={removeDuplicates}
        invalidCount={parsed.invalidItems.length}
        openedCount={activeOpenedSet.size}
        onClickInvalid={() => setShowInvalidModal((prev) => !prev)}
      />

      {/* Danh sách chi tiết các dòng lỗi (ẩn/hiện khi bấm vào thẻ Link lỗi) */}
      {showInvalidModal && parsed.invalidItems.length > 0 && (
        <section
          aria-label="Chi tiết link không hợp lệ"
          className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-500/30 dark:bg-rose-950/30"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-800 dark:text-rose-200">
              <AlertCircle className="h-4.5 w-4.5 text-rose-500" />
              <span>
                {parsed.invalidItems.length} mục không hợp lệ đã tự động bỏ qua
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowInvalidModal(false)}
              aria-label="Đóng danh sách link lỗi"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <ul className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto text-xs">
            {parsed.invalidItems.map((inv, idx) => (
              <li
                key={`${inv.raw}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/70"
              >
                <span className="truncate font-mono text-rose-700 dark:text-rose-300">
                  {inv.raw}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {inv.reason}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 4. Chế độ mở link (All / Batch / Checklist) */}
      <OpenModePanel
        device={device}
        items={parsed.validItems}
        openedSet={activeOpenedSet}
        openMode={openMode}
        batchSize={batchSize}
        delayMs={delayMs}
        isOpeningAll={openingProgress !== null}
        openingProgress={openingProgress}
        popupBlockNotice={popupBlockNotice}
        onDismissPopupNotice={() => setPopupBlockNotice(null)}
        onChangeMode={(mode) => {
          setOpenMode(mode);
          setPopupBlockNotice(null);
        }}
        onChangeBatchSize={setBatchSize}
        onChangeDelayMs={setDelayMs}
        onOpenAll={handleOpenAll}
        onCancelOpenAll={cancelScheduledOpens}
        onOpenNextBatch={handleOpenNextBatch}
        onMarkOpened={handleMarkOpened}
        onToggleOpened={handleToggleOpened}
        onResetOpened={handleResetOpened}
      />
    </div>
  );
}
