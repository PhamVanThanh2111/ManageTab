import {
  createEmptyDeviceResult,
  isFailStatus,
  isPassStatus,
  type AuditLinkItem,
  type CheckStatus,
  type DeviceCheckResult,
  type StoredDeviceResults,
} from '../types';

function formatStatusLabel(status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return 'OK (Đã xác nhận / HTTP 200)';
    case 'reachable':
      return 'Có tín hiệu (no-cors - cần kiểm tra mắt)';
    case 'timeout':
      return 'Lỗi - Timeout';
    case 'error':
      return 'Lỗi - Không vào được';
    case 'mixed_content':
      return 'Cần mở tay (HTTP)';
    case 'checking':
      return 'Đang kiểm tra';
    default:
      return 'Chưa kiểm tra';
  }
}

function getComparisonLabel(item: AuditLinkItem): string {
  const slots: { label: string; status: CheckStatus }[] = [
    { label: 'PC', status: item.pc.status },
    { label: 'iPhone', status: item.ios.status },
    { label: 'Android', status: item.android.status },
  ];

  const passed = slots.filter((s) => isPassStatus(s.status)).map((s) => s.label);
  const failed = slots.filter((s) => isFailStatus(s.status)).map((s) => s.label);

  if (passed.length === 0 && failed.length === 0) return 'Chưa kiểm tra';
  if (passed.length > 0 && failed.length === 0) {
    return passed.length === 3
      ? 'Tất cả thiết bị đều vào được'
      : `Vào được: ${passed.join(', ')}`;
  }
  if (failed.length > 0 && passed.length === 0) {
    return failed.length === 3
      ? 'Tất cả thiết bị đều lỗi'
      : `Lỗi: ${failed.join(', ')}`;
  }
  return `Vào được (${passed.join(', ')}) / LỖI (${failed.join(', ')})`;
}

function escapeCsvCell(value: string | number | null): string {
  const str = value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

/**
 * Xuất file báo cáo CSV (có BOM UTF-8 để mở thẳng Microsoft Excel không lỗi font tiếng Việt).
 */
export function exportAuditCsv(items: AuditLinkItem[]): void {
  const headers = [
    'STT',
    'URL',
    'Tên miền',
    'PC (LAN)',
    'Chi tiết PC',
    'Độ trễ PC (ms)',
    'iPhone (VPN)',
    'Chi tiết iPhone',
    'Độ trễ iPhone (ms)',
    'Android (VPN)',
    'Chi tiết Android',
    'Độ trễ Android (ms)',
    'Tổng hợp thiết bị',
  ];

  const rows = items.map((item, idx) => [
    idx + 1,
    item.url,
    item.hostname,
    formatStatusLabel(item.pc.status),
    item.pc.detail,
    item.pc.latencyMs ?? '',
    formatStatusLabel(item.ios.status),
    item.ios.detail,
    item.ios.latencyMs ?? '',
    formatStatusLabel(item.android.status),
    item.android.detail,
    item.android.latencyMs ?? '',
    getComparisonLabel(item),
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  // Thêm BOM UTF-8 (\uFEFF) để Excel nhận diện tiếng Việt chuẩn
  const csvContent = `\uFEFF${csvLines.join('\r\n')}`;
  triggerFileDownload(
    csvContent,
    `managetab-audit-${getDateStamp()}.csv`,
    'text/csv;charset=utf-8;',
  );
}

export interface ExportedAuditBundle {
  app: 'managetab-link-checker';
  version: 2;
  exportedAt: number;
  items: {
    url: string;
    pc: DeviceCheckResult;
    ios: DeviceCheckResult;
    android: DeviceCheckResult;
  }[];
}

/**
 * Xuất file JSON để gửi qua Zalo/Telegram/AirDrop giữa PC, iPhone và Android mà không cần backend.
 */
export function exportAuditJson(items: AuditLinkItem[]): void {
  const bundle: ExportedAuditBundle = {
    app: 'managetab-link-checker',
    version: 2,
    exportedAt: Date.now(),
    items: items.map((item) => ({
      url: item.url,
      pc: item.pc,
      ios: item.ios,
      android: item.android,
    })),
  };

  triggerFileDownload(
    JSON.stringify(bundle, null, 2),
    `managetab-sync-${getDateStamp()}.json`,
    'application/json;charset=utf-8;',
  );
}

function sanitizeDeviceResult(raw: unknown): DeviceCheckResult {
  if (!raw || typeof raw !== 'object') return createEmptyDeviceResult();
  const obj = raw as Partial<DeviceCheckResult>;
  const validStatuses: CheckStatus[] = [
    'idle',
    'checking',
    'reachable',
    'ok',
    'timeout',
    'error',
    'mixed_content',
  ];
  const status: CheckStatus =
    typeof obj.status === 'string' &&
    validStatuses.includes(obj.status as CheckStatus)
      ? obj.status === 'checking'
        ? 'idle'
        : (obj.status as CheckStatus)
      : 'idle';

  return {
    status,
    latencyMs: typeof obj.latencyMs === 'number' ? obj.latencyMs : null,
    detail: typeof obj.detail === 'string' ? obj.detail : '',
    manual: Boolean(obj.manual),
    checkedAt: typeof obj.checkedAt === 'number' ? obj.checkedAt : null,
  };
}

/**
 * Đọc và ghép thông minh file JSON từ thiết bị khác (hỗ trợ cả bản v1 cũ có trường `mobile`).
 */
export function parseAndMergeAuditJson(
  jsonText: string,
  existingResults: Record<string, StoredDeviceResults>,
):
  | {
      ok: true;
      urls: string[];
      mergedResults: Record<string, StoredDeviceResults>;
      importedCount: number;
    }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as {
      app?: string;
      items?: Array<{
        url?: unknown;
        pc?: unknown;
        ios?: unknown;
        android?: unknown;
        mobile?: unknown;
      }>;
    };

    if (
      !parsed ||
      parsed.app !== 'managetab-link-checker' ||
      !Array.isArray(parsed.items)
    ) {
      return {
        ok: false,
        error: 'File JSON không đúng định dạng ManageTab Link Checker.',
      };
    }

    const pickBetter = (
      current: DeviceCheckResult | undefined,
      incoming: DeviceCheckResult,
    ): DeviceCheckResult => {
      if (!current || current.status === 'idle') return incoming;
      if (incoming.status === 'idle') return current;
      const curTime = current.checkedAt ?? 0;
      const incTime = incoming.checkedAt ?? 0;
      return incTime >= curTime ? incoming : current;
    };

    const mergedResults: Record<string, StoredDeviceResults> = {
      ...existingResults,
    };
    const urls: string[] = [];

    for (const entry of parsed.items) {
      if (!entry || typeof entry.url !== 'string' || !entry.url.trim()) {
        continue;
      }
      const url = entry.url.trim();
      urls.push(url);

      const prev = mergedResults[url];
      const incPc = sanitizeDeviceResult(entry.pc);
      // Tương thích ngược file JSON cũ có key `mobile` => ánh xạ sang `ios`
      const incIos = sanitizeDeviceResult(entry.ios ?? entry.mobile);
      const incAndroid = sanitizeDeviceResult(entry.android);

      mergedResults[url] = {
        pc: pickBetter(prev?.pc, incPc),
        ios: pickBetter(prev?.ios ?? prev?.mobile, incIos),
        android: pickBetter(prev?.android, incAndroid),
      };
    }

    if (urls.length === 0) {
      return { ok: false, error: 'File JSON không chứa đường dẫn nào.' };
    }

    return {
      ok: true,
      urls,
      mergedResults,
      importedCount: urls.length,
    };
  } catch {
    return {
      ok: false,
      error:
        'Không thể đọc file JSON. Vui lòng chọn đúng file đã xuất từ ManageTab.',
    };
  }
}
