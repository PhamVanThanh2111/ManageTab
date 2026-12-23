/**
 * ManageTab Content Script — Cầu nối giao tiếp hai chiều Web <-> Extension Background
 * Hỗ trợ cả Request/Response từ Web và Push Events (cập nhật trạng thái tab, tiến độ chụp ảnh) từ Background.
 */
(() => {
  const WEB_SOURCE = 'managetab-web';
  const EXT_SOURCE = 'managetab-extension';
  const FALLBACK_CAPABILITIES = [
    'tabs',
    'tabGroups',
    'tabMonitor',
    'openOrFocus',
    'deepProbe',
    'tabProbe',
  ];

  const ALLOWED_REQUEST_TYPES = new Set([
    'MANAGETAB_PING',
    'MANAGETAB_OPEN_URLS',
    'MANAGETAB_UNGROUP',
    'MANAGETAB_CHECK_GROUP',
    'MANAGETAB_SYNC_TABS',
    'MANAGETAB_CAPTURE_TAB',
    'MANAGETAB_CAPTURE_ALL',
    'MANAGETAB_CANCEL_CAPTURE',
    'MANAGETAB_FOCUS_TAB',
    'MANAGETAB_RELOAD_TAB',
    'MANAGETAB_CLOSE_TABS',
    'MANAGETAB_OPEN_OR_FOCUS_URL',
    'MANAGETAB_DEEP_PROBE',
    'MANAGETAB_TAB_PROBE',
    'MANAGETAB_CANCEL_TAB_PROBES',
  ]);

  const ALLOWED_PUSH_TYPES = new Set([
    'MANAGETAB_TAB_UPDATE',
    'MANAGETAB_CAPTURE_PROGRESS',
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

  function getVersion() {
    return chrome.runtime.getManifest?.().version || '1.4.1';
  }

  // Kiểm tra background Service Worker thực sự còn sống (rất quan trọng trên Mises/Kiwi Android)
  function pingBackground(requestId) {
    try {
      chrome.runtime.sendMessage({ type: 'MANAGETAB_BG_PING' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          // Nếu background không phản hồi thì KHÔNG gửi PONG giả, tránh web gọi vào bị timeout hàng loạt
          return;
        }
        postToWeb('MANAGETAB_PONG', requestId, {
          version: response.version || getVersion(),
          capabilities: Array.isArray(response.capabilities)
            ? response.capabilities
            : FALLBACK_CAPABILITIES,
        });
      });
    } catch {
      // Bỏ qua nếu extension context vừa bị reload
    }
  }

  // Đánh thức background và thông báo sẵn sàng ngay khi content script được inject
  pingBackground(null);

  // Nhận các sự kiện đẩy thời gian thực từ background.js (trạng thái tab, ảnh vừa chụp)
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (
      !message ||
      typeof message.type !== 'string' ||
      !ALLOWED_PUSH_TYPES.has(message.type)
    ) {
      return;
    }
    postToWeb(message.type, null, message.payload ?? {});
    // Bắt buộc gọi sendResponse để Chrome MV3 không báo lỗi "message port closed before a response was received"
    sendResponse({ ok: true });
  });

  // Nhận yêu cầu từ trang Web ManageTab
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;

    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== WEB_SOURCE) {
      return;
    }

    const { type, requestId = null, payload = {} } = data;
    if (typeof type !== 'string' || !ALLOWED_REQUEST_TYPES.has(type)) {
      return;
    }

    if (type === 'MANAGETAB_PING') {
      pingBackground(requestId);
      return;
    }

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
