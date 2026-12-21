const STORAGE_PREFIX = 'managetab:';

function buildKey(key: string): string {
  return key.startsWith(STORAGE_PREFIX) ? key : `${STORAGE_PREFIX}${key}`;
}

/**
 * Đọc giá trị JSON từ localStorage một cách an toàn (tránh crash ở Private Mode).
 */
export function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(buildKey(key));
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Ghi giá trị JSON vào localStorage an toàn.
 */
export function writeStorage<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(buildKey(key), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Xóa một key khỏi localStorage.
 */
export function removeStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildKey(key));
  } catch {
    // Bỏ qua nếu trình duyệt chặn quyền lưu trữ
  }
}
