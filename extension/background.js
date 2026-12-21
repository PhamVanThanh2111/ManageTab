/**
 * ManageTab Background Service Worker (Manifest V3)
 * Xử lý tạo tab, gom nhóm Tab Groups, nối tiếp Batch vào group cũ và rã nhóm (Ungroup).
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

// Lưu dự phòng groupId gần nhất trong vòng đời Service Worker
let lastKnownGroupId = null;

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

/**
 * Kiểm tra một groupId còn tồn tại trên trình duyệt hay không.
 * Trả về đối tượng TabGroup nếu còn, hoặc `null` nếu đã bị đóng / không hợp lệ.
 */
async function getExistingGroup(groupId) {
  if (typeof groupId !== 'number' || !Number.isInteger(groupId) || groupId < 0) {
    return null;
  }
  try {
    return await chrome.tabGroups.get(groupId);
  } catch {
    // Chrome ném lỗi "No group with id: ..." khi người dùng đã đóng nhóm
    return null;
  }
}

/**
 * Mở danh sách URL và tùy chọn gom vào Tab Group (tạo mới hoặc nối vào groupId cũ).
 */
async function handleOpenUrls(payload, sender) {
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
      failedUrls,
      groupId: requestedGroupId,
      reusedGroup: false,
      groupRecreated: false,
      error: 'Không có đường dẫn http/https hợp lệ để mở.',
    };
  }

  // Kiểm tra nhóm cũ trước khi tạo tab để đảm bảo tab được tạo trong cùng windowId với nhóm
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

  for (let i = 0; i < safeUrls.length; i += 1) {
    const url = safeUrls[i];
    try {
      const createProps = {
        url,
        // Nếu người dùng tắt chế độ nền, chỉ focus vào tab đầu tiên để tránh giật màn hình liên tục
        active: !activeInBackground && i === 0,
      };
      if (typeof targetWindowId === 'number') {
        createProps.windowId = targetWindowId;
      }

      const tab = await chrome.tabs.create(createProps);
      if (tab && typeof tab.id === 'number') {
        createdTabIds.push(tab.id);
        openedUrls.push(url);
      } else {
        failedUrls.push(url);
      }
    } catch {
      failedUrls.push(url);
    }
  }

  // Nếu tắt chế độ gom nhóm => mở tab rời bình thường, không add vào group
  if (!useTabGroup || createdTabIds.length === 0) {
    return {
      ok: openedUrls.length > 0,
      openedUrls,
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
      // Nối tiếp các tab mới vào đúng Tab Group đã có
      try {
        finalGroupId = await chrome.tabs.group({
          groupId: existingGroup.id,
          tabIds: createdTabIds,
        });
        reusedGroup = true;
      } catch {
        // Dự phòng trường hợp nhóm vừa bị người dùng đóng đúng lúc đang tạo tab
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
        // Tránh làm hỏng luồng nếu trình duyệt đang thu gọn/thay đổi nhóm
      }
      lastKnownGroupId = finalGroupId;
    }

    return {
      ok: true,
      openedUrls,
      failedUrls,
      groupId: finalGroupId,
      reusedGroup,
      groupRecreated,
    };
  } catch (error) {
    return {
      ok: openedUrls.length > 0,
      openedUrls,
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

/**
 * Rã nhóm (Ungroup) toàn bộ tab thuộc groupId hiện tại về thành các tab rời, giữ nguyên nội dung tab.
 */
async function handleUngroup(payload) {
  const targetGroupId =
    typeof payload?.groupId === 'number' ? payload.groupId : lastKnownGroupId;

  if (typeof targetGroupId !== 'number') {
    return {
      ok: true,
      ungroupedCount: 0,
      alreadyClosed: true,
    };
  }

  const existingGroup = await getExistingGroup(targetGroupId);
  if (!existingGroup) {
    if (lastKnownGroupId === targetGroupId) {
      lastKnownGroupId = null;
    }
    return {
      ok: true,
      ungroupedCount: 0,
      alreadyClosed: true,
    };
  }

  try {
    const tabsInGroup = await chrome.tabs.query({ groupId: targetGroupId });
    const tabIds = tabsInGroup
      .map((tab) => tab.id)
      .filter((id) => typeof id === 'number');

    if (tabIds.length > 0) {
      await chrome.tabs.ungroup(tabIds);
    }

    if (lastKnownGroupId === targetGroupId) {
      lastKnownGroupId = null;
    }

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

/**
 * Kiểm tra trạng thái sống của một Tab Group (dùng khi web tải lại trang).
 */
async function handleCheckGroup(payload) {
  const groupId = payload?.groupId;
  const existingGroup = await getExistingGroup(groupId);
  if (!existingGroup) {
    return {
      ok: true,
      exists: false,
      tabCount: 0,
    };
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  (async () => {
    try {
      switch (message.type) {
        case 'MANAGETAB_OPEN_URLS':
          sendResponse(await handleOpenUrls(message.payload, sender));
          break;
        case 'MANAGETAB_UNGROUP':
          sendResponse(await handleUngroup(message.payload));
          break;
        case 'MANAGETAB_CHECK_GROUP':
          sendResponse(await handleCheckGroup(message.payload));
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

  // Giữ kênh message mở cho phản hồi bất đồng bộ (async/await)
  return true;
});
