export type DeviceSlot = 'pc' | 'ios' | 'android';

/**
 * Trạng thái kiểm tra cho một thiết bị cụ thể:
 * - `idle`: chưa kiểm tra
 * - `checking`: đang chạy Auto-Probe
 * - `reachable`: Auto-Probe kết nối tới server thành công (no-cors)
 * - `ok`: người dùng đã xác nhận bằng mắt là vào được
 * - `timeout`: hết thời gian chờ (thường do chặn IP / GFW drop / VPN chậm)
 * - `error`: lỗi kết nối mạng (DNS, SSL, bị chặn) hoặc người dùng đánh dấu lỗi
 * - `mixed_content`: link http:// bị chặn mixed-content khi web đang chạy trên https://
 */
export type CheckStatus =
  | 'idle'
  | 'checking'
  | 'reachable'
  | 'ok'
  | 'timeout'
  | 'error'
  | 'mixed_content';

export interface DeviceCheckResult {
  status: CheckStatus;
  /** Mã HTTP thật (khi quét bằng Extension Deep Probe) */
  httpStatus?: number | null;
  /** Thời gian phản hồi (ms) nếu đo được */
  latencyMs: number | null;
  /** Ghi chú chi tiết (lý do lỗi / tiêu đề trang / xác nhận thủ công) */
  detail: string;
  /** true nếu người dùng bấm xác nhận OK/Lỗi bằng tay */
  manual?: boolean;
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

export type ProbeConcurrency = 4 | 6 | 8 | 10;
export type ProbeTimeoutSec = 8 | 10 | 15 | 30;

export interface LinkCheckerDraft {
  rawInput: string;
  concurrency: ProbeConcurrency;
  timeoutSec: ProbeTimeoutSec;
  /** Lưu kết quả kiểm tra theo URL để chịu tải 600–700 link gọn nhẹ */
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
    latencyMs: null,
    detail: '',
    manual: false,
    checkedAt: null,
  };
}

export function isPassStatus(status: CheckStatus): boolean {
  return status === 'ok' || status === 'reachable';
}

export function isFailStatus(status: CheckStatus): boolean {
  return status === 'error' || status === 'timeout' || status === 'mixed_content';
}

/**
 * Trả về true nếu có ít nhất 1 thiết bị vào được và ít nhất 1 thiết bị bị lỗi
 * trong số các thiết bị đã kiểm tra (PC / iPhone / Android).
 */
export function hasDeviceMismatch(item: AuditLinkItem): boolean {
  const results = [item.pc.status, item.ios.status, item.android.status];
  const hasPass = results.some(isPassStatus);
  const hasFail = results.some(isFailStatus);
  return hasPass && hasFail;
}
