export type DeviceSlot = 'pc' | 'ios' | 'android';

/**
 * Trạng thái kiểm tra do chính người dùng xem và kết luận cho từng thiết bị:
 * - `idle`: chưa duyệt
 * - `ok`: vào được
 * - `error`: lỗi / không vào được
 */
export type CheckStatus = 'idle' | 'ok' | 'error';

export interface DeviceCheckResult {
  status: CheckStatus;
  /** Ghi chú chi tiết (ví dụ: lý do lỗi nhanh) */
  detail: string;
  checkedAt: number | null;
}

export interface StoredDeviceResults {
  pc?: DeviceCheckResult;
  ios?: DeviceCheckResult;
  android?: DeviceCheckResult;
  /** Tương thích ngược dữ liệu cũ trước khi tách iPhone & Android */
  mobile?: DeviceCheckResult;
}

export interface AuditLinkItem {
  /** URL đã chuẩn hóa (khóa duy nhất) */
  url: string;
  hostname: string;
  pc: DeviceCheckResult;
  ios: DeviceCheckResult;
  android: DeviceCheckResult;
}

export interface LinkCheckerDraft {
  rawInput: string;
  /** Lưu kết quả kiểm tra theo URL (tối ưu cho 600–700 link) */
  resultsByUrl: Record<string, StoredDeviceResults>;
}

export const DEVICE_SLOT_LABELS: Record<
  DeviceSlot,
  { short: string; full: string }
> = {
  pc: { short: 'PC', full: 'PC (LAN)' },
  ios: { short: 'iPhone', full: 'iPhone (VPN)' },
  android: { short: 'Android', full: 'Android (VPN)' },
};

export function createEmptyDeviceResult(): DeviceCheckResult {
  return {
    status: 'idle',
    detail: '',
    checkedAt: null,
  };
}

/**
 * Chuẩn hóa dữ liệu cũ từ localStorage / file JSON (bỏ các trạng thái Auto-Probe cũ như checking/reachable).
 */
export function normalizeDeviceResult(raw: unknown): DeviceCheckResult {
  if (!raw || typeof raw !== 'object') return createEmptyDeviceResult();
  const obj = raw as {
    status?: unknown;
    detail?: unknown;
    checkedAt?: unknown;
  };

  let status: CheckStatus = 'idle';
  if (obj.status === 'ok') {
    status = 'ok';
  } else if (obj.status === 'error' || obj.status === 'timeout') {
    status = 'error';
  }

  return {
    status,
    detail: status === 'idle' ? '' : typeof obj.detail === 'string' ? obj.detail : '',
    checkedAt:
      status === 'idle'
        ? null
        : typeof obj.checkedAt === 'number'
          ? obj.checkedAt
          : null,
  };
}

/**
 * Trả về true nếu có ít nhất 1 thiết bị OK và ít nhất 1 thiết bị Lỗi
 * trong số các thiết bị đã duyệt (PC / iPhone / Android).
 */
export function hasDeviceMismatch(item: AuditLinkItem): boolean {
  const statuses = [item.pc.status, item.ios.status, item.android.status];
  return statuses.includes('ok') && statuses.includes('error');
}
