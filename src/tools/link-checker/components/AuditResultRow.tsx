import { memo, type MouseEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Monitor,
  RotateCw,
  Smartphone,
  TabletSmartphone,
  X,
} from 'lucide-react';
import {
  hasDeviceMismatch,
  isFailStatus,
  type AuditLinkItem,
  type DeviceCheckResult,
  type DeviceSlot,
} from '../types';

interface AuditResultRowProps {
  index: number;
  item: AuditLinkItem;
  activeSlot: DeviceSlot;
  isProbingAll: boolean;
  canSmartFocusTab: boolean;
  onOpenOrFocusUrl: (url: string) => void;
  onManualMark: (url: string, slot: DeviceSlot, status: 'ok' | 'error') => void;
  onReprobeSingle: (url: string, slot: DeviceSlot) => void;
}

/**
 * Tạo tên target ổn định theo URL để khi không có Extension (Mobile / trình duyệt thường),
 * bấm lại cùng 1 link đã mở từ ManageTab sẽ ưu tiên tái sử dụng tab đó thay vì mở trùng.
 */
function getStableTargetName(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) {
    hash = (hash * 31 + url.charCodeAt(i)) | 0;
  }
  return `managetab_url_${Math.abs(hash).toString(36)}`;
}

function StatusBadge({
  label,
  result,
  isActiveSlot,
  icon: Icon,
}: {
  label: string;
  result: DeviceCheckResult;
  isActiveSlot: boolean;
  icon: typeof Monitor;
}) {
  const { status, latencyMs, manual } = result;

  let tone =
    'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400';
  let text = 'Chưa quét';

  if (status === 'checking') {
    tone =
      'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300';
    text = 'Đang quét...';
  } else if (status === 'ok') {
    tone =
      'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300';
    text = manual ? 'OK (Tay)' : 'OK';
  } else if (status === 'reachable') {
    tone =
      'border-emerald-200 bg-emerald-50/80 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300';
    text = latencyMs !== null ? `Phản hồi · ${latencyMs}ms` : 'Phản hồi';
  } else if (status === 'timeout') {
    tone =
      'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300';
    text = 'Timeout';
  } else if (status === 'error') {
    tone =
      'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300';
    text = manual ? 'Lỗi (Tay)' : 'Lỗi mạng';
  } else if (status === 'mixed_content') {
    tone =
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200';
    text = 'HTTP (Mở tay)';
  }

  return (
    <div
      title={result.detail || text}
      className={`inline-flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${tone} ${
        isActiveSlot ? 'ring-1 ring-indigo-500/35' : ''
      }`}
    >
      <Icon className="h-3 w-3 shrink-0 opacity-80" />
      <span className="shrink-0 opacity-75">{label}:</span>
      {status === 'checking' && (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
      )}
      {status === 'timeout' && <Clock className="h-3 w-3 shrink-0" />}
      {status === 'mixed_content' && (
        <AlertTriangle className="h-3 w-3 shrink-0" />
      )}
      <span className="truncate font-mono">{text}</span>
    </div>
  );
}

export const AuditResultRow = memo(function AuditResultRow({
  index,
  item,
  activeSlot,
  isProbingAll,
  canSmartFocusTab,
  onOpenOrFocusUrl,
  onManualMark,
  onReprobeSingle,
}: AuditResultRowProps) {
  const activeResult = item[activeSlot];
  const isMismatch = hasDeviceMismatch(item);
  const isActiveFail = isFailStatus(activeResult.status);
  const fallbackTarget = getStableTargetName(item.url);

  const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // Giữ nguyên hành vi chuẩn khi người dùng Ctrl+Click / Cmd+Click / Shift+Click
    if (
      !canSmartFocusTab ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    onOpenOrFocusUrl(item.url);
  };

  return (
    <li
      className={`rounded-xl border p-3 transition ${
        isMismatch
          ? 'border-amber-300/90 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-950/20'
          : isActiveFail
            ? 'border-rose-200/90 bg-rose-50/40 dark:border-rose-500/30 dark:bg-rose-950/15'
            : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {/* Thông tin URL + Badge trạng thái PC / iPhone / Android */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              #{index}
            </span>
            <a
              href={item.url}
              target={fallbackTarget}
              onClick={handleLinkClick}
              title={
                canSmartFocusTab
                  ? 'Chuyển sang tab đang mở (hoặc mở tab mới nếu chưa có)'
                  : 'Mở link (tái sử dụng tab đã mở từ ManageTab nếu còn mở)'
              }
              className="group inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
            >
              <span className="truncate">{item.hostname}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60 transition group-hover:opacity-100" />
            </a>
            {isMismatch && (
              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                Lệch thiết bị
              </span>
            )}
          </div>

          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {item.url}
          </p>

          {/* Badge 3 cột thiết bị */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StatusBadge
              label="PC"
              result={item.pc}
              isActiveSlot={activeSlot === 'pc'}
              icon={Monitor}
            />
            <StatusBadge
              label="iPhone"
              result={item.ios}
              isActiveSlot={activeSlot === 'ios'}
              icon={Smartphone}
            />
            <StatusBadge
              label="Android"
              result={item.android}
              isActiveSlot={activeSlot === 'android'}
              icon={TabletSmartphone}
            />
          </div>

          {activeResult.detail && isFailStatus(activeResult.status) && (
            <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-300">
              {activeResult.detail}
            </p>
          )}
        </div>

        {/* Nút thao tác nhanh cho thiết bị đang chọn (touch targets >= 40px) */}
        <div className="flex shrink-0 items-center gap-1.5 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
          <a
            href={item.url}
            target={fallbackTarget}
            onClick={handleLinkClick}
            title={
              canSmartFocusTab
                ? 'Chuyển sang tab đang mở (hoặc mở tab mới nếu chưa có)'
                : 'Mở link để kiểm tra bằng mắt'
            }
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="sm:hidden">Mở</span>
          </a>

          <button
            type="button"
            onClick={() => onManualMark(item.url, activeSlot, 'ok')}
            title="Đánh dấu Vào được (OK)"
            aria-label={`Đánh dấu vào được cho ${item.hostname}`}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 sm:flex-none ${
              activeResult.status === 'ok'
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/60'
            }`}
          >
            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>OK</span>
          </button>

          <button
            type="button"
            onClick={() => onManualMark(item.url, activeSlot, 'error')}
            title="Đánh dấu Lỗi (Không vào được)"
            aria-label={`Đánh dấu lỗi cho ${item.hostname}`}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 sm:flex-none ${
              activeResult.status === 'error' && activeResult.manual
                ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                : 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60'
            }`}
          >
            <X className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Lỗi</span>
          </button>

          <button
            type="button"
            disabled={isProbingAll || activeResult.status === 'checking'}
            onClick={() => onReprobeSingle(item.url, activeSlot)}
            title="Quét lại link này"
            aria-label={`Quét lại ${item.hostname}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 active:scale-95 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <RotateCw
              className={`h-3.5 w-3.5 ${
                activeResult.status === 'checking' ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>
      </div>
    </li>
  );
});
