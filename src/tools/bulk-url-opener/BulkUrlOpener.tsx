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
import {
  isValidTabGroupColor,
  subscribeExtensionEvents,
  useExtensionBridge,
  type MonitoredTabInfo,
  type TabGroupColor,
} from '../../utils/extensionBridge';
import { readStorage, writeStorage } from '../../utils/storage';
import { DevicePopupHint } from './components/DevicePopupHint';
import { OpenModePanel } from './components/OpenModePanel';
import { TabCameraGrid } from './components/TabCameraGrid';
import { TabGroupPanel } from './components/TabGroupPanel';
import { UrlStatsBar } from './components/UrlStatsBar';
import type {
  BulkUrlOpenerDraft,
  CameraGridColumns,
  DelayOption,
  ExtensionNotice,
  OpenMode,
  ParsedUrlItem,
} from './types';
import {
  copyTextToClipboard,
  getNextUnopenedBatch,
  openSingleUrl,
  openUrlsSync,
} from './utils/popupOpener';
import { parseUrls } from './utils/urlParser';

const DRAFT_STORAGE_KEY = 'tool:bulk-url-opener:draft';
const DEFAULT_GROUP_TITLE = 'ManageTab Batch';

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
    tabGroupEnabled: true,
    tabGroupTitle: DEFAULT_GROUP_TITLE,
    tabGroupColor: 'blue',
    openInBackground: true,
    activeGroupId: null,
    cameraColumns: 3,
    autoCaptureAfterOpen: false,
  };

  const saved = readStorage<Partial<BulkUrlOpenerDraft> | null>(
    DRAFT_STORAGE_KEY,
    null,
  );
  if (!saved) return fallback;

  return {
    rawInput:
      typeof saved.rawInput === 'string' ? saved.rawInput : fallback.rawInput,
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
    tabGroupEnabled:
      typeof saved.tabGroupEnabled === 'boolean'
        ? saved.tabGroupEnabled
        : fallback.tabGroupEnabled,
    tabGroupTitle:
      typeof saved.tabGroupTitle === 'string'
        ? saved.tabGroupTitle
        : fallback.tabGroupTitle,
    tabGroupColor: isValidTabGroupColor(saved.tabGroupColor)
      ? saved.tabGroupColor
      : fallback.tabGroupColor,
    openInBackground:
      typeof saved.openInBackground === 'boolean'
        ? saved.openInBackground
        : fallback.openInBackground,
    activeGroupId:
      typeof saved.activeGroupId === 'number' &&
      Number.isInteger(saved.activeGroupId) &&
      saved.activeGroupId >= 0
        ? saved.activeGroupId
        : null,
    cameraColumns:
      saved.cameraColumns === 2 ||
      saved.cameraColumns === 3 ||
      saved.cameraColumns === 4 ||
      saved.cameraColumns === 5 ||
      saved.cameraColumns === 6
        ? saved.cameraColumns
        : fallback.cameraColumns,
    autoCaptureAfterOpen:
      typeof saved.autoCaptureAfterOpen === 'boolean'
        ? saved.autoCaptureAfterOpen
        : fallback.autoCaptureAfterOpen,
  };
}

/**
 * Khớp danh sách URL trả về từ Extension với danh sách ParsedUrlItem theo thứ tự
 * (xử lý chính xác cả khi tắt lọc trùng lặp).
 */
function matchOpenedUrlsToIds(
  targets: ParsedUrlItem[],
  openedUrls: string[],
): string[] {
  const buckets = new Map<string, string[]>();
  for (const item of targets) {
    const list = buckets.get(item.url) ?? [];
    list.push(item.id);
    buckets.set(item.url, list);
  }

  const matchedIds: string[] = [];
  for (const url of openedUrls) {
    const list = buckets.get(url);
    if (list && list.length > 0) {
      const id = list.shift();
      if (id) matchedIds.push(id);
    }
  }
  return matchedIds;
}

export function BulkUrlOpener() {
  const device = useMemo(() => detectDevice(), []);
  const initialDraft = useMemo(
    () => getInitialDraft(device.isMobile),
    [device.isMobile],
  );
  const extension = useExtensionBridge();

  const [rawInput, setRawInput] = useState<string>(initialDraft.rawInput);
  const [removeDuplicates, setRemoveDuplicates] = useState<boolean>(
    initialDraft.removeDuplicates,
  );
  const [openMode, setOpenMode] = useState<OpenMode>(initialDraft.openMode);
  const [batchSize, setBatchSize] = useState<number>(initialDraft.batchSize);
  const [delayMs, setDelayMs] = useState<DelayOption>(initialDraft.delayMs);
  const [openedIds, setOpenedIds] = useState<string[]>(initialDraft.openedIds);

  // Trạng thái Tab Groups (khi có ManageTab Extension)
  const [tabGroupEnabled, setTabGroupEnabled] = useState<boolean>(
    initialDraft.tabGroupEnabled,
  );
  const [tabGroupTitle, setTabGroupTitle] = useState<string>(
    initialDraft.tabGroupTitle,
  );
  const [tabGroupColor, setTabGroupColor] = useState<TabGroupColor>(
    initialDraft.tabGroupColor,
  );
  const [openInBackground, setOpenInBackground] = useState<boolean>(
    initialDraft.openInBackground,
  );
  const [activeGroupId, setActiveGroupId] = useState<number | null>(
    initialDraft.activeGroupId,
  );

  // Trạng thái Camera Giám Sát (Tab Monitor)
  const [cameraColumns, setCameraColumns] = useState<CameraGridColumns>(
    initialDraft.cameraColumns,
  );
  const [autoCaptureAfterOpen, setAutoCaptureAfterOpen] = useState<boolean>(
    initialDraft.autoCaptureAfterOpen,
  );
  const [monitoredTabs, setMonitoredTabs] = useState<MonitoredTabInfo[]>([]);
  const [isCapturingAll, setIsCapturingAll] = useState(false);
  const [captureProgress, setCaptureProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [capturingTabId, setCapturingTabId] = useState<number | null>(null);

  const [showInvalidModal, setShowInvalidModal] = useState(false);
  const [copiedState, setCopiedState] = useState(false);
  const [batchCancelled, setBatchCancelled] = useState(false);
  const [isBusyOpening, setIsBusyOpening] = useState(false);
  const [isUngrouping, setIsUngrouping] = useState(false);
  const [extensionNotice, setExtensionNotice] =
    useState<ExtensionNotice | null>(null);
  const [popupBlockNotice, setPopupBlockNotice] = useState<{
    openedCount: number;
    blockedCount: number;
  } | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    rawInput: string;
    openedIds: string[];
  } | null>(null);

  // Quản lý hàng đợi mở có delay (hỗ trợ hủy giữa chừng cho cả Web thường & Extension)
  const [openingProgress, setOpeningProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const timersRef = useRef<number[]>([]);
  const cancelAsyncRef = useRef<boolean>(false);
  const undoTimerRef = useRef<number | null>(null);
  const autoCaptureTimerRef = useRef<number | null>(null);
  const verifiedInitialGroupRef = useRef<boolean>(false);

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

  // Khi Extension vừa kết nối, xác minh xem activeGroupId lưu từ phiên trước có còn tồn tại không
  useEffect(() => {
    if (
      !extension.status.connected ||
      activeGroupId === null ||
      verifiedInitialGroupRef.current
    ) {
      return;
    }

    verifiedInitialGroupRef.current = true;
    let cancelled = false;

    extension.checkGroup(activeGroupId).then((res) => {
      if (!cancelled && res.ok && !res.exists) {
        setActiveGroupId(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeGroupId, extension]);

  // Tự động lưu nháp & trạng thái Tab Group vào localStorage
  useEffect(() => {
    const draft: BulkUrlOpenerDraft = {
      rawInput,
      removeDuplicates,
      openMode,
      batchSize,
      delayMs,
      openedIds: Array.from(activeOpenedSet),
      tabGroupEnabled,
      tabGroupTitle,
      tabGroupColor,
      openInBackground,
      activeGroupId,
      cameraColumns,
      autoCaptureAfterOpen,
    };
    writeStorage(DRAFT_STORAGE_KEY, draft);
  }, [
    rawInput,
    removeDuplicates,
    openMode,
    batchSize,
    delayMs,
    activeOpenedSet,
    tabGroupEnabled,
    tabGroupTitle,
    tabGroupColor,
    openInBackground,
    activeGroupId,
    cameraColumns,
    autoCaptureAfterOpen,
  ]);

  // Lắng nghe cập nhật trạng thái tab & ảnh chụp thời gian thực từ Extension
  useEffect(() => {
    if (!extension.status.connected) return;

    return subscribeExtensionEvents({
      onTabUpdate: (updated) => {
        setMonitoredTabs((prev) => {
          const idx = prev.findIndex((t) => t.tabId === updated.tabId);
          if (idx === -1) return prev;
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            ...updated,
            // Giữ lại ảnh chụp cũ cho đến khi người dùng chụp mới
            screenshot: next[idx].screenshot,
            capturedAt: next[idx].capturedAt,
          };
          return next;
        });
      },
      onCaptureProgress: (event) => {
        setCaptureProgress({ current: event.index, total: event.total });
        setMonitoredTabs((prev) => {
          const idx = prev.findIndex((t) => t.tabId === event.tabId);
          if (idx === -1) return prev;
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            ...(event.tabInfo ?? {}),
            screenshot: event.ok ? event.screenshot : next[idx].screenshot,
            capturedAt: event.ok ? event.capturedAt : next[idx].capturedAt,
            captureError: event.ok ? null : event.error,
          };
          return next;
        });
      },
    });
  }, [extension.status.connected]);

  const cancelScheduledOpens = useCallback(() => {
    cancelAsyncRef.current = true;
    for (const timerId of timersRef.current) {
      window.clearTimeout(timerId);
    }
    timersRef.current = [];
    setOpeningProgress(null);
    setIsBusyOpening(false);
  }, []);

  useEffect(() => {
    return () => {
      cancelScheduledOpens();
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (autoCaptureTimerRef.current !== null) {
        window.clearTimeout(autoCaptureTimerRef.current);
      }
    };
  }, [cancelScheduledOpens]);

  const appendMonitoredTabs = useCallback((incoming?: MonitoredTabInfo[]) => {
    if (!incoming || incoming.length === 0) return;
    setMonitoredTabs((prev) => {
      const byId = new Map(prev.map((tab) => [tab.tabId, tab]));
      for (const tab of incoming) {
        const existing = byId.get(tab.tabId);
        byId.set(tab.tabId, existing ? { ...existing, ...tab } : tab);
      }
      return Array.from(byId.values());
    });
  }, []);

  // Tự động đồng bộ nhẹ mỗi 2.5 giây khi vẫn còn tab ở trạng thái Đang tải (phòng hờ Service Worker ngủ)
  const hasLoadingTabs = useMemo(
    () => monitoredTabs.some((tab) => !tab.closed && tab.health === 'loading'),
    [monitoredTabs],
  );

  useEffect(() => {
    if (!extension.status.supportsMonitor || !hasLoadingTabs) return;

    const intervalId = window.setInterval(() => {
      const ids = monitoredTabs
        .filter((t) => !t.closed && t.health === 'loading')
        .map((t) => t.tabId);
      if (ids.length === 0) return;

      void extension.syncTabs(ids).then((res) => {
        if (!res.ok || res.tabs.length === 0) return;
        const syncedById = new Map(res.tabs.map((t) => [t.tabId, t]));
        setMonitoredTabs((prev) =>
          prev.map((tab) => {
            const fresh = syncedById.get(tab.tabId);
            if (!fresh) return tab;
            return {
              ...tab,
              ...fresh,
              url: fresh.url || tab.url,
              finalUrl: fresh.finalUrl || tab.finalUrl,
              title: fresh.title || tab.title,
              screenshot: tab.screenshot,
              capturedAt: tab.capturedAt,
            };
          }),
        );
      });
    }, 2500);

    return () => window.clearInterval(intervalId);
  }, [extension, hasLoadingTabs, monitoredTabs]);

  const runCaptureForTabIds = useCallback(
    async (tabIds: number[]) => {
      if (tabIds.length === 0 || !extension.status.supportsMonitor) return;
      setIsCapturingAll(true);
      setCaptureProgress({ current: 0, total: tabIds.length });
      try {
        const res = await extension.captureAllTabs(tabIds);
        // Áp dụng lại toàn bộ kết quả trả về như lớp dự phòng đảm bảo không sót ảnh nào
        if (res.results && res.results.length > 0) {
          const byId = new Map(res.results.map((item) => [item.tabId, item]));
          setMonitoredTabs((prev) =>
            prev.map((tab) => {
              const item = byId.get(tab.tabId);
              if (!item) return tab;
              return {
                ...tab,
                ...(item.tabInfo ?? {}),
                screenshot: item.ok ? item.screenshot : tab.screenshot,
                capturedAt: item.ok ? item.capturedAt : tab.capturedAt,
                captureError: item.ok ? null : item.error,
              };
            }),
          );
        }
        if (!res.ok && res.error) {
          setExtensionNotice({ tone: 'error', message: res.error });
        }
      } finally {
        setIsCapturingAll(false);
        setCaptureProgress(null);
      }
    },
    [extension],
  );

  const scheduleAutoCapture = useCallback(
    (newTabIds: number[]) => {
      if (
        !autoCaptureAfterOpen ||
        !extension.status.supportsMonitor ||
        newTabIds.length === 0
      ) {
        return;
      }
      if (autoCaptureTimerRef.current !== null) {
        window.clearTimeout(autoCaptureTimerRef.current);
      }
      // Chờ 2.2s để các trang kịp tải khung giao diện ban đầu rồi mới lướt chụp
      autoCaptureTimerRef.current = window.setTimeout(() => {
        autoCaptureTimerRef.current = null;
        void runCaptureForTabIds(newTabIds);
      }, 2200);
    },
    [autoCaptureAfterOpen, extension.status.supportsMonitor, runCaptureForTabIds],
  );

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

  /**
   * Mở một tập URL thông qua ManageTab Extension (hỗ trợ cả Gom nhóm & Mở tab rời).
   */
  const openItemsWithExtension = useCallback(
    async (targets: ParsedUrlItem[], isBatchAction: boolean) => {
      if (targets.length === 0) return;

      setIsBusyOpening(true);
      setExtensionNotice(null);
      const effectiveTitle = tabGroupTitle.trim() || DEFAULT_GROUP_TITLE;

      try {
        const result = await extension.openUrls({
          urls: targets.map((item) => item.url),
          useTabGroup: tabGroupEnabled,
          groupTitle: effectiveTitle,
          groupColor: tabGroupColor,
          groupId: tabGroupEnabled ? activeGroupId : null,
          activeInBackground: openInBackground,
        });

        const matchedIds = matchOpenedUrlsToIds(targets, result.openedUrls);
        markManyOpened(matchedIds);
        appendMonitoredTabs(result.openedTabs);

        if (result.openedTabs && result.openedTabs.length > 0) {
          scheduleAutoCapture(result.openedTabs.map((t) => t.tabId));
        }

        if (tabGroupEnabled && typeof result.groupId === 'number') {
          setActiveGroupId(result.groupId);
        }

        if (!result.ok && result.error) {
          setExtensionNotice({ tone: 'error', message: result.error });
          return;
        }

        if (tabGroupEnabled && typeof result.groupId === 'number') {
          if (result.groupRecreated) {
            setExtensionNotice({
              tone: 'info',
              message: `Nhóm cũ đã bị đóng — Extension đã tự tạo nhóm mới "${effectiveTitle}" (#${result.groupId}) cho ${matchedIds.length} tab.`,
            });
          } else if (result.reusedGroup) {
            setExtensionNotice({
              tone: 'success',
              message: `Đã thêm tiếp ${matchedIds.length} tab vào nhóm "${effectiveTitle}" (#${result.groupId}).`,
            });
          } else {
            setExtensionNotice({
              tone: 'success',
              message: `Đã mở ${matchedIds.length} tab và gom vào nhóm mới "${effectiveTitle}" (#${result.groupId}).`,
            });
          }
        } else if (matchedIds.length > 0) {
          setExtensionNotice({
            tone: 'info',
            message: isBatchAction
              ? `Đã mở ${matchedIds.length} tab rời qua Extension (chế độ gom nhóm đang tắt).`
              : `Đã mở ${matchedIds.length} tab rời qua Extension.`,
          });
        }
      } finally {
        setIsBusyOpening(false);
      }
    },
    [
      activeGroupId,
      appendMonitoredTabs,
      extension,
      markManyOpened,
      openInBackground,
      scheduleAutoCapture,
      tabGroupColor,
      tabGroupEnabled,
      tabGroupTitle,
    ],
  );

  const handleOpenAll = useCallback(
    async (onlyUnopened: boolean) => {
      cancelScheduledOpens();
      setPopupBlockNotice(null);
      setExtensionNotice(null);

      const targets = onlyUnopened
        ? parsed.validItems.filter((item) => !activeOpenedSet.has(item.id))
        : parsed.validItems;

      if (targets.length === 0) return;

      // Nhánh 1: Đã kết nối Chrome/Edge Extension
      if (extension.status.connected) {
        if (delayMs === 0) {
          await openItemsWithExtension(targets, false);
          return;
        }

        // Mở lần lượt theo delayMs qua Extension (vẫn gom chung 1 Tab Group và cho phép Dừng)
        cancelAsyncRef.current = false;
        setIsBusyOpening(true);
        const effectiveTitle = tabGroupTitle.trim() || DEFAULT_GROUP_TITLE;
        let runningGroupId = tabGroupEnabled ? activeGroupId : null;
        let openedCount = 0;
        let recreated = false;
        const createdTabIdsInRun: number[] = [];

        try {
          for (let i = 0; i < targets.length; i += 1) {
            if (cancelAsyncRef.current) break;

            setOpeningProgress({ current: i + 1, total: targets.length });
            const item = targets[i];

            const res = await extension.openUrls({
              urls: [item.url],
              useTabGroup: tabGroupEnabled,
              groupTitle: effectiveTitle,
              groupColor: tabGroupColor,
              groupId: runningGroupId,
              activeInBackground: openInBackground,
            });

            if (res.openedUrls.length > 0) {
              openedCount += 1;
              markManyOpened([item.id]);
            }
            if (res.openedTabs && res.openedTabs.length > 0) {
              appendMonitoredTabs(res.openedTabs);
              for (const t of res.openedTabs) {
                createdTabIdsInRun.push(t.tabId);
              }
            }

            if (tabGroupEnabled && typeof res.groupId === 'number') {
              runningGroupId = res.groupId;
              setActiveGroupId(res.groupId);
              if (res.groupRecreated) recreated = true;
            }

            if (!res.ok && res.error) {
              setExtensionNotice({ tone: 'error', message: res.error });
              break;
            }

            if (i < targets.length - 1 && !cancelAsyncRef.current) {
              await new Promise<void>((resolve) => {
                const timerId = window.setTimeout(resolve, delayMs);
                timersRef.current.push(timerId);
              });
            }
          }

          if (openedCount > 0 && !cancelAsyncRef.current) {
            if (createdTabIdsInRun.length > 0) {
              scheduleAutoCapture(createdTabIdsInRun);
            }
            if (tabGroupEnabled && runningGroupId !== null) {
              setExtensionNotice({
                tone: recreated ? 'info' : 'success',
                message: recreated
                  ? `Nhóm cũ đã bị đóng — đã tự tạo nhóm mới "${effectiveTitle}" (#${runningGroupId}) cho ${openedCount} tab.`
                  : `Đã mở xong ${openedCount} tab vào nhóm "${effectiveTitle}" (#${runningGroupId}).`,
              });
            } else {
              setExtensionNotice({
                tone: 'info',
                message: `Đã mở xong ${openedCount} tab rời qua Extension.`,
              });
            }
          }
        } finally {
          timersRef.current = [];
          setOpeningProgress(null);
          setIsBusyOpening(false);
        }
        return;
      }

      // Nhánh 2: Không có Extension (fallback window.open thuần trên Web / Mobile)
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
        setPopupBlockNotice({
          openedCount: openedInRun,
          blockedCount: blockedInRun,
        });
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
      activeGroupId,
      activeOpenedSet,
      appendMonitoredTabs,
      cancelScheduledOpens,
      delayMs,
      extension,
      markManyOpened,
      openInBackground,
      openItemsWithExtension,
      parsed.validItems,
      scheduleAutoCapture,
      tabGroupColor,
      tabGroupEnabled,
      tabGroupTitle,
    ],
  );

  const handleOpenNextBatch = useCallback(async () => {
    setPopupBlockNotice(null);
    setBatchCancelled(false);
    const batch = getNextUnopenedBatch(
      parsed.validItems,
      activeOpenedSet,
      batchSize,
    );
    if (batch.items.length === 0) return;

    // Nếu có Extension => mở lô và nối tiếp vào activeGroupId (hoặc tự tạo mới nếu batch 1 / nhóm cũ đã đóng)
    if (extension.status.connected) {
      await openItemsWithExtension(batch.items, true);
      return;
    }

    const result = openUrlsSync(batch.items);
    markManyOpened(result.openedIds);
    if (result.blockedCount > 0) {
      setPopupBlockNotice({
        openedCount: result.openedIds.length,
        blockedCount: result.blockedCount,
      });
    }
  }, [
    activeOpenedSet,
    batchSize,
    extension.status.connected,
    markManyOpened,
    openItemsWithExtension,
    parsed.validItems,
  ]);

  const handleDetachGroup = useCallback(() => {
    setActiveGroupId(null);
    setExtensionNotice({
      tone: 'info',
      message:
        'Đã ngắt kết nối nhóm hiện tại. Lần mở tiếp theo sẽ tạo một Tab Group mới.',
    });
  }, []);

  const handleUngroupBrowser = useCallback(async () => {
    if (activeGroupId === null || !extension.status.connected) return;
    setIsUngrouping(true);
    try {
      const res = await extension.ungroup(activeGroupId);
      if (!res.ok) {
        setExtensionNotice({
          tone: 'error',
          message: res.error || 'Không thể rã nhóm trên trình duyệt.',
        });
        return;
      }

      setActiveGroupId(null);
      if (res.alreadyClosed) {
        setExtensionNotice({
          tone: 'info',
          message: 'Nhóm tab này đã bị đóng hoặc rã trên trình duyệt trước đó.',
        });
      } else {
        setExtensionNotice({
          tone: 'success',
          message: `Đã rã ${res.ungroupedCount} tab về thành các tab rời (vẫn giữ nguyên trang đang mở).`,
        });
      }
    } finally {
      setIsUngrouping(false);
    }
  }, [activeGroupId, extension]);

  const handleCancelBatch = useCallback(() => {
    cancelScheduledOpens();
    setPopupBlockNotice(null);
    setBatchCancelled(true);
  }, [cancelScheduledOpens]);

  const handleResumeBatch = useCallback(() => {
    setBatchCancelled(false);
  }, []);

  const handleResetBatchFromStart = useCallback(() => {
    cancelScheduledOpens();
    setPopupBlockNotice(null);
    setBatchCancelled(false);
    setOpenedIds([]);
    setActiveGroupId(null);
  }, [cancelScheduledOpens]);

  const handleResetOpened = useCallback(() => {
    cancelScheduledOpens();
    setPopupBlockNotice(null);
    setBatchCancelled(false);
    setOpenedIds([]);
  }, [cancelScheduledOpens]);

  const handleClearAll = useCallback(() => {
    if (!rawInput.trim() && openedIds.length === 0) return;
    cancelScheduledOpens();
    setPopupBlockNotice(null);
    setBatchCancelled(false);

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
    setBatchCancelled(false);
    setUndoSnapshot(null);
  }, []);

  // --- CAMERA MONITOR HANDLERS ---

  const handleCaptureAllTabs = useCallback(() => {
    const openTabIds = monitoredTabs
      .filter((t) => !t.closed && t.health !== 'closed')
      .map((t) => t.tabId);
    void runCaptureForTabIds(openTabIds);
  }, [monitoredTabs, runCaptureForTabIds]);

  const handleCancelCapture = useCallback(() => {
    if (autoCaptureTimerRef.current !== null) {
      window.clearTimeout(autoCaptureTimerRef.current);
      autoCaptureTimerRef.current = null;
    }
    void extension.cancelCapture();
    setIsCapturingAll(false);
    setCaptureProgress(null);
  }, [extension]);

  const handleCaptureSingleTab = useCallback(
    async (tabId: number) => {
      if (!extension.status.supportsMonitor) return;
      setCapturingTabId(tabId);
      try {
        const res = await extension.captureTab(tabId);
        if (res.ok && res.screenshot) {
          setMonitoredTabs((prev) =>
            prev.map((tab) =>
              tab.tabId === tabId
                ? {
                    ...tab,
                    ...(res.tabInfo ?? {}),
                    screenshot: res.screenshot,
                    capturedAt: res.capturedAt ?? Date.now(),
                    captureError: null,
                  }
                : tab,
            ),
          );
        } else if (res.error) {
          setExtensionNotice({ tone: 'warning', message: res.error });
        }
      } finally {
        setCapturingTabId(null);
      }
    },
    [extension],
  );

  const handleFocusMonitoredTab = useCallback(
    (tabId: number) => {
      void extension.focusTab(tabId);
    },
    [extension],
  );

  const handleReloadMonitoredTab = useCallback(
    (tabId: number) => {
      void extension.reloadTab(tabId);
    },
    [extension],
  );

  const handleCloseMonitoredTab = useCallback(
    async (tabId: number) => {
      await extension.closeTabs([tabId]);
      setMonitoredTabs((prev) =>
        prev.map((tab) =>
          tab.tabId === tabId
            ? { ...tab, closed: true, status: 'closed', health: 'closed' }
            : tab,
        ),
      );
    },
    [extension],
  );

  const handleCloseErrorTabs = useCallback(async () => {
    const errorIds = monitoredTabs
      .filter((t) => !t.closed && t.health === 'error')
      .map((t) => t.tabId);
    if (errorIds.length === 0) return;

    await extension.closeTabs(errorIds);
    const closedSet = new Set(errorIds);
    setMonitoredTabs((prev) =>
      prev.map((tab) =>
        closedSet.has(tab.tabId)
          ? { ...tab, closed: true, status: 'closed', health: 'closed' }
          : tab,
      ),
    );
  }, [extension, monitoredTabs]);

  const handleSyncMonitoredTabs = useCallback(async () => {
    if (monitoredTabs.length === 0) return;
    const res = await extension.syncTabs(monitoredTabs.map((t) => t.tabId));
    if (!res.ok) return;

    const syncedById = new Map(res.tabs.map((t) => [t.tabId, t]));
    setMonitoredTabs((prev) =>
      prev.map((tab) => {
        const fresh = syncedById.get(tab.tabId);
        if (!fresh) return tab;
        return {
          ...tab,
          ...fresh,
          url: fresh.url || tab.url,
          finalUrl: fresh.finalUrl || tab.finalUrl,
          title: fresh.title || tab.title,
          screenshot: tab.screenshot,
          capturedAt: tab.capturedAt,
        };
      }),
    );
  }, [extension, monitoredTabs]);

  const handleClearMonitor = useCallback(() => {
    handleCancelCapture();
    setMonitoredTabs([]);
  }, [handleCancelCapture]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Gợi ý Pop-up theo thiết bị (tự ẩn khi Extension đã kết nối vì không còn bị chặn pop-up) */}
      {!extension.status.connected && <DevicePopupHint device={device} />}

      {/* 2. Kết nối ManageTab Extension & Cấu hình Tab Groups */}
      <TabGroupPanel
        device={device}
        extensionStatus={extension.status}
        tabGroupEnabled={tabGroupEnabled}
        tabGroupTitle={tabGroupTitle}
        tabGroupColor={tabGroupColor}
        openInBackground={openInBackground}
        activeGroupId={activeGroupId}
        isUngrouping={isUngrouping}
        notice={extensionNotice}
        onRecheckExtension={() => {
          void extension.recheckConnection();
        }}
        onToggleTabGroup={setTabGroupEnabled}
        onChangeGroupTitle={setTabGroupTitle}
        onChangeGroupColor={setTabGroupColor}
        onToggleOpenInBackground={setOpenInBackground}
        onDetachGroup={handleDetachGroup}
        onUngroupBrowser={() => {
          void handleUngroupBrowser();
        }}
        onDismissNotice={() => setExtensionNotice(null)}
      />

      {/* 3. Khung nhập danh sách URL + Tiện ích nhanh */}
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
            if (batchCancelled) setBatchCancelled(false);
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

      {/* 4. Thống kê trực tiếp */}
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

      {/* 5. Chế độ mở link (All / Batch / Checklist) */}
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
        extensionConnected={extension.status.connected}
        tabGroupEnabled={tabGroupEnabled}
        activeGroupId={activeGroupId}
        isBusyOpening={isBusyOpening}
        batchCancelled={batchCancelled}
        onDismissPopupNotice={() => setPopupBlockNotice(null)}
        onChangeMode={(mode) => {
          setOpenMode(mode);
          setPopupBlockNotice(null);
        }}
        onChangeBatchSize={setBatchSize}
        onChangeDelayMs={setDelayMs}
        onOpenAll={(onlyUnopened) => {
          void handleOpenAll(onlyUnopened);
        }}
        onCancelOpenAll={cancelScheduledOpens}
        onOpenNextBatch={() => {
          void handleOpenNextBatch();
        }}
        onCancelBatch={handleCancelBatch}
        onResumeBatch={handleResumeBatch}
        onResetBatchFromStart={handleResetBatchFromStart}
        onMarkOpened={handleMarkOpened}
        onToggleOpened={handleToggleOpened}
        onResetOpened={handleResetOpened}
      />

      {/* 6. Camera Giám Sát Tab (CCTV Grid + Fullscreen Mode) */}
      <TabCameraGrid
        device={device}
        extensionStatus={extension.status}
        tabs={monitoredTabs}
        columns={cameraColumns}
        autoCaptureAfterOpen={autoCaptureAfterOpen}
        isCapturingAll={isCapturingAll}
        captureProgress={captureProgress}
        capturingTabId={capturingTabId}
        onChangeColumns={setCameraColumns}
        onToggleAutoCapture={setAutoCaptureAfterOpen}
        onCaptureAll={handleCaptureAllTabs}
        onCancelCapture={handleCancelCapture}
        onCaptureSingle={(tabId) => {
          void handleCaptureSingleTab(tabId);
        }}
        onFocusTab={handleFocusMonitoredTab}
        onReloadTab={handleReloadMonitoredTab}
        onCloseTab={(tabId) => {
          void handleCloseMonitoredTab(tabId);
        }}
        onCloseErrorTabs={() => {
          void handleCloseErrorTabs();
        }}
        onClearMonitor={handleClearMonitor}
        onSyncTabs={() => {
          void handleSyncMonitoredTabs();
        }}
        onRecheckExtension={() => {
          void extension.recheckConnection();
        }}
      />
    </div>
  );
}
