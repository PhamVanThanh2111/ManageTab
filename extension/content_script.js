/**
 * ManageTab Content Script — Cầu nối giao tiếp hai chiều Web <-> Extension Background
 * Sử dụng `source` định danh rõ ràng để tránh xung đột với các script hoặc extension khác.
 */
(() => {
  const WEB_SOURCE = 'managetab-web';
  const EXT_SOURCE = 'managetab-extension';

  const ALLOWED_TYPES = new Set([
    'MANAGETAB_PING',
    'MANAGETAB_OPEN_URLS',
    'MANAGETAB_UNGROUP',
    'MANAGETAB_CHECK_GROUP',
  ]);

  function postToWeb(type, requestId, payload) {
    window.postMessage(
      {
        source: EXT_SOURCE,
        type,
        requestId,
        payload,
      },
      window.location.origin === 'null' ? '*' : window.location.origin,
    );
  }

  // Thông báo sẵn sàng ngay khi content script được inject để tránh race condition với React mount
  const version = chrome.runtime.getManifest?.().version || '1.0.0';
  postToWeb('MANAGETAB_PONG', null, {
    version,
    capabilities: ['tabs', 'tabGroups'],
  });

  window.addEventListener('message', (event) => {
    // Chỉ chấp nhận message từ chính cửa sổ trang web hiện tại
    if (event.source !== window) return;

    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== WEB_SOURCE) {
      return;
    }

    const { type, requestId = null, payload = {} } = data;
    if (typeof type !== 'string' || !ALLOWED_TYPES.has(type)) {
      return;
    }

    // Phản hồi nhanh cho PING mà vẫn kiểm tra runtime còn sống
    if (type === 'MANAGETAB_PING') {
      try {
        const currentVersion = chrome.runtime.getManifest?.().version || '1.0.0';
        postToWeb('MANAGETAB_PONG', requestId, {
          version: currentVersion,
          capabilities: ['tabs', 'tabGroups'],
        });
      } catch {
        // Bỏ qua nếu extension vừa được reload và context cũ bị vô hiệu hóa
      }
      return;
    }

    // Chuyển tiếp các lệnh tác động tab/group sang Service Worker (background.js)
    try {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (chrome.runtime.lastError) {
          postToWeb(`${type}_RESULT`, requestId, {
            ok: false,
            error:
              chrome.runtime.lastError.message ||
              'Không thể kết nối tới background worker của Extension.',
          });
          return;
        }

        postToWeb(
          `${type}_RESULT`,
          requestId,
          response || { ok: false, error: 'Không nhận được phản hồi từ Extension.' },
        );
      });
    } catch (error) {
      postToWeb(`${type}_RESULT`, requestId, {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Extension vừa được cập nhật, hãy tải lại trang (F5).',
      });
    }
  });
})();
