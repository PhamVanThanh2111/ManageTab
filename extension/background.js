/**
 * ManageTab Background Service Worker (Manifest V3)
 * - Tạo tab, gom nhóm Tab Groups, nối tiếp Batch, rã nhóm (Ungroup)
 * - Theo dõi sức khỏe tab thời gian thực (HTTP status, lỗi mạng, loading/complete/closed)
 * - Chụp ảnh màn hình tab thật (captureVisibleTab) phục vụ giao diện Camera Giám Sát
 */

const VALID_COLORS = new Set([
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
]);

// Chrome giới hạn MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND = 2 (~500ms/lần)
const CAPTURE_MIN_INTERVAL_MS = 560;
const CAPTURE_PAINT_WAIT_MS = 280;

let lastKnownGroupId = null;
let lastCaptureTimestamp = 0;
let captureAborted = false;

// Danh sách tab đang được ManageTab giám sát: Map<tabId, MonitoredTabRecord>
const monitoredTabs = new Map();
// Danh sách tab tạm đang chạy Real Tab Probe (mở nền -> đọc kết quả thật -> tự đóng): Map<tabId, ProbeEntry>
const activeTabProbes = new Map();
// Tập các tabId đang mở giao diện ManageTab để đẩy cập nhật thời gian thực
const subscriberTabIds = new Set();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeColor(color) {
  return typeof color === 'string' && VALID_COLORS.has(color) ? color : 'blue';
}

function sanitizeTitle(title) {
  if (typeof title !== 'string') return 'ManageTab Batch';
  const trimmed = title.trim();
  return trimmed.slice(0, 64) || 'ManageTab Batch';
}

function isBrowserErrorUrl(url) {
  if (typeof url !== 'string') return false;
  return (
    url.startsWith('chrome-error://') ||
    url.startsWith('edge-error://') ||
    url.startsWith('about:neterror')
  );
}

function computeHealth(record) {
  if (record.closed) return 'closed';
  if (record.errorText) return 'error';
  if (typeof record.httpStatus === 'number' && record.httpStatus >= 400) {
    return 'error';
  }
  if (isBrowserErrorUrl(record.finalUrl)) return 'error';
  if (record.status === 'complete') return 'ok';
  return 'loading';
}

function serializeRecord(record) {
  return {
    tabId: record.tabId,
    windowId: record.windowId,
    url: record.url,
    finalUrl: record.finalUrl || record.url,
    title: record.title || record.url,
    favIconUrl: record.favIconUrl || '',
    status: record.closed ? 'closed' : record.status || 'loading',
    health: computeHealth(record),
    httpStatus: record.httpStatus ?? null,
    errorText: record.errorText ?? null,
    closed: Boolean(record.closed),
    updatedAt: record.updatedAt || Date.now(),
  };
}

function registerSubscriber(sender) {
  if (sender?.tab && typeof sender.tab.id === 'number') {
    subscriberTabIds.add(sender.tab.id);
  }
}

function broadcastToSubscribers(type, payload) {
  for (const subTabId of Array.from(subscriberTabIds)) {
    try {
      chrome.tabs.sendMessage(subTabId, { type, payload }, () => {
        if (chrome.runtime.lastError) {
          // Tab ManageTab có thể đã đóng hoặc điều hướng sang trang khác
          subscriberTabIds.delete(subTabId);
        }
      });
    } catch {
      subscriberTabIds.delete(subTabId);
    }
  }
}

function notifyTabRecord(record) {
  record.updatedAt = Date.now();
  broadcastToSubscribers('MANAGETAB_TAB_UPDATE', serializeRecord(record));
}

// --- REAL-TIME TAB HEALTH LISTENERS (bọc kiểm tra an toàn để tương thích cả Mises/Kiwi Android) ---

if (chrome.webRequest?.onCompleted?.addListener) {
  try {
    chrome.webRequest.onCompleted.addListener(
      (details) => {
        const probe = activeTabProbes.get(details.tabId);
        if (probe) {
          probe.httpStatus = details.statusCode;
          probe.finalUrl = details.url || probe.finalUrl;
        }

        const record = monitoredTabs.get(details.tabId);
        if (!record) return;

        record.httpStatus = details.statusCode;
        record.finalUrl = details.url || record.finalUrl;

        if (details.statusCode >= 400) {
          record.errorText = `HTTP ${details.statusCode}`;
        } else if (record.errorText && record.errorText.startsWith('HTTP ')) {
          record.errorText = null;
        }

        notifyTabRecord(record);
      },
      { urls: ['<all_urls>'], types: ['main_frame'] },
    );
  } catch {
    // Bỏ qua nếu trình duyệt di động hạn chế webRequest
  }
}

if (chrome.webNavigation?.onBeforeNavigate?.addListener) {
  try {
    chrome.webNavigation.onBeforeNavigate.addListener((details) => {
      if (details.frameId !== 0) return;
      const record = monitoredTabs.get(details.tabId);
      if (!record) return;

      // Bắt đầu tải trang mới (hoặc reload) => reset lỗi cũ
      record.status = 'loading';
      record.httpStatus = null;
      record.errorText = null;
      notifyTabRecord(record);
    });
  } catch {
    // Bỏ qua nếu trình duyệt không hỗ trợ webNavigation
  }
}

if (chrome.webNavigation?.onErrorOccurred?.addListener) {
  try {
    chrome.webNavigation.onErrorOccurred.addListener((details) => {
      if (details.frameId !== 0) return;

      // ERR_ABORTED hay xảy ra khi trang redirect hợp lệ, chỉ ghi nhận các lỗi mạng thật
      if (details.error !== 'net::ERR_ABORTED') {
        const probe = activeTabProbes.get(details.tabId);
        if (probe && !probe.navError) {
          probe.navError = details.error || 'Lỗi kết nối mạng';
          probe.onNavError?.();
        }
      }

      const record = monitoredTabs.get(details.tabId);
      if (!record) return;

      if (details.error === 'net::ERR_ABORTED') return;

      record.errorText = details.error || 'Lỗi kết nối mạng';
      record.status = 'complete';
      notifyTabRecord(record);
    });
  } catch {
    // Bỏ qua nếu trình duyệt không hỗ trợ webNavigation
  }
}

if (chrome.tabs?.onUpdated?.addListener) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const probe = activeTabProbes.get(tabId);
    if (probe && changeInfo.status === 'complete') {
      probe.onComplete?.(tab);
    }

    const record = monitoredTabs.get(tabId);
    if (!record) return;

    let changed = false;

    if (typeof changeInfo.status === 'string') {
      record.status = changeInfo.status;
      changed = true;
    }
    if (typeof changeInfo.title === 'string') {
      record.title = changeInfo.title;
      changed = true;
    } else if (tab?.title && tab.title !== record.title) {
      record.title = tab.title;
      changed = true;
    }
    if (typeof changeInfo.favIconUrl === 'string') {
      record.favIconUrl = changeInfo.favIconUrl;
      changed = true;
    } else if (tab?.favIconUrl && !record.favIconUrl) {
      record.favIconUrl = tab.favIconUrl;
      changed = true;
    }
    if (typeof tab?.url === 'string' && tab.url) {
      if (record.finalUrl !== tab.url) {
        record.finalUrl = tab.url;
        changed = true;
      }
      if (isBrowserErrorUrl(tab.url) && !record.errorText) {
        record.errorText = 'Không thể tải trang';
        changed = true;
      }
    }
    if (typeof tab?.windowId === 'number') {
      record.windowId = tab.windowId;
    }

    if (changed) {
      notifyTabRecord(record);
    }
  });
}

if (chrome.tabs?.onRemoved?.addListener) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    const probe = activeTabProbes.get(tabId);
    if (probe) {
      probe.onRemoved?.();
    }

    if (subscriberTabIds.has(tabId)) {
      subscriberTabIds.delete(tabId);
    }

    const record = monitoredTabs.get(tabId);
    if (!record) return;

    record.closed = true;
    record.status = 'closed';
    notifyTabRecord(record);
  });
}

// --- TAB GROUP & OPEN HANDLERS ---

async function getExistingGroup(groupId) {
  if (!chrome.tabGroups?.get) return null;
  if (typeof groupId !== 'number' || !Number.isInteger(groupId) || groupId < 0) {
    return null;
  }
  try {
    return await chrome.tabGroups.get(groupId);
  } catch {
    return null;
  }
}

async function handleOpenUrls(payload, sender) {
  registerSubscriber(sender);

  const rawUrls = Array.isArray(payload?.urls) ? payload.urls : [];
  const useTabGroup = Boolean(payload?.useTabGroup);
  const groupTitle = sanitizeTitle(payload?.groupTitle);
  const groupColor = sanitizeColor(payload?.groupColor);
  const activeInBackground =
    typeof payload?.activeInBackground === 'boolean'
      ? payload.activeInBackground
      : true;

  const requestedGroupId =
    typeof payload?.groupId === 'number' ? payload.groupId : null;

  const safeUrls = rawUrls.filter(isSafeHttpUrl);
  const failedUrls = rawUrls.filter((u) => !isSafeHttpUrl(u));

  if (safeUrls.length === 0) {
    return {
      ok: false,
      openedUrls: [],
      openedTabs: [],
      failedUrls,
      groupId: requestedGroupId,
      reusedGroup: false,
      groupRecreated: false,
      error: 'Không có đường dẫn http/https hợp lệ để mở.',
    };
  }

  let existingGroup = null;
  let groupRecreated = false;

  if (useTabGroup && requestedGroupId !== null) {
    existingGroup = await getExistingGroup(requestedGroupId);
    if (!existingGroup) {
      groupRecreated = true;
    }
  }

  const fallbackWindowId = sender?.tab?.windowId;
  const targetWindowId = existingGroup?.windowId ?? fallbackWindowId;

  const createdTabIds = [];
  const openedUrls = [];
  const openedTabs = [];

  for (let i = 0; i < safeUrls.length; i += 1) {
    const url = safeUrls[i];
    try {
      const createProps = {
        url,
        active: !activeInBackground && i === 0,
      };
      if (typeof targetWindowId === 'number') {
        createProps.windowId = targetWindowId;
      }

      const tab = await chrome.tabs.create(createProps);
      if (tab && typeof tab.id === 'number') {
        createdTabIds.push(tab.id);
        openedUrls.push(url);

        const record = {
          tabId: tab.id,
          windowId: tab.windowId ?? targetWindowId ?? -1,
          url,
          finalUrl: tab.url || url,
          title: tab.title || url,
          favIconUrl: tab.favIconUrl || '',
          status: tab.status || 'loading',
          httpStatus: null,
          errorText: null,
          closed: false,
          updatedAt: Date.now(),
        };
        monitoredTabs.set(tab.id, record);
        openedTabs.push(serializeRecord(record));
      } else {
        failedUrls.push(url);
      }
    } catch {
      failedUrls.push(url);
    }
  }

  if (
    !useTabGroup ||
    !chrome.tabGroups ||
    !chrome.tabs?.group ||
    createdTabIds.length === 0
  ) {
    return {
      ok: openedUrls.length > 0,
      openedUrls,
      openedTabs,
      failedUrls,
      groupId: null,
      reusedGroup: false,
      groupRecreated: false,
    };
  }

  try {
    let finalGroupId = null;
    let reusedGroup = false;

    if (existingGroup) {
      try {
        finalGroupId = await chrome.tabs.group({
          groupId: existingGroup.id,
          tabIds: createdTabIds,
        });
        reusedGroup = true;
      } catch {
        groupRecreated = true;
        existingGroup = null;
      }
    }

    if (!existingGroup) {
      const groupOptions = { tabIds: createdTabIds };
      if (typeof targetWindowId === 'number') {
        groupOptions.createProperties = { windowId: targetWindowId };
      }
      finalGroupId = await chrome.tabs.group(groupOptions);
      reusedGroup = false;
    }

    if (typeof finalGroupId === 'number') {
      try {
        await chrome.tabGroups.update(finalGroupId, {
          title: groupTitle,
          color: groupColor,
        });
      } catch {
        // Tránh lỗi khi nhóm đang thay đổi trạng thái
      }
      lastKnownGroupId = finalGroupId;
    }

    return {
      ok: true,
      openedUrls,
      openedTabs,
      failedUrls,
      groupId: finalGroupId,
      reusedGroup,
      groupRecreated,
    };
  } catch (error) {
    return {
      ok: openedUrls.length > 0,
      openedUrls,
      openedTabs,
      failedUrls,
      groupId: null,
      reusedGroup: false,
      groupRecreated: false,
      error:
        error instanceof Error
          ? `Đã mở tab nhưng không thể gom nhóm: ${error.message}`
          : 'Đã mở tab nhưng không thể gom nhóm.',
    };
  }
}

async function handleUngroup(payload, sender) {
  registerSubscriber(sender);

  const targetGroupId =
    typeof payload?.groupId === 'number' ? payload.groupId : lastKnownGroupId;

  if (typeof targetGroupId !== 'number') {
    return { ok: true, ungroupedCount: 0, alreadyClosed: true };
  }

  const existingGroup = await getExistingGroup(targetGroupId);
  if (!existingGroup) {
    if (lastKnownGroupId === targetGroupId) lastKnownGroupId = null;
    return { ok: true, ungroupedCount: 0, alreadyClosed: true };
  }

  try {
    const tabsInGroup = await chrome.tabs.query({ groupId: targetGroupId });
    const tabIds = tabsInGroup
      .map((tab) => tab.id)
      .filter((id) => typeof id === 'number');

    if (tabIds.length > 0) {
      await chrome.tabs.ungroup(tabIds);
    }

    if (lastKnownGroupId === targetGroupId) lastKnownGroupId = null;

    return {
      ok: true,
      ungroupedCount: tabIds.length,
      alreadyClosed: false,
    };
  } catch (error) {
    return {
      ok: false,
      ungroupedCount: 0,
      alreadyClosed: false,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể rã nhóm tab trên trình duyệt.',
    };
  }
}

async function handleCheckGroup(payload, sender) {
  registerSubscriber(sender);

  const existingGroup = await getExistingGroup(payload?.groupId);
  if (!existingGroup) {
    return { ok: true, exists: false, tabCount: 0 };
  }

  try {
    const tabs = await chrome.tabs.query({ groupId: existingGroup.id });
    return {
      ok: true,
      exists: true,
      title: existingGroup.title || '',
      color: existingGroup.color,
      tabCount: tabs.length,
    };
  } catch {
    return {
      ok: true,
      exists: true,
      title: existingGroup.title || '',
      color: existingGroup.color,
      tabCount: 0,
    };
  }
}

// --- CAMERA MONITOR & SNAPSHOT HANDLERS ---

/**
 * Đồng bộ trạng thái mới nhất của danh sách tabIds (hữu ích sau khi Service Worker thức dậy).
 */
async function handleSyncTabs(payload, sender) {
  registerSubscriber(sender);
  const tabIds = Array.isArray(payload?.tabIds)
    ? payload.tabIds.filter((id) => typeof id === 'number')
    : [];

  const tabs = [];

  for (const tabId of tabIds) {
    const existing = monitoredTabs.get(tabId);
    try {
      const liveTab = await chrome.tabs.get(tabId);
      const record = existing || {
        tabId,
        windowId: liveTab.windowId,
        url: liveTab.url || '',
        finalUrl: liveTab.url || '',
        title: liveTab.title || liveTab.url || '',
        favIconUrl: liveTab.favIconUrl || '',
        status: liveTab.status || 'complete',
        httpStatus: null,
        errorText: null,
        closed: false,
        updatedAt: Date.now(),
      };

      record.windowId = liveTab.windowId;
      record.finalUrl = liveTab.url || record.finalUrl;
      record.title = liveTab.title || record.title;
      record.favIconUrl = liveTab.favIconUrl || record.favIconUrl;
      record.status = liveTab.status || record.status;
      record.closed = false;
      if (isBrowserErrorUrl(liveTab.url) && !record.errorText) {
        record.errorText = 'Không thể tải trang';
      }

      monitoredTabs.set(tabId, record);
      tabs.push(serializeRecord(record));
    } catch {
      if (existing) {
        existing.closed = true;
        existing.status = 'closed';
        tabs.push(serializeRecord(existing));
      } else {
        tabs.push({
          tabId,
          windowId: -1,
          url: '',
          finalUrl: '',
          title: '',
          favIconUrl: '',
          status: 'closed',
          health: 'closed',
          httpStatus: null,
          errorText: null,
          closed: true,
          updatedAt: Date.now(),
        });
      }
    }
  }

  return { ok: true, tabs };
}

/**
 * Chụp ảnh một tab đang mở bằng `captureVisibleTab`, tự động tôn trọng quota 2 lần/giây của Chrome.
 */
async function captureSingleTabInternal(tabId) {
  let targetTab;
  try {
    targetTab = await chrome.tabs.get(tabId);
  } catch {
    const rec = monitoredTabs.get(tabId);
    if (rec) {
      rec.closed = true;
      rec.status = 'closed';
      notifyTabRecord(rec);
    }
    return { ok: false, tabId, error: 'Tab đã bị đóng.' };
  }

  // Kích hoạt tab cần chụp để Chrome vẽ khung hình (compositor paint)
  await chrome.tabs.update(tabId, { active: true });
  await sleep(CAPTURE_PAINT_WAIT_MS);

  // Đảm bảo giãn cách tối thiểu >= 560ms giữa 2 lần gọi captureVisibleTab (tránh lỗi quota Chrome)
  const elapsed = Date.now() - lastCaptureTimestamp;
  if (elapsed < CAPTURE_MIN_INTERVAL_MS) {
    await sleep(CAPTURE_MIN_INTERVAL_MS - elapsed);
  }

  let screenshot = null;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      screenshot = await chrome.tabs.captureVisibleTab(targetTab.windowId, {
        format: 'jpeg',
        quality: 55,
      });
      lastCaptureTimestamp = Date.now();
      break;
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND') && attempt === 0) {
        await sleep(620);
        continue;
      }
      break;
    }
  }

  // Cập nhật thông tin tab mới nhất sau khi chụp
  let latestTab = targetTab;
  try {
    latestTab = await chrome.tabs.get(tabId);
  } catch {
    // Giữ targetTab nếu không đọc lại được
  }

  const record = monitoredTabs.get(tabId);
  if (record && latestTab) {
    record.finalUrl = latestTab.url || record.finalUrl;
    record.title = latestTab.title || record.title;
    record.favIconUrl = latestTab.favIconUrl || record.favIconUrl;
    record.status = latestTab.status || record.status;
    if (isBrowserErrorUrl(latestTab.url) && !record.errorText) {
      record.errorText = 'Không thể tải trang';
    }
    record.updatedAt = Date.now();
  }

  if (!screenshot) {
    return {
      ok: false,
      tabId,
      tabInfo: record ? serializeRecord(record) : null,
      error:
        lastError instanceof Error
          ? lastError.message
          : 'Không thể chụp ảnh màn hình tab này (trang nội bộ trình duyệt không hỗ trợ chụp).',
    };
  }

  return {
    ok: true,
    tabId,
    screenshot,
    capturedAt: Date.now(),
    tabInfo: record ? serializeRecord(record) : null,
  };
}

async function restoreOriginTab(sender) {
  const originTabId = sender?.tab?.id;
  const originWindowId = sender?.tab?.windowId;
  if (typeof originTabId === 'number') {
    try {
      await chrome.tabs.update(originTabId, { active: true });
    } catch {
      // Bỏ qua nếu tab gốc đã đóng
    }
  }
  if (typeof originWindowId === 'number') {
    try {
      await chrome.windows.update(originWindowId, { focused: true });
    } catch {
      // Bỏ qua
    }
  }
}

async function handleCaptureTab(payload, sender) {
  registerSubscriber(sender);
  const tabId = payload?.tabId;
  if (typeof tabId !== 'number') {
    return { ok: false, error: 'Thiếu tabId hợp lệ.' };
  }

  try {
    return await captureSingleTabInternal(tabId);
  } finally {
    await restoreOriginTab(sender);
  }
}

async function handleCaptureAll(payload, sender) {
  registerSubscriber(sender);
  const tabIds = Array.isArray(payload?.tabIds)
    ? payload.tabIds.filter((id) => typeof id === 'number')
    : [];

  if (tabIds.length === 0) {
    return { ok: true, capturedCount: 0, failedCount: 0, aborted: false };
  }

  captureAborted = false;
  let capturedCount = 0;
  let failedCount = 0;

  try {
    for (let i = 0; i < tabIds.length; i += 1) {
      if (captureAborted) break;

      const tabId = tabIds[i];
      const result = await captureSingleTabInternal(tabId);

      if (result.ok) {
        capturedCount += 1;
      } else {
        failedCount += 1;
      }

      // Đẩy ảnh chụp từng ô về Web ngay lập tức để người dùng thấy lưới Camera cập nhật dần
      broadcastToSubscribers('MANAGETAB_CAPTURE_PROGRESS', {
        tabId,
        index: i + 1,
        total: tabIds.length,
        ok: result.ok,
        screenshot: result.screenshot || null,
        capturedAt: result.capturedAt || Date.now(),
        tabInfo: result.tabInfo || null,
        error: result.error || null,
      });
    }

    return {
      ok: true,
      capturedCount,
      failedCount,
      aborted: captureAborted,
    };
  } finally {
    await restoreOriginTab(sender);
  }
}

async function handleFocusTab(payload, sender) {
  registerSubscriber(sender);
  const tabId = payload?.tabId;
  if (typeof tabId !== 'number') {
    return { ok: false, error: 'Thiếu tabId.' };
  }

  try {
    const tab = await chrome.tabs.get(tabId);
    await chrome.tabs.update(tabId, { active: true });
    if (typeof tab.windowId === 'number') {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return { ok: true };
  } catch {
    const rec = monitoredTabs.get(tabId);
    if (rec) {
      rec.closed = true;
      rec.status = 'closed';
      notifyTabRecord(rec);
    }
    return { ok: false, error: 'Tab này đã bị đóng trên trình duyệt.' };
  }
}

async function handleReloadTab(payload, sender) {
  registerSubscriber(sender);
  const tabId = payload?.tabId;
  if (typeof tabId !== 'number') {
    return { ok: false, error: 'Thiếu tabId.' };
  }

  try {
    const rec = monitoredTabs.get(tabId);
    if (rec) {
      rec.status = 'loading';
      rec.httpStatus = null;
      rec.errorText = null;
      notifyTabRecord(rec);
    }
    await chrome.tabs.reload(tabId);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Không thể tải lại tab (tab có thể đã bị đóng).' };
  }
}

async function handleCloseTabs(payload, sender) {
  registerSubscriber(sender);
  const tabIds = Array.isArray(payload?.tabIds)
    ? payload.tabIds.filter((id) => typeof id === 'number')
    : [];

  if (tabIds.length === 0) {
    return { ok: true, closedCount: 0 };
  }

  let closedCount = 0;
  for (const tabId of tabIds) {
    try {
      await chrome.tabs.remove(tabId);
      closedCount += 1;
    } catch {
      const rec = monitoredTabs.get(tabId);
      if (rec) {
        rec.closed = true;
        rec.status = 'closed';
        notifyTabRecord(rec);
      }
    }
  }

  return { ok: true, closedCount };
}

/**
 * Chuẩn hóa URL để so khớp tab đang mở trên trình duyệt:
 * - Bỏ `www.` ở hostname, bỏ dấu `/` cuối pathname, bỏ hash `#...`
 * - Giữ nguyên pathname & query để không nhầm lẫn giữa các trang con khác nhau
 */
function parseComparableUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const port = u.port ? `:${u.port}` : '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    const search = u.search || '';
    return {
      hostPort: `${host}${port}`,
      pathname,
      search,
      exactKey: `${host}${port}${pathname}${search}`,
      isRootOnly: pathname === '/' && !search,
    };
  } catch {
    return null;
  }
}

/**
 * Kiểm tra tất cả các tab đang mở trên trình duyệt:
 * - Nếu đã có tab mở URL này => chuyển thẳng (focus) sang tab đó (ưu tiên cùng cửa sổ hiện tại)
 * - Nếu chưa có => mở tab mới bình thường
 */
async function handleOpenOrFocusUrl(payload, sender) {
  registerSubscriber(sender);
  const rawUrl = payload?.url;
  if (!isSafeHttpUrl(rawUrl)) {
    return { ok: false, error: 'Đường dẫn không hợp lệ.' };
  }

  const target = parseComparableUrl(rawUrl);
  const currentWindowId = sender?.tab?.windowId;

  try {
    const allTabs = await chrome.tabs.query({});
    let exactSameWindow = null;
    let exactOtherWindow = null;
    let rootSameWindow = null;
    let rootOtherWindow = null;

    for (const tab of allTabs) {
      if (typeof tab.id !== 'number') continue;
      // Kiểm tra cả tab.url lẫn tab.pendingUrl (khi tab đang tải dở)
      const candidates = [tab.url, tab.pendingUrl].filter(Boolean);

      for (const candidateUrl of candidates) {
        const parsed = parseComparableUrl(candidateUrl);
        if (!parsed || !target) continue;

        const sameWin =
          typeof currentWindowId === 'number' && tab.windowId === currentWindowId;

        if (parsed.exactKey === target.exactKey) {
          if (sameWin && !exactSameWindow) exactSameWindow = tab;
          else if (!sameWin && !exactOtherWindow) exactOtherWindow = tab;
          break;
        }

        // Nếu link bấm vào chỉ là trang chủ (VD: https://youtube.com/) thì khớp luôn tab trang chủ cùng domain (kể cả thêm query locale)
        if (
          target.isRootOnly &&
          parsed.hostPort === target.hostPort &&
          parsed.pathname === '/'
        ) {
          if (sameWin && !rootSameWindow) rootSameWindow = tab;
          else if (!sameWin && !rootOtherWindow) rootOtherWindow = tab;
          break;
        }
      }
    }

    const matchedTab =
      exactSameWindow || exactOtherWindow || rootSameWindow || rootOtherWindow;

    if (matchedTab && typeof matchedTab.id === 'number') {
      await chrome.tabs.update(matchedTab.id, { active: true });
      if (typeof matchedTab.windowId === 'number') {
        await chrome.windows.update(matchedTab.windowId, { focused: true });
      }
      return {
        ok: true,
        action: 'focused',
        tabId: matchedTab.id,
      };
    }

    const createProps = { url: rawUrl, active: true };
    if (typeof currentWindowId === 'number') {
      createProps.windowId = currentWindowId;
    }
    const created = await chrome.tabs.create(createProps);
    return {
      ok: true,
      action: 'opened',
      tabId: created?.id ?? null,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Không thể kiểm tra hoặc mở tab.',
    };
  }
}

// Các dấu hiệu phổ biến của trang lỗi / WAF chặn / trang cảnh báo chặn ISP (VN & TQ)
const BLOCK_TITLE_PATTERNS = [
  /403\s*forbidden/i,
  /404\s*not\s*found/i,
  /502\s*bad\s*gateway/i,
  /503\s*service\s*(temporarily\s*)?unavailable/i,
  /504\s*gateway\s*time/i,
  /access\s*denied/i,
  /attention\s*required.*cloudflare/i,
  /just\s*a\s*moment/i,
  /account\s*suspended/i,
  /domain\s*(for\s*sale|expired|parked)/i,
  /无法访问/,
  /禁止访问/,
  /已被拦截/,
  /网站.*(关闭|维护|停止|拦截|阻断)/,
  /未备案/,
  /反诈/,
  /安全提示/,
];

function extractHtmlTitle(htmlSnippet) {
  if (typeof htmlSnippet !== 'string' || !htmlSnippet) return '';
  const match = htmlSnippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return match[1].replace(/\s+/g, ' ').trim().slice(0, 120);
}

/**
 * Deep Probe chạy từ Extension Background (không bị CORS):
 * Đọc chính xác HTTP status code, finalUrl, <title> và phát hiện trang trắng / trang chặn WAF/ISP.
 */
async function handleDeepProbe(payload, sender) {
  registerSubscriber(sender);
  const rawUrl = payload?.url;
  const timeoutMs =
    typeof payload?.timeoutMs === 'number' && payload.timeoutMs >= 1000
      ? Math.min(30000, payload.timeoutMs)
      : 8000;

  if (!isSafeHttpUrl(rawUrl)) {
    return {
      ok: false,
      status: 'error',
      httpStatus: null,
      latencyMs: null,
      finalUrl: rawUrl || '',
      title: '',
      detail: 'Đường dẫn không hợp lệ',
    };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  let timedOut = false;

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(rawUrl, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal,
    });

    const elapsed = Math.max(1, Date.now() - startedAt);
    const httpStatus = response.status;
    const finalUrl = response.url || rawUrl;
    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    let title = '';
    let bodyLength = 0;
    let bodySnippet = '';

    // Chỉ đọc một phần nhỏ HTML/text để tránh tốn RAM với file lớn
    if (
      contentType.includes('text/') ||
      contentType.includes('html') ||
      contentType.includes('json') ||
      contentType.includes('xml') ||
      !contentType
    ) {
      try {
        const text = await response.text();
        bodyLength = text.trim().length;
        bodySnippet = text.slice(0, 16384);
        title = extractHtmlTitle(bodySnippet);
      } catch {
        // Bỏ qua lỗi đọc stream body
      }
    } else {
      bodyLength = 100; // Tài nguyên binary hợp lệ (ảnh/pdf...)
    }

    if (httpStatus >= 400) {
      return {
        ok: true,
        status: 'error',
        httpStatus,
        latencyMs: elapsed,
        finalUrl,
        title,
        detail: `HTTP ${httpStatus}${title ? ` · ${title}` : ''}`,
      };
    }

    if (bodyLength < 20) {
      return {
        ok: true,
        status: 'error',
        httpStatus,
        latencyMs: elapsed,
        finalUrl,
        title,
        detail: `Trang trắng / không có nội dung (HTTP ${httpStatus})`,
      };
    }

    // Kiểm tra trang lỗi / WAF / chặn ISP ẩn sau mã HTTP 200
    const matchedTitlePattern = BLOCK_TITLE_PATTERNS.find((re) => re.test(title));
    if (matchedTitlePattern) {
      return {
        ok: true,
        status: 'error',
        httpStatus,
        latencyMs: elapsed,
        finalUrl,
        title,
        detail: `Bị chặn / Trang lỗi (HTTP ${httpStatus} · ${title})`,
      };
    }

    return {
      ok: true,
      status: 'ok',
      httpStatus,
      latencyMs: elapsed,
      finalUrl,
      title,
      detail: `HTTP ${httpStatus} (${elapsed}ms)${title ? ` · ${title}` : ''}`,
    };
  } catch (error) {
    const elapsed = Math.max(1, Date.now() - startedAt);
    if (timedOut) {
      return {
        ok: true,
        status: 'timeout',
        httpStatus: null,
        latencyMs: elapsed,
        finalUrl: rawUrl,
        title: '',
        detail: `Hết giờ (>${Math.round(timeoutMs / 1000)}s)`,
      };
    }

    const msg = error instanceof Error ? error.message : '';
    return {
      ok: true,
      status: 'error',
      httpStatus: null,
      latencyMs: elapsed,
      finalUrl: rawUrl,
      title: '',
      detail: msg
        ? `Không kết nối được (${msg})`
        : 'Không kết nối được (DNS / SSL / Từ chối kết nối)',
    };
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Real Tab Probe: Mở 1 tab Chrome thật ở chế độ nền (`active: false`), chờ trình duyệt
 * tải thật giống 100% khi người dùng mở tab riêng (bắt chính xác ERR_CONNECTION_CLOSED,
 * DNS, SSL, HTTP 403/404/502/522, trang trắng JS, trang chặn WAF/ISP), sau đó tự đóng tab tạm.
 */
async function handleTabProbe(payload, sender) {
  registerSubscriber(sender);
  const rawUrl = payload?.url;
  const timeoutMs =
    typeof payload?.timeoutMs === 'number' && payload.timeoutMs >= 2000
      ? Math.min(35000, payload.timeoutMs)
      : 15000;

  if (!isSafeHttpUrl(rawUrl)) {
    return {
      ok: false,
      status: 'error',
      httpStatus: null,
      latencyMs: null,
      finalUrl: rawUrl || '',
      title: '',
      detail: 'Đường dẫn không hợp lệ',
    };
  }

  const startedAt = Date.now();
  let tabId = null;

  try {
    // Trên Mises/Kiwi Android truyền windowId vào tabs.create đôi khi bị lỗi => fallback không truyền windowId
    let createdTab = null;
    try {
      const createProps = { url: rawUrl, active: false };
      if (typeof sender?.tab?.windowId === 'number') {
        createProps.windowId = sender.tab.windowId;
      }
      createdTab = await chrome.tabs.create(createProps);
    } catch {
      createdTab = await chrome.tabs.create({ url: rawUrl, active: false });
    }
    if (!createdTab || typeof createdTab.id !== 'number') {
      return {
        ok: false,
        status: 'error',
        httpStatus: null,
        latencyMs: Date.now() - startedAt,
        finalUrl: rawUrl,
        title: '',
        detail: 'Không thể tạo tab kiểm tra.',
      };
    }

    tabId = createdTab.id;

    return await new Promise((resolve) => {
      let settled = false;
      let settleTimer = null;
      let pollTimer = null;

      const finish = async (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutTimer);
        if (settleTimer) clearTimeout(settleTimer);
        if (pollTimer) clearInterval(pollTimer);
        activeTabProbes.delete(tabId);
        try {
          await chrome.tabs.remove(tabId);
        } catch {
          // Tab có thể đã được đóng trước đó
        }
        resolve(result);
      };

      const evaluateLoadedTab = async (tabObj) => {
        if (settled) return;
        const elapsed = Math.max(1, Date.now() - startedAt);
        const probeState = activeTabProbes.get(tabId);

        let latestTab = tabObj;
        try {
          latestTab = await chrome.tabs.get(tabId);
        } catch {
          // Giữ tabObj nếu không đọc lại được
        }

        const finalUrl = latestTab?.url || probeState?.finalUrl || rawUrl;
        const tabTitle = (latestTab?.title || '').trim();
        const httpStatus = probeState?.httpStatus ?? null;
        const navError = probeState?.navError ?? null;

        // 1. Lỗi mạng trình duyệt thật (ERR_CONNECTION_CLOSED, ERR_NAME_NOT_RESOLVED, SSL...)
        if (navError) {
          await finish({
            ok: true,
            status: 'error',
            httpStatus,
            latencyMs: elapsed,
            finalUrl,
            title: tabTitle,
            detail: `Lỗi trình duyệt (${navError})`,
          });
          return;
        }

        if (isBrowserErrorUrl(finalUrl)) {
          await finish({
            ok: true,
            status: 'error',
            httpStatus,
            latencyMs: elapsed,
            finalUrl,
            title: tabTitle,
            detail: 'Trình duyệt không thể truy cập trang web này',
          });
          return;
        }

        // 2. Mã lỗi HTTP 4xx / 5xx thật
        if (typeof httpStatus === 'number' && httpStatus >= 400) {
          await finish({
            ok: true,
            status: 'error',
            httpStatus,
            latencyMs: elapsed,
            finalUrl,
            title: tabTitle,
            detail: `HTTP ${httpStatus}${tabTitle ? ` · ${tabTitle}` : ''}`,
          });
          return;
        }

        // 3. Kiểm tra nhanh DOM thật bên trong tab (phát hiện trang trắng hoặc trang chặn WAF/ISP)
        let domCheck = null;
        if (chrome.scripting?.executeScript) {
          try {
            const [{ result }] = await chrome.scripting.executeScript({
              target: { tabId },
              func: () => {
                const title = (document.title || '').trim();
                const text = (document.body?.innerText || '').trim();
                const hasVisual = Boolean(
                  document.querySelector(
                    'img, svg, canvas, video, iframe, input, button, a',
                  ),
                );
                return {
                  title,
                  textLen: text.length,
                  hasVisual,
                  snippet: text.slice(0, 500),
                };
              },
            });
            domCheck = result || null;
          } catch {
            // Một số trang hạn chế script vẫn đánh giá dựa trên httpStatus & tabTitle
          }
        }

        const effectiveTitle = (domCheck?.title || tabTitle || '').trim();

        if (domCheck && domCheck.textLen < 10 && !domCheck.hasVisual) {
          await finish({
            ok: true,
            status: 'error',
            httpStatus,
            latencyMs: elapsed,
            finalUrl,
            title: effectiveTitle,
            detail: `Trang trắng / không có nội dung${httpStatus ? ` (HTTP ${httpStatus})` : ''}`,
          });
          return;
        }

        const titleMatch = BLOCK_TITLE_PATTERNS.find((re) =>
          re.test(effectiveTitle),
        );
        const shortBodyMatch =
          domCheck && domCheck.textLen < 400
            ? BLOCK_TITLE_PATTERNS.find((re) => re.test(domCheck.snippet))
            : null;

        if (titleMatch || shortBodyMatch) {
          await finish({
            ok: true,
            status: 'error',
            httpStatus,
            latencyMs: elapsed,
            finalUrl,
            title: effectiveTitle,
            detail: `Bị chặn / Trang lỗi${httpStatus ? ` (HTTP ${httpStatus})` : ''}${effectiveTitle ? ` · ${effectiveTitle}` : ''}`,
          });
          return;
        }

        await finish({
          ok: true,
          status: 'ok',
          httpStatus: httpStatus ?? 200,
          latencyMs: elapsed,
          finalUrl,
          title: effectiveTitle,
          detail: `Tab thật OK · HTTP ${httpStatus ?? 200} (${elapsed}ms)${effectiveTitle ? ` · ${effectiveTitle}` : ''}`,
        });
      };

      const timeoutTimer = setTimeout(() => {
        const probeState = activeTabProbes.get(tabId);
        const elapsed = Math.max(1, Date.now() - startedAt);
        if (probeState?.navError) {
          void finish({
            ok: true,
            status: 'error',
            httpStatus: probeState.httpStatus ?? null,
            latencyMs: elapsed,
            finalUrl: probeState.finalUrl || rawUrl,
            title: '',
            detail: `Lỗi trình duyệt (${probeState.navError})`,
          });
        } else {
          void finish({
            ok: true,
            status: 'timeout',
            httpStatus: probeState?.httpStatus ?? null,
            latencyMs: elapsed,
            finalUrl: probeState?.finalUrl || rawUrl,
            title: '',
            detail: `Hết giờ (>${Math.round(timeoutMs / 1000)}s)`,
          });
        }
      }, timeoutMs);

      activeTabProbes.set(tabId, {
        httpStatus: null,
        finalUrl: rawUrl,
        navError: null,
        onNavError: () => {
          // Chờ 150ms phòng redirect rồi kết luận ngay không phải đợi hết timeout
          if (settleTimer) clearTimeout(settleTimer);
          settleTimer = setTimeout(() => {
            void evaluateLoadedTab(createdTab);
          }, 150);
        },
        onComplete: (updatedTab) => {
          if (settleTimer) clearTimeout(settleTimer);
          // Chờ 350ms để JS trang web/redirect ngắn kịp render xong
          settleTimer = setTimeout(() => {
            void evaluateLoadedTab(updatedTab);
          }, 350);
        },
        onRemoved: () => {
          void finish({
            ok: true,
            status: 'error',
            httpStatus: null,
            latencyMs: Math.max(1, Date.now() - startedAt),
            finalUrl: rawUrl,
            title: '',
            detail: 'Đã hủy kiểm tra',
          });
        },
        cancel: () => {
          void finish({
            ok: false,
            status: 'error',
            httpStatus: null,
            latencyMs: null,
            finalUrl: rawUrl,
            title: '',
            detail: 'Đã dừng quét',
          });
        },
      });

      // Fallback polling 900ms cho Mises/Kiwi Android trong trường hợp tabs.onUpdated không bắn trên tab nền
      pollTimer = setInterval(async () => {
        if (settled) return;
        try {
          const live = await chrome.tabs.get(tabId);
          if (live && (live.status === 'complete' || isBrowserErrorUrl(live.url))) {
            void evaluateLoadedTab(live);
          }
        } catch {
          // Tab đã đóng
        }
      }, 900);
    });
  } catch (error) {
    if (typeof tabId === 'number') {
      activeTabProbes.delete(tabId);
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        // Bỏ qua
      }
    }
    return {
      ok: false,
      status: 'error',
      httpStatus: null,
      latencyMs: Math.max(1, Date.now() - startedAt),
      finalUrl: rawUrl,
      title: '',
      detail:
        error instanceof Error
          ? error.message
          : 'Không thể kiểm tra bằng tab thật.',
    };
  }
}

async function handleCancelTabProbes() {
  for (const probe of Array.from(activeTabProbes.values())) {
    try {
      probe.cancel?.();
    } catch {
      // Bỏ qua
    }
  }
  return { ok: true };
}

function getSupportedCapabilities() {
  const caps = ['tabs', 'openOrFocus', 'deepProbe', 'tabProbe'];
  if (chrome.tabGroups?.get) caps.push('tabGroups');
  if (chrome.tabs?.captureVisibleTab) caps.push('tabMonitor');
  return caps;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (message.type === 'MANAGETAB_BG_PING') {
    sendResponse({
      ok: true,
      version: chrome.runtime.getManifest?.().version || '1.4.1',
      capabilities: getSupportedCapabilities(),
    });
    return false;
  }

  (async () => {
    try {
      switch (message.type) {
        case 'MANAGETAB_OPEN_URLS':
          sendResponse(await handleOpenUrls(message.payload, sender));
          break;
        case 'MANAGETAB_UNGROUP':
          sendResponse(await handleUngroup(message.payload, sender));
          break;
        case 'MANAGETAB_CHECK_GROUP':
          sendResponse(await handleCheckGroup(message.payload, sender));
          break;
        case 'MANAGETAB_SYNC_TABS':
          sendResponse(await handleSyncTabs(message.payload, sender));
          break;
        case 'MANAGETAB_CAPTURE_TAB':
          sendResponse(await handleCaptureTab(message.payload, sender));
          break;
        case 'MANAGETAB_CAPTURE_ALL':
          sendResponse(await handleCaptureAll(message.payload, sender));
          break;
        case 'MANAGETAB_CANCEL_CAPTURE':
          captureAborted = true;
          sendResponse({ ok: true });
          break;
        case 'MANAGETAB_FOCUS_TAB':
          sendResponse(await handleFocusTab(message.payload, sender));
          break;
        case 'MANAGETAB_RELOAD_TAB':
          sendResponse(await handleReloadTab(message.payload, sender));
          break;
        case 'MANAGETAB_CLOSE_TABS':
          sendResponse(await handleCloseTabs(message.payload, sender));
          break;
        case 'MANAGETAB_OPEN_OR_FOCUS_URL':
          sendResponse(await handleOpenOrFocusUrl(message.payload, sender));
          break;
        case 'MANAGETAB_DEEP_PROBE':
          sendResponse(await handleDeepProbe(message.payload, sender));
          break;
        case 'MANAGETAB_TAB_PROBE':
          sendResponse(await handleTabProbe(message.payload, sender));
          break;
        case 'MANAGETAB_CANCEL_TAB_PROBES':
          sendResponse(await handleCancelTabProbes());
          break;
        default:
          sendResponse({
            ok: false,
            error: `Không hỗ trợ lệnh: ${message.type}`,
          });
      }
    } catch (error) {
      sendResponse({
        ok: false,
        error:
          error instanceof Error ? error.message : 'Lỗi không xác định trong Extension.',
      });
    }
  })();

  return true;
});
