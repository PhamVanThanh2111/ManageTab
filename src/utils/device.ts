export type DevicePlatform = 'ios' | 'android' | 'desktop';
export type BrowserName = 'safari' | 'chrome' | 'edge' | 'firefox' | 'other';

export interface DeviceInfo {
  platform: DevicePlatform;
  browser: BrowserName;
  isMobile: boolean;
  label: string;
}

/**
 * Phát hiện nền tảng (iOS / Android / Desktop) và trình duyệt phổ biến
 * để hiển thị gợi ý bật quyền Pop-up chính xác cho người dùng.
 */
export function detectDevice(): DeviceInfo {
  if (typeof navigator === 'undefined') {
    return {
      platform: 'desktop',
      browser: 'other',
      isMobile: false,
      label: 'Desktop',
    };
  }

  const ua = navigator.userAgent || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // iPadOS 13+ giả lập User-Agent của macOS nên cần kiểm tra thêm maxTouchPoints
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const platform: DevicePlatform = isIOS
    ? 'ios'
    : isAndroid
      ? 'android'
      : 'desktop';

  let browser: BrowserName = 'other';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) {
    browser = 'edge';
  } else if (/FxiOS|Firefox\//i.test(ua)) {
    browser = 'firefox';
  } else if (/CriOS|Chrome\//i.test(ua)) {
    browser = 'chrome';
  } else if (/Safari\//i.test(ua)) {
    browser = 'safari';
  }

  const label =
    platform === 'ios'
      ? 'iOS'
      : platform === 'android'
        ? 'Android'
        : 'Desktop';

  return {
    platform,
    browser,
    isMobile: platform === 'ios' || platform === 'android',
    label,
  };
}
